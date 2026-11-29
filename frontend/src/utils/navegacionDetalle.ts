import type { NavegacionDetalle } from '../components/ui/Drawer';

/**
 * L-04: anterior y siguiente de la fila abierta dentro de la lista que se ve (ya filtrada y
 * ordenada). Sin fila abierta, o si ya no está en la lista, no hay navegación.
 */
export function navegacionDeLista<T>(
  items: readonly T[],
  actual: T | null,
  clave: (item: T) => string,
  ir: (item: T) => void,
): NavegacionDetalle | undefined {
  if (!actual) return undefined;
  const indice = items.findIndex((item) => clave(item) === clave(actual));
  if (indice < 0) return undefined;
  return {
    onAnterior: indice > 0 ? () => ir(items[indice - 1]) : undefined,
    onSiguiente: indice < items.length - 1 ? () => ir(items[indice + 1]) : undefined,
    posicion: `${indice + 1} de ${items.length}`,
  };
}
