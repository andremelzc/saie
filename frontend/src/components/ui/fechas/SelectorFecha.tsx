import React, { useCallback, useId, useRef, useState } from 'react';
import {
  conBarras,
  fechaDeIso,
  isoDeFecha,
  isoDeTexto,
  textoDeCampo,
} from '../../../utils/fechaCampo';
import { CLASE_AYUDA, CLASE_CAMPO, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../campos';
import { IconoCalendario } from './IconoCalendario';
import { Calendario } from './Calendario';
import { PanelFlotante } from './PanelFlotante';

export interface SelectorFechaProps {
  etiqueta: React.ReactNode;
  /** `AAAA-MM-DD`, o cadena vacía. */
  valor: string;
  onCambiar: (valor: string) => void;
  min?: string;
  max?: string;
  /** Elegir mes y año en la cabecera, para fechas lejanas (nacimiento). */
  conAnios?: boolean;
  /** 40 px y letra de 14 px, como en filtros y modales. */
  compacto?: boolean;
  ayuda?: React.ReactNode;
  /** Error que llega del formulario; sustituye a la ayuda. */
  error?: string | null;
  /** Marca el campo como inválido cuando el texto del error se muestra fuera. */
  invalido?: boolean;
  descritoPor?: string;
  id?: string;
  nombre?: string;
  autoComplete?: string;
  obligatorio?: boolean;
  deshabilitado?: boolean;
  className?: string;
  /** Clases del campo, cuando una pantalla tiene su propio estilo (consulta pública). */
  claseCampo?: string;
}

/**
 * Campo de fecha: se puede escribir (dd/mm/aaaa) o elegir en el calendario. Sustituye al
 * `<input type="date">`, cuyo aspecto depende del navegador.
 */
export const SelectorFecha: React.FC<SelectorFechaProps> = ({
  etiqueta,
  valor,
  onCambiar,
  min,
  max,
  conAnios = false,
  compacto = false,
  ayuda,
  error,
  invalido,
  descritoPor,
  id,
  nombre,
  autoComplete = 'off',
  obligatorio,
  deshabilitado,
  className = '',
  claseCampo,
}) => {
  const propio = useId();
  const idCampo = id ?? propio;
  const idError = `${idCampo}-error`;
  const idAyuda = `${idCampo}-ayuda`;
  const caja = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const cerrar = useCallback(() => setAbierto(false), []);
  // Lo escrito a medias vale mientras el valor siga siendo el que dejó esa escritura.
  const [borrador, setBorrador] = useState<{ texto: string; de: string } | null>(null);
  const [errorPropio, setErrorPropio] = useState<string | null>(null);
  const texto = borrador && borrador.de === valor ? borrador.texto : textoDeCampo(valor);

  const fueraDeRango = (iso: string): string | null => {
    if (min && iso < min) return `Elige una fecha desde el ${textoDeCampo(min)}.`;
    if (max && iso > max) return `Elige una fecha hasta el ${textoDeCampo(max)}.`;
    return null;
  };

  const escribir = (nuevo: string) => {
    const completo = conBarras(nuevo, texto);
    const iso = isoDeTexto(completo);
    const fuera = iso ? fueraDeRango(iso) : null;
    const emitido = iso && !fuera ? iso : '';
    setBorrador({ texto: completo, de: emitido });
    setErrorPropio(fuera);
    if (emitido !== valor) onCambiar(emitido);
  };

  const salir = () => {
    if (texto && !isoDeTexto(texto)) setErrorPropio('Escribe la fecha como dd/mm/aaaa.');
  };

  const mensaje = error ?? errorPropio;
  const elegida = fechaDeIso(valor);
  const desde = min ? fechaDeIso(min) : undefined;
  const hasta = max ? fechaDeIso(max) : undefined;
  const hoy = new Date();

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={idCampo} className={CLASE_ETIQUETA}>
        {etiqueta}
      </label>
      <div ref={caja} className="relative">
        <input
          id={idCampo}
          name={nombre}
          type="text"
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder="dd/mm/aaaa"
          value={texto}
          disabled={deshabilitado}
          aria-required={obligatorio || undefined}
          aria-invalid={invalido || mensaje ? true : undefined}
          aria-describedby={descritoPor ?? (mensaje ? idError : ayuda ? idAyuda : undefined)}
          onChange={(e) => escribir(e.target.value)}
          onBlur={salir}
          className={`${claseCampo ?? (compacto ? CLASE_CAMPO_FILTRO : CLASE_CAMPO)} pr-12! tabular-nums ${
            mensaje ? 'border-saie-danger!' : ''
          }`}
        />
        <button
          type="button"
          aria-label="Abrir calendario"
          aria-haspopup="dialog"
          aria-expanded={abierto}
          disabled={deshabilitado}
          onClick={() => setAbierto((a) => !a)}
          className="absolute right-0.5 top-1/2 inline-flex h-9 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-saie-primary hover:bg-saie-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <IconoCalendario />
        </button>
        {abierto && (
          <PanelFlotante ancla={caja} onCerrar={cerrar} etiqueta="Calendario">
            <Calendario
              mode="single"
              autoFocus
              selected={elegida}
              defaultMonth={elegida ?? (desde && desde > hoy ? desde : hoy)}
              onSelect={(_, dia) => {
                setBorrador(null);
                setErrorPropio(null);
                onCambiar(isoDeFecha(dia));
                setAbierto(false);
                caja.current?.querySelector<HTMLElement>('button')?.focus();
              }}
              disabled={[
                ...(desde ? [{ before: desde }] : []),
                ...(hasta ? [{ after: hasta }] : []),
              ]}
              {...(conAnios
                ? {
                    captionLayout: 'dropdown' as const,
                    startMonth: desde ?? new Date(hoy.getFullYear() - 90, 0),
                    endMonth: hasta ?? new Date(hoy.getFullYear() + 10, 11),
                  }
                : { startMonth: desde, endMonth: hasta })}
            />
          </PanelFlotante>
        )}
      </div>
      {mensaje ? (
        <p id={idError} role="alert" className="m-0 text-sm font-medium text-saie-danger-strong">
          {mensaje}
        </p>
      ) : (
        ayuda && (
          <p id={idAyuda} className={CLASE_AYUDA}>
            {ayuda}
          </p>
        )
      )}
    </div>
  );
};

export default SelectorFecha;
