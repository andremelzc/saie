import { CategoriaSoftware, EstadoSolicitud } from '@prisma/client';
import { SoftwareResumenDTO } from './software';

/** Sección a la que apunta una solicitud (opcional), con el curso para mostrarlo en la lista. */
export interface SeccionSolicitudDTO {
  id: string;
  codigoSeccion: string;
  periodo: string;
  codigoCurso: string;
  nombreCurso: string;
  /** F-03: quién dicta la sección, para que Coordinación lo vea al aprobar. */
  docenteSeccion: { id: string; nombre: string } | null;
}

/** Docente que propone la solicitud. */
export interface DocenteSolicitudDTO {
  id: string;
  nombre: string;
  codigoDocente: string;
}

/** Solicitud de software tal como la ven el docente dueño y Coordinación (Spec 08, §2.3). */
export interface SolicitudSoftwareDTO {
  id: string;
  nombre: string;
  version: string;
  categoria: CategoriaSoftware | null;
  justificacion: string;
  estado: EstadoSolicitud;
  fechaSolicitud: Date;
  fechaResolucion: Date | null;
  motivoRechazo: string | null;
  docente: DocenteSolicitudDTO;
  seccion: SeccionSolicitudDTO | null;
  /**
   * Software del catálogo creado o vinculado al aprobar. DO-09: si el docente pidió un programa
   * que ya estaba en el catálogo, viene desde que lo pide.
   */
  software: SoftwareResumenDTO | null;
  /**
   * DO-09: solo en el listado de Coordinación, para las pendientes: las entradas del catálogo con
   * el mismo nombre (cualquier versión), para no crear una segunda sin verla junto a la primera.
   */
  mismoNombre?: SoftwareMismoNombreDTO[];
}

export interface SoftwareMismoNombreDTO {
  id: string;
  nombre: string;
  version: string;
  /** En cuántos laboratorios está instalado. */
  laboratorios: number;
}

export interface ResultadoAprobacionDTO {
  solicitud: SolicitudSoftwareDTO;
  /** `true` si además quedó como requerimiento de la sección de la solicitud. */
  agregadaASeccion: boolean;
}

export interface ListadoSolicitudesDTO {
  items: SolicitudSoftwareDTO[];
  total: number;
  page: number;
  limit: number;
}

export interface FiltrosSolicitudes {
  estado?: EstadoSolicitud;
  page: number;
  limit: number;
}
