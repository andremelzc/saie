import { DiaSemana, TipoEspacio } from '@prisma/client';
import { EspacioAsignadoDTO, HorarioConsultaDTO } from './consulta';

type EstadoAsignacionDTO = 'VIGENTE' | 'ESCALADA' | 'PENDIENTE';

/** Una clase concreta de la semana (un bloque de horario de una sección). */
export interface SesionDTO {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  /** Tipo de espacio que requiere la sección: dice si la clase es de teoría o de laboratorio. */
  tipoEspacioRequerido: TipoEspacio;
  docenteNombre: string | null;
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
  espacios: EspacioAsignadoDTO[];
  estadoAsignacion: EstadoAsignacionDTO;
  /** DO-12: la próxima vez que se dicta no es en el aula habitual, o es una recuperación. */
  cambioEnFecha?: CambioEnFechaDTO;
}

/** DO-12: una clase de un solo día, para las vistas que no parten de sesiones. */
export interface ClasePublicaEnFechaDTO {
  fecha: string;
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
  tipo: 'CAMBIO' | 'RECUPERACION';
  sinAula: boolean;
  espacios: EspacioAsignadoDTO[];
}

/** DO-12: una clase de un solo día aplicada a una sesión. */
export interface CambioEnFechaDTO {
  id: string;
  /** `AAAA-MM-DD`. */
  fecha: string;
  tipo: 'CAMBIO' | 'RECUPERACION';
  /** Ese día se quedó sin aula y Coordinación la está buscando. */
  sinAula: boolean;
  /** El aula de las demás semanas (vacío en una recuperación). */
  espaciosHabituales: EspacioAsignadoDTO[];
}

export interface HorarioSemanalDTO {
  periodo: string | null;
  vista: 'dia' | 'semana';
  dias: Partial<Record<DiaSemana, SesionDTO[]>>;
}

// ---------------- Alumno (Issues 3.10, 3.11, 3.12) ----------------

export interface CursoMatriculadoDTO {
  /** Asignación vigente de la sección (con ella se pide la ruta); `null` si aún no tiene aula. */
  asignacionId: string | null;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  docenteNombre: string | null;
  horarios: HorarioConsultaDTO[];
  estadoAsignacion: EstadoAsignacionDTO;
  espacios: EspacioAsignadoDTO[];
  /** Siguiente sesión del curso desde ahora y el espacio donde se dicta. */
  proximaSesion: {
    diaSemana: DiaSemana;
    horaInicio: string;
    horaFin: string;
    espacios: EspacioAsignadoDTO[];
    /** DO-12: esa vez es en otra aula, o es una recuperación. */
    cambioEnFecha?: CambioEnFechaDTO;
  } | null;
}

export interface PerfilAlumnoDTO {
  alumno: {
    codigo: string;
    nombre: string;
    correo: string;
    dni: string | null;
    fechaNacimiento: string | null;
    telefono: string | null;
    direccion: string | null;
  };
}

/** Issue 3.28: estado de la vinculación de Telegram que el alumno ve en su perfil. */
export interface EstadoTelegramDTO {
  /** `true` si el alumno tiene una vinculación activa con el bot. */
  vinculado: boolean;
  fechaVinculacion: string | null;
  fechaBaja: string | null;
  /** Usuario del bot para el enlace `https://t.me/<usuario>`; `null` si no está configurado. */
  botUsername: string | null;
}

// ---------------- Docente (Issues 7.2, 7.3, 7.5) ----------------

export interface AsignacionActivaDocenteDTO {
  asignacionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  horarios: HorarioConsultaDTO[];
  espacios: EspacioAsignadoDTO[];
  numeroAlumnos: number;
}

/** Aula de una sección en el aviso de cambio (Issue 7.18). */
export type EspacioCambioAulaDTO = Pick<
  EspacioAsignadoDTO,
  'identificador' | 'tipo' | 'pabellon' | 'piso'
>;

/**
 * Issue 7.18 (riesgo R24): una sección del docente cambió de aula hace poco. `id` es la
 * asignación más reciente, así el portal puede recordar qué avisos ya se leyeron; `fecha` es
 * ISO 8601 y `espaciosNuevos` vacío significa que la sección se quedó sin aula.
 */
export interface CambioAulaDocenteDTO extends Pick<
  SesionDTO,
  'seccionId' | 'codigoCurso' | 'nombreCurso' | 'codigoSeccion' | 'tipoEspacioRequerido'
> {
  id: string;
  fecha: string;
  espaciosAnteriores: EspacioCambioAulaDTO[];
  espaciosNuevos: EspacioCambioAulaDTO[];
}

export interface HorarioDocenteDTO extends HorarioSemanalDTO {
  /** Para el saludo de la portada (“Buenas noches, Juan”). */
  nombreDocente?: string;
  asignacionesActivas: AsignacionActivaDocenteDTO[];
  /** Alumnos distintos de esas secciones; ausente si no hay ninguno matriculado. */
  alumnosACargo?: number;
  /** Issue 7.18: cambios de aula de sus secciones en los últimos días, del más reciente al más antiguo. */
  cambiosDeAula: CambioAulaDocenteDTO[];
}

export interface EspacioExploradorDTO {
  id: string;
  identificador: string;
  tipo: TipoEspacio;
  pabellon: string;
  piso: number;
  aforoNominal: number;
  capacidadReal: number;
  disponible: boolean;
  /** DO-07: si está ocupado en la franja, la hora de ese día en que queda libre. */
  libreDesde?: string;
}

/** DO-07: las horas en que un espacio está ocupado cada semana. */
export interface HorarioEspacioDTO {
  periodo: string | null;
  espacio: Pick<EspacioExploradorDTO, 'id' | 'identificador' | 'tipo' | 'pabellon' | 'piso'>;
  ocupado: HorarioConsultaDTO[];
}

export interface ExploradorEspaciosDTO {
  franja: { diaSemana: DiaSemana; horaInicio: string; horaFin: string };
  espacios: EspacioExploradorDTO[];
}

import { SoftwareRequeridoDTO, SoftwareResumenDTO } from './software';

// ---------------- Docente: estado de equipos (Issue 7.4) ----------------

export interface CambioHistorialLaboratorioDTO {
  campo: 'SOFTWARE' | 'PCS_MALOGRADAS';
  valorAnterior: string | null;
  valorNuevo: string;
  fechaCambio: Date;
}

export interface SoftwareRequeridoCursoDTO {
  asignacionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  softwareRequerido: SoftwareRequeridoDTO[];
  softwareFaltante: string[];
  cumple: boolean;
}

export interface EstadoLaboratorioDocenteDTO {
  laboratorio: {
    id: string;
    identificador: string;
    pabellon: string;
    piso: number;
    aforoNominal: number;
    pcsMalogradas: number;
    pcsOperativas: number;
    softwareInstalado: SoftwareResumenDTO[];
  };
  /** Stack que exige cada curso del docente en este laboratorio frente a lo instalado. */
  cursos: SoftwareRequeridoCursoDTO[];
  /** Últimos cambios de software y PCs, del más reciente al más antiguo. */
  historial: CambioHistorialLaboratorioDTO[];
}
