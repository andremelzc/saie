import { EstadoIncidencia, PrioridadIncidencia, TipoEspacio, TipoIncidencia } from '@prisma/client';

/** Incidencia reportada por un docente, vista por Jefatura (Issue 7.6). */
export interface IncidenciaAdminDTO {
  id: string;
  identificadorSeguimiento: string;
  tipo: TipoIncidencia;
  prioridad: PrioridadIncidencia;
  estado: EstadoIncidencia;
  descripcion: string;
  evidencia: string | null;
  /** Issue 7.19: tiene una foto adjunta (se pide aparte, en `/incidencias/:id/imagen`). */
  tieneImagen: boolean;
  fechaReporte: Date;
  comentarioCierre: string | null;
  fechaCierre: Date | null;
  espacio: {
    id: string;
    identificador: string;
    pabellon: string;
    piso: number;
    /** J-08: para ofrecer «Marcar 1 PC fuera de servicio» solo en laboratorios. */
    tipo?: TipoEspacio;
    aforoNominal?: number;
    pcsMalogradas?: number | null;
  };
  docente: { codigo: string; nombre: string };
  asignacion: { id: string; codigoCurso: string; nombreCurso: string; codigoSeccion: string };
  /** J-20: la próxima clase en ese espacio (solo en las pendientes); `null` si no hay en 7 días. */
  proximaClase?: ProximaClaseDTO | null;
}

/** J-20: la próxima clase de un espacio: define la urgencia real de una incidencia. */
export interface ProximaClaseDTO {
  /** Instante de inicio (ISO), para ordenar. */
  inicio: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: TipoEspacio;
  /** Empieza en menos de dos horas o ya empezó. */
  urgente: boolean;
}

/** Incidencia vista por el docente que la reportó: el contrato de Jefatura sin `docente` (Issue 7.14). */
export type IncidenciaDocenteDTO = Omit<IncidenciaAdminDTO, 'docente'>;

export interface FiltrosIncidencias {
  estado?: EstadoIncidencia;
  prioridad?: PrioridadIncidencia;
  espacioId?: string;
  pagina?: number;
  limite?: number;
}
