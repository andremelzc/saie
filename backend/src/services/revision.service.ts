import { EstadoAsignacion, PrismaClient } from '@prisma/client';
import { SeccionesEscaladasDTO } from '../types/revision';
import { obtenerPeriodoVigente } from './periodo.service';

/**
 * Issue 4.22: secciones cuya asignación vigente más reciente quedó ESCALADA (el motor no
 * encontró espacio) y requieren revisión manual. Por defecto solo el periodo vigente; las
 * escaladas más antiguas primero, para atender primero lo que lleva más tiempo esperando.
 *
 * Una sección que luego se reasignó tiene una asignación nueva y la ESCALADA anterior pasa a
 * HISTORICA, por lo que deja de aparecer aquí.
 */
export async function listarSeccionesEscaladas(
  periodoSolicitado: string | undefined,
  prisma: Pick<PrismaClient, 'asignacion' | 'seccion' | 'periodo'>,
  paginacion?: { pagina?: number; limite?: number },
): Promise<SeccionesEscaladasDTO> {
  const periodo = periodoSolicitado ?? (await obtenerPeriodoVigente(prisma));
  if (!periodo) {
    return { periodo: null, total: 0, secciones: [] };
  }
  // UI-01: «ninguna en revisión» no es lo mismo que «todas con aula».
  const sinAsignar = await prisma.seccion.count({
    where: {
      periodo,
      activa: true,
      asignaciones: {
        none: { estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] } },
      },
    },
  });

  const pagina = paginacion?.pagina ?? 1;
  const limite = paginacion?.limite ?? 50;

  const asignaciones = await prisma.asignacion.findMany({
    where: { estado: EstadoAsignacion.ESCALADA, seccion: { periodo } },
    include: {
      seccion: {
        include: {
          curso: true,
          docente: true,
          horarios: true,
          _count: { select: { matriculas: true } },
          softwareRequerido: { include: { software: true } },
          // La última asignación que sí tuvo aula (C-14).
          asignaciones: {
            where: { estado: EstadoAsignacion.HISTORICA, espacios: { some: {} } },
            orderBy: { fechaAsignacion: 'desc' },
            take: 1,
            include: { espacios: { include: { espacio: true } } },
          },
        },
      },
    },
    orderBy: { fechaAsignacion: 'asc' },
    skip: (pagina - 1) * limite,
    take: limite,
  });

  const secciones = asignaciones.map((a) => ({
    asignacionId: a.id,
    fechaEscalamiento: a.fechaAsignacion,
    motivoEscalamiento: a.motivoEscalamiento,
    ...(a.seccion.asignaciones?.[0] && {
      asignacionAnterior: a.seccion.asignaciones[0].espacios.map(({ espacio }) => ({
        identificador: espacio.identificador,
        pabellon: espacio.pabellon,
        piso: espacio.piso,
      })),
    }),
    seccion: {
      id: a.seccion.id,
      codigoCurso: a.seccion.curso.codigo,
      nombreCurso: a.seccion.curso.nombre,
      codigoSeccion: a.seccion.codigoSeccion,
      periodo: a.seccion.periodo,
      docenteNombre: a.seccion.docente?.nombre ?? null,
      tipoEspacioRequerido: a.seccion.tipoEspacioRequerido,
      softwareRequerido: a.seccion.softwareRequerido.map((fila) => ({
        id: fila.softwareId,
        nombre: fila.software.nombre,
        version: fila.software.version,
        comparacionVersion: fila.comparacionVersion,
      })),
      alumnosMatriculados: a.seccion._count.matriculas,
      horarios: a.seccion.horarios.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      })),
    },
  }));

  return { periodo, total: secciones.length, sinAsignar, secciones };
}
