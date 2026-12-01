import type { DiaSemana, EspacioAsignadoDTO, HorarioConsultaDTO, TipoEspacio } from './consulta';
import type { HorarioSemanalDTO, SesionDTO } from './horario';
import type { ComparacionVersion, SoftwareResumenDTO } from './admin';

/**
 * Contrato del portal docente (backend/src/types/portal.ts y types/incidencias.ts,
 * Issues 7.2 a 7.6). Spec: docs/specs/05-portal-docente.md.
 */

/** Una sección con asignación VIGENTE del docente (GET /docente/horario). */
export interface AsignacionActivaDocenteDTO {
  asignacionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  horarios: HorarioConsultaDTO[];
  espacios: EspacioAsignadoDTO[];
  numeroAlumnos: number;
}

/** Issue 7.18: espacios del aviso de cambio de aula (antes y ahora; vacío = sin aula). */
type EspaciosCambio = Record<
  'espaciosAnteriores' | 'espaciosNuevos',
  Omit<EspacioAsignadoDTO, 'id'>[]
>;

/** Issue 7.18: una sección del docente cambió de aula (`id` = la asignación nueva, `fecha` ISO). */
export type CambioAulaDocenteDTO = { id: string; fecha: string } & Pick<
  SesionDTO,
  'seccionId' | 'codigoCurso' | 'nombreCurso' | 'codigoSeccion' | 'tipoEspacioRequerido'
> &
  EspaciosCambio;

/** Un espacio del aviso de cambio de aula. */
export type EspacioCambioAulaDTO = CambioAulaDocenteDTO['espaciosNuevos'][number];

export interface HorarioDocenteDTO extends HorarioSemanalDTO {
  /** Para el saludo de la portada (“Buenas noches, Juan”). */
  nombreDocente?: string;
  asignacionesActivas: AsignacionActivaDocenteDTO[];
  /** Alumnos distintos de esas secciones; ausente si no hay ninguno matriculado. */
  alumnosACargo?: number;
  /** Issue 7.18: cambios de aula recientes, del más reciente al más antiguo. */
  cambiosDeAula: CambioAulaDocenteDTO[];
}

export interface FranjaDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

export interface EspacioExploradorDTO {
  id: string;
  identificador: string;
  tipo: TipoEspacio;
  pabellon: string;
  piso: number;
  aforoNominal: number;
  capacidadReal: number;
  disponible: boolean;
  /** DO-07: si está ocupado, la hora de ese día en que queda libre. */
  libreDesde?: string;
}

export interface ExploradorEspaciosDTO {
  franja: FranjaDTO;
  espacios: EspacioExploradorDTO[];
}

/** Filtros de GET /docente/espacios/explorador. La franja va completa o no va. */
export interface FiltrosExplorador {
  tipo?: TipoEspacio;
  pabellon?: string;
  piso?: number;
  capacidadMinima?: number;
  soloDisponibles?: boolean;
  dia?: DiaSemana;
  horaInicio?: string;
  horaFin?: string;
}

export interface SoftwareRequeridoDTO extends SoftwareResumenDTO {
  comparacionVersion: ComparacionVersion;
}

export interface SoftwareRequeridoCursoDTO {
  asignacionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  softwareRequerido: SoftwareRequeridoDTO[];
  softwareFaltante: string[];
  cumple: boolean;
}

export interface CambioHistorialLaboratorioDTO {
  campo: 'SOFTWARE' | 'PCS_MALOGRADAS';
  valorAnterior: string | null;
  valorNuevo: string;
  fechaCambio: string;
}

/** GET /docente/laboratorio-estado/:espacioId (Issue 7.4). */
export interface EstadoLaboratorioDocenteDTO {
  laboratorio: {
    id: string;
    identificador: string;
    pabellon: string;
    piso: number;
    aforoNominal: number;
    pcsMalogradas: number;
    pcsOperativas: number;
    softwareInstalado: SoftwareResumenDTO[];
  };
  cursos: SoftwareRequeridoCursoDTO[];
  historial: CambioHistorialLaboratorioDTO[];
}

export type TipoIncidencia = 'EQUIPO_NO_OPERATIVO' | 'SOFTWARE_FALTANTE' | 'OTRO';
export type PrioridadIncidencia = 'BAJA' | 'MEDIA' | 'ALTA';
export type EstadoIncidencia = 'PENDIENTE' | 'RESUELTA' | 'DESCARTADA';

/** Cuerpo de POST /docente/incidencias (CrearIncidenciaSchema, Issue 7.5). */
export interface CrearIncidenciaDTO {
  asignacionId: string;
  espacioId: string;
  tipo: TipoIncidencia;
  descripcion: string;
  prioridad?: PrioridadIncidencia;
  evidencia?: string;
}

export interface IncidenciaRegistradaDTO {
  /** Issue 7.19: con él se adjunta la foto. */
  id: string;
  identificadorSeguimiento: string;
  estado: 'PENDIENTE';
  fechaReporte: string;
  mensaje: string;
}

/** Incidencia vista por Jefatura (GET /admin/incidencias, Issue 7.6). */
export interface IncidenciaAdminDTO {
  id: string;
  identificadorSeguimiento: string;
  tipo: TipoIncidencia;
  prioridad: PrioridadIncidencia;
  estado: EstadoIncidencia;
  descripcion: string;
  evidencia: string | null;
  /** Issue 7.19: tiene una foto adjunta (se pide aparte). */
  tieneImagen?: boolean;
  fechaReporte: string;
  comentarioCierre: string | null;
  fechaCierre: string | null;
  espacio: {
    id: string;
    identificador: string;
    pabellon: string;
    piso: number;
    /** J-08: para ofrecer “Marcar 1 PC fuera de servicio” solo en laboratorios. */
    tipo?: 'AULA_TEORICA' | 'LABORATORIO';
    aforoNominal?: number;
    pcsMalogradas?: number | null;
  };
  docente: { codigo: string; nombre: string };
  asignacion: { id: string; codigoCurso: string; nombreCurso: string; codigoSeccion: string };
  /** J-20: la próxima clase en el espacio (solo pendientes); `null` si no hay en 7 días. */
  proximaClase?: ProximaClaseIncidenciaDTO | null;
}

/** J-20: la próxima clase en el espacio de una incidencia. */
export interface ProximaClaseIncidenciaDTO {
  inicio: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: 'AULA_TEORICA' | 'LABORATORIO';
  urgente: boolean;
}

/** Incidencia vista por el docente que la reportó (GET /docente/incidencias, Issue 7.14). */
export type IncidenciaDocenteDTO = Omit<IncidenciaAdminDTO, 'docente'>;

export interface FiltrosIncidencias {
  estado?: EstadoIncidencia;
  prioridad?: PrioridadIncidencia;
  espacioId?: string;
}

/** Cuerpo de PATCH /admin/incidencias/:id/resolver. */
export interface CierreIncidenciaDTO {
  estado: 'RESUELTA' | 'DESCARTADA';
  comentario: string;
  /** J-08: las PCs fuera de servicio con las que queda el laboratorio al resolver. */
  pcsMalogradas?: number;
}

/** DO-07 — GET /v1/docente/espacios/:id/horario. */
export interface HorarioEspacioDTO {
  periodo: string | null;
  espacio: Pick<EspacioExploradorDTO, 'id' | 'identificador' | 'tipo' | 'pabellon' | 'piso'>;
  ocupado: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
}
