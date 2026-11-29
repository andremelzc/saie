import { rotuloSeccionPorCodigo } from '../lib/clasesAgrupadas';
import {
  EstadoAlerta,
  Prisma,
  PrismaClient,
  RolCuenta,
  TipoAlerta,
  TipoEventoAuditoria,
} from '@prisma/client';
import { HttpError } from '../lib/http';
import {
  AlertaDTO,
  AlertaRegistradaDTO,
  AsignacionAfectadaDTO,
  EntradaAlerta,
  FiltrosAlertas,
} from '../types/alertas';
import { TokenPayload } from '../types/auth';
import { verificarAccesoEspacio } from './acceso.service';
import { afectadasPorCausaActual } from './deteccionAlertas.service';
import { afectadasDeAlerta, AlertaConDetalle, INCLUIR_ALERTA } from './detalleAlerta';
import { obtenerPeriodoVigente } from './periodo.service';

type Db = Prisma.TransactionClient;

function mismoConjunto(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((id) => setA.has(id));
}

/**
 * Issue 4.5: mecanismo único de persistencia para alertas de software y de capacidad.
 *
 * - Sin asignaciones afectadas no se crea nada (devuelve `null`).
 * - Si ya existe una alerta PENDIENTE idéntica (mismo espacio, tipo y mismo conjunto de
 *   asignaciones afectadas) se actualiza su motivo y fecha de detección en lugar de duplicarla.
 * - Una alerta puede afectar a varias asignaciones.
 */
export async function registrarAlerta(
  entrada: EntradaAlerta,
  db: Db,
): Promise<AlertaRegistradaDTO | null> {
  const asignacionIds = [...new Set(entrada.asignacionIds)];
  if (asignacionIds.length === 0) {
    return null;
  }

  const pendientes = await db.alerta.findMany({
    where: {
      espacioId: entrada.espacioId,
      tipo: entrada.tipo,
      estado: EstadoAlerta.PENDIENTE,
    },
    include: { asignacionesAfectadas: true },
  });

  const identica = pendientes.find((p) =>
    mismoConjunto(
      p.asignacionesAfectadas.map((x) => x.asignacionId),
      asignacionIds,
    ),
  );
  // F-05: salvo las de accesibilidad (una por sección), un espacio tiene a lo más una alerta
  // pendiente por tipo. Si cambian las secciones afectadas, se rehace la existente en vez de abrir
  // otra con la misma causa.
  const existente =
    identica ?? (entrada.tipo !== TipoAlerta.ACCESIBILIDAD ? pendientes[0] : undefined);

  if (existente) {
    const actualizada = await db.alerta.update({
      where: { id: existente.id },
      data: {
        motivo: entrada.motivo,
        fechaDeteccion: new Date(),
        ...(!identica && {
          asignacionesAfectadas: {
            deleteMany: {},
            create: asignacionIds.map((asignacionId) => ({ asignacionId })),
          },
        }),
      },
    });
    return {
      id: actualizada.id,
      tipo: actualizada.tipo,
      espacioId: actualizada.espacioId,
      motivo: actualizada.motivo,
      asignacionesAfectadas: asignacionIds.length,
      creada: false,
    };
  }

  const creada = await db.alerta.create({
    data: {
      tipo: entrada.tipo,
      espacioId: entrada.espacioId,
      motivo: entrada.motivo,
      estado: EstadoAlerta.PENDIENTE,
      asignacionesAfectadas: {
        create: asignacionIds.map((asignacionId) => ({ asignacionId })),
      },
    },
  });

  return {
    id: creada.id,
    tipo: creada.tipo,
    espacioId: creada.espacioId,
    motivo: creada.motivo,
    asignacionesAfectadas: asignacionIds.length,
    creada: true,
  };
}

const ETIQUETA_MOTIVO: Record<TipoAlerta, string> = {
  SOFTWARE: 'Software incompatible',
  CAPACIDAD: 'Capacidad insuficiente',
  ACCESIBILIDAD: 'Accesibilidad',
  ESPACIO_DESHABILITADO: 'Espacio deshabilitado',
};

/**
 * Convierte el resultado de una detección (Issue 4.3 o 4.4) en una alerta persistida,
 * con un motivo que nombra los cursos y grupos afectados.
 */
export async function registrarAlertaDesdeDeteccion(
  tipo: TipoAlerta,
  espacioId: string,
  identificadorEspacio: string,
  afectadas: AsignacionAfectadaDTO[],
  db: Db,
): Promise<AlertaRegistradaDTO | null> {
  if (afectadas.length === 0) {
    return null;
  }

  const etiqueta = ETIQUETA_MOTIVO[tipo];
  const detalle = afectadas
    .map((a) => `${rotuloSeccionPorCodigo(a.codigoCurso, a.codigoSeccion)} (${a.detalle})`)
    .join('; ');

  return registrarAlerta(
    {
      tipo,
      espacioId,
      motivo: `${etiqueta} en ${identificadorEspacio}: ${detalle}`,
      asignacionIds: afectadas.map((a) => a.asignacionId),
    },
    db,
  );
}

/** Datos de una asignación que quedó fuera del piso 1 teniendo alumnos con movilidad reducida. */
export interface AsignacionFueraDePiso1 {
  asignacionId: string;
  codigoCurso: string;
  codigoSeccion: string;
  espacio: { id: string; identificador: string; piso: number };
}

/**
 * Issue 3.59 (riesgo R10 de la auditoría): cuando el motor aplica el plan B de accesibilidad
 * (no había lugar en el piso 1), la sección queda asignada en otro piso, pero Coordinación debe
 * enterarse. Se registra una alerta de tipo ACCESIBILIDAD sobre el primer espacio del bloque.
 */
export async function registrarAlertaAccesibilidad(
  afectada: AsignacionFueraDePiso1,
  db: Db,
): Promise<AlertaRegistradaDTO | null> {
  const { espacio } = afectada;
  return registrarAlerta(
    {
      tipo: TipoAlerta.ACCESIBILIDAD,
      espacioId: espacio.id,
      motivo:
        `Accesibilidad en ${espacio.identificador}: ${afectada.codigoCurso} sec. ` +
        `${afectada.codigoSeccion} tiene alumnos con movilidad reducida y quedó en el piso ` +
        `${espacio.piso} porque no había lugar en el piso 1`,
      asignacionIds: [afectada.asignacionId],
    },
    db,
  );
}

function aAlertaDTO(alerta: AlertaConDetalle): AlertaDTO {
  return {
    id: alerta.id,
    tipo: alerta.tipo,
    estado: alerta.estado,
    motivo: alerta.motivo,
    fechaDeteccion: alerta.fechaDeteccion,
    espacio: {
      id: alerta.espacio.id,
      identificador: alerta.espacio.identificador,
      pabellon: alerta.espacio.pabellon,
      piso: alerta.espacio.piso,
    },
    asignacionesAfectadas: afectadasDeAlerta(alerta),
  };
}

/**
 * Issue 4.6: alertas activas (PENDIENTES), de la más reciente a la más antigua. Coordinación
 * ve todas; Jefatura solo las de los laboratorios que tiene a su cargo (EspacioResponsable).
 */
export async function listarAlertasActivas(
  filtros: FiltrosAlertas,
  auth: TokenPayload,
  db: Pick<PrismaClient, 'alerta' | 'periodo'>,
): Promise<AlertaDTO[]> {
  // F-17: solo lo del periodo vigente; sin periodo vigente no hay pendientes que atender.
  const periodo = await obtenerPeriodoVigente(db);
  if (!periodo) return [];

  const soloResponsable =
    auth.rol === RolCuenta.JEFATURA_LABORATORIOS
      ? { espacio: { responsables: { some: { cuentaId: auth.sub } } } }
      : {};

  const pagina = filtros.pagina ?? 1;
  const limite = filtros.limite ?? 50;

  const alertas = await db.alerta.findMany({
    where: {
      estado: EstadoAlerta.PENDIENTE,
      asignacionesAfectadas: { some: { asignacion: { seccion: { periodo } } } },
      ...(filtros.tipo && { tipo: filtros.tipo }),
      ...(filtros.espacioId && { espacioId: filtros.espacioId }),
      ...soloResponsable,
    },
    include: INCLUIR_ALERTA,
    orderBy: { fechaDeteccion: 'desc' },
    skip: (pagina - 1) * limite,
    take: limite,
  });

  return alertas.map(aAlertaDTO);
}

/** AC-03: «Docker Desktop sigue sin instalar para 1 sección (CC-101 grupo 2)». */
export function mensajeCausaPersiste(tipo: TipoAlerta, afectadas: AsignacionAfectadaDTO[]): string {
  const secciones = afectadas.length === 1 ? '1 sección' : `${afectadas.length} secciones`;
  const detalle = afectadas
    .map((a) => `${a.codigoCurso} grupo ${a.codigoSeccion}: ${a.detalle}`)
    .join('; ');
  const causas: Partial<Record<TipoAlerta, string>> = {
    SOFTWARE: `Falta software para ${secciones}`,
    ESPACIO_DESHABILITADO: `El espacio sigue deshabilitado para ${secciones}`,
  };
  const causa = causas[tipo] ?? `La capacidad sigue sin alcanzar para ${secciones}`;
  return `La causa sigue presente. ${causa} (${detalle}). Corrígela antes de marcar la alerta como resuelta.`;
}

/** F-05: las alertas cuya causa se puede volver a comprobar con el estado del espacio. */
export const TIPOS_CON_CAUSA: TipoAlerta[] = [
  TipoAlerta.SOFTWARE,
  TipoAlerta.CAPACIDAD,
  TipoAlerta.ESPACIO_DESHABILITADO,
];

/**
 * F-05: después de un cambio en un espacio (software, PCs, aforo, habilitación o el software que
 * exige una sección), vuelve a evaluar sus alertas pendientes de software, de capacidad y de
 * espacio deshabilitado (F-16) con el estado ya guardado:
 * - si ninguna asignación sigue afectada, la alerta se cierra sola y el Historial lo registra con
 *   la causa del cambio («Resuelta automáticamente: se instaló MATLAB 2024a»);
 * - si sigue habiendo afectadas, el motivo y la lista se rehacen con el estado actual, sin
 *   acumular causas que ya no aplican. Si había varias pendientes del mismo tipo, queda la más
 *   reciente.
 * Se llama antes de registrar la alerta del cambio, que así actualiza la existente en vez de
 * crear otra. Devuelve las alertas que cerró.
 */
export async function reevaluarAlertasDeEspacio(
  espacioId: string,
  cambio: string,
  cuentaId: string | null,
  db: Db,
): Promise<{ id: string; tipo: TipoAlerta }[]> {
  const pendientes = await db.alerta.findMany({
    where: {
      espacioId,
      estado: EstadoAlerta.PENDIENTE,
      tipo: { in: TIPOS_CON_CAUSA },
    },
    include: { espacio: { select: { identificador: true } } },
    orderBy: { fechaDeteccion: 'desc' },
  });
  const cerradas: { id: string; tipo: TipoAlerta }[] = [];

  for (const tipo of TIPOS_CON_CAUSA) {
    const delTipo = pendientes.filter((a) => a.tipo === tipo);
    if (delTipo.length === 0) continue;
    const afectadas = await afectadasPorCausaActual(espacioId, tipo, db);
    // Con la causa presente sigue la más reciente; sin causa, se cierran todas.
    const vigente = afectadas.length > 0 ? delTipo[0] : null;
    const anteriores = vigente ? delTipo.slice(1) : delTipo;

    for (const alerta of anteriores) {
      await db.alerta.update({ where: { id: alerta.id }, data: { estado: EstadoAlerta.RESUELTA } });
      await db.registroAuditoria.create({
        data: {
          tipoEvento: TipoEventoAuditoria.ALERTA,
          alertaId: alerta.id,
          cuentaId,
          espaciosIds: [espacioId],
          detalle: vigente
            ? `Alerta ${tipo} unificada con la más reciente del mismo espacio tras: ${cambio}`
            : `Alerta ${tipo} resuelta automáticamente: ${cambio}`,
        },
      });
      cerradas.push({ id: alerta.id, tipo });
    }

    if (vigente) {
      const etiqueta = ETIQUETA_MOTIVO[tipo];
      const detalle = afectadas
        .map((a) => `${rotuloSeccionPorCodigo(a.codigoCurso, a.codigoSeccion)} (${a.detalle})`)
        .join('; ');
      await db.alertaAsignacionAfectada.deleteMany({ where: { alertaId: vigente.id } });
      await db.alerta.update({
        where: { id: vigente.id },
        data: {
          motivo: `${etiqueta} en ${vigente.espacio.identificador}: ${detalle}`,
          asignacionesAfectadas: {
            create: [...new Set(afectadas.map((a) => a.asignacionId))].map((asignacionId) => ({
              asignacionId,
            })),
          },
        },
      });
    }
  }

  return cerradas;
}

/**
 * Issue 4.7: marca una alerta como resuelta y deja constancia en la auditoría. Jefatura solo
 * puede resolver las de sus laboratorios (403); una alerta ya resuelta responde 409.
 */
export async function resolverAlerta(
  alertaId: string,
  auth: TokenPayload,
  prisma: Pick<PrismaClient, '$transaction'>,
): Promise<AlertaDTO> {
  return prisma.$transaction(async (tx) => {
    const alerta = await tx.alerta.findUnique({ where: { id: alertaId } });
    if (!alerta) {
      throw new HttpError(404, `La alerta con ID '${alertaId}' no existe`);
    }

    await verificarAccesoEspacio(auth, alerta.espacioId, tx);

    if (alerta.estado === EstadoAlerta.RESUELTA) {
      throw new HttpError(409, 'La alerta ya fue resuelta');
    }

    // AC-03: no se cierra una alerta cuya causa sigue presente; hay que corregirla primero.
    const persisten = await afectadasPorCausaActual(alerta.espacioId, alerta.tipo, tx);
    if (persisten.length > 0) {
      throw new HttpError(409, mensajeCausaPersiste(alerta.tipo, persisten));
    }

    const resuelta = await tx.alerta.update({
      where: { id: alerta.id },
      data: { estado: EstadoAlerta.RESUELTA },
      include: INCLUIR_ALERTA,
    });

    await tx.registroAuditoria.create({
      data: {
        tipoEvento: TipoEventoAuditoria.ALERTA,
        alertaId: alerta.id,
        cuentaId: auth.sub,
        detalle: `Alerta ${alerta.tipo} resuelta por la cuenta ${auth.sub}`,
      },
    });

    return aAlertaDTO(resuelta);
  });
}
