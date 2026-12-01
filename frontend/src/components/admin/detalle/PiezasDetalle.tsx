import React from 'react';
import { Icono } from '../../ui/Icono';
import { ICONOS } from '../../ui/iconos';

/**
 * Las piezas con que se arma el detalle de una fila (en su modal), para que todos se lean igual y
 * de un vistazo, en vez de párrafos seguidos:
 * 1. `BloqueProblema`: qué pasa, en una frase corta y destacada, con su causa debajo.
 * 2. `DatosClave`: los datos sueltos (docente, desde cuándo, alumnos…) como rótulo y valor.
 * 3. `SeccionDetalle`: un bloque con su título (las secciones afectadas, las matrículas…).
 * 4. `PieDetalle`: las acciones, separadas por una línea.
 */

type TonoBloque = 'peligro' | 'advertencia' | 'neutro';

const TONOS_BLOQUE: Record<TonoBloque, { caja: string; icono: string }> = {
  peligro: {
    caja: 'border-saie-danger/30 bg-saie-danger-soft',
    icono: 'bg-saie-danger text-white',
  },
  advertencia: {
    caja: 'border-saie-warning-strong/25 bg-saie-warning-soft',
    icono: 'bg-saie-warning-strong text-white',
  },
  neutro: {
    caja: 'border-saie-divider bg-saie-canvas',
    icono: 'bg-saie-primary text-white',
  },
};

export const BloqueProblema: React.FC<{
  titulo: React.ReactNode;
  /** La causa o una aclaración, debajo del título. */
  children?: React.ReactNode;
  tono?: TonoBloque;
  icono?: string;
}> = ({ titulo, children, tono = 'peligro', icono = ICONOS.alerta }) => {
  const estilo = TONOS_BLOQUE[tono];
  return (
    <div className={`flex items-start gap-3 rounded-lg border p-3 ${estilo.caja}`}>
      <span
        aria-hidden="true"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${estilo.icono}`}
      >
        <Icono trazo={icono} className="h-4 w-4" />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 text-sm font-bold text-saie-text">{titulo}</p>
        {children && <div className="flex flex-col gap-1 text-sm text-saie-text">{children}</div>}
      </div>
    </div>
  );
};

export interface DatoClave {
  etiqueta: string;
  valor: React.ReactNode;
  /** Ocupa toda la fila (listas largas). */
  ancho?: boolean;
}

/**
 * Rótulo a la izquierda y dato a la derecha, un par por renglón (en angosto, uno sobre otro): se
 * leen como una ficha, sin rótulos en mayúsculas.
 */
export const DatosClave: React.FC<{ datos: (DatoClave | null | false | undefined)[] }> = ({
  datos,
}) => {
  const visibles = datos.filter((d): d is DatoClave => Boolean(d));
  if (visibles.length === 0) return null;
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
      {visibles.map((d) => (
        <React.Fragment key={d.etiqueta}>
          <dt className="text-saie-muted">{d.etiqueta}</dt>
          <dd className="m-0 -mt-1.5 text-saie-text sm:mt-0">{d.valor}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
};

/** Un bloque del detalle con su título: “Secciones afectadas (3)”, “Matrículas (5)”. */
export const SeccionDetalle: React.FC<{
  titulo: React.ReactNode;
  /** A la derecha del título: un enlace o un botón pequeño. */
  extremo?: React.ReactNode;
  children: React.ReactNode;
}> = ({ titulo, extremo, children }) => (
  <section className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="m-0 text-sm font-semibold text-saie-text">{titulo}</h3>
      {extremo}
    </div>
    {children}
  </section>
);

/** Las acciones del detalle, al pie y separadas por una línea; `izquierda`, un dato o enlace. */
export const PieDetalle: React.FC<{ children: React.ReactNode; izquierda?: React.ReactNode }> = ({
  children,
  izquierda,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-saie-divider pt-3">
    <div className="text-sm text-saie-muted">{izquierda}</div>
    <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>
  </div>
);

/**
 * Cómo queda algo si se aprueba: dos tarjetas, lo de ahora (en gris) y lo nuevo (en verde), con una
 * flecha entre ellas. Antes eran dos renglones con “Ahora” y “Después”, que se leían como uno más.
 */
export const AntesDespues: React.FC<{
  antes: React.ReactNode;
  despues: React.ReactNode;
  etiquetaAntes?: string;
  etiquetaDespues?: string;
}> = ({ antes, despues, etiquetaAntes = 'Ahora', etiquetaDespues = 'Si la apruebas' }) => (
  <div className="grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
    <div className="rounded-lg border border-saie-divider bg-saie-canvas p-3">
      <p className="m-0 text-sm text-saie-muted">{etiquetaAntes}</p>
      <div className="mt-1 text-sm text-saie-text">{antes}</div>
    </div>
    <span aria-hidden="true" className="flex items-center justify-center text-saie-primary sm:px-1">
      <svg
        className="h-5 w-5 rotate-90 sm:rotate-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
      >
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </svg>
    </span>
    <div className="rounded-lg border border-saie-success/40 bg-saie-success-soft p-3">
      <p className="m-0 text-sm font-semibold text-saie-success-strong">{etiquetaDespues}</p>
      <div className="mt-1 text-sm font-semibold text-saie-text">{despues}</div>
    </div>
  </div>
);
