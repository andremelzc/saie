/**
 * Controles del mapa: los mismos del resto de la aplicación, en su tamaño compacto de 44 px (el
 * mínimo táctil; el de 48 px sobra en una barra de herramientas). Los botones salen de
 * `clasesBoton` y los campos tienen el radio, el borde (3.68:1, WCAG 1.4.11) y el foco de
 * `CLASE_CAMPO`; así el buscador, el día y la hora, los filtros y «Ampliar mapa» se ven y se miden
 * igual que un formulario cualquiera.
 */

/** Campo de texto o lista desplegable. */
export const CLASE_CAMPO_MAPA =
  'min-h-11 rounded-xl border border-saie-border bg-white px-3 text-sm text-saie-text placeholder:text-saie-muted focus:border-saie-primary focus:outline-none focus:ring-3 focus:ring-saie-primary/20';

/**
 * El detalle del espacio elegido, flotando sobre la esquina superior izquierda del mapa (desde
 * `lg`; por debajo, `PanelEspacio` con `hojaMovil` lo fija sobre el borde inferior).
 */
export const CLASE_DETALLE_FLOTANTE =
  'self-start lg:absolute lg:left-3 lg:top-3 lg:z-20 lg:max-h-[calc(100%-1.5rem)] lg:w-80 lg:overflow-auto lg:shadow-lg max-lg:bottom-3';
