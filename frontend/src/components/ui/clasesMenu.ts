/**
 * Opciones de los menús desplegables (cuenta, importar, descargar, “Más”, acciones de fila): un solo
 * resalte, visible con el cursor y con el teclado.
 */
const BASE =
  'flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm whitespace-nowrap font-medium no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11';

const NORMAL =
  'text-saie-text hover:bg-saie-primary/10 hover:text-saie-primary focus-visible:bg-saie-primary/10 focus-visible:text-saie-primary';

export const CLASE_OPCION_MENU = `${BASE} ${NORMAL}`;

/** La pantalla en la que ya se está. */
export const CLASE_OPCION_MENU_ACTIVA = `${BASE} bg-saie-primary/10 font-bold text-saie-primary`;

export const CLASE_OPCION_MENU_PELIGRO = `${BASE} text-saie-danger-strong hover:bg-saie-danger-soft focus-visible:bg-saie-danger-soft`;

/** Opción con un título y una línea de explicación: la explicación sí se parte en líneas. */
export const CLASE_OPCION_MENU_DOBLE = `${CLASE_OPCION_MENU} flex-col items-start! justify-center gap-0! py-2 whitespace-normal!`;
