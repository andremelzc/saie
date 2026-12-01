import { Prisma, PrismaClient, TipoEventoAuditoria } from '@prisma/client';
import { ResultadoVerificacion } from '../rules/verificadorCorrida';
import { OrigenCorrida, ResumenAsignacionDTO } from '../types/asignacionDemanda';

/**
 * A-01 / F-10: la última corrida del periodo, para que el Inicio de Coordinación la muestre al
 * recargar, también la automática de cada noche. Sale del asiento de VERIFICACION de la corrida,
 * donde se guarda su resumen (`cambios`) al terminar.
 */
export interface UltimaCorridaDTO {
  corridaId: string;
  periodo: string;
  fecha: Date;
  /** DEMANDA: la pidió Coordinación; TIEMPO: la tarea programada. */
  origen: OrigenCorrida;
  /** `null` en corridas anteriores a A-01, que no guardaron su resumen. */
  totalSecciones: number | null;
  asignadas: number | null;
  mantenidas: number | null;
  escaladas: number | null;
  verificacion: ResultadoVerificacion | null;
  /** Solo en corridas anteriores a A-01: el veredicto se lee del texto del asiento. */
  conforme: boolean;
}

/** Lo que se guarda en `cambios` del asiento de VERIFICACION de una corrida por lotes. */
interface ResumenGuardado {
  periodo: string;
  origen: OrigenCorrida;
  totalSecciones: number;
  asignadas: number;
  mantenidas: number;
  escaladas: number;
  verificacion: ResultadoVerificacion | null;
}

/** Al terminar una corrida por lotes, deja su resumen junto a su verificación. */
export async function guardarResumenCorrida(
  resumen: ResumenAsignacionDTO,
  origen: OrigenCorrida,
  prisma: Pick<PrismaClient, 'registroAuditoria'>,
): Promise<void> {
  if (!resumen.corridaId || !resumen.periodo) return;
  const guardado: ResumenGuardado = {
    periodo: resumen.periodo,
    origen,
    totalSecciones: resumen.totalSecciones,
    asignadas: resumen.asignadas,
    mantenidas: resumen.mantenidas,
    escaladas: resumen.escaladas,
    verificacion: resumen.verificacion,
  };
  await prisma.registroAuditoria.updateMany({
    where: { tipoEvento: TipoEventoAuditoria.VERIFICACION, corridaId: resumen.corridaId },
    data: {
      origen,
      cambios: JSON.parse(JSON.stringify(guardado)) as Prisma.InputJsonValue,
    },
  });
}

/** `GET /api/v1/admin/asignaciones/ultima?periodo=`: `null` si el periodo nunca se asignó. */
export async function obtenerUltimaCorrida(
  periodo: string,
  prisma: Pick<PrismaClient, 'registroAuditoria' | 'asignacion'>,
): Promise<UltimaCorridaDTO | null> {
  const conResumen = await prisma.registroAuditoria.findFirst({
    where: {
      tipoEvento: TipoEventoAuditoria.VERIFICACION,
      corridaId: { not: null },
      cambios: { path: ['periodo'], equals: periodo },
    },
    orderBy: { fechaHora: 'desc' },
  });

  // Corridas anteriores a A-01: sin resumen guardado; se ubican por las asignaciones que crearon.
  const anteriores = await prisma.registroAuditoria.findMany({
    where: {
      tipoEvento: TipoEventoAuditoria.VERIFICACION,
      corridaId: { not: null },
      cambios: { equals: Prisma.AnyNull },
      ...(conResumen && { fechaHora: { gt: conResumen.fechaHora } }),
    },
    orderBy: { fechaHora: 'desc' },
    take: 20,
  });
  for (const asiento of anteriores) {
    const delPeriodo = await prisma.asignacion.findFirst({
      where: { corridaId: asiento.corridaId, seccion: { periodo } },
      select: { id: true },
    });
    if (!delPeriodo) continue;
    const asignacion = await prisma.registroAuditoria.findFirst({
      where: { corridaId: asiento.corridaId, origen: { in: ['DEMANDA', 'TIEMPO'] } },
      select: { origen: true },
    });
    return {
      corridaId: asiento.corridaId!,
      periodo,
      fecha: asiento.fechaHora,
      origen: asignacion?.origen === 'TIEMPO' ? 'TIEMPO' : 'DEMANDA',
      totalSecciones: null,
      asignadas: null,
      mantenidas: null,
      escaladas: null,
      verificacion: null,
      conforme: asiento.detalle.startsWith('Verificación conforme'),
    };
  }

  if (!conResumen) return null;
  const r = conResumen.cambios as unknown as ResumenGuardado;
  return {
    corridaId: conResumen.corridaId!,
    periodo,
    fecha: conResumen.fechaHora,
    origen: r.origen,
    totalSecciones: r.totalSecciones,
    asignadas: r.asignadas,
    mantenidas: r.mantenidas,
    escaladas: r.escaladas,
    verificacion: r.verificacion,
    conforme: r.verificacion?.conforme ?? true,
  };
}
