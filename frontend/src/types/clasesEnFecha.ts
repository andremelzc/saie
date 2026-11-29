/**
 * DO-12 — clases de un solo día: contratos de `/docente/clases-en-fecha` y
 * `/admin/clases-en-fecha`.
 */
import type { DiaSemana, EspacioAsignadoDTO, TipoEspacio } from './consulta';

/** Una clase de un solo día aplicada a una sesión del horario. */
export type CambioEnFechaDTO = {
  id: string;
  /** `AAAA-MM-DD`. */
  fecha: string;
  tipo: 'CAMBIO' | 'RECUPERACION';
  sinAula: boolean;
  /** El aula de las demás semanas (vacío en una recuperación). */
  espaciosHabituales: EspacioAsignadoDTO[];
};

/** Una clase de un solo día en las vistas que no parten de sesiones (consulta e Informe). */
export type ClasePublicaEnFechaDTO = {
  fecha: string;
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
  tipo: 'CAMBIO' | 'RECUPERACION';
  sinAula: boolean;
  espacios: EspacioAsignadoDTO[];
};

export type EstadoClaseEnFecha = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'RETIRADA' | 'ANULADA';

export type ClaseEnFechaDTO = {
  id: string;
  tipo: 'CAMBIO' | 'RECUPERACION';
  estado: EstadoClaseEnFecha;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  motivo: string;
  motivoRechazo: string | null;
  sinAula: boolean;
  finalizada: boolean;
  urgente: boolean;
  creadaEn: string;
  seccionId: string;
  curso: { codigo: string; nombre: string };
  codigoSeccion: string;
  docente: string | null;
  pedidaPorDocente: boolean;
  alumnos: number;
  holgado: boolean;
  espacios: EspacioAsignadoDTO[];
  espaciosHabituales: EspacioAsignadoDTO[];
};

export type EspacioOpcionDTO = {
  espacioIds: string[];
  espacios: EspacioAsignadoDTO[];
  capacidad: number;
  holgado: boolean;
};

export type OpcionesClaseEnFechaDTO = {
  alumnos: number;
  urgente: boolean;
  docenteOcupado: string | null;
  alumnosConOtraClase: number;
  opciones: EspacioOpcionDTO[];
};

export type SeccionParaClaseDTO = {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: TipoEspacio;
  alumnos: number;
  primeraFecha: string;
  ultimaFecha: string | null;
  franjas: {
    horarioId: string;
    diaSemana: DiaSemana;
    horaInicio: string;
    horaFin: string;
    fechas: string[];
  }[];
};

export type ClasesEnFechaAdminDTO = {
  sinAula: ClaseEnFechaDTO[];
  pendientes: ClaseEnFechaDTO[];
  proximas: ClaseEnFechaDTO[];
  porDocente: { docente: string; total: number }[];
};

export type ClasesDeEspacioDTO = {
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
};

export type FranjaPedida = {
  seccionId: string;
  horarioId?: string;
  fecha: string;
  horaInicio?: string;
  horaFin?: string;
};
