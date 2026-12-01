import React, { useRef } from 'react';
import { idPanelPestana, idPestana } from './idsPestanas';

export interface OpcionSegmentada<T extends string> {
  valor: T;
  etiqueta: string;
}

export interface SelectorSegmentadoProps<T extends string> {
  opciones: OpcionSegmentada<T>[];
  valor: T;
  onCambiar: (valor: T) => void;
  /** Etiqueta accesible del grupo (p. ej. “Tipo de vista del horario”). */
  etiquetaGrupo: string;
  /** Deshabilita todas las opciones (p. ej. mientras no hay un laboratorio elegido). */
  deshabilitado?: boolean;
  /**
   * Si se da, el control se anuncia como pestañas (`tablist`/`tab`) y se opera con flechas, Inicio
   * y Fin (Issue 3.46). Úsalo cuando cada opción cambia el contenido de un panel: ese panel debe
   * llevar `role="tabpanel"`, `id={idPanelPestana(idBase, valor)}` y
   * `aria-labelledby={idPestana(idBase, valor)}`. Sin `idBase` es un grupo de botones (`aria-pressed`).
   */
  idBase?: string;
  /** `vertical` apila las opciones (para una barra lateral); por defecto, en fila. */
  orientacion?: 'horizontal' | 'vertical';
  /**
   * Para muchas opciones o rótulos largos (UI-04): pasan a las filas que hagan falta en lugar de
   * encimarse, y la activa se marca en su propio botón.
   */
  ajustable?: boolean;
  /** Pestañas con la activa subrayada, como las vistas de una pantalla. */
  subrayado?: boolean;
  className?: string;
}

/**
 * Control segmentado (Guía de diseño 2.3, “Día / Semana”). Cada opción es un botón con
 * `aria-pressed`, con área táctil de al menos 44 px. Las columnas son de igual ancho y la opción
 * activa se marca con una pastilla guinda que se desliza de una a otra.
 *
 * Con `idBase` funciona como pestañas ARIA: solo la activa entra en el orden de tabulación y las
 * flechas mueven la selección.
 */
export function SelectorSegmentado<T extends string>({
  opciones,
  valor,
  onCambiar,
  etiquetaGrupo,
  deshabilitado = false,
  idBase,
  orientacion = 'horizontal',
  ajustable = false,
  subrayado = false,
  className = '',
}: SelectorSegmentadoProps<T>) {
  const vertical = orientacion === 'vertical';
  const botones = useRef<(HTMLButtonElement | null)[]>([]);
  const comoPestanas = idBase !== undefined;
  const total = Math.max(opciones.length, 1);
  const indice = Math.max(
    0,
    opciones.findIndex((o) => o.valor === valor),
  );

  const alPulsarTecla = (e: React.KeyboardEvent, posicion: number) => {
    const ultimo = opciones.length - 1;
    const destino =
      e.key === (vertical ? 'ArrowDown' : 'ArrowRight')
        ? (posicion + 1) % opciones.length
        : e.key === (vertical ? 'ArrowUp' : 'ArrowLeft')
          ? (posicion - 1 + opciones.length) % opciones.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? ultimo
              : null;
    if (destino === null) return;
    e.preventDefault();
    onCambiar(opciones[destino].valor);
    botones.current[destino]?.focus();
  };

  const contenido = (
    <>
      <div
        {...(comoPestanas
          ? { role: 'tablist', 'aria-label': etiquetaGrupo, 'aria-orientation': orientacion }
          : {})}
        className={
          subrayado
            ? 'flex flex-wrap gap-x-5'
            : ajustable
              ? 'flex flex-wrap gap-1'
              : 'relative grid'
        }
        style={
          ajustable || subrayado
            ? undefined
            : vertical
              ? { gridTemplateRows: `repeat(${total}, minmax(0, 1fr))` }
              : { gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }
        }
      >
        <span
          aria-hidden="true"
          hidden={ajustable || subrayado}
          className={`saie-selector-pulgar absolute rounded-lg bg-saie-primary shadow-md ${
            vertical ? 'inset-x-0 top-0' : 'inset-y-0 left-0'
          }`}
          style={
            vertical
              ? { height: `${100 / total}%`, transform: `translateY(${indice * 100}%)` }
              : { width: `${100 / total}%`, transform: `translateX(${indice * 100}%)` }
          }
        />
        {opciones.map((opcion, posicion) => {
          const activa = opcion.valor === valor;
          return (
            <button
              key={opcion.valor}
              ref={(el) => {
                botones.current[posicion] = el;
              }}
              type="button"
              {...(comoPestanas
                ? {
                    role: 'tab',
                    id: idPestana(idBase as string, opcion.valor),
                    'aria-selected': activa,
                    'aria-controls': idPanelPestana(idBase as string, opcion.valor),
                    tabIndex: activa ? 0 : -1,
                    onKeyDown: (e: React.KeyboardEvent) => alPulsarTecla(e, posicion),
                  }
                : { 'aria-pressed': activa })}
              disabled={deshabilitado}
              onClick={() => onCambiar(opcion.valor)}
              className={
                subrayado
                  ? `-mb-px min-h-11 cursor-pointer border-0 border-b-2 border-solid bg-transparent px-1 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                      activa
                        ? 'border-saie-primary font-bold text-saie-primary'
                        : 'border-transparent font-medium text-saie-muted hover:text-saie-primary'
                    }`
                  : `relative min-h-11 min-w-0 cursor-pointer whitespace-nowrap rounded-lg bg-transparent px-1 text-sm sm:min-w-24 sm:px-4 transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
                      ajustable ? 'grow basis-auto px-3!' : ''
                    } ${
                      activa
                        ? `font-bold text-white ${ajustable ? 'bg-saie-primary!' : ''}`
                        : 'font-medium text-saie-text hover:bg-saie-primary/5'
                    }`
              }
            >
              {opcion.etiqueta}
            </button>
          );
        })}
      </div>
    </>
  );

  const marco = subrayado
    ? 'block border-0 border-b border-solid border-saie-divider p-0'
    : 'inline-block rounded-xl border border-saie-divider bg-white p-1';
  const clases = `m-0 min-w-0 ${marco} ${className}`;
  return comoPestanas ? (
    <div className={clases}>{contenido}</div>
  ) : (
    <fieldset className={clases}>
      <legend className="sr-only">{etiquetaGrupo}</legend>
      {contenido}
    </fieldset>
  );
}

export default SelectorSegmentado;
