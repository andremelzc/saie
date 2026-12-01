import { EstadoAlerta, TipoAlerta, TipoEspacio } from '@prisma/client';

/** Asignación vigente que quedó incompatible o sin capacidad tras un cambio en un espacio. */
export interface AsignacionAfectadaDTO {
  asignacionId: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  /** Detalle específico del problema para esta asignación (software faltante, déficit de aforo). */
  detalle: string;
}

/** Cambio de capacidad de un espacio a evaluar (Issue 4.4). Solo se informa lo que cambió. */
export interface CambioCapacidad {
  /** Nuevo conteo de PCs malogradas (solo aplica a laboratorios). */
  pcsMalogradas?: number | null;
  /** Nuevo aforo nominal (aula o laboratorio). */
  aforoNominal?: number;
}

export interface EntradaAlerta {
  tipo: TipoAlerta;
  espacioId: string;
  motivo: string;
  asignacionIds: string[];
}

export interface AlertaRegistradaDTO {
  id: string;
  tipo: TipoAlerta;
  espacioId: string;
  motivo: string;
  asignacionesAfectadas: number;
  /** `false` cuando se actualizó una alerta pendiente idéntica en lugar de crear otra. */
  creada: boolean;
}

/** Asignación afectada por una alerta, con los datos del curso para mostrarla en el panel. */
export interface AsignacionAlertaDTO {
  asignacionId: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido?: TipoEspacio;
  /** Alerta de software: lo que esta sección pide y el espacio no tiene. */
  faltantes?: { softwareId: string; nombre: string; version: string }[];
  /** Alerta de capacidad: personas que admite su bloque y alumnos matriculados. */
  capacidad?: { admite: number; alumnos: number };
  /** Alerta de software: el pedido a Jefatura que sigue pendiente para instalarlo en ese espacio. */
  pedidoInstalacion?: { id: string; creadoEn: string; fechaLimite: string | null };
}

export interface AlertaDTO {
  id: string;
  tipo: TipoAlerta;
  estado: EstadoAlerta;
  motivo: string;
  fechaDeteccion: Date;
  espacio: { id: string; identificador: string; pabellon: string; piso: number };
  asignacionesAfectadas: AsignacionAlertaDTO[];
}

export interface FiltrosAlertas {
  tipo?: TipoAlerta;
  espacioId?: string;
  pagina?: number;
  limite?: number;
}
