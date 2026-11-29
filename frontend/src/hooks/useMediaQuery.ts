import { useCallback, useSyncExternalStore } from 'react';

/**
 * `true` mientras la ventana cumple la consulta de medios (p. ej. `(min-width: 1440px)`). Sin
 * `matchMedia` (pruebas o navegadores antiguos) devuelve `false`: la versión angosta, que funciona
 * en cualquier ancho.
 */
export function useMediaQuery(consulta: string): boolean {
  const suscribir = useCallback(
    (avisar: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const lista = window.matchMedia(consulta);
      if (typeof lista?.addEventListener !== 'function') return () => {};
      lista.addEventListener('change', avisar);
      return () => lista.removeEventListener('change', avisar);
    },
    [consulta],
  );
  const leer = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? Boolean(window.matchMedia(consulta)?.matches)
      : false;
  return useSyncExternalStore(suscribir, leer, () => false);
}

/** L-04: desde este ancho el detalle se muestra al lado de la lista, sin tapar la tabla. */
export const CONSULTA_MAESTRO_DETALLE = '(min-width: 1440px)';
