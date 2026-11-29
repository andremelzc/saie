import React, { useEffect, useId, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { ICONOS } from './iconos';

export interface EnlaceCuenta {
  to: string;
  etiqueta: string;
  trazo: string;
}

export interface MenuCuentaProps {
  /**
   * Destinos de uso ocasional del rol (Telegram, Configuración, Ayuda…). «Cambiar mi clave» y
   * «Cerrar sesión» los pone el menú: van siempre, en ese orden y al final.
   */
  enlaces?: EnlaceCuenta[];
  /** Destino de «Cambiar mi clave»; por defecto, la pantalla común `RUTAS.cambiarClave`. */
  rutaCambiarClave?: string;
  /** Texto del botón (por defecto «Mi cuenta»). */
  etiqueta?: string;
  className?: string;
}

const Trazo: React.FC<{ d: string }> = ({ d }) => (
  <svg
    className="h-5 w-5 shrink-0"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

const CLASE_OPCION =
  'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-3 text-left text-sm font-medium text-saie-text no-underline transition-colors hover:bg-saie-text/5';

/**
 * ES-03 / F-19 / L-01: el menú de la cuenta, en la cabecera guinda de los portales y del panel en
 * el teléfono. Reúne lo de una sola vez (Telegram, Configuración, Ayuda), «Cambiar mi clave» y
 * «Cerrar sesión», para que la barra de navegación quede con los destinos de uso diario. Como
 * `MenuMas`, es un botón de despliegue con enlaces normales: Escape lo cierra y devuelve el foco,
 * y se cierra al elegir, al hacer clic fuera o al sacar el foco.
 */
export const MenuCuenta: React.FC<MenuCuentaProps> = ({
  enlaces = [],
  rutaCambiarClave = RUTAS.cambiarClave,
  etiqueta = 'Mi cuenta',
  className = '',
}) => {
  const { cerrarSesion } = useAuth();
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

  const todos: EnlaceCuenta[] = [
    ...enlaces,
    { to: rutaCambiarClave, etiqueta: 'Cambiar mi clave', trazo: ICONOS.llave },
  ];

  return (
    <div
      ref={contenedor}
      className={`relative ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        aria-expanded={abierto}
        aria-controls={idMenu}
        onClick={() => setAbierto((a) => !a)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-white/30 bg-white/10 px-3 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <Trazo d={ICONOS.usuario} />
        {etiqueta}
        <svg
          className={`h-4 w-4 transition-transform ${abierto ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {abierto && (
        <ul
          id={idMenu}
          className="absolute right-0 top-full z-40 m-0 mt-2 min-w-56 list-none rounded-xl border border-saie-border bg-white p-1 shadow-lg"
        >
          {todos.map((e) => (
            <li key={e.to}>
              <NavLink
                to={e.to}
                end
                onClick={() => setAbierto(false)}
                className={({ isActive }) =>
                  `${CLASE_OPCION} ${isActive ? 'bg-saie-primary/10 font-bold text-saie-primary' : ''}`
                }
              >
                <Trazo d={e.trazo} />
                {e.etiqueta}
              </NavLink>
            </li>
          ))}
          <li className="mt-1 border-t border-saie-divider pt-1">
            <button type="button" onClick={() => cerrarSesion('manual')} className={CLASE_OPCION}>
              <Trazo d={ICONOS.salir} />
              Cerrar sesión
            </button>
          </li>
        </ul>
      )}
    </div>
  );
};

export default MenuCuenta;
