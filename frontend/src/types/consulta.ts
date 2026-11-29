import type { ClasePublicaEnFechaDTO } from './clasesEnFecha';
export type DiaSemana =
  'LUNES' | 'MARTES' | 'MIERCOLES' | 'JUEVES' | 'VIERNES' | 'SABADO' | 'DOMINGO';

export type TipoEspacio = 'AULA_TEORICA' | 'LABORATORIO';

export interface HorarioConsultaDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

export interface EspacioAsignadoDTO {
  id: string;
  identificador: string;
  tipo: TipoEspacio;
  pabellon: string;
  piso: number;
}

export interface AsignacionConsultaItemDTO {
  /** DO-12: cambios de aula y recuperaciones de los próximos días. */
  cambios?: ClasePublicaEnFechaDTO[];
  asignacionId?: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  docenteNombre?: string | null;
  horarios: HorarioConsultaDTO[];
  espacios: EspacioAsignadoDTO[];
  estadoAsignacion: 'VIGENTE' | 'ESCALADA' | 'PENDIENTE';
  motivoEscalamiento?: string | null;
}

export interface ConsultaAlumnoResponseDTO {
  alumno: {
    codigo: string;
    nombre: string;
  };
  asignaciones: AsignacionConsultaItemDTO[];
}

export interface SeccionCursoConsultaDTO {
  /** DO-12: cambios de aula y recuperaciones de los próximos días. */
  cambios?: ClasePublicaEnFechaDTO[];
  seccionId: string;
  codigoSeccion: string;
  periodo: string;
  docenteNombre?: string | null;
  horarios: HorarioConsultaDTO[];
  espacios: EspacioAsignadoDTO[];
  estadoAsignacion: 'VIGENTE' | 'ESCALADA' | 'PENDIENTE';
  motivoEscalamiento?: string | null;
}

export interface ConsultaCursoResponseDTO {
  curso: {
    codigo: string;
    nombre: string;
  };
  secciones: SeccionCursoConsultaDTO[];
}

export type TipoCodigoConsulta = 'ALUMNO' | 'CURSO';

export type ResultadoConsulta =
  | { tipo: 'ALUMNO'; datos: ConsultaAlumnoResponseDTO }
  | { tipo: 'CURSO'; datos: ConsultaCursoResponseDTO };

export type ItemConsultaAsignacion =
  | AsignacionConsultaItemDTO
  | (SeccionCursoConsultaDTO & { codigoCurso?: string; nombreCurso?: string });
