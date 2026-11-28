import { EstadoAsignacion } from '@prisma/client';
import { ResultadoVerificacion } from '../rules/verificadorCorrida';

/**
 * Quién originó una corrida: la petición de Coordinación Académica o la tarea programada por
 * tiempo (Issue 2.18). Se registra en la auditoría para distinguir corridas atendidas y
 * desatendidas.
 */
export type OrigenCorrida = 'DEMANDA' | 'TIEMPO';

export interface ResultadoSeccionDTO {
  seccionId: string;
  codigoSeccion: string;
  estado: EstadoAsignacion;
  espacioIds: string[];
  motivoEscalamiento: string | null;
  /** `true` si la asignación vigente se conservó porque los requerimientos no cambiaron. */
  conservada: boolean;
}

/** Resumen de una ejecución del motor a demanda (Issue 2.15). */
export interface ResumenAsignacionDTO {
  modo: 'seccion' | 'periodo';
  periodo: string | null;
  /** Id de la corrida batch; `null` en el modo por sección (no genera corrida). */
  corridaId: string | null;
  totalSecciones: number;
  /** Secciones que quedaron con una asignación nueva (VIGENTE). */
  asignadas: number;
  /** Secciones cuya asignación VIGENTE se conservó (idempotencia). */
  mantenidas: number;
  /** Secciones que quedaron ESCALADAS a revisión manual. */
  escaladas: number;
  /**
   * Issue 2.17: resultado del verificador posterior a la corrida. `null` cuando no hubo nada que
   * verificar (periodo sin datos o sin secciones).
   */
  verificacion: ResultadoVerificacion | null;
  resultados: ResultadoSeccionDTO[];
  /**
   * F-21: solo en el modo por sección con `conservar: false` («Buscar una mejor aula»): el antes y
   * el después. `simulada` dice si se guardó (false) o es solo la vista previa (true).
   */
  comparacion?: ComparacionAsignacionDTO;
}

/** F-21: un espacio de la comparación, con lo necesario para nombrarlo. */
export interface EspacioComparadoDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  /** Capacidad real (aforo menos PCs malogradas). */
  capacidad: number;
}

export interface ComparacionAsignacionDTO {
  simulada: boolean;
  alumnos: number;
  antes: EspacioComparadoDTO[];
  despues: EspacioComparadoDTO[];
  /** `true` si la propuesta usa menos espacios que la asignación actual. */
  mejora: boolean;
}
