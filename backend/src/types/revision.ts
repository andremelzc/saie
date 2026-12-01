import { TipoEspacio } from '@prisma/client';
import { HorarioConsultaDTO } from './consulta';
import { SoftwareRequeridoDTO } from './software';
import { PedidoDeSeccionDTO } from './pedidoInstalacion';

/** Sección que el motor no pudo asignar y espera revisión manual (Issue 4.22). */
export interface SeccionEscaladaDTO {
  asignacionId: string;
  fechaEscalamiento: Date;
  /** J-05: desde cuándo está sin aula (el primer escalamiento desde que tuvo una). */
  esperaDesde: Date;
  motivoEscalamiento: string | null;
  /** B-08: el tipo de motivo (`SOFTWARE_FALTANTE`…), para que la pantalla lo redacte sin el texto crudo. */
  motivoTipo: string | null;
  /** Dónde estaba antes de pasar a revisión; ausente si nunca tuvo aula (C-14). */
  asignacionAnterior?: { identificador: string; pabellon: string; piso: number }[];
  /** B-01: el último pedido de instalación (pendiente o atendido) hecho para esta sección. */
  pedidoInstalacion?: PedidoDeSeccionDTO | null;
  /**
   * Todos los pedidos vigentes de la sección (pendientes, o atendidos después de quedar en
   * revisión), del más reciente al más antiguo: uno por laboratorio cuando uno no alcanza.
   */
  pedidosInstalacion?: PedidoDeSeccionDTO[];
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
