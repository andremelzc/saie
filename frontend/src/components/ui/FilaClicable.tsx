import React, { useEffect, useRef } from 'react';

/** Lo que dentro de una fila tiene su propia acción: pulsarlo no abre el detalle. */
const INTERACTIVOS = 'a, button, input, select, textarea, summary, label, [role="menu"]';

export interface FilaClicableProps {
  /** Abre el detalle de la fila. */
  onAbrir: () => void;
  /** La fila cuyo detalle está abierto (L-04): se marca y, si el foco estaba en otra fila, lo recibe. */
  seleccionada?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * T-08: la fila de una tabla del panel. Toda la fila abre el detalle; la vía del teclado es
 * `BotonFila` en la primera celda (foco y Enter). Las acciones extra van en `MenuAcciones` («⋯»),
 * que no abre la fila.
 */
export const FilaClicable: React.FC<FilaClicableProps> = ({
  onAbrir,
  seleccionada = false,
  className = '',
  children,
}) => {
  const fila = useRef<HTMLTableRowElement>(null);

  // L-04: al pasar de fila con ↑ / ↓ el foco acompaña a la fila elegida si estaba en la lista.
  useEffect(() => {
    if (!seleccionada || !fila.current) return;
    const activo = document.activeElement;
    const enOtraFila = activo?.closest('[data-fila-detalle]');
    if (enOtraFila && enOtraFila !== fila.current) {
      fila.current.querySelector<HTMLElement>('[data-abre-fila]')?.focus();
    }
    fila.current.scrollIntoView?.({ block: 'nearest' });
  }, [seleccionada]);

  return (
    <tr
      ref={fila}
      data-fila-detalle=""
      aria-current={seleccionada ? 'true' : undefined}
      onClick={(e) => {
        if ((e.target as Element).closest(INTERACTIVOS)) return;
        onAbrir();
      }}
      className={`cursor-pointer border-t border-saie-divider align-top transition-colors ${
        seleccionada
          ? 'bg-saie-primary/5 shadow-[inset_3px_0_0_var(--color-saie-primary)]'
          : 'hover:bg-saie-canvas'
      } ${className}`}
    >
      {children}
    </tr>
  );
};

/**
 * El nombre de la fila como botón: es lo que se alcanza con Tab y se abre con Enter. Para el
 * lector de pantalla añade «, ver detalle» (o `textoOculto`).
 */
export const BotonFila: React.FC<{
  onAbrir: () => void;
  children: React.ReactNode;
  textoOculto?: string;
  className?: string;
}> = ({ onAbrir, children, textoOculto = ', ver detalle', className = '' }) => (
  <button
    type="button"
    data-abre-fila=""
    onClick={onAbrir}
    className={`block cursor-pointer text-left font-semibold text-saie-text underline-offset-2 hover:underline ${className}`}
  >
    {children}
    <span className="sr-only">{textoOculto}</span>
  </button>
);

export default FilaClicable;
