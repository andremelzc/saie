import { EstadoClaseEnFecha, TipoEspacio, DiaSemana } from '@prisma/client';
import { EspacioAsignadoDTO } from './consulta';

/** DO-12: una clase de un solo día (cambio de aula o recuperación). */
export interface ClaseEnFechaDTO {
  id: string;
  tipo: 'CAMBIO' | 'RECUPERACION';
  estado: EstadoClaseEnFecha;
  /** `AAAA-MM-DD`. */
  fecha: string;
  horaInicio: string;
  horaFin: string;
  motivo: string;
  /** Motivo del rechazo o de la anulación. */
  motivoRechazo: string | null;
  sinAula: boolean;
  finalizada: boolean;
  /** Pendiente de una clase que empieza en menos de 2 horas o ya empezó. */
  urgente: boolean;
  creadaEn: string;
  seccionId: string;
  curso: { codigo: string; nombre: string };
  codigoSeccion: string;
  docente: string | null;
  pedidaPorDocente: boolean;
  alumnos: number;
  /** El espacio elegido tiene más del doble de lugares que alumnos. */
  holgado: boolean;
  espacios: EspacioAsignadoDTO[];
  /** El aula de las demás semanas (vacío en una recuperación). */
  espaciosHabituales: EspacioAsignadoDTO[];
}

export interface EspacioOpcionDTO {
  espacioIds: string[];
  espacios: EspacioAsignadoDTO[];
  capacidad: number;
  holgado: boolean;
}

export interface OpcionesClaseEnFechaDTO {
  alumnos: number;
  urgente: boolean;
  /** Recuperación: la clase que el docente ya tiene a esa hora (impide pedirla). */
  docenteOcupado: string | null;
  /** Recuperación: cuántos alumnos tienen otra clase a esa hora (solo informa). */
  alumnosConOtraClase: number;
  opciones: EspacioOpcionDTO[];
}

export interface SeccionParaClaseDTO {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: TipoEspacio;
  alumnos: number;
  /** Rango de fechas válidas: desde hoy (o el inicio del periodo) hasta el fin del periodo. */
  primeraFecha: string;
  ultimaFecha: string | null;
  franjas: {
    horarioId: string;
    diaSemana: DiaSemana;
    horaInicio: string;
    horaFin: string;
    /** Las próximas fechas en que se dicta y todavía no terminó. */
    fechas: string[];
  }[];
}

export interface ClasesEnFechaAdminDTO {
  sinAula: ClaseEnFechaDTO[];
  pendientes: ClaseEnFechaDTO[];
  proximas: ClaseEnFechaDTO[];
  /** Clases de un solo día aprobadas en el periodo, por docente que las pidió. */
  porDocente: { docente: string; total: number }[];
}

export interface ClasesDeEspacioDTO {
  espacio: EspacioAsignadoDTO;
  fecha: string;
  clases: {
    seccionId: string;
    horarioId: string | null;
    claseEnFechaId: string | null;
    nombre: string;
    horaInicio: string;
    horaFin: string;
    alumnos: number;
    estado: 'SEMANAL' | 'PENDIENTE' | 'APROBADA';
    finalizada: boolean;
  }[];
}
