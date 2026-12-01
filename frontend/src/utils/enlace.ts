/** AC-11: una evidencia solo es un enlace si es una URL web (`http` o `https`). */
export function esEnlaceWeb(texto: string): boolean {
  return /^https?:\/\/\S+$/i.test(texto.trim());
}
