import api from './api';
import { INTERVALO_AVANCE_MS } from './admin';
import type {
  DetalleLoteImportacionDTO,
  EnvioImportacion,
  EstadoPeriodoDTO,
  HistorialImportacionesDTO,
  LecturaLibroCargaDTO,
  LecturaPdfMatriculasDTO,
  LecturaPdfSumDTO,
  ListaMatriculasDTO,
  ResultadoDeshacerDTO,
  ResultadoImportacionDTO,
  TablaImportacionDTO,
  TipoImportacion,
  TrabajoImportacionDTO,
  VistaPreviaImportacionDTO,
} from '../types/admin';

/**
 * Cliente de “Datos académicos” (DA-01, DA-05, A-02 y §8 de Coordinación): el asistente de
 * importación (tabla, vista previa por filas y modo), el historial con “Deshacer” y el estado del
 * periodo calculado sobre los datos.
 */

interface Respuesta<T> {
  success: boolean;
  data: T;
}

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** `true` si el archivo es un Excel (.xlsx); si no, se trata como CSV. */
export function esArchivoExcel(archivo: File): boolean {
  return archivo.name.toLowerCase().endsWith('.xlsx') || archivo.type === TIPO_XLSX;
}

/**
 * POST /v1/import/:tipo/tabla (§8.5 y §8.6 B): el archivo como tabla, sin guardar nada, con la
 * correspondencia de columnas propuesta. Un Excel va tal cual; un CSV o una tabla pegada, como
 * texto ya decodificado (`leerArchivoCsv`).
 */
export async function leerTablaImportacion(
  tipo: TipoImportacion,
  contenido: File | string,
  hoja?: string,
): Promise<TablaImportacionDTO> {
  const esTexto = typeof contenido === 'string';
  const { data } = await api.post<Respuesta<TablaImportacionDTO>>(
    `/v1/import/${tipo}/tabla`,
    contenido,
    {
      headers: { 'Content-Type': esTexto ? 'text/plain' : TIPO_XLSX },
      timeout: 60000,
      ...(hoja ? { params: { hoja } } : {}),
    },
  );
  return data.data;
}

/**
 * DA-04 — POST /v1/import/pdf-sum: el reporte de programación del SUM leído en el servidor, como
 * las tablas de docentes, cursos y secciones y horarios. No guarda nada.
 */
export async function leerPdfSum(archivo: File): Promise<LecturaPdfSumDTO> {
  const { data } = await api.post<Respuesta<LecturaPdfSumDTO>>('/v1/import/pdf-sum', archivo, {
    headers: { 'Content-Type': 'application/pdf' },
    timeout: 60000,
  });
  return data.data;
}

/**
 * §8.6 A: lee el reporte de alumnos matriculados por asignatura (PDF) y devuelve la tabla de
 * matrículas. No guarda nada.
 */
export async function leerPdfMatriculas(archivo: File): Promise<LecturaPdfMatriculasDTO> {
  const { data } = await api.post<Respuesta<LecturaPdfMatriculasDTO>>(
    '/v1/import/pdf-matriculas',
    archivo,
    { headers: { 'Content-Type': 'application/pdf' }, timeout: 60000 },
  );
  return data.data;
}

/** Lee el libro de carga (un Excel con una hoja por tabla) y devuelve sus tablas. No guarda nada. */
export async function leerLibroCarga(archivo: File): Promise<LecturaLibroCargaDTO> {
  const { data } = await api.post<Respuesta<LecturaLibroCargaDTO>>('/v1/import/libro', archivo, {
    headers: { 'Content-Type': TIPO_XLSX },
    timeout: 60000,
  });
  return data.data;
}

/** GET /v1/import/libro/plantilla: el libro de carga vacío, con un ejemplo por hoja. */
export async function descargarPlantillaLibro(): Promise<Blob> {
  const { data } = await api.get<Blob>('/v1/import/libro/plantilla', { responseType: 'blob' });
  return data;
}

/** POST /v1/import/:tipo/vista-previa con la tabla del asistente y el modo elegido (DA-01). */
export async function obtenerVistaPreviaTabla(
  tipo: TipoImportacion,
  envio: EnvioImportacion,
): Promise<VistaPreviaImportacionDTO> {
  const { data } = await api.post<Respuesta<VistaPreviaImportacionDTO>>(
    `/v1/import/${tipo}/vista-previa`,
    envio,
    { timeout: 60000 },
  );
  return data.data;
}

/** Importa la tabla del asistente en segundo plano y espera el resultado (Issue 1.19, DA-01). */
export async function importarTabla(
  tipo: TipoImportacion,
  envio: EnvioImportacion,
  onProgreso?: (procesadas: number, total: number) => void,
  /** IM-04: `false` para cargar sin asignar el periodo todavía. */
  asignar = true,
): Promise<ResultadoImportacionDTO> {
  const { data } = await api.post<Respuesta<TrabajoImportacionDTO>>(
    `/v1/import/${tipo}/trabajos`,
    envio,
    { timeout: 60000, ...(asignar ? {} : { params: { asignar: 'false' } }) },
  );
  let trabajo = data.data;
  onProgreso?.(trabajo.procesadas, trabajo.total);
  while (trabajo.estado === 'EN_CURSO') {
    await new Promise((resolver) => setTimeout(resolver, INTERVALO_AVANCE_MS));
    const consulta = await api.get<Respuesta<TrabajoImportacionDTO>>(
      `/v1/import/trabajos/${encodeURIComponent(trabajo.id)}`,
    );
    trabajo = consulta.data.data;
    onProgreso?.(trabajo.procesadas, trabajo.total);
  }
  if (trabajo.estado === 'FALLIDO' || !trabajo.resultado) {
    throw new Error(
      trabajo.error ?? 'La importación falló. Revisa el archivo e inténtalo de nuevo.',
    );
  }
  return trabajo.resultado;
}

/** GET /v1/admin/importaciones (DA-05): el historial, del más reciente al más antiguo. */
export async function obtenerHistorialImportaciones(filtro: {
  tipo?: TipoImportacion;
  periodo?: string;
  pagina?: number;
  porPagina?: number;
}): Promise<HistorialImportacionesDTO> {
  const { data } = await api.get<Respuesta<HistorialImportacionesDTO>>('/v1/admin/importaciones', {
    params: filtro,
  });
  return data.data;
}

/** GET /v1/admin/importaciones/:id (DA-05): el lote con sus errores. */
export async function obtenerImportacion(id: string): Promise<DetalleLoteImportacionDTO> {
  const { data } = await api.get<Respuesta<DetalleLoteImportacionDTO>>(
    `/v1/admin/importaciones/${encodeURIComponent(id)}`,
  );
  return data.data;
}

/** POST /v1/admin/importaciones/:id/deshacer (DA-05). */
export async function deshacerImportacion(id: string): Promise<ResultadoDeshacerDTO> {
  const { data } = await api.post<Respuesta<ResultadoDeshacerDTO>>(
    `/v1/admin/importaciones/${encodeURIComponent(id)}/deshacer`,
    {},
    { timeout: 120000 },
  );
  return data.data;
}

/** GET /v1/admin/periodo/estado (A-02): el estado del periodo calculado sobre los datos. */
export async function obtenerEstadoPeriodo(periodo?: string): Promise<EstadoPeriodoDTO> {
  const { data } = await api.get<Respuesta<EstadoPeriodoDTO>>('/v1/admin/periodo/estado', {
    params: periodo ? { periodo } : {},
  });
  return data.data;
}

/**
 * §8.6 C — “Pegar lista”: POST /v1/admin/secciones/:id/matriculas/lote. Sin `confirmar` solo
 * devuelve la vista previa; con `confirmar` matricula en modo “Agregar” y queda en el historial.
 */
export async function pegarListaMatriculas(
  seccionId: string,
  codigos: string,
  confirmar: boolean,
): Promise<ListaMatriculasDTO> {
  const { data } = await api.post<Respuesta<ListaMatriculasDTO>>(
    `/v1/admin/secciones/${seccionId}/matriculas/lote`,
    { codigos, confirmar },
  );
  return data.data;
}
