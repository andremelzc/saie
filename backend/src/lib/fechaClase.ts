import { DiaSemana } from '@prisma/client';
import { minutosDesdeHora, nombreDia, ORDEN_DIAS } from './horario';

/**
 * DO-12: fechas de las clases de un solo día. Una fecha se escribe `AAAA-MM-DD` y se guarda como
 * `@db.Date` (medianoche UTC); las horas son de Lima, que no cambia de horario (UTC-5).
 */

export const aFechaDb = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

export const isoDeFechaDb = (fecha: Date): string => fecha.toISOString().slice(0, 10);

/**
 * «2026-02-31» no es una fecha: `new Date` la corre al 3 de marzo sin avisar. Es válida solo si
 * vuelve igual.
 */
export function esFechaValida(iso: string): boolean {
  const fecha = aFechaDb(iso);
  return !Number.isNaN(fecha.getTime()) && isoDeFechaDb(fecha) === iso;
}

const FORMATO_ISO_LIMA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** La fecha de un instante en Lima: «2026-12-10». */
export const isoEnLima = (instante: Date): string => FORMATO_ISO_LIMA.format(instante);

export function sumarDias(iso: string, dias: number): string {
  const fecha = aFechaDb(iso);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return isoDeFechaDb(fecha);
}

export function diaDeISO(iso: string): DiaSemana {
  // `ORDEN_DIAS` empieza en lunes; `getUTCDay` en domingo.
  return ORDEN_DIAS[(aFechaDb(iso).getUTCDay() + 6) % 7];
}

export function instanteEnLima(iso: string, hora: string): Date {
  return new Date(`${iso}T${hora.slice(0, 5)}:00-05:00`);
}

export function yaTermino(iso: string, horaFin: string, ahora: Date): boolean {
  return instanteEnLima(iso, horaFin).getTime() <= ahora.getTime();
}

/** Con menos de este margen (o ya empezada), un pedido es urgente. */
export const MARGEN_URGENTE_MS = 2 * 60 * 60 * 1000;

export function esUrgente(iso: string, horaInicio: string, ahora: Date): boolean {
  return instanteEnLima(iso, horaInicio).getTime() - ahora.getTime() < MARGEN_URGENTE_MS;
}

/** La próxima fecha en que se dicta una franja semanal que todavía no terminó. */
export function proximaFechaDeClase(
  franja: { diaSemana: DiaSemana; horaFin: string },
  ahora: Date,
): string {
  const hoy = isoEnLima(ahora);
  for (let n = 0; n < 7; n += 1) {
    const fecha = sumarDias(hoy, n);
    if (diaDeISO(fecha) !== franja.diaSemana) continue;
    return yaTermino(fecha, franja.horaFin, ahora) ? sumarDias(fecha, 7) : fecha;
  }
  return hoy;
}

/** Las fechas de un día de la semana entre dos fechas (ambas incluidas), hasta `maximo`. */
export function fechasDeDia(
  dia: DiaSemana,
  desde: string,
  hasta: string | null,
  maximo: number,
): string[] {
  const fechas: string[] = [];
  for (let n = 0; fechas.length < maximo && n < 7 * (maximo + 1); n += 1) {
    const fecha = sumarDias(desde, n);
    if (hasta && fecha > hasta) break;
    if (diaDeISO(fecha) === dia) fechas.push(fecha);
  }
  return fechas;
}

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

/** «jueves 10 dic.». */
export function textoFecha(iso: string): string {
  const fecha = aFechaDb(iso);
  return `${nombreDia(diaDeISO(iso)).toLowerCase()} ${fecha.getUTCDate()} ${MESES[fecha.getUTCMonth()]}`;
}

/** Dos franjas de un mismo día se cruzan (una que termina cuando otra empieza, no). */
export function seCruzanHoras(
  a: { horaInicio: string; horaFin: string },
  b: { horaInicio: string; horaFin: string },
): boolean {
  return (
    Math.max(minutosDesdeHora(a.horaInicio), minutosDesdeHora(b.horaInicio)) <
    Math.min(minutosDesdeHora(a.horaFin), minutosDesdeHora(b.horaFin))
  );
}
