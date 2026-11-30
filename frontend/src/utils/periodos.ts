import type { TonoBadge } from '../components/ui/BadgeEstado';
import type { EstadoPeriodo } from '../types/admin';

/** Issue 4.64: cómo se nombra y colorea cada estado de un periodo. */
export const ESTADO_PERIODO: Record<EstadoPeriodo, { etiqueta: string; tono: TonoBadge }> = {
  EN_PREPARACION: { etiqueta: 'En preparación', tono: 'info' },
  VIGENTE: { etiqueta: 'Vigente', tono: 'exito' },
  CONCLUIDO: { etiqueta: 'Concluido', tono: 'neutro' },
  CERRADO: { etiqueta: 'Cerrado', tono: 'neutro' },
};

/** A-07: el vigente arriba, luego los que se preparan y al final los anteriores. */
export const ORDEN_ESTADO_PERIODO: Record<EstadoPeriodo, number> = {
  VIGENTE: 0,
  EN_PREPARACION: 1,
  CONCLUIDO: 2,
  CERRADO: 3,
};
