import {
  CategoriaSoftware,
  DiaSemana,
  EstadoIncidencia,
  PrioridadIncidencia,
  TipoIncidencia,
} from '@prisma/client';

/** J-11: una clase semanal que se dicta en el laboratorio. */
export interface ClaseDelLaboratorioDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  docente: string | null;
  alumnos: number;
}

export interface IncidenciaDelLaboratorioDTO {
  id: string;
  identificadorSeguimiento: string;
  tipo: TipoIncidencia;
  prioridad: PrioridadIncidencia;
  estado: EstadoIncidencia;
  descripcion: string;
  fechaReporte: string;
  fechaCierre: string | null;
  comentarioCierre: string | null;
  docente: string;
}

/** J-11 — GET /admin/laboratorios/:id. */
export interface DetalleLaboratorioDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  aforoNominal: number;
  pcsMalogradas: number | null;
  aforoReal: number;
  /** `false` = fuera de servicio. */
  habilitado: boolean;
  /** C-07: `false` si no recibe clases (aforo nominal 0, como el Data center). */
  asignable: boolean;
  periodo: string | null;
  software: { id: string; nombre: string; version: string; categoria: CategoriaSoftware }[];
  /** Las clases de la semana del periodo vigente, por día y hora. */
  horario: ClaseDelLaboratorioDTO[];
  /** Las pendientes, de la más reciente a la más antigua, y después las últimas cerradas. */
  incidencias: IncidenciaDelLaboratorioDTO[];
  /** Los últimos cambios de software y de PCs. */
  historial: {
    id: string;
    campo: 'SOFTWARE' | 'PCS_MALOGRADAS';
    valorAnterior: string | null;
    valorNuevo: string;
    fecha: string;
    quien: string;
  }[];
}
