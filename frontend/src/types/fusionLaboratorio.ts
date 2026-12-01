import type { DiaSemana } from './consulta';

/**
 * “Dictar todo en laboratorio” (Issue 7.17). Contrato de
 * backend/src/services/fusionLaboratorio.service.ts.
 */

export type EstadoSolicitudLaboratorio = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';

export interface FranjaFusionDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

/** DO-11: en qué tipo de aula queda todo el grupo. */
export type SentidoFusion = 'A_LABORATORIO' | 'A_TEORIA';

/** Una de las dos secciones del grupo, con sus franjas, su espacio actual y su software. */
export type SeccionFusionDTO = {
  id: string;
  codigoSeccion: string;
  horarios: FranjaFusionDTO[];
  espacios?: { identificador: string; pabellon: string; piso: number }[];
  software?: string[];
};

/**
 * Una solicitud de “dictar todo en laboratorio”. `resultado` dice dónde quedó la sección al
 * aprobarla; `motivoRechazo`, por qué no se aprobó.
 */
export type SolicitudLaboratorioDTO = {
  id: string;
  estado: EstadoSolicitudLaboratorio;
  sentido: SentidoFusion;
  periodo: string;
  grupo: string;
  justificacion: string;
  curso: Record<'codigo' | 'nombre', string>;
  docente: Record<'codigoDocente' | 'nombre', string>;
  fechaSolicitud: string;
} & Record<'seccionTeoria' | 'seccionLaboratorio', SeccionFusionDTO> &
  Record<'fechaResolucion' | 'motivoRechazo' | 'resultado', string | null>;

export interface SolicitudesLaboratorioAdminDTO {
  pendientes: SolicitudLaboratorioDTO[];
  resueltas: SolicitudLaboratorioDTO[];
}

export type DecisionLaboratorio =
  { decision: 'APROBAR' } | { decision: 'RECHAZAR'; motivo: string };

/** AC-01: dónde quedaría el grupo si se aprueba, calculado sin guardar nada. */
export interface SimulacionLaboratorioDTO {
  /** `true` si hay un laboratorio para el grupo en todas sus franjas. */
  cabe: boolean;
  /** Dónde quedará el grupo, o por qué no hay lugar, en lenguaje llano. */
  resultado: string;
}
