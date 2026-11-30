import { fireEvent, screen, within } from '@testing-library/react';

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * El `Desplegable` es un combobox cuyo nombre accesible es «etiqueta + valor elegido» (p. ej.
 * «Piso Piso 1»). Lo busca por el comienzo de su etiqueta.
 */
export function desplegable(etiqueta: string, dentro: HTMLElement = document.body): HTMLElement {
  return within(dentro).getByRole('combobox', {
    name: new RegExp(`^${escapar(etiqueta)}(\\s|$)`),
  });
}

/** Abre el desplegable de esa etiqueta y pulsa la opción indicada. */
export function elegirEnDesplegable(
  etiqueta: string,
  opcion: string | RegExp,
  dentro: HTMLElement = document.body,
): void {
  fireEvent.click(desplegable(etiqueta, dentro));
  fireEvent.click(screen.getByRole('option', { name: opcion }));
}
