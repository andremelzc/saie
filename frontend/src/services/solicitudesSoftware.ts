import api from './api';
import type {
  EstadoSolicitud,
  ListadoSolicitudesDTO,
  NuevaSolicitudSoftware,
  ResultadoAprobacionDTO,
  SoftwareDelCatalogoDTO,
  SolicitudSoftwareDTO,
} from '../types/solicitudesSoftware';

/** Cliente de las solicitudes de software (Issue 4.29): lado del docente y de Coordinación. */

interface Respuesta<T> {
  success: boolean;
  data: T;
}

/** GET /v1/docente/solicitudes-software — solo las propias, con estado y motivo de rechazo. */
export async function obtenerMisSolicitudes(): Promise<SolicitudSoftwareDTO[]> {
  const { data } = await api.get<Respuesta<SolicitudSoftwareDTO[]>>(
    '/v1/docente/solicitudes-software',
  );
  return data.data;
}

/** DO-09 — GET /v1/docente/software?q=: el catálogo, antes de pedir un programa. */
export async function buscarEnCatalogo(q: string): Promise<SoftwareDelCatalogoDTO[]> {
  const { data } = await api.get<Respuesta<SoftwareDelCatalogoDTO[]>>('/v1/docente/software', {
    params: { q },
  });
  return data.data;
}

/** POST /v1/docente/solicitudes-software — 409 si el software ya está en el catálogo. */
export async function crearSolicitud(
  solicitud: NuevaSolicitudSoftware,
): Promise<SolicitudSoftwareDTO> {
  const { data } = await api.post<Respuesta<SolicitudSoftwareDTO>>(
    '/v1/docente/solicitudes-software',
    solicitud,
  );
  return data.data;
}

/** GET /v1/admin/solicitudes-software[?estado=] — Coordinación. */
export async function obtenerSolicitudes(estado?: EstadoSolicitud): Promise<ListadoSolicitudesDTO> {
  const { data } = await api.get<Respuesta<ListadoSolicitudesDTO>>(
    '/v1/admin/solicitudes-software',
    { params: { ...(estado ? { estado } : {}), limit: 100 } },
  );
  return data.data;
}

/** PATCH /v1/admin/solicitudes-software/:id/aprobar — crea el software; no lo instala en ningún laboratorio. */
export async function aprobarSolicitud(
  id: string,
  opciones: {
    agregarASeccion: boolean;
    comparacionVersion?: ComparacionVersionSolicitud;
    /** DO-09: usar una entrada del catálogo en vez de crear otra. */
    softwareExistenteId?: string;
  },
): Promise<ResultadoAprobacionDTO> {
  const { data } = await api.patch<Respuesta<ResultadoAprobacionDTO>>(
    `/v1/admin/solicitudes-software/${encodeURIComponent(id)}/aprobar`,
    opciones,
  );
  return data.data;
}

/** PATCH /v1/admin/solicitudes-software/:id/rechazar — el motivo es obligatorio. */
export async function rechazarSolicitud(
  id: string,
  motivoRechazo: string,
): Promise<SolicitudSoftwareDTO> {
  const { data } = await api.patch<Respuesta<SolicitudSoftwareDTO>>(
    `/v1/admin/solicitudes-software/${encodeURIComponent(id)}/rechazar`,
    { motivoRechazo },
  );
  return data.data;
}

/** Regla de versión con que se agrega el software a la sección (F-08). */
export type ComparacionVersionSolicitud = 'CUALQUIERA' | 'EXACTA' | 'MINIMA';

/** GET /v1/admin/solicitudes-software/:id/efecto (F-08): qué pasa si se aprueba para la sección. */
export interface EfectoAprobacionDTO {
  software: string;
  laboratoriosConSoftware: string[];
  aulaActual: { espacios: string[]; loTiene: boolean } | null;
  aviso: string;
}

export async function obtenerEfectoAprobacion(
  id: string,
  comparacion: ComparacionVersionSolicitud,
): Promise<EfectoAprobacionDTO> {
  const { data } = await api.get<Respuesta<EfectoAprobacionDTO>>(
    `/v1/admin/solicitudes-software/${encodeURIComponent(id)}/efecto`,
    { params: { comparacion } },
  );
  return data.data;
}

/** J-19: software aprobado para una sección que ningún laboratorio tiene todavía. */
export interface SoftwarePorInstalarDTO {
  solicitudId: string;
  software: string;
  fechaAprobacion: string | null;
  docente: string;
  seccion: { id: string; codigoCurso: string; nombreCurso: string; codigoSeccion: string };
}

/** GET /v1/admin/software-por-instalar (J-19). */
export async function obtenerSoftwarePorInstalar(): Promise<SoftwarePorInstalarDTO[]> {
  const { data } = await api.get<Respuesta<SoftwarePorInstalarDTO[]>>(
    '/v1/admin/software-por-instalar',
  );
  return data.data;
}
