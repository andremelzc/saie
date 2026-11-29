import api from './api';
import type { ResumenPendientesDTO } from '../types/admin';

interface Respuesta<T> {
  success: boolean;
  data: T;
}

/**
 * J-06 / J-23 — GET /v1/admin/pendientes/resumen: las cifras del menú y del Inicio de Jefatura.
 * Va en su propio módulo porque lo usa el marco del panel (`LayoutAdmin`) en todas las pantallas.
 */
export async function obtenerResumenPendientes(): Promise<ResumenPendientesDTO> {
  const { data } = await api.get<Respuesta<ResumenPendientesDTO>>('/v1/admin/pendientes/resumen');
  return data.data;
}

/** Clave de caché del resumen: se invalida tras cerrar o atender algo pendiente. */
export const CLAVE_RESUMEN_PENDIENTES = 'pendientes:resumen';

