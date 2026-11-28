import { PrismaClient } from '@prisma/client';
import { ClienteTelegram } from './cliente';
import { LimitadorIntentos } from './limitador';
import { desvincularChat, esCodigoVinculacion, vincularChat } from './vinculacion.service';
import { ActualizacionesVistas } from './actualizacionesVistas';
import {
  consultarClaseActual,
  consultarClasesHoy,
  consultarHorarioSemanal,
} from './consultasBot.service';

/** Lo mínimo que SAIE lee de una actualización de Telegram. */
export interface ActualizacionTelegram {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat: { id: number; type: string };
  };
}

export interface DependenciasBot {
  prisma: PrismaClient;
  cliente: ClienteTelegram;
  limitador: LimitadorIntentos;
  /** Issue 3.64: descarta las actualizaciones que Telegram entrega repetidas. */
  vistas?: ActualizacionesVistas;
}

export const MENSAJES = {
  bienvenida:
    'Hola, soy el bot de avisos de SAIE.\n\n' +
    'Para vincular tu cuenta, entra a SAIE, abre Telegram en tu perfil y pulsa «Generar código». ' +
    'Toca el enlace que aparece o escríbeme aquí el código de 6 dígitos. Nunca te pediré tu clave.\n\n' +
    'Una vez vinculado, podrás consultar:\n' +
    '• /hoy — Tus clases de hoy\n' +
    '• /ahora — Tu clase actual o la siguiente\n' +
    '• /horario — Tu horario semanal completo\n' +
    '• /baja — Dejar de recibir avisos',
  vinculado: (nombre: string) =>
    `Listo, ${nombre}. Tu Telegram quedó vinculado con éxito.\n\n` +
    'Puedes consultar:\n' +
    '• /hoy — Tus clases de hoy\n' +
    '• /ahora — Tu clase en este momento\n' +
    '• /horario — Tu horario semanal\n' +
    '• /baja — Desvincular tu cuenta',
  // Mismo texto para un código vencido, usado o inexistente.
  codigoInvalido:
    'Ese código no es válido o ya venció. Genera uno nuevo en SAIE (Perfil → Telegram) e inténtalo de nuevo.',
  // ES-05: si alguien envía su código y su clave, no se verifica nada y se borra el mensaje.
  noEnviesClave:
    'Borré tu mensaje: no envíes tu clave por chat. Para vincular tu cuenta, entra a SAIE, ' +
    'abre Telegram en tu perfil y pulsa «Generar código».',
  bloqueado: (segundos: number) =>
    `Demasiados intentos. Vuelve a intentarlo en ${Math.ceil(segundos / 60)} minuto(s).`,
  chatEnUso:
    'Este Telegram ya está vinculado a una cuenta. Envía /baja para desvincularla y luego ' +
    'vuelve a enviar el código de vinculación.',
  baja: 'Listo, ya no recibirás avisos. Puedes volver a vincularte cuando quieras.',
  sinVinculacion: 'No tenías una vinculación activa en este chat.',
  noEntendido:
    'No entendí ese mensaje.\n\n' +
    'Comandos disponibles:\n' +
    '• /hoy — Clases de hoy\n' +
    '• /ahora — Clase en curso o siguiente\n' +
    '• /horario — Horario de la semana\n' +
    '• /baja — Desvincularte\n\n' +
    'Si aún no te has vinculado, genera un código en SAIE (Perfil → Telegram) y envíamelo.',
};

/** `/baja@mi_bot argumentos` -> `/baja` */
function comandoDe(texto: string): string | null {
  if (!texto.startsWith('/')) return null;
  return texto.split(/\s/)[0].split('@')[0].toLowerCase();
}

/** ES-05: un mensaje de dos palabras que no es comando parece «código clave»; nunca se verifica. */
function pareceCredenciales(texto: string): boolean {
  return !texto.startsWith('/') && texto.trim().split(/\s+/).length === 2;
}

/** `/start 123456` (enlace t.me) o un mensaje con solo el código: el código de vinculación. */
function codigoDe(texto: string, comando: string | null): string | null {
  const candidato = comando === '/start' ? texto.trim().split(/\s+/)[1] : texto.trim();
  return candidato && esCodigoVinculacion(candidato) ? candidato : null;
}

/** Un fallo al borrar o responder no debe tumbar el procesamiento: se ignora. */
async function ignorandoErrores(tarea: Promise<void>): Promise<void> {
  try {
    await tarea;
  } catch {
    /* sin acción: ver comentario de la función */
  }
}

/**
 * Issue 3.25 / ES-05: procesa una actualización del webhook de Telegram. Atiende `/start` (con el
 * código de vinculación, si llega por el enlace), `/ayuda`, `/baja`, `/hoy`, `/ahora`, `/horario`
 * y un mensaje con solo el código de 6 dígitos. Solo conversaciones privadas.
 *
 * - El bot nunca pide ni verifica la clave. Si alguien la envía («código clave»), se borra el
 *   mensaje y se le explica cómo vincular con el código.
 * - Código inválido: respuesta genérica y se cuenta el fallo; tras varios, el chat se bloquea un
 *   tiempo (el bloqueo se informa sin verificar nada más).
 */
export async function procesarActualizacion(
  actualizacion: ActualizacionTelegram,
  { prisma, cliente, limitador, vistas }: DependenciasBot,
): Promise<void> {
  if (vistas?.yaVista(actualizacion.update_id)) return;

  const mensaje = actualizacion.message;
  if (!mensaje?.text || mensaje.chat.type !== 'private') return;

  const chatId = String(mensaje.chat.id);
  const responder = (texto: string) => ignorandoErrores(cliente.enviarMensaje(chatId, texto));

  const comando = comandoDe(mensaje.text);
  const codigo = codigoDe(mensaje.text, comando);
  if (codigo) {
    const espera = limitador.segundosDeBloqueo(chatId);
    if (espera !== null) {
      await responder(MENSAJES.bloqueado(espera));
      return;
    }
    const vinculacion = await vincularChat(chatId, codigo, prisma);
    if (vinculacion.resultado === 'VINCULADO') {
      limitador.limpiar(chatId);
      await responder(MENSAJES.vinculado(vinculacion.nombre));
    } else if (vinculacion.resultado === 'CHAT_EN_USO') {
      await responder(MENSAJES.chatEnUso);
    } else {
      limitador.registrarFallo(chatId);
      await responder(MENSAJES.codigoInvalido);
    }
    return;
  }
  if (comando === '/start' || comando === '/ayuda' || comando === '/help') {
    await responder(MENSAJES.bienvenida);
    return;
  }
  if (comando === '/baja' || comando === '/stop') {
    const habia = await desvincularChat(chatId, prisma);
    await responder(habia ? MENSAJES.baja : MENSAJES.sinVinculacion);
    return;
  }
  if (comando === '/hoy') {
    const respuesta = await consultarClasesHoy(chatId, prisma);
    await responder(respuesta);
    return;
  }
  if (comando === '/ahora') {
    const respuesta = await consultarClaseActual(chatId, prisma);
    await responder(respuesta);
    return;
  }
  if (comando === '/horario') {
    const respuesta = await consultarHorarioSemanal(chatId, prisma);
    await responder(respuesta);
    return;
  }

  if (pareceCredenciales(mensaje.text)) {
    // Puede llevar una clave: se borra del chat y no se verifica nada.
    await ignorandoErrores(cliente.borrarMensaje(chatId, mensaje.message_id));
    await responder(MENSAJES.noEnviesClave);
    return;
  }

  await responder(MENSAJES.noEntendido);
}
