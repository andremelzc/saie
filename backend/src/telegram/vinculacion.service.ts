import { createHash, randomInt } from 'crypto';
import { PrismaClient } from '@prisma/client';

export type ResultadoVinculacion =
  | { resultado: 'VINCULADO'; nombre: string }
  | { resultado: 'CODIGO_INVALIDO' }
  | { resultado: 'CHAT_EN_USO' };

/** ES-05: el código de vinculación vence a los 10 minutos. */
export const MINUTOS_VIGENCIA_CODIGO = 10;
const DIGITOS_CODIGO = 6;

/** ES-05: se guarda solo el hash del código. */
export function hashCodigoVinculacion(codigo: string): string {
  return createHash('sha256').update(codigo).digest('hex');
}

/** `true` si el texto tiene la forma de un código de vinculación (6 dígitos). */
export function esCodigoVinculacion(texto: string): boolean {
  return new RegExp(`^\\d{${DIGITOS_CODIGO}}$`).test(texto.trim());
}

export interface CodigoVinculacionGenerado {
  codigo: string;
  venceEn: Date;
}

/**
 * ES-05: genera para el alumno un código de un solo uso. Reemplaza el que tuviera; los vencidos de
 * cualquier alumno se borran. Se reintenta si el hash coincide con otro código vigente.
 */
export async function generarCodigoVinculacion(
  alumnoId: string,
  prisma: Pick<PrismaClient, 'codigoVinculacionTelegram'>,
  ahora: Date = new Date(),
): Promise<CodigoVinculacionGenerado> {
  await prisma.codigoVinculacionTelegram.deleteMany({ where: { venceEn: { lte: ahora } } });
  const venceEn = new Date(ahora.getTime() + MINUTOS_VIGENCIA_CODIGO * 60_000);
  for (let intento = 0; intento < 5; intento++) {
    const codigo = String(randomInt(10 ** DIGITOS_CODIGO)).padStart(DIGITOS_CODIGO, '0');
    const codigoHash = hashCodigoVinculacion(codigo);
    const ocupado = await prisma.codigoVinculacionTelegram.findUnique({ where: { codigoHash } });
    if (ocupado && ocupado.alumnoId !== alumnoId) continue;
    await prisma.codigoVinculacionTelegram.upsert({
      where: { alumnoId },
      create: { alumnoId, codigoHash, venceEn },
      update: { codigoHash, venceEn, creadoEn: ahora },
    });
    return { codigo, venceEn };
  }
  throw new Error('No se pudo generar un código de vinculación libre');
}

export interface EstadoVinculacionAlumno {
  activo: boolean;
  fechaVinculacion: Date | null;
  fechaBaja: Date | null;
}

/**
 * Issue 3.25 / ES-05: vincula un chat de Telegram con el alumno dueño de un código de un solo uso
 * generado en el portal. El bot nunca pide la clave. Un código vencido, ya usado o inexistente
 * responde lo mismo (`CODIGO_INVALIDO`).
 *
 * - Un chat activo de otro alumno no se pisa: devuelve `CHAT_EN_USO` (debe darse de baja antes).
 * - Un chat que quedó inactivo de otro alumno se libera, porque `chat_id` es único.
 * - Si el alumno ya tenía una fila (activa o de baja) se reutiliza y se reactiva: `alumno_id`
 *   es único, así nunca hay dos vinculaciones activas del mismo alumno.
 */
export async function vincularChat(
  chatId: string,
  codigo: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ResultadoVinculacion> {
  const vigente = await prisma.codigoVinculacionTelegram.findUnique({
    where: { codigoHash: hashCodigoVinculacion(codigo.trim()) },
    include: { alumno: true },
  });
  if (!vigente || vigente.venceEn <= ahora) {
    return { resultado: 'CODIGO_INVALIDO' };
  }
  const alumno = vigente.alumno;

  return prisma.$transaction(async (tx) => {
    // Un solo uso: el código se borra en la misma transacción que vincula. Si otro mensaje ya lo
    // usó, el borrado no encuentra la fila y no se vincula dos veces.
    const { count } = await tx.codigoVinculacionTelegram.deleteMany({ where: { id: vigente.id } });
    if (count === 0) return { resultado: 'CODIGO_INVALIDO' as const };

    const enElChat = await tx.vinculacionTelegram.findUnique({ where: { chatId } });
    if (enElChat && enElChat.alumnoId !== alumno.id) {
      if (enElChat.activo) {
        return { resultado: 'CHAT_EN_USO' as const };
      }
      await tx.vinculacionTelegram.delete({ where: { id: enElChat.id } });
    }

    await tx.vinculacionTelegram.upsert({
      where: { alumnoId: alumno.id },
      create: { alumnoId: alumno.id, chatId },
      update: { chatId, activo: true, fechaVinculacion: new Date(), fechaBaja: null },
    });
    return { resultado: 'VINCULADO' as const, nombre: alumno.nombre };
  });
}

/** Da de baja la vinculación activa de un chat. `false` si no había ninguna activa. */
export async function desvincularChat(
  chatId: string,
  prisma: Pick<PrismaClient, 'vinculacionTelegram'>,
): Promise<boolean> {
  const { count } = await prisma.vinculacionTelegram.updateMany({
    where: { chatId, activo: true },
    data: { activo: false, fechaBaja: new Date() },
  });
  return count > 0;
}

/**
 * Issue 3.28: estado de la vinculación del alumno. Devuelve la fila (activa o de baja) o `null`
 * si nunca vinculó su cuenta. El alumno se identifica por el id de su cuenta autenticada.
 */
export async function obtenerVinculacionDeAlumno(
  alumnoId: string,
  prisma: Pick<PrismaClient, 'vinculacionTelegram'>,
): Promise<EstadoVinculacionAlumno | null> {
  const vinculacion = await prisma.vinculacionTelegram.findUnique({ where: { alumnoId } });
  if (!vinculacion) return null;
  return {
    activo: vinculacion.activo,
    fechaVinculacion: vinculacion.fechaVinculacion,
    fechaBaja: vinculacion.fechaBaja,
  };
}

/**
 * Issue 3.28: baja (desactivación) de la vinculación del propio alumno. Idempotente: si no había
 * ninguna activa, no cambia nada y devuelve `false`.
 */
export async function desvincularPorAlumno(
  alumnoId: string,
  prisma: Pick<PrismaClient, 'vinculacionTelegram'>,
): Promise<boolean> {
  const { count } = await prisma.vinculacionTelegram.updateMany({
    where: { alumnoId, activo: true },
    data: { activo: false, fechaBaja: new Date() },
  });
  return count > 0;
}
