import api from './api';
import type { SeccionAdminDTO } from '../types/admin';
import type {
  AlumnoDetalleDTO,
  AlumnoDirectorioDTO,
  AlumnoMatriculadoDTO,
  CambioAccesoDTO,
  CursoDTO,
  DocenteDetalleDTO,
  DocenteDirectorioDTO,
  EdicionAlumno,
  EdicionDocente,
  FiltrosDirectorio,
  ListadoCursosDTO,
  ListadoDirectorioDTO,
  NuevaSeccionDTO,
  ResultadoMatriculaDTO,
  SeccionCreadaDTO,
} from '../types/datosAcademicos';

/**
 * Cliente de «Datos académicos» (auditoría §8): directorio de personas (E-01, E-04), cursos y
 * secciones sin CSV (DA-02) y matrícula individual (DA-03). Todo es solo de Coordinación.
 */

interface Respuesta<T> {
  success: boolean;
  data: T;
}

export type TipoPersona = 'docentes' | 'alumnos';

const id = (valor: string) => encodeURIComponent(valor);

// ---------- Directorio ----------

export async function obtenerDirectorioDocentes(
  filtros: FiltrosDirectorio,
): Promise<ListadoDirectorioDTO<DocenteDirectorioDTO>> {
  const { data } = await api.get<Respuesta<ListadoDirectorioDTO<DocenteDirectorioDTO>>>(
    '/v1/admin/directorio/docentes',
    { params: filtros },
  );
  return data.data;
}

export async function obtenerDirectorioAlumnos(
  filtros: FiltrosDirectorio,
): Promise<ListadoDirectorioDTO<AlumnoDirectorioDTO>> {
  const { data } = await api.get<Respuesta<ListadoDirectorioDTO<AlumnoDirectorioDTO>>>(
    '/v1/admin/directorio/alumnos',
    { params: filtros },
  );
  return data.data;
}

export async function obtenerDocenteDetalle(docenteId: string): Promise<DocenteDetalleDTO> {
  const { data } = await api.get<Respuesta<DocenteDetalleDTO>>(
    `/v1/admin/directorio/docentes/${id(docenteId)}`,
  );
  return data.data;
}

export async function obtenerAlumnoDetalle(alumnoId: string): Promise<AlumnoDetalleDTO> {
  const { data } = await api.get<Respuesta<AlumnoDetalleDTO>>(
    `/v1/admin/directorio/alumnos/${id(alumnoId)}`,
  );
  return data.data;
}

export async function editarDocente(
  docenteId: string,
  cambios: EdicionDocente,
): Promise<DocenteDetalleDTO> {
  const { data } = await api.patch<Respuesta<DocenteDetalleDTO>>(
    `/v1/admin/docentes/${id(docenteId)}`,
    cambios,
  );
  return data.data;
}

export async function editarAlumno(
  alumnoId: string,
  cambios: EdicionAlumno,
): Promise<AlumnoDetalleDTO> {
  const { data } = await api.patch<Respuesta<AlumnoDetalleDTO>>(
    `/v1/admin/alumnos/${id(alumnoId)}`,
    cambios,
  );
  return data.data;
}

/** E-04: quita el acceso sin borrar datos. */
export async function desactivarAcceso(
  tipo: TipoPersona,
  personaId: string,
  motivo: string,
): Promise<CambioAccesoDTO> {
  const { data } = await api.post<Respuesta<CambioAccesoDTO>>(
    `/v1/admin/${tipo}/${id(personaId)}/desactivar`,
    { motivo },
  );
  return data.data;
}

export async function reactivarAcceso(
  tipo: TipoPersona,
  personaId: string,
): Promise<CambioAccesoDTO> {
  const { data } = await api.post<Respuesta<CambioAccesoDTO>>(
    `/v1/admin/${tipo}/${id(personaId)}/reactivar`,
    {},
  );
  return data.data;
}

// ---------- Cursos y secciones ----------

export async function buscarCursos(q: string): Promise<ListadoCursosDTO> {
  const { data } = await api.get<Respuesta<ListadoCursosDTO>>('/v1/admin/cursos', {
    params: { q: q || undefined, limite: 20 },
  });
  return data.data;
}

export async function crearCurso(curso: { codigo: string; nombre: string }): Promise<CursoDTO> {
  const { data } = await api.post<Respuesta<CursoDTO>>('/v1/admin/cursos', curso);
  return data.data;
}

export async function crearSeccion(seccion: NuevaSeccionDTO): Promise<SeccionCreadaDTO> {
  const { data } = await api.post<Respuesta<SeccionCreadaDTO>>('/v1/admin/secciones', seccion);
  return data.data;
}

/** Baja lógica: la sección conserva su historial y su aula queda libre. */
export async function desactivarSeccion(seccionId: string): Promise<SeccionAdminDTO> {
  const { data } = await api.delete<Respuesta<SeccionAdminDTO>>(
    `/v1/admin/secciones/${id(seccionId)}`,
  );
  return data.data;
}

export async function reactivarSeccion(seccionId: string): Promise<SeccionAdminDTO> {
  const { data } = await api.post<Respuesta<SeccionAdminDTO>>(
    `/v1/admin/secciones/${id(seccionId)}/reactivar`,
    {},
  );
  return data.data;
}

// ---------- Matrícula ----------

export async function obtenerMatriculados(seccionId: string): Promise<AlumnoMatriculadoDTO[]> {
  const { data } = await api.get<Respuesta<AlumnoMatriculadoDTO[]>>(
    `/v1/admin/secciones/${id(seccionId)}/matriculas`,
  );
  return data.data;
}

export async function matricular(
  seccionId: string,
  codigo: string,
): Promise<ResultadoMatriculaDTO> {
  const { data } = await api.post<Respuesta<ResultadoMatriculaDTO>>(
    `/v1/admin/secciones/${id(seccionId)}/matriculas`,
    { codigo },
  );
  return data.data;
}

export async function retirar(seccionId: string, alumnoId: string): Promise<ResultadoMatriculaDTO> {
  const { data } = await api.delete<Respuesta<ResultadoMatriculaDTO>>(
    `/v1/admin/secciones/${id(seccionId)}/matriculas/${id(alumnoId)}`,
  );
  return data.data;
}
