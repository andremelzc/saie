import { DiaSemana, RolCuenta, TipoEspacio } from '@prisma/client';

/**
 * E-01 / E-03 / E-04 y DA-02 / DA-03 — Datos académicos: directorio de docentes y alumnos,
 * cuentas, cursos sueltos, secciones nuevas y matrícula individual.
 */

/** E-01: estado de la cuenta que se muestra en cada fila del directorio. */
export const ESTADOS_CUENTA = [
  'ACTIVA',
  'DEBE_CAMBIAR_CLAVE',
  'DESACTIVADA',
  'SIN_CUENTA',
] as const;
export type EstadoCuenta = (typeof ESTADOS_CUENTA)[number];

/** La cuenta de una persona, tal como la ve Coordinación. Nunca incluye la clave ni su hash. */
export interface CuentaPersonaDTO {
  estado: EstadoCuenta;
  /** Usuario de acceso (el código). `null` si la persona no tiene cuenta. */
  usuarioLogin: string | null;
  fechaCreacion: string | null;
  /** E-04: cuándo y por qué se desactivó; `null` si está activa o no tiene cuenta. */
  fechaBaja: string | null;
  motivoBaja: string | null;
}

export interface FranjaDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

/** Una sección vista desde una persona: la que dicta un docente o en la que está un alumno. */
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
  /** Aprobado por Coordinación: necesita clases en el piso 1. */
  condicionAccesible: boolean;
  /** Fecha (AAAA-MM-DD) en que vence; `null` si es permanente o no aplica. */
  condicionAccesibleHasta: string | null;
}

// ==========================================
// DOCENTES
// ==========================================

export interface DocenteDirectorioDTO {
  id: string;
  codigo: string;
  nombre: string;
  correo: string;
  departamento: string;
  /** Secciones activas que dicta en el periodo consultado (por defecto, el vigente). */
  seccionesQueDicta: number;
  condicionAccesible: boolean;
  estadoCuenta: EstadoCuenta;
}

export interface DocenteDetalleDTO extends Omit<DocenteDirectorioDTO, 'condicionAccesible'> {
  rol: typeof RolCuenta.DOCENTE;
  cuenta: CuentaPersonaDTO;
  /** Secciones del periodo consultado (activas e inactivas), con su horario. */
  secciones: SeccionDePersonaDTO[];
  accesibilidad: AccesibilidadPersonaDTO;
}

// ==========================================
// ALUMNOS
// ==========================================

export interface AlumnoDirectorioDTO {
  id: string;
  codigo: string;
  nombre: string;
  correo: string;
  /** Secciones en que está matriculado en el periodo consultado (por defecto, el vigente). */
  seccionesMatriculadas: number;
  /** Movilidad reducida aprobada (`Alumno.condicionAccesible`). */
  movilidadReducida: boolean;
  estadoCuenta: EstadoCuenta;
}

export interface AlumnoDetalleDTO extends Omit<AlumnoDirectorioDTO, 'movilidadReducida'> {
  rol: typeof RolCuenta.ALUMNO;
  cuenta: CuentaPersonaDTO;
  /** Matrículas del periodo consultado. */
  matriculas: (SeccionDePersonaDTO & { docente: string | null })[];
  accesibilidad: AccesibilidadPersonaDTO;
}

/** Respuesta paginada del directorio, con cuántas personas hay en cada estado de cuenta. */
export interface ListadoDirectorioDTO<T> {
  items: T[];
  total: number;
  /** Con la búsqueda aplicada y sin el filtro de estado, para las cifras de los filtros. */
  conteos: Record<EstadoCuenta, number>;
  /** Periodo con que se contaron las secciones; `null` si no hay periodo vigente. */
  periodo: string | null;
  pagina: number;
  limite: number;
}

/** E-04: resultado de desactivar o reactivar el acceso de una persona. */
export interface CambioAccesoDTO {
  id: string;
  codigo: string;
  nombre: string;
  rol: RolCuenta;
  cuenta: CuentaPersonaDTO;
}

// ==========================================
// CURSOS (DA-02)
// ==========================================

export interface CursoDTO {
  id: string;
  codigo: string;
  nombre: string;
  /** Secciones del periodo consultado (activas). */
  secciones: number;
}

// ==========================================
// MATRÍCULA INDIVIDUAL (DA-03)
// ==========================================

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
  /** Alumnos de la sección después del cambio. */
  alumnosMatriculados: number;
  /** Avisos que no impiden guardar, como que el aula asignada ya no alcanza. */
  advertencias: string[];
}

/** «Pegar lista»: qué pasará (o qué pasó) con cada código pegado. */
export interface ResultadoMatriculaLoteDTO {
  seccionId: string;
  /** `true` si se guardó; `false` si solo es la vista previa. */
  aplicado: boolean;
  seMatriculan: { codigo: string; nombre: string }[];
  yaEstaban: { codigo: string; nombre: string }[];
  /** Códigos válidos que no son de ningún alumno: se pueden crear con el alta de alumno. */
  noExisten: string[];
  /** Textos que no tienen el formato de un código de alumno. */
  invalidos: string[];
  alumnosMatriculados: number;
  advertencias: string[];
}
