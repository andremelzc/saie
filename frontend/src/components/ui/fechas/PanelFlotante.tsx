import React, { useEffect, useLayoutEffect, useRef } from 'react';

const MARGEN = 8;

/**
 * La tarjeta del calendario, junto a su campo. Usa la capa superior del navegador (`popover`), así
 * no la recorta el desplazamiento de un modal, y se queda dentro de su árbol: el foco atrapado y
 * el «clic fuera» siguen funcionando. Se abre abajo o, si no cabe, arriba.
 */
export const PanelFlotante: React.FC<{
  ancla: React.RefObject<HTMLElement | null>;
  onCerrar: () => void;
  etiqueta: string;
  children: React.ReactNode;
}> = ({ ancla, onCerrar, etiqueta, children }) => {
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const nodo = panel.current;
    if (!nodo) return;
    nodo.showPopover?.();
    const colocar = () => {
      const campo = ancla.current?.getBoundingClientRect();
      if (!campo) return;
      const { offsetWidth: ancho, offsetHeight: alto } = nodo;
      const abajo = campo.bottom + 4;
      const cabeAbajo = abajo + alto <= window.innerHeight - MARGEN;
      const arriba = Math.max(MARGEN, campo.top - 4 - alto);
      const izquierda = Math.min(campo.left, window.innerWidth - ancho - MARGEN);
      nodo.style.top = `${cabeAbajo ? abajo : arriba}px`;
      nodo.style.left = `${Math.max(MARGEN, izquierda)}px`;
    };
    colocar();
    // Al cambiar de mes cambia el alto; al desplazar la página, la posición del campo.
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(colocar);
    observador?.observe(nodo);
    window.addEventListener('resize', colocar);
    window.addEventListener('scroll', colocar, true);
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', colocar);
      window.removeEventListener('scroll', colocar, true);
    };
  }, [ancla]);

  // Un clic fuera del campo y de la tarjeta la cierra.
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      const destino = e.target as Node;
      if (!panel.current?.contains(destino) && !ancla.current?.contains(destino)) onCerrar();
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [ancla, onCerrar]);

  return (
    <div
      ref={panel}
      popover="manual"
      role="dialog"
      aria-label={etiqueta}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Escape cierra solo el calendario, no el modal que lo contiene.
        e.preventDefault();
        e.stopPropagation();
        onCerrar();
        ancla.current?.querySelector<HTMLElement>('button')?.focus();
      }}
      className="fixed inset-auto z-50 m-0 max-h-[calc(100vh-1rem)] w-max max-w-[calc(100vw-1rem)] overflow-visible rounded-xl border border-saie-border bg-white p-3 text-saie-text shadow-lg"
    >
      {children}
    </div>
  );
};

export default PanelFlotante;
