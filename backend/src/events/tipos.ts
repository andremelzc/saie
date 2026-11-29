import { EstadoSolicitud, PrioridadIncidencia, SentidoFusion, TipoAlerta } from '@prisma/client';
import { HorarioSlot } from '../services/disponibilidad.service';

export interface EspacioEventoDTO {
  id: string;
  identificador: string;
  /** Con el pabellón, los avisos nombran el espacio sin ambigüedad (T-03). */
  pabellon?: string;
  piso?: number;
}

/**
 * Una sección con asignación VIGENTE pasó a un conjunto de espacios distinto (la anterior quedó
 * HISTORICA). Lo emite el motor después de confirmar la transacción (Issue 2.16).
 */
export interface AsignacionCambiadaEvento {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  espaciosAnteriores: EspacioEventoDTO[];
  espaciosNuevos: EspacioEventoDTO[];
  horarios: HorarioSlot[];
}

/** Se creó una alerta nueva; no se emite cuando solo se actualizó una pendiente idéntica. */
export interface AlertaCreadaEvento {
  alertaId: string;
  tipo: TipoAlerta;
  espacioId: string;
  motivo: string;
  asignacionesAfectadas: number;
}

/** Un docente registró una incidencia (Issue 4.60). Quien escucha lee el detalle de la base. */
export interface IncidenciaRegistradaEvento {
  incidenciaId: string;
  prioridad: PrioridadIncidencia;
}

/** Coordinación aprobó o rechazó la declaración de accesibilidad de un alumno (Issue 3.60). */
export interface AccesibilidadResueltaEvento {
  alumnoId: string;
  estado: EstadoSolicitud;
  /** Al aprobarla, cuántas clases quedaron en el piso 1; `null` al rechazarla. */
  resultado: string | null;
}

/**
 * DO-12: le pasó algo a una clase de un solo día. `URGENTE` = pedida para una clase que empieza
 * en menos de 2 horas; `REUBICADA` y `SIN_AULA` = una corrida le quitó el aula.
 */
export interface ClaseEnFechaEvento {
  claseEnFechaId: string;
  suceso: 'URGENTE' | 'APROBADA' | 'RECHAZADA' | 'ANULADA' | 'REUBICADA' | 'SIN_AULA';
}

/**
 * Issue 7.17 y DO-11: Coordinación aprobó dictar todo un grupo en un solo tipo de aula. Una de las
 * dos secciones se retiró y sus franjas pasaron a la otra, que ya se reasignó. Se avisa a los
 * alumnos de ambas.
 */
export interface SeccionFusionadaEvento {
  sentido: SentidoFusion;
  seccionTeoriaId: string;
  seccionLaboratorioId: string;
  codigoCurso: string;
  nombreCurso: string;
  grupo: string;
  horarios: HorarioSlot[];
  /** Espacios de la sección que quedó, tras reasignarla; vacío si quedó en revisión. */
  espacios: EspacioEventoDTO[];
}

/** Eventos internos del sistema y la forma de su contenido. */
export interface MapaEventos {
  'asignacion.cambiada': AsignacionCambiadaEvento;
  'alerta.creada': AlertaCreadaEvento;
  'incidencia.registrada': IncidenciaRegistradaEvento;
  'accesibilidad.resuelta': AccesibilidadResueltaEvento;
  'seccion.fusionada': SeccionFusionadaEvento;
  'clase.enFecha': ClaseEnFechaEvento;
}

export type NombreEvento = keyof MapaEventos;

export type Manejador<K extends NombreEvento> = (contenido: MapaEventos[K]) => void | Promise<void>;
