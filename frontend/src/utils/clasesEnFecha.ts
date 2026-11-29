/** DO-12: cómo se escriben las clases de un solo día. */
import type { CambioEnFechaDTO, ClaseEnFechaDTO } from '../types/clasesEnFecha';
import type { DiaSemana, EspacioAsignadoDTO } from '../types/consulta';
import { formatearEspacios } from './etiquetas';
import { ETIQUETA_DIA, diaDeFecha } from './horario';

const MESES = [
  'ene.',
  'feb.',
  'mar.',
  'abr.',
  'may.',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'oct.',
  'nov.',
  'dic.',
];

/** «jueves 10 dic.» para una fecha `AAAA-MM-DD`. */
export function textoDeFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-').map(Number);
  // A mediodía UTC la fecha es la misma en Lima.
  const instante = new Date(Date.UTC(anio, mes - 1, dia, 17));
  return `${ETIQUETA_DIA[diaDeFecha(instante)].toLowerCase()} ${dia} ${MESES[mes - 1]}`;
}

const FORMATO_ISO_LIMA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** La fecha de un instante en Lima, `AAAA-MM-DD`. */
export const fechaIsoEnLima = (instante: Date): string => FORMATO_ISO_LIMA.format(instante);

/** La fecha `AAAA-MM-DD` que cae `dias` después (o antes, si es negativo). */
export function sumarDiasIso(iso: string, dias: number): string {
  const [anio, mes, dia] = iso.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

/** La próxima fecha de cada día de la semana a partir de un instante (hoy incluido). */
export function fechasDeLaSemana(desde: Date): Record<DiaSemana, string> {
  const fechas = {} as Record<DiaSemana, string>;
  for (let n = 0; n < 7; n += 1) {
    const instante = new Date(desde.getTime() + n * 24 * 60 * 60 * 1000);
    fechas[diaDeFecha(instante)] = fechaIsoEnLima(instante);
  }
  return fechas;
}

export const lugarDe = (espacios: EspacioAsignadoDTO[]): string =>
  formatearEspacios(espacios, 'largo') || 'sin aula';

/** La marca que acompaña a una clase que ese día es distinta. */
export function textoDeCambio(cambio: CambioEnFechaDTO): string {
  const fecha = textoDeFecha(cambio.fecha);
  if (cambio.sinAula) {
    return `El ${fecha} se quedó sin aula; Coordinación la está buscando.`;
  }
  if (cambio.tipo === 'RECUPERACION') return `Recuperación, solo el ${fecha}`;
  const habitual =
    cambio.espaciosHabituales.length > 0
      ? ` Las demás semanas: ${lugarDe(cambio.espaciosHabituales)}.`
      : '';
  return `Cambio de aula solo el ${fecha}${habitual}`;
}

/** «Jueves 10 dic., 18:00–20:00». */
export function cuandoDeClase(c: { fecha: string; horaInicio: string; horaFin: string }): string {
  const fecha = textoDeFecha(c.fecha);
  return `${fecha.charAt(0).toUpperCase()}${fecha.slice(1)}, ${c.horaInicio}–${c.horaFin}`;
}

/** El antes y el después: «Aula 201 · Nuevo Pabellón, piso 2 → Lab 04 …». */
export function antesYDespues(c: ClaseEnFechaDTO): string {
  const nuevo = c.sinAula ? 'sin aula' : lugarDe(c.espacios);
  return c.tipo === 'RECUPERACION' ? nuevo : `${lugarDe(c.espaciosHabituales)} → ${nuevo}`;
}

export const TIPO_CLASE_FECHA: Record<ClaseEnFechaDTO['tipo'], string> = {
  CAMBIO: 'Cambio de aula',
  RECUPERACION: 'Recuperación',
};
