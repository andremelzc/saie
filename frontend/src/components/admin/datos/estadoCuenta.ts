import type { EstadoCuenta } from '../../../types/datosAcademicos';
import type { TonoBadge } from '../../ui/BadgeEstado';

/** E-01: cómo se nombra el estado de la cuenta de una persona, en la lista y en el detalle. */
export const ETIQUETA_ESTADO_CUENTA: Record<EstadoCuenta, string> = {
  ACTIVA: 'Activa',
  DEBE_CAMBIAR_CLAVE: 'Debe cambiar la clave inicial',
  DESACTIVADA: 'Acceso desactivado',
  SIN_CUENTA: 'Sin cuenta',
};

export const TONO_ESTADO_CUENTA: Record<EstadoCuenta, TonoBadge> = {
  ACTIVA: 'exito',
  DEBE_CAMBIAR_CLAVE: 'advertencia',
  DESACTIVADA: 'peligro',
  SIN_CUENTA: 'neutro',
};

export const ORDEN_ESTADOS_CUENTA: EstadoCuenta[] = [
  'ACTIVA',
  'DEBE_CAMBIAR_CLAVE',
  'DESACTIVADA',
  'SIN_CUENTA',
];
