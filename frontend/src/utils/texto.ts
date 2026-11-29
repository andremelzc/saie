/**
 * «1 sección» o «3 secciones»: cantidad con el sustantivo en el número correcto. Sustituye a los
 * plurales con paréntesis («sección(es)») que se leían como un formulario sin pulir.
 */
export function plural(cantidad: number, singular: string, pluralTexto: string): string {
  return `${cantidad} ${cantidad === 1 ? singular : pluralTexto}`;
}

/** T-07: «Actualizado recién», «Actualizado hace 1 min», «hace 12 min» o «hace 2 h». */
export function textoActualizado(desde: number, ahora: number): string {
  const minutos = Math.floor(Math.max(0, ahora - desde) / 60_000);
  if (minutos < 1) return 'Actualizado recién';
  if (minutos < 60) return `Actualizado hace ${minutos} min`;
  return `Actualizado hace ${Math.floor(minutos / 60)} h`;
}
