import React from 'react';
import { Icono } from './Icono';

const TRAZO_CALENDARIO =
  'M8 7V3m8 4V3M4 11h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z';

export interface EstadoVacioProps {
  titulo: string;
  /** Trazo del ícono (por defecto un calendario); usa uno que diga de qué es el vacío. */
  icono?: string;
  descripcion: string;
  /** Acción que resuelve el vacío (p. ej. “Limpiar filtros” o “Ir a Carga de datos”). */
  accion?: React.ReactNode;
  /**
   * Variante en una fila, sin animación de entrada, para paneles de altura fija (los tableros del
   * inicio): el vacío grande no cabe ahí y haría scroll dentro del panel.
   */
  compacto?: boolean;
}

/** Estado vacío uniforme (Guía de diseño 1.7): título breve, explicación y salida. */
export const EstadoVacio: React.FC<EstadoVacioProps> = ({
  titulo,
  descripcion,
  accion,
  icono = TRAZO_CALENDARIO,
  compacto = false,
}) =>
  compacto ? (
    <div
      role="status"
      className="flex items-center gap-3 rounded-xl border border-dashed border-saie-divider bg-white px-4 py-3"
    >
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-saie-canvas text-saie-primary"
      >
        <Icono trazo={icono} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <h3 className="m-0 text-sm font-bold text-saie-text">{titulo}</h3>
        <p className="m-0 text-sm text-saie-muted">{descripcion}</p>
        {accion && <div className="mt-1">{accion}</div>}
      </div>
    </div>
  ) : (
    <div
      role="status"
      className="saie-fundido flex flex-col items-center gap-2 rounded-2xl border border-dashed border-saie-divider bg-white px-6 py-10 text-center"
    >
      <span
        aria-hidden="true"
        className="flex h-16 w-16 items-center justify-center rounded-2xl bg-saie-canvas text-saie-primary"
      >
        <Icono trazo={icono} className="h-8 w-8" />
      </span>
      <h3 className="m-0 text-xl font-bold text-saie-text">{titulo}</h3>
      <p className="m-0 max-w-sm text-sm text-saie-muted">{descripcion}</p>
      {accion && <div className="mt-2">{accion}</div>}
    </div>
  );

export type FormaEsqueleto =
  'lista' | 'tabla' | 'filas' | 'detalle' | 'formulario' | 'tarjeta' | 'texto';

const BARRA = 'saie-esqueleto block rounded-md';
const CAJA = 'rounded-xl border border-saie-divider bg-white';

/** Una fila de lista: título y una línea secundaria, con la altura de las tarjetas reales. */
const FilaLista: React.FC = () => (
  <div className={`flex min-h-24 flex-col justify-center gap-2 p-4 ${CAJA}`}>
    <span className={`${BARRA} h-4 w-2/5`} />
    <span className={`${BARRA} h-3.5 w-3/5`} />
    <span className={`${BARRA} h-3.5 w-1/4`} />
  </div>
);

// Anchos alternados: filas idénticas parecen un patrón, no contenido por llegar.
const LARGO = ['w-3/5', 'w-1/2', 'w-2/3', 'w-2/5'];
const CORTO = ['w-2/5', 'w-1/3', 'w-1/4', 'w-1/2'];

/** Filas compactas: título y línea secundaria a la izquierda, la acción a la derecha. */
const Filas: React.FC<{ n: number; sinBorde?: boolean }> = ({ n, sinBorde }) => (
  <div
    aria-hidden="true"
    className={`flex flex-col divide-y divide-saie-divider ${sinBorde ? '' : `${CAJA} px-4`}`}
  >
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="flex items-center justify-between gap-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className={`${BARRA} h-3.5 ${LARGO[i % LARGO.length]}`} />
          <span className={`${BARRA} h-3 ${CORTO[i % CORTO.length]}`} />
        </div>
        <span className={`${BARRA} h-8 w-20 shrink-0`} />
      </div>
    ))}
  </div>
);

/** Columnas de la tabla genérica, para quien no pasa las suyas. */
const COLUMNAS_GENERICAS = 'grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_4rem]';

/**
 * Esqueleto de carga con la forma del contenido (Issue 3.48):
 * - `tabla`: cabecera y filas desde `lg` (con `columnas`, la misma rejilla que la tabla real) y
 *   filas apiladas por debajo, así no hay salto al llegar los datos.
 * - `filas`: lista compacta; `sinBorde` si ya va dentro de una tarjeta.
 * - `detalle`: dos bloques de texto. `formulario`: etiquetas y campos.
 * - `lista` (tarjetas apiladas), `tarjeta` (rejilla) y `texto` (párrafo).
 * El brillo se detiene con “Reducir movimiento”.
 */
export const EsqueletoCarga: React.FC<{
  texto?: string;
  forma?: FormaEsqueleto;
  filas?: number;
  /** `tabla`: la clase de rejilla de la tabla real, incluida la columna de acciones. */
  columnas?: string;
  /** `tabla`: columnas con datos, sin contar la de acciones. */
  celdas?: number;
  sinBorde?: boolean;
}> = ({
  texto = 'Cargando tu horario…',
  forma = 'lista',
  filas,
  columnas = COLUMNAS_GENERICAS,
  celdas = 4,
  sinBorde,
}) => {
  const n = filas ?? (forma === 'tabla' ? 6 : forma === 'formulario' ? 4 : 3);
  const indices = Array.from({ length: n }, (_, i) => i);
  const columnasDeDatos = Array.from({ length: celdas }, (_, i) => i);
  return (
    <div role="status" aria-busy="true" className="flex w-full flex-col gap-3">
      <span className="sr-only">{texto}</span>
      {forma === 'tabla' && (
        <>
          <div aria-hidden="true" className={`hidden overflow-hidden lg:block ${CAJA}`}>
            <div className={`grid items-center gap-x-4 bg-saie-primary-dark px-4 py-3 ${columnas}`}>
              {columnasDeDatos.map((c) => (
                <span
                  key={c}
                  className="saie-pulso block h-3 w-16 max-w-full rounded-md bg-white/25"
                />
              ))}
            </div>
            {indices.map((fila) => (
              <div
                key={fila}
                className={`grid min-h-14 items-center gap-x-4 border-t border-saie-divider px-4 py-2 ${columnas}`}
              >
                {columnasDeDatos.map((c) =>
                  c === 0 ? (
                    <span key={c} className="flex flex-col gap-2">
                      <span className={`${BARRA} h-3.5 ${LARGO[fila % LARGO.length]}`} />
                      <span className={`${BARRA} h-3 ${CORTO[fila % CORTO.length]}`} />
                    </span>
                  ) : (
                    <span
                      key={c}
                      className={`${BARRA} h-3.5 ${LARGO[(fila + c) % LARGO.length]}`}
                    />
                  ),
                )}
                <span className={`${BARRA} h-5 w-5 justify-self-end`} />
              </div>
            ))}
          </div>
          <div className="lg:hidden">
            <Filas n={Math.min(n, 4)} />
          </div>
        </>
      )}
      {forma === 'filas' && <Filas n={n} sinBorde={sinBorde} />}
      {forma === 'detalle' && (
        <div aria-hidden="true" className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {[0, 1].map((bloque) => (
            <div key={bloque} className="flex flex-col gap-2.5">
              <span className={`${BARRA} h-3 w-24`} />
              {indices.map((i) => (
                <span
                  key={i}
                  className={`${BARRA} h-3.5 ${i % 2 === bloque ? 'w-full' : 'w-3/4'}`}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      {forma === 'formulario' && (
        <div aria-hidden="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {indices.map((i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <span className={`${BARRA} h-3.5 w-24`} />
              <span className={`${BARRA} h-10 w-full rounded-xl`} />
            </div>
          ))}
        </div>
      )}
      {forma === 'lista' && (
        <div aria-hidden="true" className="flex flex-col gap-3">
          {indices.map((i) => (
            <FilaLista key={i} />
          ))}
        </div>
      )}
      {forma === 'tarjeta' && (
        <div aria-hidden="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {indices.map((i) => (
            <div key={i} className={`flex min-h-40 flex-col gap-3 p-4 ${CAJA}`}>
              <span className={`${BARRA} h-5 w-1/3`} />
              <span className={`${BARRA} h-3.5 w-1/2`} />
              <span className={`${BARRA} h-2 w-full rounded-full`} />
              <span className={`${BARRA} mt-auto h-8 w-28`} />
            </div>
          ))}
        </div>
      )}
      {forma === 'texto' && (
        <div aria-hidden="true" className="flex flex-col gap-2">
          {indices.map((i) => (
            <span key={i} className={`${BARRA} h-4 ${i === n - 1 ? 'w-2/3' : 'w-full'}`} />
          ))}
        </div>
      )}
    </div>
  );
};
