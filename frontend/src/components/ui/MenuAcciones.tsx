import React, { useEffect, useId, useRef, useState } from 'react';
import { Icono } from './Icono';
import { ICONOS } from './iconos';

export interface AccionMenu {
  id: string;
  etiqueta: string;
  onElegir: () => void;
  /** T-14: acción que no se puede deshacer; se pinta en rojo y siempre abre una confirmación. */
  peligro?: boolean;
  deshabilitada?: boolean;
}

export interface MenuAccionesProps {
  acciones: AccionMenu[];
  /** Nombre accesible del botón «⋯», p. ej. «Más acciones del periodo 2026-2». */
  etiqueta: string;
  deshabilitado?: boolean;
}

/**
 * Menú «⋯» de acciones secundarias de una fila (T-14): las destructivas no quedan a la vista como
 * un botón más. Es un botón de despliegue con una lista de botones; Escape lo cierra y devuelve el
 * foco al «⋯», y también se cierra al elegir, al hacer clic fuera o al sacar el foco.
 */
export const MenuAcciones: React.FC<MenuAccionesProps> = ({
  acciones,
  etiqueta,
  deshabilitado = false,
}) => {
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idMenu = useId();

  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAbierto(false);
      boton.current?.focus();
    };
    const alHacerClicFuera = (e: MouseEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('keydown', alPulsar);
    document.addEventListener('mousedown', alHacerClicFuera);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      document.removeEventListener('mousedown', alHacerClicFuera);
    };
  }, [abierto]);

  if (acciones.length === 0) return null;

  return (
    <div
      ref={contenedor}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        aria-label={etiqueta}
        aria-expanded={abierto}
        aria-controls={idMenu}
        disabled={deshabilitado}
        onClick={() => setAbierto((a) => !a)}
        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-saie-border bg-white text-saie-text transition-colors hover:bg-saie-text/5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-saie-text disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Icono trazo={ICONOS.masOpciones} className="h-5 w-5" />
      </button>
      {abierto && (
        <ul
          id={idMenu}
          className="absolute right-0 top-full z-30 m-0 mt-2 min-w-48 list-none rounded-xl border border-saie-border bg-white p-1 shadow-lg"
        >
          {acciones.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                disabled={a.deshabilitada}
                onClick={() => {
                  setAbierto(false);
                  a.onElegir();
                }}
                className={`flex min-h-11 w-full cursor-pointer items-center rounded-lg border-0 bg-transparent px-3 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  a.peligro
                    ? 'text-saie-danger-strong hover:bg-saie-danger/10'
                    : 'text-saie-text hover:bg-saie-text/5'
                }`}
              >
                {a.etiqueta}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default MenuAcciones;
