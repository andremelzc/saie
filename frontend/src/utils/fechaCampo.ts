/** Conversión entre el valor de los campos de fecha (`AAAA-MM-DD`), `Date` local y el texto. */

export function fechaDeIso(iso: string): Date | undefined {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!partes) return undefined;
  const [, anio, mes, dia] = partes.map(Number);
  const fecha = new Date(anio, mes - 1, dia);
  // El 31 de febrero no existe: `Date` lo correría a marzo.
  return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia
    ? fecha
    : undefined;
}

export function isoDeFecha(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** “05/10/2026”, como se escribe en el campo. */
export function textoDeCampo(iso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : '';
}

/** Lo escrito (“5/10/2026”, “05102026” o “2026-10-05”) como `AAAA-MM-DD`; null si no es fecha. */
export function isoDeTexto(texto: string): string | null {
  const limpio = texto.trim();
  const local =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(limpio) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(limpio);
  const iso = local
    ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}`
    : limpio;
  return fechaDeIso(iso) ? iso : null;
}

/** Pone las barras mientras se escribe: “05” → “05/”, “05/10” → “05/10/”. */
export function conBarras(nuevo: string, anterior: string): string {
  if (nuevo.length <= anterior.length) return nuevo;
  if (/^\d{8}$/.test(nuevo)) return `${nuevo.slice(0, 2)}/${nuevo.slice(2, 4)}/${nuevo.slice(4)}`;
  if (/^\d{2}$/.test(nuevo) || /^\d{1,2}\/\d{2}$/.test(nuevo)) return `${nuevo}/`;
  return nuevo;
}
