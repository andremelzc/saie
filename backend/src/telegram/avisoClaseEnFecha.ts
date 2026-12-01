import { PrismaClient } from '@prisma/client';
import { ClaseEnFechaEvento } from '../events/tipos';
import { esUrgente, isoDeFechaDb, isoEnLima, textoFecha } from '../lib/fechaClase';
import { formatearEspacios } from '../lib/formatoEspacio';
import { logger } from '../lib/logger';
import {
  ClaseConDetalle,
  espaciosDeClase,
  franjaDeClase,
  INCLUIR_CLASE_EN_FECHA,
} from '../services/aulaEnFecha.service';
import { ClienteTelegram } from './cliente';
import { ColaEnvios, colaEnvios } from './cola';
import { enviarConReintentos } from './notificador';
import { rotuloClasePorCodigo } from '../lib/clasesAgrupadas';

/**
 * DO-12: avisos de las clases de un solo día. Solo clases y aulas: nunca datos de salud (RNF-11).
 */

interface Dependencias {
  prisma: PrismaClient;
  cliente: ClienteTelegram;
  cola?: ColaEnvios;
  esperar?: (ms: number) => Promise<void>;
  ahora?: Date;
}

/** Chat de Coordinación para los pedidos urgentes; sin la variable no se avisa. */
export const chatDeCoordinacion = (): string | null =>
  process.env.TELEGRAM_CHAT_COORDINACION?.trim() || null;

function curso(c: ClaseConDetalle): string {
  return `${c.seccion.curso.nombre} (${rotuloClasePorCodigo(c.seccion.codigoSeccion)})`;
}

/** “hoy 18:00” o “jueves 10 dic. 18:00–20:00”. */
function cuando(c: ClaseConDetalle, ahora: Date): string {
  const fecha = isoDeFechaDb(c.fecha);
  const { horaInicio, horaFin } = franjaDeClase(c);
  return fecha === isoEnLima(ahora)
    ? `hoy ${horaInicio}`
    : `${textoFecha(fecha)} ${horaInicio}–${horaFin}`;
}

const lugar = (c: ClaseConDetalle): string =>
  formatearEspacios(espaciosDeClase(c), 'largo') || 'sin aula por ahora';

/** El mensaje para los alumnos; `null` si el suceso no les cambia nada. */
export function mensajeParaAlumnos(
  c: ClaseConDetalle,
  suceso: ClaseEnFechaEvento['suceso'],
  ahora: Date = new Date(),
): string | null {
  const fecha = isoDeFechaDb(c.fecha);
  const aviso = esUrgente(fecha, franjaDeClase(c).horaInicio, ahora) ? '⚠️ ' : '';
  if (suceso === 'ANULADA') {
    return c.horarioId
      ? `${aviso}Tu clase de ${cuando(c, ahora)} de ${curso(c)} vuelve a su aula habitual.`
      : `${aviso}Se anuló la recuperación de ${curso(c)} del ${cuando(c, ahora)}.`;
  }
  // Un cambio pendiente todavía no se muestra: perder o ganar aula solo importa si está aprobado.
  const aprobada = c.estado === 'APROBADA';
  if (suceso === 'SIN_AULA' && aprobada) {
    return `${aviso}Tu clase de ${cuando(c, ahora)} de ${curso(c)} se quedó sin aula. Coordinación la está buscando.`;
  }
  if ((suceso === 'APROBADA' || suceso === 'REUBICADA') && aprobada) {
    return c.horarioId
      ? `${aviso}Tu clase de ${cuando(c, ahora)} de ${curso(c)} cambió de aula: ahora es en ${lugar(c)}.`
      : `${aviso}Recuperación de ${curso(c)}: ${cuando(c, ahora)}, en ${lugar(c)}.`;
  }
  return null;
}

/**
 * Manejador de `clase.enFecha`: avisa a Coordinación (pedido urgente o clase sin aula) y a los
 * alumnos con Telegram vinculado cuando les cambia el aula de un día. El docente lo ve en el portal:
 * solo los alumnos pueden vincular Telegram.
 */
export async function avisarClaseEnFecha(
  { claseEnFechaId, suceso }: ClaseEnFechaEvento,
  { prisma, cliente, cola = colaEnvios, esperar, ahora = new Date() }: Dependencias,
): Promise<number> {
  const clase = await prisma.claseEnFecha.findUnique({
    where: { id: claseEnFechaId },
    include: INCLUIR_CLASE_EN_FECHA,
  });
  if (!clase) return 0;
  let enviados = 0;
  const enviar = async (chatId: string, texto: string) => {
    const resultado = await enviarConReintentos(cliente, chatId, texto, cola, esperar);
    if (resultado === 'ENVIADO') enviados += 1;
    else logger.warn({ resultado }, 'No se pudo avisar por Telegram de una clase de un solo día');
  };

  const coordinacion = chatDeCoordinacion();
  if (coordinacion && (suceso === 'URGENTE' || suceso === 'SIN_AULA')) {
    await enviar(
      coordinacion,
      suceso === 'URGENTE'
        ? `⚠️ Pedido urgente: ${curso(clase)}, ${cuando(clase, ahora)}, pide ${lugar(clase)}. Motivo: ${clase.motivo}. Resuélvelo en SAIE, “Solicitudes de aula”.`
        : `La clase de un solo día de ${curso(clase)}, ${cuando(clase, ahora)}, se quedó sin aula. Revísala en SAIE, “Solicitudes de aula”.`,
    );
  }

  const paraAlumnos = mensajeParaAlumnos(clase, suceso, ahora);
  if (paraAlumnos) {
    const vinculaciones = await prisma.vinculacionTelegram.findMany({
      where: { activo: true, alumno: { matriculas: { some: { seccionId: clase.seccionId } } } },
      select: { chatId: true },
    });
    for (const { chatId } of vinculaciones) await enviar(chatId, paraAlumnos);
  }
  return enviados;
}
