import React, { useEffect, useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { generarCodigoTelegram } from '../../services/estudiante';
import type { CodigoTelegramDTO } from '../../types/perfil';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { clasesBoton } from '../ui/clasesBoton';

/**
 * ES-05: vincular Telegram con un código de un solo uso generado aquí. El bot nunca pide la clave:
 * el alumno toca el enlace (abre el bot con el código) o escribe el código de 6 dígitos en el chat.
 * El código vence a los 10 minutos; la cuenta regresiva lo dice.
 */

function segundosRestantes(venceEn: string, ahora: number): number {
  return Math.max(0, Math.floor((Date.parse(venceEn) - ahora) / 1000));
}

function textoTiempo(segundos: number): string {
  const m = Math.floor(segundos / 60);
  const s = String(segundos % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export const VincularTelegramConCodigo: React.FC<{ botUsername: string | null }> = ({
  botUsername,
}) => {
  const accion = useAccion();
  const [codigo, setCodigo] = useState<CodigoTelegramDTO | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    if (!codigo) return undefined;
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [codigo]);

  const generar = async () => {
    const r = await accion.ejecutar(() => generarCodigoTelegram(), { avisarError: true });
    if (r?.ok) {
      setAhora(Date.now());
      setCodigo(r.valor);
    }
  };

  const restantes = codigo ? segundosRestantes(codigo.venceEn, ahora) : 0;
  const vencido = codigo !== null && restantes === 0;

  return (
    <section
      aria-labelledby="titulo-como-vincular"
      className="rounded-2xl border border-saie-divider bg-white p-5 shadow-sm sm:p-6"
    >
      <h2 id="titulo-como-vincular" className="m-0 font-serif text-xl font-bold leading-7">
        Cómo vincular tu cuenta
      </h2>
      <p className="m-0 mt-2 text-sm text-saie-text">
        Genera un código de un solo uso y ábrelo en Telegram. El bot nunca te pedirá tu clave.
      </p>

      {codigo && !vencido ? (
        <div className="mt-4 flex flex-col gap-3">
          {codigo.enlace && (
            <a
              href={codigo.enlace}
              target="_blank"
              rel="noreferrer"
              className={clasesBoton('primario', 'md')}
            >
              Abrir el bot y vincular
            </a>
          )}
          <p className="m-0 text-sm text-saie-text">
            {codigo.enlace
              ? 'O escribe este código en el chat del bot'
              : 'Escribe este código en el chat del bot'}
            {botUsername && (
              <>
                {' ('}
                <a
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-saie-primary underline underline-offset-2"
                >
                  @{botUsername}
                </a>
                {')'}
              </>
            )}
            :
          </p>
          <code
            className="inline-block self-start rounded-lg bg-saie-canvas px-4 py-2 text-2xl font-semibold tracking-[0.3em] text-saie-text"
            data-testid="codigo-telegram"
          >
            {codigo.codigo}
          </code>
          <p className="m-0 text-sm text-saie-muted" aria-live="polite">
            Vence en {textoTiempo(restantes)}. Sirve una sola vez.
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-start gap-3">
          {vencido && <Aviso tono="advertencia">El código venció. Genera uno nuevo.</Aviso>}
          <Boton
            onClick={() => void generar()}
            cargando={accion.cargando}
            textoCargando="Generando…"
          >
            Generar código
          </Boton>
        </div>
      )}
    </section>
  );
};

export default VincularTelegramConCodigo;
