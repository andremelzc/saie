import { EstadoAsignacion, EstadoPedidoInstalacion, PrismaClient } from '@prisma/client';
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
          // B-01: el último pedido de instalación a Jefatura.
          pedidosInstalacion: {
            where: {
              estado: { in: [EstadoPedidoInstalacion.PENDIENTE, EstadoPedidoInstalacion.ATENDIDO] },
            },
            orderBy: { creadoEn: 'desc' },
            include: { espacio: { select: { identificador: true, pabellon: true, piso: true } } },
          },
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

  // J-05: una sección puede escalar en varias corridas seguidas; espera desde la primera de ellas,
  // es decir, desde la primera asignación sin aula posterior a la última que sí tuvo una.
  const ids = asignaciones.map((a) => a.seccion.id);
  const historial = ids.length
    ? await prisma.asignacion.findMany({
        where: { seccionId: { in: ids } },
        select: { seccionId: true, fechaAsignacion: true, _count: { select: { espacios: true } } },
        orderBy: { fechaAsignacion: 'desc' },
      })
    : [];
  const esperaDesde = new Map<string, Date>();
  const cerradas = new Set<string>();
  for (const h of historial) {
    if (cerradas.has(h.seccionId)) continue;
    if (h._count.espacios > 0) cerradas.add(h.seccionId);
    else esperaDesde.set(h.seccionId, h.fechaAsignacion);
  }

  // B-01: un pedido ya atendido solo cuenta si se atendió después de que la sección quedó en
  // revisión; si no, es de una vez anterior (y el laboratorio pudo perder el programa después).
  const pedidosVigentes = (a: (typeof asignaciones)[number]) =>
    a.seccion.pedidosInstalacion.filter(
      (p) =>
        p.estado !== EstadoPedidoInstalacion.ATENDIDO ||
        (p.fechaAtencion ?? p.creadoEn) >= a.fechaAsignacion,
    );
  const aPedido = (p: (typeof asignaciones)[number]['seccion']['pedidosInstalacion'][number]) => ({
    id: p.id,
    estado: p.estado,
    creadoEn: p.creadoEn,
    fechaLimite: p.fechaLimite?.toISOString().slice(0, 10) ?? null,
    espacio: p.espacio,
  });

  const secciones = asignaciones.map((a) => ({
    asignacionId: a.id,
    fechaEscalamiento: a.fechaAsignacion,
    esperaDesde: esperaDesde.get(a.seccion.id) ?? a.fechaAsignacion,
    motivoEscalamiento: a.motivoEscalamiento,
    motivoTipo: a.motivoEscalamiento?.match(/^\[([A-Z0-9_]+)\]/)?.[1] ?? null,
    ...(a.seccion.asignaciones?.[0] && {
      asignacionAnterior: a.seccion.asignaciones[0].espacios.map(({ espacio }) => ({
        identificador: espacio.identificador,
        pabellon: espacio.pabellon,
        piso: espacio.piso,
      })),
    }),
    pedidoInstalacion: ((p) => (p ? aPedido(p) : null))(pedidosVigentes(a)[0]),
    pedidosInstalacion: pedidosVigentes(a).map(aPedido),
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

  // J-05: la que lleva más tiempo esperando va primero.
  secciones.sort((x, y) => x.esperaDesde.getTime() - y.esperaDesde.getTime());
  return { periodo, total: secciones.length, sinAsignar, secciones };
}
