import { EstadoAsignacion, TipoEspacio } from '@prisma/client';
import { BloqueCandidato } from '../rules/buscarBloqueContiguo';
import { HorarioSlot } from '../services/disponibilidad.service';
import { SoftwareRequeridoInput } from './software';

export enum MotivoEscalamientoTipo {
  CAPACIDAD_INSUFICIENTE = 'CAPACIDAD_INSUFICIENTE',
  SOFTWARE_FALTANTE = 'SOFTWARE_FALTANTE',
  HORARIO_BLOQUEADO = 'HORARIO_BLOQUEADO',
  CONTIGUEDAD_NO_ALCANZADA = 'CONTIGUEDAD_NO_ALCANZADA',
  SIN_ESPACIOS_DISPONIBLES = 'SIN_ESPACIOS_DISPONIBLES',
  SIN_HORARIOS_DEFINIDOS = 'SIN_HORARIOS_DEFINIDOS',
}

export interface DetalleEscalamiento {
  tipo: MotivoEscalamientoTipo;
  descripcion: string;
  detallesTecnicos?: Record<string, unknown>;
}

export interface SeccionInputMotor {
  id: string;
  cursoId: string;
  codigoCurso?: string;
  nombreCurso?: string;
  codigoSeccion: string;
  periodo: string;
  tipoEspacioRequerido: TipoEspacio;
  /** Software que exige la sección, ya resuelto contra el catálogo. */
  softwareRequerido?: SoftwareRequeridoInput[];
  alumnosMatriculados: number;
  movilidadReducida?: boolean;
  horarios: HorarioSlot[];
}

export interface ResultadoOrquestacion {
  seccionId: string;
  codigoSeccion: string;
  cursoId: string;
  estado: EstadoAsignacion;
  bloqueAsignado?: BloqueCandidato;
  espacioIds: string[];
  motivoEscalamiento?: string;
  detalleEscalamiento?: DetalleEscalamiento;
  puntajeCercania?: number;
  fallbackPiso1Aplicado?: boolean;
  motivoFallbackPiso1?: string;
  huellaEntrada: string;
  conservadaPorIdempotencia?: boolean;
  /**
   * F-21: la sección tenía una asignación válida que se reemplazó por una con menos espacios. Lleva
   * los espacios anteriores para el Historial y el aviso de cambio de aula.
   */
  mejora?: { espacioIdsAnteriores: string[] };
  /**
   * Software escaso: la sección se movió a otro espacio para dejarle el suyo a otra que necesita
   * su software. Lleva lo necesario para el Historial.
   */
  reubicadaPara?: { seccionId: string; codigoSeccion: string; espacioIdsAnteriores: string[] };
  /**
   * Motor global: los datos de la sección no cambiaron, pero el mejor reparto del periodo la
   * movió (por ejemplo, para que otra sección con software escaso tenga lugar).
   */
  reacomodada?: { espacioIdsAnteriores: string[] };
}

export interface ResumenConteoEspacio {
  total: number;
  asignadas: number;
  escaladas: number;
  conservadas: number;
}

export interface ResultadoCorridaBatch {
  corridaId: string;
  periodo: string;
  fechaEjecucion: Date;
  totalSecciones: number;
  asignadas: number;
  escaladas: number;
  conservadas: number;
  desglosePorTipoEspacio: Record<TipoEspacio, ResumenConteoEspacio>;
  resultados: ResultadoOrquestacion[];
}

export interface AsignacionExistenteContexto {
  id: string;
  seccionId: string;
  estado: EstadoAsignacion;
  espacioIds: string[];
  horarios: HorarioSlot[];
  huellaEntrada?: string | null;
  motivoEscalamiento?: string | null;
}
