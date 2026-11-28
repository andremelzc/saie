import { TipoEspacio } from '@prisma/client';
import { HorarioConsultaDTO } from './consulta';
import { SoftwareRequeridoDTO } from './software';

/** Sección que el motor no pudo asignar y espera revisión manual (Issue 4.22). */
export interface SeccionEscaladaDTO {
  asignacionId: string;
  fechaEscalamiento: Date;
  motivoEscalamiento: string | null;
  /** Dónde estaba antes de pasar a revisión; ausente si nunca tuvo aula (C-14). */
  asignacionAnterior?: { identificador: string; pabellon: string; piso: number }[];
  seccion: {
    id: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    periodo: string;
    docenteNombre: string | null;
    tipoEspacioRequerido: TipoEspacio;
    softwareRequerido: SoftwareRequeridoDTO[];
    alumnosMatriculados: number;
    horarios: HorarioConsultaDTO[];
  };
}

export interface SeccionesEscaladasDTO {
  periodo: string | null;
  total: number;
  /** Secciones activas que todavía no tienen aula ni esperan revisión (nunca se asignaron). */
  sinAsignar?: number;
  secciones: SeccionEscaladaDTO[];
}
