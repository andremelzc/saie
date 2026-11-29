import type { ClasePublicaEnFechaDTO } from './portal';
import { DiaSemana, TipoEspacio } from '@prisma/client';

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
  /** HU-04, criterio 3: el espacio se puede alcanzar sin salvar escaleras. */
  accesible: boolean;
  /** HU-04, criterio 3: el acceso es por ascensor (piso superior). */
  accesoPorAscensor: boolean;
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
    /** Solo el nombre de pila: la consulta es pública (Issue 3.37, RNF-09). */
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
