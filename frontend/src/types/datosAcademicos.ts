import type { DiaSemana } from './consulta';
import type { RolCuenta } from './auth';
import type { ComparacionVersion, SeccionAdminDTO, TipoEspacio } from './admin';

/**
 * Datos académicos (auditoría §8): directorio de docentes y alumnos (E-01, E-03, E-04), cursos y
 * secciones sin CSV (DA-02) y matrícula individual (DA-03). Espejo de backend/src/types/directorio.ts.
 */

export type EstadoCuenta = 'ACTIVA' | 'DEBE_CAMBIAR_CLAVE' | 'DESACTIVADA' | 'SIN_CUENTA';

export interface CuentaPersonaDTO {
  estado: EstadoCuenta;
  usuarioLogin: string | null;
  fechaCreacion: string | null;
  fechaBaja: string | null;
  motivoBaja: string | null;
}

export interface FranjaDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

export interface SeccionDePersonaDTO {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  tipoEspacioRequerido: TipoEspacio;
  activa: boolean;
  horarios: FranjaDTO[];
}

export interface AccesibilidadPersonaDTO {
  condicionAccesible: boolean;
  condicionAccesibleHasta: string | null;
}

export interface DocenteDirectorioDTO {
  id: string;
  codigo: string;
  nombre: string;
  correo: string;
  departamento: string;
  seccionesQueDicta: number;
  condicionAccesible: boolean;
  estadoCuenta: EstadoCuenta;
}

export interface DocenteDetalleDTO extends Omit<DocenteDirectorioDTO, 'condicionAccesible'> {
  rol: 'DOCENTE';
  cuenta: CuentaPersonaDTO;
  secciones: SeccionDePersonaDTO[];
  accesibilidad: AccesibilidadPersonaDTO;
}

export interface AlumnoDirectorioDTO {
  id: string;
  codigo: string;
  nombre: string;
  correo: string;
  seccionesMatriculadas: number;
  movilidadReducida: boolean;
  estadoCuenta: EstadoCuenta;
}

export interface AlumnoDetalleDTO extends Omit<AlumnoDirectorioDTO, 'movilidadReducida'> {
  rol: 'ALUMNO';
  cuenta: CuentaPersonaDTO;
  matriculas: (SeccionDePersonaDTO & { docente: string | null })[];
  accesibilidad: AccesibilidadPersonaDTO;
}

export interface ListadoDirectorioDTO<T> {
  items: T[];
  total: number;
  conteos: Record<EstadoCuenta, number>;
  periodo: string | null;
  pagina: number;
  limite: number;
}

export interface FiltrosDirectorio {
  q?: string;
  estadoCuenta?: EstadoCuenta;
  periodo?: string;
  pagina?: number;
  limite?: number;
}

export interface CambioAccesoDTO {
  id: string;
  codigo: string;
  nombre: string;
  rol: RolCuenta;
  cuenta: CuentaPersonaDTO;
}

export interface EdicionDocente {
  nombre?: string;
  correoInstitucional?: string;
  departamento?: string;
}

export interface EdicionAlumno {
  nombre?: string;
  correo?: string;
}

// ---------- Cursos y secciones (DA-02) ----------

export interface CursoDTO {
  id: string;
  codigo: string;
  nombre: string;
  secciones: number;
}

export interface ListadoCursosDTO {
  items: CursoDTO[];
  total: number;
  periodo: string | null;
  pagina: number;
  limite: number;
}

export interface NuevaSeccionDTO {
  cursoId: string;
  codigoSeccion: string;
  periodo?: string;
  tipoEspacioRequerido: TipoEspacio;
  docenteId?: string | null;
  horarios?: FranjaDTO[];
  softwareRequerido?: { softwareId: string; comparacionVersion: ComparacionVersion }[];
}

export interface SeccionCreadaDTO {
  seccion: SeccionAdminDTO;
  advertencias: string[];
}

// ---------- Matrícula (DA-03) ----------

export interface AlumnoMatriculadoDTO {
  alumnoId: string;
  codigo: string;
  nombre: string;
  correo: string;
  movilidadReducida: boolean;
  estadoCuenta: EstadoCuenta;
}

export interface ResultadoMatriculaDTO {
  seccionId: string;
  alumno: AlumnoMatriculadoDTO;
  alumnosMatriculados: number;
  advertencias: string[];
}
