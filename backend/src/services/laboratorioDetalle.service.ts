import {
  CampoHistorialEspacio,
  DiaSemana,
  EstadoAsignacion,
  EstadoIncidencia,
  PrismaClient,
  RolCuenta,
  TipoEspacio,
} from '@prisma/client';
import { HttpError } from '../lib/http';
import { TokenPayload } from '../types/auth';
import {
  ClaseDelLaboratorioDTO,
  DetalleLaboratorioDTO,
  IncidenciaDelLaboratorioDTO,
} from '../types/laboratorio';
import { verificarAccesoEspacio } from './acceso.service';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { obtenerPeriodoVigente } from './periodo.service';

const ORDEN_DIAS = Object.values(DiaSemana);
const MAXIMO_HISTORIAL = 15;
const MAXIMO_INCIDENCIAS_CERRADAS = 5;

const QUIEN: Record<RolCuenta, string> = {
  COORDINACION_ACADEMICA: 'Coordinación',
  JEFATURA_LABORATORIOS: 'Jefatura',
  DOCENTE: 'Docente',
  ALUMNO: 'Alumno',
};

/**
 * J-11 — GET /admin/laboratorios/:id: todo lo de un laboratorio en una respuesta, para el detalle
 * que se abre desde su tarjeta: el horario de la semana (cuándo está libre para instalar), el
 * software, las PCs, las incidencias y el historial de cambios.
 */
export async function obtenerDetalleLaboratorio(
  id: string,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<DetalleLaboratorioDTO> {
  const lab = await prisma.espacio.findUnique({
    where: { id },
    include: { softwareInstaladoCatalogo: { include: { software: true } } },
  });
  if (!lab || lab.tipo !== TipoEspacio.LABORATORIO) {
    throw new HttpError(404, 'No encontramos ese laboratorio');
  }
  await verificarAccesoEspacio(auth, lab.id, prisma);

  const periodo = await obtenerPeriodoVigente(prisma);
  const [asignaciones, abiertas, cerradas, historial] = await Promise.all([
    periodo
      ? prisma.asignacion.findMany({
          where: {
            estado: EstadoAsignacion.VIGENTE,
            seccion: { periodo, activa: true },
            espacios: { some: { espacioId: lab.id } },
          },
          include: {
            seccion: {
              include: {
                curso: true,
                docente: true,
                horarios: true,
                _count: { select: { matriculas: true } },
              },
            },
          },
        })
      : [],
    prisma.incidencia.findMany({
      where: { espacioId: lab.id, estado: EstadoIncidencia.PENDIENTE },
      include: { docente: true },
      orderBy: { fechaReporte: 'desc' },
    }),
    prisma.incidencia.findMany({
      where: { espacioId: lab.id, estado: { not: EstadoIncidencia.PENDIENTE } },
      include: { docente: true },
      orderBy: { fechaCierre: 'desc' },
      take: MAXIMO_INCIDENCIAS_CERRADAS,
    }),
    prisma.historialEspacio.findMany({
      where: { espacioId: lab.id },
      include: { cuenta: { select: { rol: true } } },
      orderBy: { fechaCambio: 'desc' },
      take: MAXIMO_HISTORIAL,
    }),
  ]);

  const horario: ClaseDelLaboratorioDTO[] = asignaciones
    .flatMap(({ seccion }) =>
      seccion.horarios.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
        seccionId: seccion.id,
        codigoCurso: seccion.curso.codigo,
        nombreCurso: seccion.curso.nombre,
        codigoSeccion: seccion.codigoSeccion,
        docente: seccion.docente?.nombre ?? null,
        alumnos: seccion._count.matriculas,
      })),
    )
    .sort(
      (a, b) =>
        ORDEN_DIAS.indexOf(a.diaSemana) - ORDEN_DIAS.indexOf(b.diaSemana) ||
        a.horaInicio.localeCompare(b.horaInicio),
    );

  const aIncidencia = (i: (typeof abiertas)[number]): IncidenciaDelLaboratorioDTO => ({
    id: i.id,
    identificadorSeguimiento: i.identificadorSeguimiento,
    tipo: i.tipo,
    prioridad: i.prioridad,
    estado: i.estado,
    descripcion: i.descripcion,
    fechaReporte: i.fechaReporte.toISOString(),
    fechaCierre: i.fechaCierre?.toISOString() ?? null,
    comentarioCierre: i.comentarioCierre,
    docente: i.docente.nombre,
  });

  return {
    id: lab.id,
    identificador: lab.identificador,
    pabellon: lab.pabellon,
    piso: lab.piso,
    aforoNominal: lab.aforoNominal,
    pcsMalogradas: lab.pcsMalogradas,
    aforoReal: calcularCapacidadReal(lab),
    habilitado: lab.habilitado,
    asignable: lab.aforoNominal > 0,
    periodo,
    software: lab.softwareInstaladoCatalogo
      .map(({ software }) => ({
        id: software.id,
        nombre: software.nombre,
        version: software.version,
        categoria: software.categoria,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.version.localeCompare(b.version)),
    horario,
    incidencias: [...abiertas.map(aIncidencia), ...cerradas.map(aIncidencia)],
    historial: historial.map((h) => ({
      id: h.id,
      campo: h.campo === CampoHistorialEspacio.SOFTWARE ? 'SOFTWARE' : 'PCS_MALOGRADAS',
      valorAnterior: h.valorAnterior,
      valorNuevo: h.valorNuevo,
      fecha: h.fechaCambio.toISOString(),
      quien: QUIEN[h.cuenta.rol],
    })),
  };
}
