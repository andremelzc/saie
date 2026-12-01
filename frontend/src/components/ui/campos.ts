/**
 * Clases compartidas de los campos del panel. El borde `#8A8578` cumple 3.68:1 sobre blanco
 * (WCAG 1.4.11). Radio de 12 px, como pide la Guía de Estilos §4.5.
 *
 * T-11: una sola altura por uso, para que los campos de una misma fila queden alineados:
 *  - `CLASE_CAMPO` (formularios): 44 px y texto de 16 px (en iOS, un texto menor hace zoom al enfocar).
 *  - `CLASE_CAMPO_FILTRO` (filas de filtros y formularios del panel): 40 px (44 con puntero táctil);
 *    dentro de `FilaFiltros`, del ancho de su contenido.
 *  - `CLASE_CAMPO_TEXTO`: áreas de texto con la misma letra.
 */
const BASE_CAMPO =
  'w-full rounded-xl border border-saie-border bg-white text-saie-text placeholder:text-saie-muted focus:border-saie-primary focus:outline-none focus:ring-3 focus:ring-saie-primary/20';

export const CLASE_CAMPO = `min-h-11 px-4 text-base ${BASE_CAMPO}`;

export const CLASE_CAMPO_FILTRO = `h-10 px-3 text-base sm:text-sm pointer-coarse:h-11 ${BASE_CAMPO}`;

export const CLASE_CAMPO_TEXTO = `px-3 py-2 text-base sm:text-sm ${BASE_CAMPO}`;

export const CLASE_ETIQUETA = 'text-sm font-semibold text-saie-text';

export const CLASE_AYUDA = 'm-0 text-sm text-saie-muted';
