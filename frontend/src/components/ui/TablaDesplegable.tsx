import React, { useEffect, useId, useRef } from 'react';
import { Modal } from './Modal';
import { OjoDetalle } from './OjoDetalle';
import { CLASE_BOTON_ICONO } from './clasesIcono';
import { CLASE_CABECERA_TABLA, CLASE_FILA_ABIERTA } from './clasesTabla';

/**
 * La tabla de entidades del panel, como en “Alertas” y “Solicitudes”: cabecera guinda, una fila
 * por elemento y el detalle en un modal (el ojo). Las acciones van como íconos al final de la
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
  // Sin `overflow-hidden`: el menú de una fila puede salir por debajo de la tabla.
  <div className="rounded-xl border border-saie-divider bg-white">
    <div
      aria-hidden="true"
      className={`${REJILLA} ${columnas} hidden rounded-t-xl border-b border-saie-divider ${CLASE_CABECERA_TABLA} px-4 py-2.5 lg:grid`}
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
  /** De qué es la fila, para nombrar sus botones (“Editar Aula 101”) y titular su detalle. */
  nombre: string;
  /** El título del modal, si no basta con `nombre`. */
  tituloDetalle?: string;
  /** La segunda línea del encabezado del modal. */
  subtituloDetalle?: string;
  /** Con función, la fila ofrece el lápiz. */
  onEditar?: () => void;
  abierta: boolean;
  onAlternar: () => void;
  /**
   * El detalle se despliega bajo la fila (con la flecha) en vez de en un modal: para detalles de
   * pocas líneas, que en un modal quedarían casi vacíos.
   */
  enLinea?: boolean;
  /** El detalle de la fila, que se ve en un modal (o debajo, con `enLinea`). */
  children: React.ReactNode;
}> = ({
  columnas,
  celdas,
  nombre,
  tituloDetalle,
  subtituloDetalle,
  onEditar,
  abierta,
  onAlternar,
  enLinea = false,
  children,
}) => {
  const idDetalle = useId();
  // El título del modal empieza en mayúscula aunque `nombre` vaya en minúscula (“la importación…”).
  const titulo = tituloDetalle ?? nombre.charAt(0).toUpperCase() + nombre.slice(1);
  const fila = useRef<HTMLLIElement>(null);
  // Si se llegó desde un enlace con la fila ya abierta, queda a la vista detrás del modal; al
  // abrirla con un clic, la página no se mueve.
  const abiertaAlMontar = useRef(abierta);
  useEffect(() => {
    if (abiertaAlMontar.current) fila.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <li
      ref={fila}
      className={`scroll-mt-40 border-b border-saie-divider last:rounded-b-xl last:border-b-0 ${abierta ? CLASE_FILA_ABIERTA : ''}`}
    >
      {/* Un clic en cualquier parte de la fila abre su detalle; con teclado se usa el ojo. */}
      <div
        onClick={onAlternar}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onAlternar();
          }
        }}
        className={`${REJILLA} ${columnas} cursor-pointer px-4 py-2 transition-colors ${abierta ? '' : 'hover:bg-saie-canvas'}`}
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
          {/* El clic sube a la fila, que es quien abre el detalle. */}
          {enLinea ? (
            <button
              type="button"
              aria-label={`${abierta ? 'Ocultar' : 'Ver'} el detalle de ${nombre}`}
              title={abierta ? 'Ocultar detalle' : 'Ver detalle'}
              aria-expanded={abierta}
              aria-controls={idDetalle}
              className={CLASE_BOTON_ICONO}
            >
              <svg
                aria-hidden="true"
                className={`h-5 w-5 transition-transform duration-200 ${abierta ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              aria-label={`Ver el detalle de ${nombre}`}
              title="Ver detalle"
              aria-haspopup="dialog"
              className={CLASE_BOTON_ICONO}
            >
              <OjoDetalle />
            </button>
          )}
        </span>
      </div>
      {enLinea ? (
        abierta && (
          <div id={idDetalle} className="saie-fundido flex flex-col gap-3 px-4 pt-1 pb-4">
            {children}
          </div>
        )
      ) : (
        // Fuera de la fila: los clics dentro del modal no deben llegar a `onAlternar`.
        <Modal
          abierto={abierta}
          onCerrar={onAlternar}
          titulo={titulo}
          subtitulo={subtituloDetalle}
          tamano="formulario"
        >
          <div className="flex flex-col gap-4">{children}</div>
        </Modal>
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
  /** La fila a la que lleva un enlace (o la recién creada o guardada): se marca. */
  marcada?: boolean;
}> = ({ columnas, celdas, acciones, marcada = false }) => (
  <li
    className={`${REJILLA} ${columnas} border-b border-saie-divider px-4 py-2 last:rounded-b-xl last:border-b-0 ${
      marcada ? CLASE_FILA_ABIERTA : ''
    }`}
  >
    {celdas}
    <span className={`${ACCIONES} gap-2`}>{acciones}</span>
  </li>
);
