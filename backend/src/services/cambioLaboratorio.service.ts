import { EstadoAsignacion, EstadoIncidencia, PrismaClient, TipoEspacio } from '@prisma/client';
import { emitirAlertasCreadas } from '../events/emisores';
import { atenderPedidosCubiertos } from './pedidoInstalacion.service';
import { HttpError } from '../lib/http';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { cumpleRequerimiento, validarSoftwareLaboratorio } from '../rules/validarSoftware';
import { AlertaRegistradaDTO, AsignacionAfectadaDTO } from '../types/alertas';
import { TokenPayload } from '../types/auth';
import { SoftwareInstaladoInput, SoftwareRequeridoInput } from '../types/software';
import { verificarAccesoEspacio } from './acceso.service';
import { conVerificacionUnica, ejecutarAsignacionADemanda } from './asignacionDemanda.service';
import {
  cargarAsignacionesVigentesDeEspacio,
  detectarCapacidadInsuficiente,
  detectarIncompatibilidadesSoftware,
} from './deteccionAlertas.service';
import { aplicarCambioPcs, aplicarCambioSoftware } from './laboratorio.service';
import { obtenerPeriodoVigente } from './periodo.service';
import {
  mapearSoftwareInstalado,
  mapearSoftwareRequerido,
  resolverSoftwareIds,
} from './software.service';

/** Lo que se propone cambiar en un laboratorio; lo que no viene, queda como está. */
export interface CambioLaboratorioInput {
  softwareIds?: string[];
  pcsMalogradas?: number;
  /**
   * J-08: incidencias pendientes del laboratorio que este cambio resuelve; se cierran en la misma
   * transacción, así no queda el aforo cambiado con la incidencia abierta (ni al revés).
   */
  cerrarIncidencias?: { ids: string[]; comentario: string };
}

/** Una sección nombrada, para los resúmenes de la pantalla. */
export interface SeccionCambioDTO {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
}

/** J-16 / J-17 — POST /admin/laboratorios/:id/simular: el efecto del cambio, sin guardar. */
export interface SimulacionCambioLaboratorioDTO {
  aforoActual: number;
  aforoNuevo: number;
  /** Asignadas aquí que tenían el software y lo perderían. */
  pierdenSoftware: AsignacionAfectadaDTO[];
  /** Asignadas aquí que tenían lugar y se quedarían cortas. */
  sinLugar: AsignacionAfectadaDTO[];
  /** J-03: en revisión por falta de software, que con el cambio podrían venir aquí. */
  podrianAsignarse: SeccionCambioDTO[];
  /** «Lo piden N secciones»: por id de software (instalado o propuesto), cuántas asignadas aquí lo usan. */
  demandaPorSoftware: Record<string, number>;
}

/** J-03: una sección en revisión que se volvió a intentar tras instalar. */
export interface ReasignacionTrasInstalarDTO extends SeccionCambioDTO {
  estado: EstadoAsignacion | 'PENDIENTE';
  /** Espacios en que quedó («Lab 05 · Nuevo Pabellón»). */
  espacios: string[];
  /** Por qué sigue en revisión, sin el código interno; `null` si quedó asignada. */
  motivo: string | null;
}

export interface ResultadoCambioCompletoDTO {
  cambioRegistrado: boolean;
  alertas: AlertaRegistradaDTO[];
  reasignadas: ReasignacionTrasInstalarDTO[];
}

const sinCodigo = (motivo: string | null) =>
  motivo ? motivo.replace(/^\[[A-Z0-9_]+\]\s*/, '').trim() : null;

async function cargarLaboratorio(id: string, prisma: PrismaClient) {
  const lab = await prisma.espacio.findUnique({
    where: { id },
    include: { softwareInstaladoCatalogo: { include: { software: true } } },
  });
  if (!lab) throw new HttpError(404, `El laboratorio con ID '${id}' no existe`);
  if (lab.tipo !== TipoEspacio.LABORATORIO) {
    throw new HttpError(400, `El espacio '${lab.identificador}' no es un laboratorio`);
  }
  return lab;
}

function validarPcs(pcs: number | undefined, lab: { aforoNominal: number; identificador: string }) {
  if (pcs !== undefined && pcs > lab.aforoNominal) {
    throw new HttpError(
      422,
      `El conteo de PCs malogradas (${pcs}) excede el aforo nominal (${lab.aforoNominal}) de ${lab.identificador}`,
    );
  }
}

/** Las secciones en revisión por falta de software del periodo vigente, con lo que piden. */
async function escaladasPorSoftware(prisma: PrismaClient) {
  const periodo = await obtenerPeriodoVigente(prisma);
  if (!periodo) return [];
  const filas = await prisma.asignacion.findMany({
    where: {
      estado: EstadoAsignacion.ESCALADA,
      motivoEscalamiento: { startsWith: '[SOFTWARE_FALTANTE]' },
      seccion: { periodo, activa: true, tipoEspacioRequerido: TipoEspacio.LABORATORIO },
    },
    include: {
      seccion: { include: { curso: true, softwareRequerido: { include: { software: true } } } },
    },
    orderBy: { fechaAsignacion: 'asc' },
  });
  return filas.map((a) => ({
    seccionId: a.seccionId,
    codigoCurso: a.seccion.curso.codigo,
    nombreCurso: a.seccion.curso.nombre,
    codigoSeccion: a.seccion.codigoSeccion,
    requeridos: mapearSoftwareRequerido(a.seccion.softwareRequerido),
  }));
}

/** El software instalado cubre todo lo que pide la sección (que pide algo). */
const cubre = (instalado: SoftwareInstaladoInput[], requeridos: SoftwareRequeridoInput[]) =>
  requeridos.length > 0 && validarSoftwareLaboratorio(instalado, requeridos).cumple;

/**
 * J-16 / J-17 — POST /api/v1/admin/laboratorios/:id/simular
 *
 * El efecto de un cambio de software o de PCs antes de guardarlo: qué secciones asignadas aquí
 * perderían el software o el lugar, cuáles en revisión podrían venir, y cuántas usan cada programa.
 */
export async function simularCambioLaboratorio(
  laboratorioId: string,
  cambio: CambioLaboratorioInput,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<SimulacionCambioLaboratorioDTO> {
  const lab = await cargarLaboratorio(laboratorioId, prisma);
  await verificarAccesoEspacio(auth, lab.id, prisma);
  validarPcs(cambio.pcsMalogradas, lab);

  const filasActuales = lab.softwareInstaladoCatalogo.map((f) => f.software);
  const filasNuevas = cambio.softwareIds
    ? await resolverSoftwareIds(cambio.softwareIds, prisma)
    : filasActuales;
  const actual = mapearSoftwareInstalado(lab.softwareInstaladoCatalogo);
  const nuevo: SoftwareInstaladoInput[] = filasNuevas.map((s) => ({
    nombre: s.nombre,
    nombreNormalizado: s.nombreNormalizado,
    version: s.version,
  }));

  const asignaciones = await cargarAsignacionesVigentesDeEspacio(lab.id, prisma);
  const ya = (lista: AsignacionAfectadaDTO[]) => new Set(lista.map((a) => a.asignacionId));
  const sinSwAntes = ya(detectarIncompatibilidadesSoftware(lab.id, actual, asignaciones));
  const pierdenSoftware = detectarIncompatibilidadesSoftware(lab.id, nuevo, asignaciones).filter(
    (a) => !sinSwAntes.has(a.asignacionId),
  );
  const sinLugarAntes = ya(detectarCapacidadInsuficiente(lab.id, {}, asignaciones));
  const sinLugar =
    cambio.pcsMalogradas === undefined
      ? []
      : detectarCapacidadInsuficiente(
          lab.id,
          { pcsMalogradas: cambio.pcsMalogradas },
          asignaciones,
        ).filter((a) => !sinLugarAntes.has(a.asignacionId));

  // «Lo piden N secciones»: por cada programa instalado o propuesto, las asignadas aquí que lo usan.
  const demandaPorSoftware: Record<string, number> = {};
  const filas = new Map([...filasActuales, ...filasNuevas].map((f) => [f.id, f]));
  for (const [id, fila] of filas) {
    demandaPorSoftware[id] = asignaciones.filter((a) =>
      a.softwareRequerido.some((r) => cumpleRequerimiento(fila, r)),
    ).length;
  }

  const podrianAsignarse = (await escaladasPorSoftware(prisma))
    .filter((e) => !cubre(actual, e.requeridos) && cubre(nuevo, e.requeridos))
    .map(({ requeridos: _r, ...s }) => s);

  const pcsNuevas = cambio.pcsMalogradas ?? lab.pcsMalogradas;
  return {
    aforoActual: calcularCapacidadReal(lab),
    aforoNuevo: calcularCapacidadReal({ ...lab, pcsMalogradas: pcsNuevas }),
    pierdenSoftware,
    sinLugar,
    podrianAsignarse,
    demandaPorSoftware,
  };
}

/**
 * J-03: tras instalar software en un laboratorio, vuelve a asignar las secciones en revisión por
 * falta de software que este laboratorio ahora cubre. Si hay una corrida en curso, quedan
 * pendientes (Coordinación puede reintentarlas al terminar).
 */
export async function reasignarEscaladasCubiertas(
  laboratorioId: string,
  prisma: PrismaClient,
): Promise<ReasignacionTrasInstalarDTO[]> {
  const lab = await cargarLaboratorio(laboratorioId, prisma);
  if (!lab.habilitado) return [];
  const instalado = mapearSoftwareInstalado(lab.softwareInstaladoCatalogo);
  const cubiertas = (await escaladasPorSoftware(prisma)).filter((e) =>
    cubre(instalado, e.requeridos),
  );

  const resultado: ReasignacionTrasInstalarDTO[] = [];
  // L-05: una sola comprobación al terminar, no una por sección reasignada.
  await conVerificacionUnica(
    cubiertas.map((c) => c.seccionId),
    prisma,
    async (opciones) => {
      for (const { requeridos: _r, ...s } of cubiertas) {
        try {
          const resumen = await ejecutarAsignacionADemanda(
            s.seccionId,
            prisma,
            'DEMANDA',
            opciones,
          );
          const r = resumen.resultados[0];
          const espacios = r
            ? await prisma.espacio.findMany({
                where: { id: { in: r.espacioIds } },
                select: { identificador: true, pabellon: true },
                orderBy: { identificador: 'asc' },
              })
            : [];
          resultado.push({
            ...s,
            estado: r?.estado ?? EstadoAsignacion.ESCALADA,
            espacios: espacios.map((e) => `${e.identificador} · ${e.pabellon}`),
            motivo:
              r?.estado === EstadoAsignacion.VIGENTE
                ? null
                : sinCodigo(r?.motivoEscalamiento ?? null),
          });
        } catch (error: unknown) {
          if (error instanceof HttpError && error.status === 409) {
            resultado.push({
              ...s,
              estado: 'PENDIENTE',
              espacios: [],
              motivo: 'Hay una corrida de asignación en curso; se podrá reintentar al terminar.',
            });
            continue;
          }
          throw error;
        }
      }
    },
  );
  return resultado;
}

/**
 * AC-05 / J-03 — PUT /api/v1/admin/laboratorios/:id
 *
 * Guarda el software y las PCs juntos: se validan ambos antes de escribir y se guardan en una sola
 * transacción, así que un dato inválido no deja la mitad guardada. Después, si se instaló software,
 * reasigna las secciones en revisión que este laboratorio ahora cubre.
 */
export async function registrarCambioLaboratorio(
  laboratorioId: string,
  cambio: CambioLaboratorioInput,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<ResultadoCambioCompletoDTO> {
  if (cambio.softwareIds === undefined && cambio.pcsMalogradas === undefined) {
    throw new HttpError(400, 'Indica el software o las PCs malogradas a guardar');
  }
  const lab = await cargarLaboratorio(laboratorioId, prisma);
  validarPcs(cambio.pcsMalogradas, lab);

  const partes = await prisma.$transaction(async (tx) => {
    const hechos = [];
    if (cambio.softwareIds !== undefined) {
      hechos.push(await aplicarCambioSoftware(laboratorioId, cambio.softwareIds, auth, tx));
      // B-01: los pedidos de instalación que este software ya cubre quedan atendidos.
      await atenderPedidosCubiertos(laboratorioId, tx);
    }
    if (cambio.pcsMalogradas !== undefined) {
      hechos.push(await aplicarCambioPcs(laboratorioId, cambio.pcsMalogradas, auth, tx));
    }
    const cierre = cambio.cerrarIncidencias;
    if (cierre && cierre.ids.length > 0) {
      const { count } = await tx.incidencia.updateMany({
        where: {
          id: { in: cierre.ids },
          espacioId: laboratorioId,
          estado: EstadoIncidencia.PENDIENTE,
        },
        data: {
          estado: EstadoIncidencia.RESUELTA,
          comentarioCierre: cierre.comentario,
          fechaCierre: new Date(),
        },
      });
      if (count !== new Set(cierre.ids).size) {
        throw new HttpError(
          409,
          'Alguna incidencia ya se cerró o no es de este laboratorio: recarga y vuelve a intentarlo. No se guardó ningún cambio.',
        );
      }
    }
    return hechos;
  });
  const alertas = partes.flatMap((p) => p.alertas);
  // Issue 2.16: el evento sale una vez confirmada la transacción, nunca dentro de ella.
  emitirAlertasCreadas(alertas);

  const softwareCambio = cambio.softwareIds !== undefined && partes[0]?.cambioRegistrado;
  const pcsCambio =
    cambio.pcsMalogradas !== undefined && partes[partes.length - 1]?.cambioRegistrado;
  const reasignadas =
    softwareCambio || pcsCambio ? await reasignarEscaladasCubiertas(laboratorioId, prisma) : [];

  return {
    cambioRegistrado: partes.some((p) => p.cambioRegistrado),
    alertas,
    reasignadas,
  };
}
