import React, { useState } from 'react';
import LayoutEstudiante from '../components/estudiante/LayoutEstudiante';
import VincularTelegramConCodigo from '../components/estudiante/VincularTelegramConCodigo';
import { EstadoError } from '../components/ui/EstadoError';
import { EsqueletoCarga, Icono } from '../components/estudiante/ElementosHorario';
import { Boton } from '../components/ui/Boton';
import { DialogoConfirmacion } from '../components/ui/DialogoConfirmacion';
import { useAccion } from '../hooks/useAccion';
import { useCarga } from '../hooks/useCarga';
import { formatearFechaLarga, formatearFechaRelativa } from '../utils/fechas';
import { desvincularTelegram, obtenerTelegram } from '../services/estudiante';
import type { EstadoTelegramDTO } from '../types/perfil';

const TRAZO_TELEGRAM = 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z';

type Mensaje = { tipo: 'ok' | 'error'; texto: string } | null;

/** “hace 2 h” si fue hace menos de un día; si no, “1 de octubre de 2026” (hora de Lima). */
function fechaDeEstado(iso: string | null): string | null {
  const larga = formatearFechaLarga(iso);
  if (!larga || !iso) return null;
  const relativa = formatearFechaRelativa(iso);
  return relativa.startsWith('hace ') || relativa === 'ahora mismo' ? relativa : larga;
}

/**
 * Issue 3.28 / ES-05 — pantalla de avisos por Telegram. La vinculación usa un código de un solo
 * uso generado aquí (el bot nunca pide la clave); esta pantalla muestra el estado y permite
 * desvincular la cuenta sin salir de SAIE.
 */
export const TelegramAlumnoPage: React.FC = () => {
  const { datos, cargando, error, recargar } = useCarga(obtenerTelegram);
  // El estado local refleja la baja al instante; al reintentar se vuelve a leer del backend.
  const [estadoLocal, setEstadoLocal] = useState<EstadoTelegramDTO | null>(null);
  const estado = estadoLocal ?? datos;
  const [confirmando, setConfirmando] = useState(false);
  const { ejecutar } = useAccion();
  const [desvinculando, setDesvinculando] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  function reintentarCarga() {
    setEstadoLocal(null);
    recargar();
  }

  async function ejecutarBaja() {
    setDesvinculando(true);
    setMensaje(null);
    // El resultado se muestra en el bloque de mensaje de la pantalla, con su “Reintentar”.
    const resultado = await ejecutar(() => desvincularTelegram(), { avisarError: false });
    setDesvinculando(false);
    if (resultado?.ok) {
      setEstadoLocal(resultado.valor);
      setConfirmando(false);
      setMensaje({
        tipo: 'ok',
        texto:
          'Listo, ya no recibirás avisos por Telegram. Puedes volver a vincularte cuando quieras.',
      });
    } else if (resultado) {
      setMensaje({ tipo: 'error', texto: resultado.error });
    }
  }

  const fechaVinculacion = fechaDeEstado(estado?.fechaVinculacion ?? null);
  const fechaBaja = fechaDeEstado(estado?.fechaBaja ?? null);

  return (
    <LayoutEstudiante
      titulo="Avisos por Telegram"
      subtitulo="Recibe un aviso cuando cambie el aula o el laboratorio de una de tus clases."
    >
      {cargando && !estado ? (
        <EsqueletoCarga texto="Consultando tu vinculación…" forma="detalle" />
      ) : error && !estado ? (
        <EstadoError
          mensaje={`No pudimos consultar tu vinculación. ${error}`}
          onReintentar={reintentarCarga}
        />
      ) : (
        estado && (
          <>
            {error && (
              <EstadoError
                mensaje={`No pudimos actualizar tu vinculación. ${error}`}
                onReintentar={reintentarCarga}
              />
            )}

            <section
              aria-labelledby="titulo-telegram"
              className="rounded-2xl border border-saie-divider bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-saie-primary/10 text-saie-primary"
                  >
                    <Icono trazo={TRAZO_TELEGRAM} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 id="titulo-telegram" className="m-0 font-serif text-xl font-bold leading-7">
                      Tu cuenta de Telegram
                    </h2>
                    <p className="m-0 mt-1 text-sm text-saie-muted">
                      {estado.vinculado
                        ? 'Recibirás el aviso en cuanto cambie el aula o el laboratorio de una de tus clases.'
                        : 'Aún no recibes avisos por Telegram.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold ${
                    estado.vinculado
                      ? 'bg-saie-success-soft text-saie-success-strong'
                      : 'bg-saie-warning-soft text-saie-warning-strong'
                  }`}
                >
                  <span aria-hidden="true">{estado.vinculado ? '✓' : '•'}</span>
                  {estado.vinculado ? 'Vinculado' : 'Sin vincular'}
                </span>
              </div>

              <dl className="m-0 mt-4 grid gap-2 text-sm sm:grid-cols-2">
                {fechaVinculacion && (
                  <div>
                    <dt className="text-saie-muted">Vinculado el</dt>
                    <dd className="m-0 font-medium text-saie-text">{fechaVinculacion}</dd>
                  </div>
                )}
                {!estado.vinculado && fechaBaja && (
                  <div>
                    <dt className="text-saie-muted">Última baja</dt>
                    <dd className="m-0 font-medium text-saie-text">{fechaBaja}</dd>
                  </div>
                )}
              </dl>

              <div className="mt-5 border-t border-saie-divider pt-4">
                {estado.vinculado ? (
                  <>
                    <Boton
                      variante="cancelar"
                      tamano="sm"
                      onClick={() => {
                        setMensaje(null);
                        setConfirmando(true);
                      }}
                    >
                      Desvincular mi Telegram
                    </Boton>
                    <DialogoConfirmacion
                      abierto={confirmando}
                      titulo="¿Dejar de recibir avisos por Telegram?"
                      descripcion="Podrás volver a vincularte cuando quieras."
                      textoConfirmar="Sí, desvincular Telegram"
                      variante="peligro"
                      cargando={desvinculando}
                      textoCargando="Desvinculando…"
                      onConfirmar={ejecutarBaja}
                      onCancelar={() => setConfirmando(false)}
                    />
                  </>
                ) : estado.botUsername ? (
                  <p className="m-0 text-sm text-saie-muted">
                    Genera un código abajo para vincular tu cuenta.
                  </p>
                ) : (
                  <p className="m-0 text-sm text-saie-muted">
                    El enlace del bot no está configurado todavía. Pide a Coordinación el usuario
                    del bot.
                  </p>
                )}
              </div>
            </section>

            {mensaje && (
              <div
                role={mensaje.tipo === 'error' ? 'alert' : 'status'}
                className={`flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium ${
                  mensaje.tipo === 'error'
                    ? 'bg-saie-danger-soft text-saie-danger-strong'
                    : 'bg-saie-success-soft text-saie-success-strong'
                }`}
              >
                <span aria-hidden="true">{mensaje.tipo === 'error' ? '⚠' : '✓'}</span>
                <span className="min-w-0 flex-1">{mensaje.texto}</span>
                {mensaje.tipo === 'error' && (
                  <Boton
                    variante="peligro"
                    tamano="sm"
                    onClick={ejecutarBaja}
                    cargando={desvinculando}
                    textoCargando="Reintentando…"
                  >
                    Reintentar
                  </Boton>
                )}
              </div>
            )}

            {/* ES-05: se vincula con un código de un solo uso; el bot nunca pide la clave. */}
            {!estado.vinculado && <VincularTelegramConCodigo botUsername={estado.botUsername} />}

            <section
              aria-labelledby="titulo-comandos"
              className="rounded-2xl border border-saie-divider bg-white p-5 shadow-sm sm:p-6"
            >
              <h2 id="titulo-comandos" className="m-0 font-serif text-xl font-bold leading-7">
                Qué puedes consultar en el bot
              </h2>
              <ul className="m-0 mt-3 grid list-none gap-2 p-0 text-sm sm:grid-cols-2">
                <li>
                  <code className="font-semibold">/hoy</code> · Tus clases de hoy
                </li>
                <li>
                  <code className="font-semibold">/ahora</code> · Tu clase en curso o la siguiente
                </li>
                <li>
                  <code className="font-semibold">/horario</code> · Tu horario semanal
                </li>
                <li>
                  <code className="font-semibold">/baja</code> · Desvincular tu cuenta
                </li>
              </ul>
            </section>
          </>
        )
      )}
    </LayoutEstudiante>
  );
};

export default TelegramAlumnoPage;
