import type { CambioEnFechaDTO } from './clasesEnFecha';
import type { DiaSemana, EspacioAsignadoDTO, HorarioConsultaDTO, TipoEspacio } from './consulta';

/** Contrato del portal del alumno (backend/src/types/portal.ts, Issues 3.10 a 3.12). */
export type EstadoAsignacionDTO = 'VIGENTE' | 'ESCALADA' | 'PENDIENTE';

export type VistaHorario = 'dia' | 'semana';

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
  /** DO-12: la próxima vez es en otra aula, o es una recuperación. */
  cambioEnFecha?: CambioEnFechaDTO;
}

export interface HorarioSemanalDTO {
  periodo: string | null;
  vista: VistaHorario;
  dias: Partial<Record<DiaSemana, SesionDTO[]>>;
}

export interface CursoMatriculadoDTO {
  /** Asignación vigente de la sección (con ella se pide la ruta); `null` si aún no tiene aula. */
  asignacionId?: string | null;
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
    cambioEnFecha?: CambioEnFechaDTO;
  } | null;
}
