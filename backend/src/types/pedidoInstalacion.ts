import { EstadoPedidoInstalacion } from '@prisma/client';
import { HorarioConsultaDTO } from './consulta';

/** B-01: pedido de Coordinación a Jefatura para instalar software en un laboratorio. */
export interface PedidoInstalacionDTO {
  id: string;
  estado: EstadoPedidoInstalacion;
  creadoEn: Date;
  /** AAAA-MM-DD, o `null` si no se indicó. */
  fechaLimite: string | null;
  fechaAtencion: Date | null;
  nota: string | null;
  espacio: { id: string; identificador: string; pabellon: string; piso: number };
  seccion: {
    id: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    alumnosMatriculados: number;
    horarios: HorarioConsultaDTO[];
    /** Si la sección sigue esperando aula. */
    enRevision: boolean;
  };
  software: { id: string; nombre: string; version: string; instalado: boolean }[];
}

/** Resumen del último pedido de una sección en revisión, para su tarjeta. */
export interface PedidoDeSeccionDTO {
  id: string;
  estado: EstadoPedidoInstalacion;
  creadoEn: Date;
  fechaLimite: string | null;
  espacio: { identificador: string; pabellon: string; piso: number };
}
