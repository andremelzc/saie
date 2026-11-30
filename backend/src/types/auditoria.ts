import type { ClasePublicaEnFechaDTO } from './portal';
import { EstadoAsignacion, TipoEventoAuditoria } from '@prisma/client';
import { CuentaConNombreDTO } from '../lib/nombresCuenta';

/**
 * Auditoría e historial de asignaciones (Issue 4.32).
 *
 * La base ya guarda las dos cosas: `RegistroAuditoria` deja constancia de cada evento del
 * motor y `Asignacion` conserva el estado `HISTORICA` de las asignaciones que dejó de estar
 * vigentes. Lo que faltaba era poder consultarlas: aquí se expone.
 */

export interface EspacioAuditoriaDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
}

/** Persona que hizo una acción: su nombre y, si no tiene ficha, su usuario de acceso. */
export type CuentaAuditoriaDTO = CuentaConNombreDTO;

/** Un campo que cambió en una acción de persona (Issue 4.58). */
export interface CambioAuditoriaDTO {
  campo: string;
  anterior: string | number | boolean | string[] | null;
  nuevo: string | number | boolean | string[] | null;
}

export interface RegistroAuditoriaDTO {
  id: string;
  tipoEvento: TipoEventoAuditoria;
  detalle: string;
  fechaHora: string;
  asignacionId: string | null;
  alertaId: string | null;
  /**
   * Datos estructurados (Issue 4.48). Los registros anteriores a ese cambio los traen vacíos
   * (`null` o `[]`) y se siguen leyendo por `detalle`.
   */
  corridaId: string | null;
  /** Quién disparó la corrida: `DEMANDA`, `TIEMPO` o `SECCION` (asignación individual). */
  origen: string | null;
  /** Puntaje de cercanía entre secciones paralelas de la asignación (0 a 1), si aplica. */
  puntaje: number | null;
  espaciosIds: string[];
  /** Los espacios de `espaciosIds` con su nombre legible (los eliminados no aparecen). */
  espacios: EspacioAuditoriaDTO[];
  /** Persona que hizo la acción, con su nombre (alerta resuelta por una cuenta). */
  cuenta: CuentaAuditoriaDTO | null;
  /**
   * Qué campos cambió una persona, con su valor anterior y nuevo (Issue 4.58). `null` en los
   * asientos del motor y de las alertas.
   */
  cambios: CambioAuditoriaDTO[] | null;
  /** Sección relacionada, para leer el asiento sin salir de la tabla. */
  seccion: {
    id: string;
    codigoCurso: string;
    codigoSeccion: string;
    nombreCurso: string;
  } | null;
}

export interface FiltrosAuditoria {
  tipo?: TipoEventoAuditoria;
  /** Varios tipos a la vez; si viene `tipo`, manda `tipo`. */
  tipos?: TipoEventoAuditoria[];
  desde?: Date;
  hasta?: Date;
  pagina: number;
  limite: number;
}

export interface ListadoAuditoriaDTO {
  items: RegistroAuditoriaDTO[];
  total: number;
  pagina: number;
  limite: number;
}

export interface HistorialAsignacionDTO {
  id: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  estado: EstadoAsignacion;
  fechaAsignacion: string;
  corridaId: string | null;
  /** Origen y puntaje de cercanía de la decisión (Issue 4.48); `null` en las anteriores. */
  origen: string | null;
  puntaje: number | null;
  motivoEscalamiento: string | null;
  /** B-02: Coordinación la fijó a mano, con este motivo; las corridas no la mueven. */
  manual: boolean;
  motivoManual: string | null;
  espacios: { id: string; identificador: string; pabellon: string; piso: number }[];
}

export interface FiltrosHistorial {
  seccionId?: string;
  periodo?: string;
  estado?: EstadoAsignacion;
  pagina: number;
  limite: number;
}

/** L-05: el veredicto de la comprobación de una corrida, para mostrarlo en su bloque. */
export interface VeredictoCorridaDTO {
  conforme: boolean;
  /** Incumplimientos encontrados (0 si es conforme). */
  incumplimientos: number;
}

export interface ListadoHistorialDTO {
  items: HistorialAsignacionDTO[];
  total: number;
  pagina: number;
  limite: number;
  /** L-05: veredicto de cada corrida de la página, por `corridaId` (solo las que tienen uno). */
  veredictos: Record<string, VeredictoCorridaDTO>;
}

/** Una fila del informe imprimible: la sección y el aula que tiene asignada. */
export interface ReporteSeccionDTO {
  /** A-09: para enlazar la fila «Sin aula» con la sección en Secciones. */
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  /** A-09 / P-01: ciclo del plan de estudios (§8.7); `null` si el curso aún no lo tiene. */
  ciclo: number | null;
  creditos: number | null;
  codigoSeccion: string;
  tipoEspacioRequerido: string;
  docente: string | null;
  aula: { identificador: string; pabellon: string; piso: number } | null;
  /** `true` cuando la sección todavía no tiene aula y espera revisión. */
  sinAula: boolean;
  horarios: string[];
  /** A-09: los días en que se dicta (enum `DiaSemana`), para filtrar el informe por día. */
  dias: string[];
  alumnosMatriculados: number;
  softwareRequerido: string[];
}

export interface ReporteAsignacionesDTO {
  periodo: string;
  generadoEn: string;
  secciones: ReporteSeccionDTO[];
  /** DO-12: cambios de aula y recuperaciones aprobados; la tabla semanal no cambia. */
  cambiosPorFecha?: (ClasePublicaEnFechaDTO & {
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
  })[];
  totales: {
    secciones: number;
    asignadas: number;
    sinAula: number;
    aulasDistintas: number;
    alumnos: number;
  };
}
