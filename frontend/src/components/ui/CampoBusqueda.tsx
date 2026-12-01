import React from 'react';
import { CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from './campos';
import { ICONOS } from './iconos';

export interface CampoBusquedaProps {
  /** Nombre del campo; solo para lectores de pantalla, a menos que `etiquetaVisible`. */
  etiqueta: string;
  etiquetaVisible?: boolean;
  valor: string;
  onCambiar: (valor: string) => void;
  placeholder?: string;
  className?: string;
}

/**
 * Buscador de una fila de filtros: el campo de 40 px de `CLASE_CAMPO_FILTRO` con una lupa a la
 * izquierda, para que se reconozca como búsqueda y no como un campo de texto cualquiera. La lupa y
 * el texto de ejemplo ya dicen qué es: la etiqueta queda solo para lectores de pantalla.
 */
export const CampoBusqueda: React.FC<CampoBusquedaProps> = ({
  etiqueta,
  valor,
  onCambiar,
  placeholder,
  etiquetaVisible = false,
  className = '',
}) => (
  <label className={`flex flex-col gap-1 ${className}`}>
    <span className={etiquetaVisible ? CLASE_ETIQUETA : 'sr-only'}>{etiqueta}</span>
    <span className="relative block">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-saie-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
      >
        <path d={ICONOS.buscar} />
      </svg>
      <input
        type="search"
        // El botón “Borrar la búsqueda” ya está al lado: sin la “x” propia del navegador.
        data-sin-x-nativa=""
        placeholder={placeholder}
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        className={`${CLASE_CAMPO_FILTRO} pl-9! pr-10! [&::-webkit-search-cancel-button]:appearance-none`}
      />
      {/* La × del navegador (azul en Chrome) se cambia por una del sistema. */}
      {valor && (
        <button
          type="button"
          aria-label="Borrar la búsqueda"
          title="Borrar la búsqueda"
          onClick={() => onCambiar('')}
          className="absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-saie-muted hover:bg-saie-primary/10 hover:text-saie-text"
        >
          <svg
            aria-hidden="true"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            viewBox="0 0 24 24"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </span>
  </label>
);

export default CampoBusqueda;
