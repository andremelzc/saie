/** Solicitudes de software del docente (Issue 4.29, Spec 08 §2.3). */

export type EstadoSolicitud = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';

export type CategoriaSoftware =
  | 'SISTEMA_OPERATIVO'
  | 'IDE'
  | 'LENGUAJE'
  | 'BASE_DATOS'
  | 'REDES'
  | 'SIMULACION'
  | 'OFIMATICA'
  // C-04: «Otro» agrupaba un tercio del catálogo.
  | 'DISENO_MODELADO'
  | 'DATOS_ANALITICA'
  | 'HERRAMIENTAS_DESARROLLO'
  | 'VIRTUALIZACION'
  | 'NAVEGADOR'
  | 'GESTION_PROYECTOS'
  | 'AUTOMATIZACION'
  | 'OTRO';

export interface SolicitudSoftwareDTO {
  id: string;
  nombre: string;
  version: string;
  categoria: CategoriaSoftware | null;
  justificacion: string;
  estado: EstadoSolicitud;
  fechaSolicitud: string;
  fechaResolucion: string | null;
  motivoRechazo: string | null;
  docente: { id: string; nombre: string; codigoDocente: string };
  seccion: {
    id: string;
    codigoSeccion: string;
    periodo: string;
    codigoCurso: string;
    nombreCurso: string;
    /** F-03: quién dicta la sección. */
    docenteSeccion?: { id: string; nombre: string } | null;
  } | null;
  /**
   * Software del catálogo creado o vinculado al aprobar. DO-09: si el docente pidió un programa
   * del catálogo, viene desde que lo pide.
   */
  software: { id: string; nombre: string; version: string } | null;
  /** DO-09: solo en la bandeja de Coordinación: las entradas del catálogo con el mismo nombre. */
  mismoNombre?: SoftwareMismoNombreDTO[];
}

export interface SoftwareMismoNombreDTO {
  id: string;
  nombre: string;
  version: string;
  laboratorios: number;
}

/** DO-09: un programa del catálogo, tal como lo ve el docente al buscar. */
export interface SoftwareDelCatalogoDTO {
  id: string;
  nombre: string;
  version: string;
  categoria: CategoriaSoftware;
  laboratorios: number;
}

export interface ListadoSolicitudesDTO {
  items: SolicitudSoftwareDTO[];
  total: number;
  page: number;
  limit: number;
}

export interface NuevaSolicitudSoftware {
  /** DO-09: siempre para una sección del docente. */
  seccionId: string;
  /** Un programa del catálogo (se pide como requisito) o uno nuevo por nombre. */
  softwareId?: string;
  nombre?: string;
  version?: string;
  categoria?: CategoriaSoftware;
  justificacion: string;
}

export interface ResultadoAprobacionDTO {
  solicitud: SolicitudSoftwareDTO;
  /** true si además quedó como requerimiento de la sección de la solicitud. */
  agregadaASeccion: boolean;
}
