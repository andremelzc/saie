export interface GrupoErrorImportacion {
  /** Clave que agrupa: el mensaje sin el número de fila ni los valores concretos. */
  tipo: string;
  /** Título legible del grupo; nunca lleva “N” en lugar de un dato (IM-01). */
  titulo: string;
  /** Los mensajes originales de este grupo, en el orden en que llegaron. */
  errores: string[];
}

/** “Fila 12: …” o “Fila 12 - …”: el prefijo con el número de fila que añade el backend. */
const PREFIJO_FILA = /^\s*fila\s+\d+\s*[:\-–]\s*/i;

/**
 * Convierte un mensaje de error de una fila en su “tipo”: sin el número de fila y con los valores
 * concretos (entre comillas) y los números reemplazados, de modo que 400 filas con un código de
 * curso inexistente distinto cada una caigan en un solo grupo (Issue 4.53).
 */
export function tipoDeError(mensaje: string): string {
  const sinFila = mensaje.replace(PREFIJO_FILA, '').trim();
  const generico = sinFila
    .replace(/'[^']*'|"[^"]*"|“[^”]*”/g, '“…”')
    .replace(/\b\d+(?:[.,:]\d+)*\b/g, 'N')
    .replace(/\s+/g, ' ');
  return generico || 'Error sin detalle';
}

/** Un título propio para cada tipo de error conocido. */
const TITULOS: [RegExp, string][] = [
  [/hora de inicio .* debe ser menor/i, 'Hora de inicio posterior a la de fin'],
  [/no existe la secci[oó]n/i, 'La sección no existe'],
  [/no existe el curso/i, 'El curso no existe'],
  [/periodo .* no est[aá] registrado/i, 'Periodo sin registrar'],
  [/periodo .* est[aá] cerrado/i, 'Periodo cerrado'],
  [/periodo .* est[aá] concluido/i, 'Periodo concluido'],
  [/se repite/i, 'Filas repetidas'],
  [/ya lo usa el alumno/i, 'Correo usado por otro alumno'],
  [
    /SOFTWARE_NO_REGISTRADO|software que no está en el catálogo/i,
    'Software que no está en el catálogo',
  ],
  [/caracteres dañados/i, 'Caracteres dañados'],
];

const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** El mensaje de una fila sin su prefijo “Fila 12:”. */
const sinNumeroDeFila = (mensaje: string) =>
  mensaje
    .replace(PREFIJO_FILA, '')
    .replace(/^\s*fila\s+\d+\s*/i, '')
    .trim();

/** Con una sola fila se muestra su mensaje; con varias, el título de su tipo. */
function tituloDeGrupo(errores: string[]): string {
  const original = sinNumeroDeFila(errores[0]);
  if (!original) return 'Error sin detalle';
  if (errores.length === 1) return conMayuscula(original);
  const conocido = TITULOS.find(([patron]) => patron.test(original));
  return conocido ? conocido[1] : conMayuscula(tipoDeError(errores[0]).replace(/“…”|\bN\b/g, '…'));
}

/**
 * Agrupa los errores de una importación por tipo, del grupo más numeroso al menos numeroso. Un
 * archivo puede traer hasta 20 000 filas: la pantalla muestra los primeros de cada grupo y deja
 * descargar todos, así que agrupar aquí es lo que evita pintar miles de líneas.
 */
export function agruparErroresPorTipo(errores: string[]): GrupoErrorImportacion[] {
  const grupos = new Map<string, GrupoErrorImportacion>();
  for (const error of errores) {
    const tipo = tipoDeError(error);
    const grupo = grupos.get(tipo);
    if (grupo) grupo.errores.push(error);
    else grupos.set(tipo, { tipo, titulo: '', errores: [error] });
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, titulo: tituloDeGrupo(g.errores) }))
    .sort((a, b) => b.errores.length - a.errores.length);
}

/** “Fila 12: …” o “Fila 12 (C1 · Grupo 1 · Laboratorio): …”: la fila ya se ve en su columna. */
const PREFIJO_FILA_CON_ROTULO = /^\s*fila\s+\d+(?:\s*\(.*?\))?\s*[:\-–]\s*/i;

/**
 * El error de una fila tal como se lee en la revisión: sin el número ni el nombre de la fila (ya
 * están en sus columnas) y, cuando se sabe, con qué hacer para corregirlo.
 */
export function explicarErrorDeFila(mensaje: string): string {
  const texto = mensaje.replace(PREFIJO_FILA_CON_ROTULO, '').trim();
  const software = /software que no está en el catálogo:\s*(.+)$/i.exec(texto);
  if (software) {
    const nombres = software[1].split(/,\s*/).map((n) => `“${n}”`);
    const lista =
      nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}` : nombres[0];
    return nombres.length > 1
      ? `${lista} no están en el catálogo de software. Regístralos en “Software” o quítalos de esta fila.`
      : `${lista} no está en el catálogo de software. Regístralo en “Software” o quítalo de esta fila.`;
  }
  return conMayuscula(texto);
}
