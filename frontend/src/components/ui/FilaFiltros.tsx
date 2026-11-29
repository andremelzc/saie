import React from 'react';

export interface FilaFiltrosProps {
  /** Nombre accesible del grupo: «Filtros de incidencias». */
  etiqueta: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * J-32 / T-11: la fila de filtros única de las bandejas y listados. Campos de 40 px
 * (`CLASE_CAMPO_FILTRO`), alineados a la izquierda y del ancho de su contenido; en móvil cada uno
 * ocupa el ancho disponible. Las pestañas de estado (`SelectorSegmentado`) van encima, fuera de
 * esta fila.
 */
export const FilaFiltros: React.FC<FilaFiltrosProps> = ({ etiqueta, children, className = '' }) => (
  <div
    role="group"
    aria-label={etiqueta}
    className={`flex flex-wrap items-end gap-3 *:w-full sm:*:w-auto ${className}`}
  >
    {children}
  </div>
);

export default FilaFiltros;
