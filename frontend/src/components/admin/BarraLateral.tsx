import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import logoBlanco from '../../assets/logo-blanco.svg';
import isotipo from '../../assets/isotipo-placa.svg';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import type { GrupoNavegacion } from '../../utils/admin';
import { etiquetaRol } from '../../utils/admin';
import { ICONOS } from '../ui/iconos';

export interface BarraLateralProps {
  grupos: GrupoNavegacion[];
  /** Contraída a 64 px: solo íconos, con el nombre en `title` y en el nombre accesible. */
  contraida: boolean;
  onAlternar: () => void;
}

const Trazo: React.FC<{ d: string; className?: string }> = ({ d, className = 'h-5 w-5' }) => (
  <svg
    className={`shrink-0 ${className}`}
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

/** Fila de la barra: misma altura, ícono y texto para los enlaces y para «Cerrar sesión». */
const claseFila = (activa: boolean, contraida: boolean) =>
  `relative flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl border-0 text-left text-sm no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
    contraida ? 'justify-center px-0' : 'px-3'
  } ${
    activa
      ? 'bg-white/20 font-semibold text-white'
      : 'bg-transparent font-medium text-white/90 hover:bg-white/10 hover:text-white'
  }`;

const Contador: React.FC<{ valor: number; contraida: boolean }> = ({ valor, contraida }) =>
  contraida ? (
    <span className="absolute right-2 top-1.5 h-2.5 w-2.5 rounded-full bg-white ring-2 ring-saie-primary">
      <span className="sr-only">: {valor} pendientes</span>
    </span>
  ) : (
    <span className="ml-auto rounded-full bg-white px-2 text-xs font-bold leading-5 text-saie-primary tabular-nums">
      {valor}
      <span className="sr-only"> pendientes</span>
    </span>
  );

/**
 * L-01 / J-29: barra lateral guinda del panel, fija a la izquierda desde `lg`. 240 px con los
 * grupos del rol (Hoy, Periodo, Infraestructura, Administración en Coordinación; Hoy y
 * Laboratorios en Jefatura) y los contadores de pendientes; contraíble a 64 px. Al pie, el rol (la
 * única vez que aparece), «Cambiar mi clave» y «Cerrar sesión». Por debajo de `lg` no se dibuja:
 * ahí manda la barra inferior con «Más».
 */
export const BarraLateral: React.FC<BarraLateralProps> = ({ grupos, contraida, onAlternar }) => {
  const { sesion, cerrarSesion } = useAuth();
  const rol = etiquetaRol(sesion?.rol);

  return (
    <aside
      aria-label="Navegación del panel"
      className={`saie-no-imprimir fixed inset-y-0 left-0 z-30 hidden flex-col gap-4 overflow-y-auto bg-saie-primary py-4 text-white lg:flex ${
        contraida ? 'w-16 px-2' : 'w-60 px-3'
      }`}
    >
      <Link
        to={RUTAS.inicioAdmin}
        aria-label="SAIE, ir al inicio"
        className={`flex min-h-11 shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-white ${
          contraida ? 'justify-center' : 'px-2'
        }`}
      >
        {contraida ? (
          <img src={isotipo} alt="SAIE" className="h-9 w-9 rounded-lg" />
        ) : (
          <img src={logoBlanco} alt="SAIE" className="h-9 w-auto" />
        )}
      </Link>

      <nav aria-label="Secciones del panel" className="flex flex-col gap-4">
        {grupos.map((grupo) => (
          <div key={grupo.id} className="flex flex-col gap-0.5">
            {contraida ? (
              <hr className="mx-2 my-1 border-0 border-t border-white/20" aria-hidden="true" />
            ) : (
              <p
                id={`grupo-nav-${grupo.id}`}
                className="m-0 mb-1 px-3 text-xs font-semibold uppercase leading-4 tracking-wider text-white/70"
              >
                {grupo.titulo}
              </p>
            )}
            <ul
              aria-labelledby={contraida ? undefined : `grupo-nav-${grupo.id}`}
              aria-label={contraida ? grupo.titulo : undefined}
              className="m-0 flex list-none flex-col gap-0.5 p-0"
            >
              {grupo.entradas.map((e) => (
                <li key={e.to}>
                  <NavLink
                    to={e.to}
                    end
                    title={contraida ? e.etiqueta : undefined}
                    aria-label={contraida ? e.etiqueta : undefined}
                    className={({ isActive }) => claseFila(isActive, contraida)}
                  >
                    <Trazo d={e.trazo} />
                    {!contraida && <span className="min-w-0 truncate">{e.etiqueta}</span>}
                    {e.contador ? <Contador valor={e.contador} contraida={contraida} /> : null}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-0.5 border-t border-white/20 pt-3">
        {!contraida && (
          <span className="mb-2 ml-3 inline-flex self-start rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium">
            {rol}
          </span>
        )}
        <NavLink
          to={RUTAS.cambiarClave}
          title={contraida ? 'Cambiar mi clave' : undefined}
          aria-label={contraida ? 'Cambiar mi clave' : undefined}
          className={({ isActive }) => claseFila(isActive, contraida)}
        >
          <Trazo d={ICONOS.llave} />
          {!contraida && <span>Cambiar mi clave</span>}
        </NavLink>
        <button
          type="button"
          onClick={() => cerrarSesion('manual')}
          title={contraida ? 'Cerrar sesión' : undefined}
          aria-label={contraida ? `Cerrar sesión (${rol})` : undefined}
          className={claseFila(false, contraida)}
        >
          <Trazo d={ICONOS.salir} />
          {!contraida && <span>Cerrar sesión</span>}
        </button>
        <button
          type="button"
          onClick={onAlternar}
          aria-expanded={!contraida}
          aria-label={contraida ? 'Expandir el menú' : 'Contraer el menú'}
          title={contraida ? 'Expandir el menú' : 'Contraer el menú'}
          className={`${claseFila(false, contraida)} mt-1 text-white/70!`}
        >
          <Trazo d={contraida ? ICONOS.panelAbrir : ICONOS.panelCerrar} />
          {!contraida && <span>Contraer</span>}
        </button>
      </div>
    </aside>
  );
};

export default BarraLateral;
