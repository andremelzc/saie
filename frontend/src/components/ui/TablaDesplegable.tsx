import React, { useEffect, useId, useRef } from 'react';
import { FlechaDetalle } from './FlechaDetalle';
import { CLASE_BOTON_ICONO } from './clasesIcono';

/**
 * La tabla de entidades del panel, como en “Alertas” y “Solicitudes”: cabecera en gris, una fila
 * por elemento y el detalle desplegado ahí mismo. Las acciones van como íconos al final de la
 * fila. Por debajo de `lg` cada fila se apila como tarjeta.
 *
 * `columnas` son las clases de la rejilla desde `lg` (`lg:grid-cols-[…]`), con una columna final de
 * `6rem` para las acciones.
 */
const REJILLA = 'grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1';
const ACCIONES =
  'col-start-2 row-span-5 row-start-1 flex items-center justify-self-end lg:col-start-auto lg:row-span-1 lg:row-start-auto';
/** Clases de cada celda de una fila: apiladas en angosto, en su columna desde `lg`. */
export const CELDA_FILA = 'col-start-1 block min-w-0 lg:col-start-auto';

export const TablaDesplegable: React.FC<{
  /** Nombre accesible de la lista. */
  etiqueta: string;
  columnas: string;
  titulos: string[];
  /** Lo que se muestra en lugar de las filas cuando no hay ninguna. */
  vacio?: React.ReactNode;
  children: React.ReactNode;
}> = ({ etiqueta, columnas, titulos, vacio, children }) => (
  <div className="overflow-hidden rounded-xl border border-saie-divider bg-white">
    <div
      aria-hidden="true"
      className={`${REJILLA} ${columnas} hidden border-b border-saie-divider bg-saie-canvas px-4 py-2.5 text-xs font-semibold text-saie-muted lg:grid`}
    >
      {titulos.map((t) => (
        <span key={t}>{t}</span>
      ))}
      <span />
    </div>
    {vacio ?? (
      <ul aria-label={etiqueta} className="m-0 list-none p-0">
        {children}
      </ul>
    )}
  </div>
);

export const FilaDesplegable: React.FC<{
  columnas: string;
  /** Las celdas, cada una con `CELDA_FILA`. */
  celdas: React.ReactNode;
  /** De qué es la fila, para nombrar sus botones (“Editar Aula 101”). */
  nombre: string;
  /** Con función, la fila ofrece el lápiz. */
  onEditar?: () => void;
  abierta: boolean;
  onAlternar: () => void;
  /** El detalle de la fila. */
  children: React.ReactNode;
}> = ({ columnas, celdas, nombre, onEditar, abierta, onAlternar, children }) => {
  const idDetalle = useId();
  const fila = useRef<HTMLLIElement>(null);
  // Al abrirse (también al llegar desde un enlace) la fila queda a la vista.
  useEffect(() => {
    if (abierta) fila.current?.scrollIntoView?.({ block: 'nearest' });
  }, [abierta]);

  const textoFlecha = abierta ? 'Cerrar detalle' : 'Ver detalle';

  return (
    <li
      ref={fila}
      className={`scroll-mt-40 border-b border-saie-divider last:border-b-0 ${abierta ? 'bg-saie-canvas' : ''}`}
    >
      {/* Un clic en cualquier parte de la fila la abre; con teclado se usa la flecha. */}
      <div
        onClick={onAlternar}
        className={`${REJILLA} ${columnas} cursor-pointer px-4 py-2 transition-colors hover:bg-saie-canvas`}
      >
        {celdas}
        <span className={ACCIONES}>
          {onEditar && (
            <button
              type="button"
              aria-label={`Editar ${nombre}`}
              title="Editar"
              onClick={(e) => {
                e.stopPropagation();
                onEditar();
              }}
              className={CLASE_BOTON_ICONO}
            >
              <svg
                aria-hidden="true"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
              >
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
          )}
          {/* El clic sube a la fila, que es quien abre o cierra. */}
          <button
            type="button"
            aria-label={`${textoFlecha} de ${nombre}`}
            title={textoFlecha}
            aria-expanded={abierta}
            aria-controls={abierta ? idDetalle : undefined}
            className={CLASE_BOTON_ICONO}
          >
            <FlechaDetalle abierta={abierta} />
          </button>
        </span>
      </div>
      {abierta && (
        <div
          id={idDetalle}
          // El detalle, en una tarjeta blanca dentro de la fila abierta: se ve que es de esa fila.
          className="mx-4 mb-4 flex flex-col gap-4 rounded-lg border border-saie-divider bg-white p-4"
        >
          {children}
        </div>
      )}
    </li>
  );
};

/**
 * Una fila de la misma tabla que no se despliega: sus celdas y, al final, sus acciones (botones
 * pequeños o “⋯”). Para listas cortas cuyo detalle ya cabe en la fila, como los periodos.
 */
export const FilaTabla: React.FC<{
  columnas: string;
  /** Las celdas, cada una con `CELDA_FILA`. */
  celdas: React.ReactNode;
  acciones?: React.ReactNode;
}> = ({ columnas, celdas, acciones }) => (
  <li className={`${REJILLA} ${columnas} border-b border-saie-divider px-4 py-2 last:border-b-0`}>
    {celdas}
    <span className={`${ACCIONES} gap-2`}>{acciones}</span>
  </li>
);
