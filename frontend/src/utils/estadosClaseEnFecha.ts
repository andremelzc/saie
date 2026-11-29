import type { EstadoClaseEnFecha } from '../types/clasesEnFecha';
import { ESTADO_SOLICITUD } from './solicitudes';

/** DO-12: etiqueta y color de cada estado; los tres primeros, como en las demás solicitudes. */
export const ESTADO_CLASE_FECHA: Record<
  EstadoClaseEnFecha,
  (typeof ESTADO_SOLICITUD)[keyof typeof ESTADO_SOLICITUD]
> = {
  PENDIENTE: ESTADO_SOLICITUD.PENDIENTE,
  APROBADA: ESTADO_SOLICITUD.APROBADA,
  RECHAZADA: ESTADO_SOLICITUD.RECHAZADA,
  RETIRADA: { ...ESTADO_SOLICITUD.RECHAZADA, etiqueta: 'Retirada' },
  ANULADA: { ...ESTADO_SOLICITUD.RECHAZADA, etiqueta: 'Anulada' },
};
