/**
 * El aspecto común de las tablas del panel, en un solo lugar.
 *
 * - La cabecera va en guinda oscuro con texto blanco: si tuviera el color del fondo de la página,
 *   no se distinguiría de él.
 * - La fila cuyo detalle está abierto (en un modal) queda con un tinte guinda suave, sin franjas.
 */
export const CLASE_CABECERA_TABLA = 'bg-saie-primary-dark text-xs font-semibold text-white';

/** El `li` (o `tr`) de la fila cuyo detalle está abierto. */
export const CLASE_FILA_ABIERTA = 'bg-saie-primary/[0.06]';
