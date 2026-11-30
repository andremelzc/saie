import React from 'react';
import { Link } from 'react-router-dom';

export type TonoMetrica = 'neutro' | 'exito' | 'advertencia' | 'peligro';

const TONOS: Record<TonoMetrica, { cifra: string; icono: string; caja: string; anillo: string }> = {
  neutro: {
    cifra: 'text-saie-text',
    icono: 'bg-saie-canvas text-saie-muted',
    caja: 'border-saie-divider bg-white',
    anillo: 'border-saie-primary/50 ring-1 ring-saie-primary/30',
  },
  exito: {
    cifra: 'text-saie-success-strong',
    icono: 'bg-saie-success-soft text-saie-success-strong',
    caja: 'border-saie-divider bg-white',
    anillo: 'border-saie-success/50 ring-1 ring-saie-success/30',
  },
  advertencia: {
    cifra: 'text-saie-warning-strong',
    icono: 'bg-saie-warning-soft text-saie-warning-strong',
    caja: 'border-saie-divider bg-white',
    anillo: 'border-saie-warning-strong/50 ring-1 ring-saie-warning-strong/30',
  },
  peligro: {
    cifra: 'text-saie-danger-strong',
    icono: 'bg-saie-danger-soft text-saie-danger-strong',
    caja: 'border-saie-divider bg-white',
    anillo: 'border-saie-danger/50 ring-1 ring-saie-danger/30',
  },
};

export interface MetricaProps {
  etiqueta: string;
  /** `null` cuando aún no hay dato (p. ej. no se corrió la asignación en esta sesión). */
  valor: number | string | null;
  tono?: TonoMetrica;
  /** Trazo del ícono (de `ICONOS`). */
  icono?: string;
  /** Mientras carga se muestra un esqueleto, nunca «…». */
  cargando?: boolean;
  /** Cambio respecto de la corrida anterior; se omite si no hay con qué comparar. */
  delta?: number | null;
  /** Explica un valor vacío: «Tras asignar las aulas». */
  sinDato?: string;
  /** La lista a la que lleva la cifra: toda la tarjeta es el enlace. */
  to?: string;
  /** Texto del enlace, con objeto: «Ver alertas», «Ver historial». */
  textoEnlace?: string;
  /** M-01: el desglose bajo la cifra: «1 en revisión · 3 sin horario». */
  detalle?: string;
  /** Indicador principal del tablero: ocupa más y destaca. */
  principal?: boolean;
  /** Tablero sin desplazamiento: la cifra a la izquierda y el enlace a la derecha. */
  compacta?: boolean;
  className?: string;
}

/**
 * Métrica del tablero (Issue 4.52): cifra y etiqueta asociadas como término y definición de una
 * `dl` (el lector de pantalla las lee juntas), con tono e ícono, delta opcional y enlace a su
 * lista. Va dentro de `TiraMetricas`.
 */
export const Metrica: React.FC<MetricaProps> = ({
  etiqueta,
  valor,
  tono = 'neutro',
  icono,
  cargando = false,
  delta = null,
  sinDato,
  to,
  textoEnlace = 'Ver lista',
  detalle,
  principal = false,
  compacta = false,
  className = '',
}) => {
  const estilo = TONOS[tono];
  const enlace = to && (
    // M-01: el enlace mide al menos 44 px de alto (además, toda la tarjeta es el enlace).
    <span
      className={`flex items-center text-sm font-semibold text-saie-primary ${
        compacta ? '' : 'mt-auto min-h-11 pt-1'
      }`}
    >
      {textoEnlace}
      <span aria-hidden="true">{' →'}</span>
    </span>
  );

  return (
    <div
      className={`relative rounded-xl border p-3 transition-colors ${
        compacta
          ? 'grid grid-cols-[auto_minmax(0,1fr)] content-center items-center gap-x-3 gap-y-0.5'
          : 'flex flex-col gap-1'
      } ${estilo.caja} ${
        principal ? estilo.anillo : ''
      } ${to ? 'hover:border-saie-primary focus-within:ring-2 focus-within:ring-saie-primary' : ''} ${className}`}
    >
      <dt
        className={`flex items-center gap-2 text-sm font-medium text-saie-muted ${
          compacta ? 'col-start-2 row-start-1' : ''
        }`}
      >
        {icono && !compacta && (
          <span
            aria-hidden="true"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${estilo.icono}`}
          >
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
            >
              <path d={icono} />
            </svg>
          </span>
        )}
        {etiqueta}
      </dt>
      <dd
        className={`m-0 flex flex-wrap items-baseline gap-x-2 ${
          compacta ? 'col-start-1 row-span-3 row-start-1 min-w-10 justify-center' : ''
        }`}
      >
        {cargando ? (
          <span role="status" className="saie-esqueleto block h-8 w-14 rounded-md">
            <span className="sr-only">Cargando {etiqueta.toLowerCase()}</span>
          </span>
        ) : valor === null ? (
          <>
            <span aria-hidden="true" className="text-3xl font-bold leading-none text-saie-muted">
              —
            </span>
            <span className="text-sm text-saie-muted">{sinDato ?? 'Sin datos'}</span>
          </>
        ) : (
          <span
            className={`${principal ? 'text-4xl' : 'text-3xl'} font-bold leading-none tabular-nums ${estilo.cifra}`}
          >
            {valor}
          </span>
        )}
        {!cargando && delta !== null && delta !== 0 && (
          <span className="text-sm text-saie-muted">
            {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`} respecto de la anterior
          </span>
        )}
      </dd>
      {detalle && !cargando && (
        <dd className={`m-0 text-sm text-saie-muted ${compacta ? 'col-start-2' : ''}`}>
          {detalle}
        </dd>
      )}
      {to && (
        <dd className={`m-0 ${compacta ? 'col-start-2' : 'mt-auto'}`}>
          {to.startsWith('#') ? (
            <a
              href={to}
              className="no-underline hover:underline after:absolute after:inset-0 after:rounded-xl"
            >
              {enlace}
            </a>
          ) : (
            <Link
              to={to}
              className="no-underline hover:underline after:absolute after:inset-0 after:rounded-xl"
            >
              {enlace}
            </Link>
          )}
        </dd>
      )}
    </div>
  );
};

/** Lista de definiciones que agrupa las métricas del tablero. */
export const TiraMetricas: React.FC<{
  etiqueta: string;
  children: React.ReactNode;
  className?: string;
}> = ({ etiqueta, children, className = '' }) => (
  <dl aria-label={etiqueta} className={`saie-stagger m-0 grid gap-3 ${className}`}>
    {children}
  </dl>
);

export default Metrica;
