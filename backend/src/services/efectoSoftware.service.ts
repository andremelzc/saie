import {
  ComparacionVersion,
  EstadoAsignacion,
  EstadoSolicitud,
  PrismaClient,
  TipoEspacio,
} from '@prisma/client';
import { HttpError } from '../lib/http';
import { formatearSoftware, normalizarNombreSoftware } from '../lib/software';
import { cumpleRequerimiento } from '../rules/validarSoftware';
import { SoftwareRequeridoInput } from '../types/software';
import { obtenerPeriodoVigente } from './periodo.service';
import { mapearSoftwareInstalado } from './software.service';

/** F-08 — GET /admin/solicitudes-software/:id/efecto: qué pasa si se aprueba para la sección. */
export interface EfectoAprobacionDTO {
  /** «GNU Octave 9» o «GNU Octave (cualquier versión)», según la regla elegida. */
  software: string;
  /** Laboratorios habilitados que ya lo tienen, con su pabellón. */
  laboratoriosConSoftware: string[];
  /** Dónde está hoy la sección y si esos espacios lo tienen; `null` si no tiene aula. */
  aulaActual: { espacios: string[]; loTiene: boolean } | null;
  /** El efecto en una frase, para el diálogo de aprobación. */
  aviso: string;
}

/** J-19: software aprobado para una sección que ningún laboratorio tiene todavía. */
export interface SoftwarePorInstalarDTO {
  solicitudId: string;
  software: string;
  fechaAprobacion: Date | null;
  docente: string;
  seccion: { id: string; codigoCurso: string; nombreCurso: string; codigoSeccion: string };
}

const nombrar = (e: { identificador: string; pabellon: string }) =>
  `${e.identificador} · ${e.pabellon}`;

/**
 * F-08: el efecto de aprobar una solicitud para su sección, antes de confirmarla. Dice qué
 * laboratorios ya tienen el software con la regla de versión elegida y si el aula actual de la
 * sección lo tiene; si ninguno lo tiene, la sección quedará en revisión hasta que Jefatura lo instale.
 */
export async function efectoDeAprobar(
  solicitudId: string,
  comparacion: ComparacionVersion,
  prisma: PrismaClient,
): Promise<EfectoAprobacionDTO> {
  const solicitud = await prisma.solicitudSoftware.findUnique({ where: { id: solicitudId } });
  if (!solicitud) throw new HttpError(404, `La solicitud con ID '${solicitudId}' no existe`);

  const requisito: SoftwareRequeridoInput = {
    nombre: solicitud.nombre,
    nombreNormalizado: normalizarNombreSoftware(solicitud.nombre),
    version: solicitud.version,
    comparacionVersion: solicitud.version === '' ? ComparacionVersion.CUALQUIERA : comparacion,
  };
  const texto =
    requisito.comparacionVersion === ComparacionVersion.CUALQUIERA
      ? `${solicitud.nombre} (cualquier versión)`
      : requisito.comparacionVersion === ComparacionVersion.MINIMA
        ? `${formatearSoftware(solicitud)} o superior`
        : formatearSoftware(solicitud);

  const laboratorios = await prisma.espacio.findMany({
    where: { tipo: TipoEspacio.LABORATORIO, habilitado: true, aforoNominal: { gt: 0 } },
    include: { softwareInstaladoCatalogo: { include: { software: true } } },
    orderBy: [{ pabellon: 'asc' }, { identificador: 'asc' }],
  });
  const loTiene = (lab: (typeof laboratorios)[number]) =>
    mapearSoftwareInstalado(lab.softwareInstaladoCatalogo).some((i) =>
      cumpleRequerimiento(i, requisito),
    );
  const conSoftware = laboratorios.filter(loTiene);

  let aulaActual: EfectoAprobacionDTO['aulaActual'] = null;
  if (solicitud.seccionId) {
    const vigente = await prisma.asignacion.findFirst({
      where: { seccionId: solicitud.seccionId, estado: EstadoAsignacion.VIGENTE },
      include: {
        espacios: {
          include: {
            espacio: { include: { softwareInstaladoCatalogo: { include: { software: true } } } },
          },
        },
      },
    });
    if (vigente && vigente.espacios.length > 0) {
      aulaActual = {
        espacios: vigente.espacios.map((e) => nombrar(e.espacio)),
        loTiene: vigente.espacios.every((e) =>
          mapearSoftwareInstalado(e.espacio.softwareInstaladoCatalogo).some((i) =>
            cumpleRequerimiento(i, requisito),
          ),
        ),
      };
    }
  }

  // El motor solo exige software a los laboratorios: en un aula teórica no cambia dónde se dicta.
  const seccion = solicitud.seccionId
    ? await prisma.seccion.findUnique({
        where: { id: solicitud.seccionId },
        select: { tipoEspacioRequerido: true },
      })
    : null;

  let aviso: string;
  if (seccion?.tipoEspacioRequerido === TipoEspacio.AULA_TEORICA) {
    aviso = `La sección se dicta en aula teórica: ${texto} queda en sus requerimientos, pero no cambia el aula que se le asigna.`;
  } else if (conSoftware.length === 0) {
    aviso = `Ningún laboratorio tiene ${texto}. La sección quedará en revisión en la próxima asignación hasta que Jefatura lo instale; Jefatura lo verá en su Inicio, en «Por instalar».`;
  } else if (aulaActual && !aulaActual.loTiene) {
    aviso = `Su aula actual (${aulaActual.espacios.join(', ')}) no tiene ${texto}: en la próxima asignación la sección pasará a un laboratorio que sí lo tenga (${conSoftware.map(nombrar).join(', ')}), si está libre a su hora.`;
  } else {
    aviso = `${texto} ya está en ${conSoftware.map(nombrar).join(', ')}.`;
  }

  return {
    software: texto,
    laboratoriosConSoftware: conSoftware.map(nombrar),
    aulaActual,
    aviso,
  };
}

/**
 * J-19 — GET /admin/software-por-instalar: lo que Coordinación aprobó para una sección del periodo
 * vigente y ningún laboratorio habilitado tiene. No hay tabla de tareas: la lista se calcula, así
 * que un pedido sale solo en cuanto un laboratorio tiene el programa.
 */
export async function listarSoftwarePorInstalar(
  prisma: PrismaClient,
): Promise<SoftwarePorInstalarDTO[]> {
  const periodo = await obtenerPeriodoVigente(prisma);
  if (!periodo) return [];
  const aprobadas = await prisma.solicitudSoftware.findMany({
    where: {
      estado: EstadoSolicitud.APROBADA,
      softwareId: { not: null },
      seccion: { periodo, activa: true, tipoEspacioRequerido: TipoEspacio.LABORATORIO },
    },
    include: {
      docente: true,
      seccion: { include: { curso: true, softwareRequerido: { include: { software: true } } } },
    },
    orderBy: { fechaResolucion: 'asc' },
  });
  if (aprobadas.length === 0) return [];

  const instalados = (
    await prisma.espacio.findMany({
      where: { tipo: TipoEspacio.LABORATORIO, habilitado: true, aforoNominal: { gt: 0 } },
      include: { softwareInstaladoCatalogo: { include: { software: true } } },
    })
  ).map((lab) => mapearSoftwareInstalado(lab.softwareInstaladoCatalogo));

  const resultado: SoftwarePorInstalarDTO[] = [];
  for (const s of aprobadas) {
    // Solo cuenta si quedó como requisito de la sección («Agregar a la sección»).
    const requisito = s.seccion?.softwareRequerido.find((r) => r.softwareId === s.softwareId);
    if (!s.seccion || !requisito) continue;
    const req: SoftwareRequeridoInput = {
      nombre: requisito.software.nombre,
      nombreNormalizado: requisito.software.nombreNormalizado,
      version: requisito.software.version,
      comparacionVersion: requisito.comparacionVersion,
    };
    if (instalados.some((lab) => lab.some((i) => cumpleRequerimiento(i, req)))) continue;
    resultado.push({
      solicitudId: s.id,
      software: formatearSoftware(requisito.software),
      fechaAprobacion: s.fechaResolucion,
      docente: s.docente.nombre,
      seccion: {
        id: s.seccion.id,
        codigoCurso: s.seccion.curso.codigo,
        nombreCurso: s.seccion.curso.nombre,
        codigoSeccion: s.seccion.codigoSeccion,
      },
    });
  }
  return resultado;
}
