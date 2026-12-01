import api from './api';
import type { MapaOcupacionEntrada } from '../components/mapa2d/enlacePlano';
import type { Franja } from '../components/mapa2d/franja';
import type {
  CrearIncidenciaDTO,
  EstadoLaboratorioDocenteDTO,
  ExploradorEspaciosDTO,
  HorarioEspacioDTO,
  FiltrosExplorador,
  HorarioDocenteDTO,
  IncidenciaDocenteDTO,
  IncidenciaRegistradaDTO,
} from '../types/docente';

/**
 * Cliente del portal docente (Issues 7.2 a 7.5, integrados en el Issue 7.12). El docente lo
 * identifica el token de la sesión: ninguna llamada envía su código.
 */

interface Respuesta<T> {
  success: boolean;
  data: T;
}

/** Clave de caché compartida: inicio, horario, espacios e incidencias reutilizan la respuesta. */
export const CLAVE_HORARIO_DOCENTE = 'docente:horario';

/** Clave de caché de “Mis incidencias” (Issue 7.14). */
export const CLAVE_INCIDENCIAS_DOCENTE = 'docente:incidencias';

/** GET /v1/docente/horario — semana completa y asignaciones activas del periodo vigente. */
export async function obtenerHorarioDocente(): Promise<HorarioDocenteDTO> {
  const { data } = await api.get<Respuesta<HorarioDocenteDTO>>('/v1/docente/horario');
  return data.data;
}

/** GET /v1/docente/espacios/explorador — disponibilidad en una franja (por defecto, ahora). */
export async function explorarEspacios(
  filtros: FiltrosExplorador = {},
): Promise<ExploradorEspaciosDTO> {
  const params: Record<string, string> = {};
  if (filtros.tipo) params.tipo = filtros.tipo;
  if (filtros.pabellon) params.pabellon = filtros.pabellon;
  if (filtros.piso !== undefined) params.piso = String(filtros.piso);
  if (filtros.capacidadMinima !== undefined)
    params.capacidadMinima = String(filtros.capacidadMinima);
  if (filtros.soloDisponibles) params.soloDisponibles = 'true';
  // La franja solo se envía completa: el backend rechaza una franja a medias.
  if (filtros.dia && filtros.horaInicio && filtros.horaFin) {
    params.dia = filtros.dia;
    params.horaInicio = filtros.horaInicio;
    params.horaFin = filtros.horaFin;
  }
  const { data } = await api.get<Respuesta<ExploradorEspaciosDTO>>(
    '/v1/docente/espacios/explorador',
    { params },
  );
  return data.data;
}

/** GET /v1/docente/espacios/:espacioId/horario (DO-07): sus horas ocupadas cada semana. */
export async function obtenerHorarioEspacio(espacioId: string): Promise<HorarioEspacioDTO> {
  const { data } = await api.get<Respuesta<HorarioEspacioDTO>>(
    `/v1/docente/espacios/${encodeURIComponent(espacioId)}/horario`,
  );
  return data.data;
}

/** GET /v1/docente/laboratorio-estado/:espacioId — solo laboratorios con una clase suya. */
export async function obtenerEstadoLaboratorio(
  espacioId: string,
): Promise<EstadoLaboratorioDocenteDTO> {
  const { data } = await api.get<Respuesta<EstadoLaboratorioDocenteDTO>>(
    `/v1/docente/laboratorio-estado/${encodeURIComponent(espacioId)}`,
  );
  return data.data;
}

/** POST /v1/docente/incidencias — devuelve el identificador de seguimiento (INC-XXXXXXXX). */
export async function reportarIncidencia(
  incidencia: CrearIncidenciaDTO,
): Promise<IncidenciaRegistradaDTO> {
  const { data } = await api.post<Respuesta<IncidenciaRegistradaDTO>>(
    '/v1/docente/incidencias',
    incidencia,
  );
  return data.data;
}

/** GET /v1/docente/incidencias — solo las del docente autenticado, de la más reciente a la más antigua. */
export async function obtenerMisIncidencias(): Promise<IncidenciaDocenteDTO[]> {
  const { data } = await api.get<Respuesta<IncidenciaDocenteDTO[]>>('/v1/docente/incidencias');
  return data.data;
}

/**
 * POST /v1/docente/incidencias/:id/imagen (Issue 7.19): adjunta la foto de la incidencia. El
 * cuerpo es el archivo tal cual, con su tipo (JPEG, PNG o WebP, hasta 2 MB).
 */
/** AC-12 — GET /v1/docente/incidencias/:id/imagen: la foto de una incidencia propia. */
export async function obtenerImagenIncidenciaDocente(id: string): Promise<Blob> {
  const { data } = await api.get<Blob>(`/v1/docente/incidencias/${encodeURIComponent(id)}/imagen`, {
    responseType: 'blob',
  });
  return data;
}

export async function subirImagenIncidencia(id: string, archivo: File): Promise<void> {
  await api.post(`/v1/docente/incidencias/${encodeURIComponent(id)}/imagen`, archivo, {
    headers: { 'Content-Type': archivo.type },
    timeout: 60000,
  });
}

/**
 * GET /v1/docente/mapa-ocupacion — el mismo mapa de ocupación de solo lectura del alumno: libre u
 * ocupado, por pabellón y piso, en una franja (sin franja, el momento actual en hora de Lima).
 */
export async function obtenerMapaOcupacionDocente(
  pabellon: string,
  piso: number,
  franja: Franja | null,
): Promise<MapaOcupacionEntrada> {
  const { data } = await api.get<Respuesta<MapaOcupacionEntrada>>('/v1/docente/mapa-ocupacion', {
    params: { pabellon, piso, ...(franja ?? {}) },
  });
  return data.data;
}

/** Ficha de un espacio: aforo, equipos y, en un laboratorio, el software instalado. */
export interface FichaEspacioDocenteDTO {
  id: string;
  identificador: string;
  tipo: 'AULA_TEORICA' | 'LABORATORIO';
  pabellon: string;
  piso: number;
  aforoNominal: number;
  capacidadReal: number;
  pcsMalogradas: number | null;
  descripcionUso: string | null;
  software: { nombre: string; version: string; categoria: string }[];
}

/** GET /v1/docente/espacios/:espacioId/ficha */
export async function obtenerFichaEspacio(espacioId: string): Promise<FichaEspacioDocenteDTO> {
  const { data } = await api.get<Respuesta<FichaEspacioDocenteDTO>>(
    `/v1/docente/espacios/${encodeURIComponent(espacioId)}/ficha`,
  );
  return data.data;
}
