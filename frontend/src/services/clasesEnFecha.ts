import api from './api';
import type {
  ClaseEnFechaDTO,
  ClasesDeEspacioDTO,
  ClasesEnFechaAdminDTO,
  FranjaPedida,
  OpcionesClaseEnFechaDTO,
  SeccionParaClaseDTO,
} from '../types/clasesEnFecha';
import type { EspacioAsignadoDTO, TipoEspacio } from '../types/consulta';

interface Respuesta<T> {
  success: boolean;
  data: T;
}

/** El docente actúa sobre sus secciones; `admin`: Coordinación sobre cualquier espacio, Jefatura sobre los suyos. */
export type AmbitoClases = 'docente' | 'admin';

const base = (ambito: AmbitoClases) => `/v1/${ambito}/clases-en-fecha`;

export async function obtenerSeccionesParaClase(
  ambito: AmbitoClases,
): Promise<SeccionParaClaseDTO[]> {
  const { data } = await api.get<Respuesta<SeccionParaClaseDTO[]>>(`${base(ambito)}/secciones`);
  return data.data;
}

export async function buscarOpcionesDeClase(
  ambito: AmbitoClases,
  entrada: FranjaPedida & { tipo: TipoEspacio },
): Promise<OpcionesClaseEnFechaDTO> {
  const { data } = await api.post<Respuesta<OpcionesClaseEnFechaDTO>>(
    `${base(ambito)}/opciones`,
    entrada,
  );
  return data.data;
}

export async function crearClaseEnFecha(
  ambito: AmbitoClases,
  entrada: FranjaPedida & { espacioIds: string[]; motivo: string },
): Promise<ClaseEnFechaDTO> {
  const { data } = await api.post<Respuesta<ClaseEnFechaDTO>>(base(ambito), entrada);
  return data.data;
}

export async function obtenerMisClasesEnFecha(): Promise<ClaseEnFechaDTO[]> {
  const { data } = await api.get<Respuesta<ClaseEnFechaDTO[]>>(base('docente'));
  return data.data;
}

export async function retirarClaseEnFecha(id: string): Promise<ClaseEnFechaDTO> {
  const { data } = await api.post<Respuesta<ClaseEnFechaDTO>>(
    `${base('docente')}/${encodeURIComponent(id)}/retirar`,
  );
  return data.data;
}

export async function obtenerClasesParaCoordinacion(): Promise<ClasesEnFechaAdminDTO> {
  const { data } = await api.get<Respuesta<ClasesEnFechaAdminDTO>>(base('admin'));
  return data.data;
}

export async function resolverClaseEnFecha(
  id: string,
  decision: { decision: 'APROBAR' } | { decision: 'RECHAZAR'; motivo: string },
): Promise<ClaseEnFechaDTO> {
  const { data } = await api.patch<Respuesta<ClaseEnFechaDTO>>(
    `${base('admin')}/${encodeURIComponent(id)}/resolver`,
    decision,
  );
  return data.data;
}

export async function anularClaseEnFecha(id: string, motivo: string): Promise<ClaseEnFechaDTO> {
  const { data } = await api.patch<Respuesta<ClaseEnFechaDTO>>(
    `${base('admin')}/${encodeURIComponent(id)}/anular`,
    { motivo },
  );
  return data.data;
}

export async function obtenerClasesDeEspacio(
  espacioId: string,
  fecha: string,
): Promise<ClasesDeEspacioDTO> {
  const { data } = await api.get<Respuesta<ClasesDeEspacioDTO>>(
    `/v1/admin/espacios/${encodeURIComponent(espacioId)}/clases`,
    { params: { fecha } },
  );
  return data.data;
}

/** Todos los espacios, para «Mover clases de este día». */
export async function obtenerEspaciosParaMover(): Promise<EspacioAsignadoDTO[]> {
  const { data } = await api.get<Respuesta<EspacioAsignadoDTO[]>>(`${base('admin')}/espacios`);
  return data.data;
}
