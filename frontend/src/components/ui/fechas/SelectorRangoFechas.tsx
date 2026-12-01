import React, { useCallback, useRef, useState } from 'react';
import { fechaDeIso, isoDeFecha } from '../../../utils/fechaCampo';
import { Boton } from '../Boton';
import { Calendario } from './Calendario';
import { IconoCalendario } from './IconoCalendario';
import { PanelFlotante } from './PanelFlotante';

const corta = (iso: string) =>
  fechaDeIso(iso)?.toLocaleDateString('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }) ?? '';

function textoDelRango(desde: string, hasta: string): string {
  if (!desde && !hasta) return 'Cualquier fecha';
  if (desde && desde === hasta) return corta(desde);
  if (desde && hasta) return `${corta(desde)} – ${corta(hasta)}`;
  return desde ? `Desde el ${corta(desde)}` : `Hasta el ${corta(hasta)}`;
}

/**
 * Un rango de fechas en un solo control de filtro: se marca el primer día y luego el último.
 * Con un solo día marcado se filtra desde ese día.
 */
export const SelectorRangoFechas: React.FC<{
  etiqueta: string;
  desde: string;
  hasta: string;
  onCambiar: (desde: string, hasta: string) => void;
  className?: string;
}> = ({ etiqueta, desde, hasta, onCambiar, className = '' }) => {
  const caja = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const cerrar = useCallback(() => setAbierto(false), []);
  const inicio = fechaDeIso(desde);
  const fin = fechaDeIso(hasta);
  const filtrado = Boolean(desde || hasta);
  const texto = textoDelRango(desde, hasta);

  const marcar = (dia: Date) => {
    const iso = isoDeFecha(dia);
    // Primer día (o rango ya completo): empieza uno nuevo. Segundo: lo cierra.
    if (!desde || hasta || iso < desde) {
      onCambiar(iso, '');
      return;
    }
    onCambiar(desde, iso);
    setAbierto(false);
    caja.current?.querySelector<HTMLElement>('button')?.focus();
  };

  return (
    <div ref={caja} className={className}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`${etiqueta}: ${texto}`}
        onClick={() => setAbierto((a) => !a)}
        className={`flex h-10 w-full min-w-48 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 text-left text-base transition-colors hover:bg-saie-canvas focus:border-saie-primary focus:outline-none focus:ring-3 focus:ring-saie-primary/20 sm:text-sm ${
          filtrado
            ? 'border-saie-primary bg-saie-primary/5 font-semibold text-saie-primary'
            : 'border-saie-border bg-white text-saie-text'
        }`}
      >
        <span className="truncate">{texto}</span>
        <IconoCalendario className="h-4 w-4 shrink-0 text-saie-muted" />
      </button>
      {abierto && (
        <PanelFlotante ancla={caja} onCerrar={cerrar} etiqueta={etiqueta}>
          <Calendario
            mode="range"
            autoFocus
            numberOfMonths={window.innerWidth >= 700 ? 2 : 1}
            showOutsideDays={false}
            defaultMonth={inicio}
            selected={inicio ? { from: inicio, to: fin ?? inicio } : undefined}
            onSelect={(_, dia) => marcar(dia)}
          />
          <div className="mt-2 flex items-center justify-between gap-4 border-t border-saie-divider pt-2">
            <p className="m-0 text-sm text-saie-muted" aria-live="polite">
              {desde && !hasta ? 'Marca el último día.' : texto}
            </p>
            <Boton
              variante="fantasma"
              tamano="sm"
              disabled={!filtrado}
              onClick={() => onCambiar('', '')}
            >
              Quitar fechas
            </Boton>
          </div>
        </PanelFlotante>
      )}
    </div>
  );
};

export default SelectorRangoFechas;
