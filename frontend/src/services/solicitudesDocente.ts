import api from './api';

/** DO-06: los cuatro tipos de pedido del docente, en un mismo formato. */
export type TipoSolicitudDocente = 'SOFTWARE' | 'TIPO_AULA' | 'ACCESIBILIDAD' | 'CLASE_DIA';

export interface SolicitudDocenteDTO {
  tipo: TipoSolicitudDocente;
  id: string;
  /** PENDIENTE, APROBADA, RECHAZADA; en las clases de un día también RETIRADA o ANULADA. */
  estado: string;
  creadaEn: string;
  resumen: string;
  motivo: string | null;
  respuesta: string | null;
  fechaRespuesta: string | null;
}

interface Respuesta<T> {
  success: boolean;
  data: T;
}

export const CLAVE_SOLICITUDES_DOCENTE = 'docente:solicitudes';

/** GET /v1/docente/solicitudes (DO-06). */
export async function obtenerSolicitudesDocente(): Promise<SolicitudDocenteDTO[]> {
  const { data } = await api.get<Respuesta<SolicitudDocenteDTO[]>>('/v1/docente/solicitudes');
  return data.data;
}

/** La caché del estado de “Aulas en el piso 1” del docente (el formulario y la línea del Inicio). */
export const CLAVE_ACCESIBILIDAD_DOCENTE = 'docente:accesibilidad';
