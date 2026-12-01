import React, { useEffect, useId, useRef, useState } from 'react';
import { CLASE_OPCION_MENU, CLASE_OPCION_MENU_PELIGRO } from './clasesMenu';
import { ICONOS } from './iconos';
import { FlechaDetalle } from './FlechaDetalle';

export interface AccionMenu {
  etiqueta: string;
  onSeleccionar: () => void;
  /** T-14: acción destructiva (dar de baja, descartar, anular): va en rojo y al final. */
  peligro?: boolean;
  deshabilitada?: boolean;
}

export interface MenuAccionesProps {
  acciones: AccionMenu[];
  /** Nombre accesible del botón: “Más acciones de Python 3.12”. */
  etiqueta: string;
  /** `fila` (por defecto): botón de ícono. `boton`: “Más acciones” con texto. */
  variante?: 'fila' | 'boton';
  /** `flecha`: el botón es la flecha de la fila (gira al abrirse) en vez de “⋯”. */
  icono?: 'mas' | 'flecha';
  className?: string;
}

/**
 * Menú “⋯” de las acciones extra de una fila o de un detalle (T-08 / T-14), hermano de `MenuMas`
 * (que lleva enlaces de navegación): aquí cada opción es una acción. La fila se abre al pulsarla;
 * lo que no es “abrir el detalle” vive aquí, y las acciones destructivas van al final, en rojo, y
 * siempre piden confirmación (`DialogoConfirmacion`) en la pantalla que las usa.
 *
 * Es un `role="menu"`: las flechas recorren las opciones, Inicio y Fin van a los extremos, Escape
 * lo cierra y devuelve el foco al botón. Pulsar el botón o una opción no abre la fila.
 */
export const MenuAcciones: React.FC<MenuAccionesProps> = ({
  acciones,
  etiqueta,
  variante = 'fila',
  icono = 'mas',
  className = '',
}) => {
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const opciones = useRef<(HTMLButtonElement | null)[]>([]);
  const idMenu = useId();
  // Las destructivas al final, separadas de las demás.
  const ordenadas = [...acciones.filter((a) => !a.peligro), ...acciones.filter((a) => a.peligro)];

  useEffect(() => {
    if (!abierto) return;
    opciones.current.find((o) => o && !o.disabled)?.focus();
    const alHacerClicFuera = (e: MouseEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', alHacerClicFuera);
    return () => document.removeEventListener('mousedown', alHacerClicFuera);
  }, [abierto]);

  if (ordenadas.length === 0) return null;

  const cerrar = () => {
    setAbierto(false);
    boton.current?.focus();
  };

  const alPulsarTecla = (e: React.KeyboardEvent) => {
    const habilitadas = opciones.current.filter((o): o is HTMLButtonElement =>
      Boolean(o && !o.disabled),
    );
    const actual = habilitadas.indexOf(document.activeElement as HTMLButtonElement);
    let destino: number | null = null;
    if (e.key === 'ArrowDown') destino = (actual + 1) % habilitadas.length;
    else if (e.key === 'ArrowUp') destino = (actual - 1 + habilitadas.length) % habilitadas.length;
    else if (e.key === 'Home') destino = 0;
    else if (e.key === 'End') destino = habilitadas.length - 1;
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
      return;
    } else if (e.key === 'Tab') {
      setAbierto(false);
      return;
    }
    if (destino === null || habilitadas.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    habilitadas[destino].focus();
  };

  return (
    // Los clics y teclas dentro del menú no llegan a la fila que lo contiene.
    <div
      ref={contenedor}
      className={`relative inline-flex ${className}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        aria-label={etiqueta}
        title={variante === 'fila' ? (icono === 'flecha' ? 'Opciones' : 'Más acciones') : undefined}
        onClick={() => setAbierto((a) => !a)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !abierto) {
            e.preventDefault();
            setAbierto(true);
          }
        }}
        className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white text-saie-text transition-colors hover:bg-saie-canvas ${
          abierto ? 'border-saie-primary' : 'border-saie-border'
        } ${
          variante === 'fila'
            ? 'h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11'
            : 'min-h-10 px-4 text-sm font-medium pointer-coarse:min-h-11'
        }`}
      >
        {icono === 'flecha' ? (
          <FlechaDetalle abierta={abierto} />
        ) : (
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={ICONOS.masOpciones} />
          </svg>
        )}
        {variante === 'boton' && <span aria-hidden="true">Más acciones</span>}
      </button>
      {abierto && (
        <div
          id={idMenu}
          role="menu"
          aria-label={etiqueta}
          tabIndex={-1}
          onKeyDown={alPulsarTecla}
          className="absolute right-0 top-full z-40 mt-1 flex w-max min-w-52 flex-col rounded-xl border border-saie-border bg-white p-1 shadow-lg"
        >
          {ordenadas.map((a, i) => (
            <React.Fragment key={a.etiqueta}>
              {a.peligro && i > 0 && !ordenadas[i - 1].peligro && (
                <div role="separator" className="my-1 border-t border-saie-divider" />
              )}
              <button
                ref={(el) => {
                  opciones.current[i] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={a.deshabilitada}
                onClick={() => {
                  setAbierto(false);
                  a.onSeleccionar();
                }}
                className={a.peligro ? CLASE_OPCION_MENU_PELIGRO : CLASE_OPCION_MENU}
              >
                {a.etiqueta}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

export default MenuAcciones;
