import { ComparacionVersion, DiaSemana, EstadoAsignacion, TipoEspacio } from '@prisma/client';

/**
 * Gestión individual de secciones (Issue 4.31).
 *
 * Hasta ahora las secciones solo se manageban por carga masiva: no había forma de verlas una
 * por una ni de cambiarles el software requerido, el tipo de aula o el docente. Estos contratos
 * exponen lo que ya está en la base y permiten editarlo sin reimportar el CSV.
 */

/** Campos que Coordinación Académica puede editar de una sección. */
export type CampoSeccion = 'tipoEspacioRequerido' | 'docenteId' | 'softwareRequerido' | 'horarios';

export const CAMPOS_SECCION: CampoSeccion[] = [
  'tipoEspacioRequerido',
  'docenteId',
  'softwareRequerido',
  'horarios',
];

export interface SoftwareRequeridoSeccionDTO {
  /** Id del software en el catálogo. */
  id: string;
  nombre: string;
  version: string;
  comparacionVersion: ComparacionVersion;
}

export interface EspacioDeSeccionDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  tipo: TipoEspacio;
}

/** La asignación vigente de la sección (o la escalada si no se le pudo asignar aula). */
export interface AsignacionDeSeccionDTO {
  id: string;
  estado: EstadoAsignacion;
  fechaAsignacion: string;
  corridaId: string | null;
  motivoEscalamiento: string | null;
  espacios: EspacioDeSeccionDTO[];
}

export interface SeccionAdminDTO {
  id: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  tipoEspacioRequerido: TipoEspacio;
  /** DA-02: `false` si la sección se desactivó (por la importación o a mano). */
  activa: boolean;
  docente: { id: string; codigoDocente: string; nombre: string } | null;
  alumnosMatriculados: number;
  horarios: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
  softwareRequerido: SoftwareRequeridoSeccionDTO[];
  asignacion: AsignacionDeSeccionDTO | null;
  /** Qué campos puede editar quien está mirando la pantalla. */
  camposEditables: CampoSeccion[];
}

/** B-04: estados de una sección para filtrar la lista. */
export const ESTADOS_SECCION = [
  'CON_AULA',
  'EN_REVISION',
  'SIN_HORARIO',
  'SIN_ASIGNAR',
  'INACTIVA',
] as const;
export type EstadoSeccion = (typeof ESTADOS_SECCION)[number];

/**
 * A-03 / A-05: lo que le falta a una sección activa, según los avisos del estado del periodo. No
 * son estados excluyentes: se combinan con el estado y los demás filtros.
 */
export const PENDIENTES_SECCION = [
  'SIN_DOCENTE',
  'SIN_MATRICULAS',
  'LABORATORIO_SIN_SOFTWARE',
] as const;
export type PendienteSeccion = (typeof PENDIENTES_SECCION)[number];

export interface FiltrosSecciones {
  periodo?: string;
  /** Búsqueda libre por código de curso, nombre de curso o código de sección. */
  q?: string;
  tipo?: TipoEspacio;
  estado?: EstadoSeccion;
  /** A-03: lo que le falta (sin docente, sin alumnos o laboratorio sin software). */
  pendiente?: PendienteSeccion;
  pagina: number;
  limite: number;
}

export interface ListadoSeccionesDTO {
  items: SeccionAdminDTO[];
  total: number;
  /** B-04: cuántas hay en cada estado, con los demás filtros aplicados. */
  conteos: Record<EstadoSeccion, number>;
  pagina: number;
  limite: number;
}

/** Software que se le exige a una sección, con la regla de comparación de versión. */
export interface SoftwareRequeridoInputSeccion {
  softwareId: string;
  comparacionVersion: ComparacionVersion;
}

/** Franja de horario de una sección, tal como se edita desde la pantalla (Issue 4.62). */
export interface FranjaSeccionInput {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

/** Resultado de reasignar la sección tras cambiar su horario (Issue 4.62). */
export interface ReasignacionSeccionDTO {
  estado: EstadoAsignacion;
  motivoEscalamiento: string | null;
  /** `true` si la asignación vigente se conservó (el aula sigue sirviendo con el horario nuevo). */
  conservada: boolean;
  /** F-06: qué cambió y motivó la reasignación: “El horario”, “El tipo de espacio” o ambos. */
  cambio: string;
  /** F-06: los espacios en que quedó (“Lab 05 · Nuevo Pabellón”); vacío si quedó en revisión. */
  espacios: string[];
}

export interface ResultadoEdicionSeccionDTO {
  seccion: SeccionAdminDTO;
  /** Alertas generadas por el cambio (por ejemplo: el laboratorio ya no tiene el software). */
  alertas: { id: string; tipo: string; motivo: string }[];
  /**
   * Issue 4.62: avisos que no impiden guardar, como el choque con otra sección del mismo docente
   * o que la reasignación no se pudo hacer en este momento.
   */
  advertencias: string[];
  /** Issue 4.62: resultado de reasignar la sección si cambió su horario; `null` si no cambió. */
  reasignacion: ReasignacionSeccionDTO | null;
}
