import { parse } from 'csv-parse/sync';
import { HttpError } from './http';
import { TipoImportacion } from '../types/importacion';

/** Tope de filas por envío: cada fila implica varias consultas a la base de datos. */
export const MAX_FILAS_IMPORTACION = 20000;

const VALORES_VERDADEROS = new Set(['true', '1', 'si', 'sí', 's', 'x', 'yes', 'y']);

function aBooleano(valor: string): boolean {
  return VALORES_VERDADEROS.has(valor.trim().toLowerCase());
}

function sinAcentos(valor: string): string {
  return valor.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Las listas dentro de una celda CSV se separan con `|`, `;` o `,` (esta última entre comillas). */
function aLista(valor: string): string[] {
  return valor
    .split(/[|;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Lee un CSV con encabezado. Acepta `,` o `;` como separador (Excel en español exporta con `;`)
 * y un BOM inicial. Cualquier problema de formato se reporta como 400.
 *
 * §8.6: también acepta una tabla copiada de Excel y pegada (columnas separadas por tabulador).
 */
export function parsearCsv(texto: string): Record<string, string>[] {
  const sinBom = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  const primeraLinea = sinBom.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = primeraLinea.includes('\t')
    ? '\t'
    : primeraLinea.includes(';') && !primeraLinea.includes(',')
      ? ';'
      : ',';

  try {
    return parse(texto, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      delimiter,
    }) as Record<string, string>[];
  } catch (error: unknown) {
    const detalle = error instanceof Error ? error.message : 'formato desconocido';
    throw new HttpError(400, `El archivo CSV no es válido: ${detalle}`);
  }
}

/**
 * §8.6 B: un Excel «tal como llega» escribe el tipo de aula a su manera («Laboratorio», «Teoría»,
 * «Lab.»). Se lleva a los valores del sistema; lo que no se reconoce queda igual y lo rechaza el
 * validador con su mensaje.
 */
function normalizarTipoEspacio(valor: string): string {
  const v = sinAcentos(valor.trim().toUpperCase()).replace(/[^A-Z_ ]/g, '');
  if (v === 'LABORATORIO' || v === 'LAB' || v.startsWith('LABORATORIO')) return 'LABORATORIO';
  if (['AULA_TEORICA', 'AULA TEORICA', 'TEORIA', 'TEORICA', 'AULA', 'TEO'].includes(v)) {
    return 'AULA_TEORICA';
  }
  return valor.trim().toUpperCase();
}

/** `8:00` → `08:00`, para que una hora escrita sin cero inicial no se rechace. */
function normalizarHora(valor: string): string {
  const limpio = valor.trim();
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(limpio);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : limpio;
}

/**
 * Un CSV solo trae texto: convierte las columnas que los esquemas Zod esperan como booleano o
 * lista. Los nombres de columna son los mismos campos del esquema (camelCase).
 */
export function normalizarFilaCsv(
  tipo: TipoImportacion,
  fila: Record<string, string>,
): Record<string, unknown> {
  const normalizada: Record<string, unknown> = { ...fila };

  switch (tipo) {
    case 'cursos-secciones':
      if (typeof fila.tipoEspacioRequerido === 'string') {
        normalizada.tipoEspacioRequerido = normalizarTipoEspacio(fila.tipoEspacioRequerido);
      }
      if (typeof fila.stackSoftwareRequerido === 'string') {
        normalizada.stackSoftwareRequerido = aLista(fila.stackSoftwareRequerido);
      }
      break;
    case 'horarios':
      if (typeof fila.diaSemana === 'string') {
        normalizada.diaSemana = sinAcentos(fila.diaSemana.trim().toUpperCase());
      }
      for (const campo of ['horaInicio', 'horaFin'] as const) {
        if (typeof fila[campo] === 'string') normalizada[campo] = normalizarHora(fila[campo]);
      }
      break;
    case 'matriculas':
      if (typeof fila.movilidadReducida === 'string') {
        normalizada.movilidadReducida = aBooleano(fila.movilidadReducida);
      }
      if (typeof fila.crearCuentaAcceso === 'string') {
        if (fila.crearCuentaAcceso === '') {
          delete normalizada.crearCuentaAcceso;
        } else {
          normalizada.crearCuentaAcceso = aBooleano(fila.crearCuentaAcceso);
        }
      }
      break;
    case 'docentes':
      break;
  }

  return normalizada;
}

/** §8.6 B: una tabla tal como llega (Excel o texto pegado) y qué columna es cada campo. */
export interface TablaConColumnas {
  tabla: { encabezados: string[]; filas: unknown[][] };
  /** `campo → encabezado`, como `{ "codigoAlumno": "Código" }`. */
  columnas: Record<string, string>;
  /** Valor para un campo que no tiene columna, como `{ "periodo": "2026-2" }`. */
  valoresFijos?: Record<string, string>;
}

function esTablaConColumnas(cuerpo: unknown): cuerpo is TablaConColumnas {
  if (cuerpo === null || typeof cuerpo !== 'object') return false;
  const c = cuerpo as Partial<TablaConColumnas>;
  return (
    c.tabla !== undefined &&
    typeof c.tabla === 'object' &&
    c.tabla !== null &&
    Array.isArray(c.tabla.encabezados) &&
    Array.isArray(c.tabla.filas) &&
    c.columnas !== undefined &&
    typeof c.columnas === 'object' &&
    c.columnas !== null
  );
}

/**
 * §8.6 B: convierte una tabla con sus encabezados en filas con los nombres de campo del importador.
 * Las filas totalmente vacías se saltan. 400 si una columna indicada no está en la tabla.
 */
export function aplicarColumnas(tipo: TipoImportacion, entrada: TablaConColumnas): unknown[] {
  const { encabezados, filas } = entrada.tabla;
  const indices = Object.entries(entrada.columnas)
    .filter(([, encabezado]) => typeof encabezado === 'string' && encabezado !== '')
    .map(([campo, encabezado]) => {
      const i = encabezados.indexOf(encabezado);
      if (i < 0) throw new HttpError(400, `La columna «${encabezado}» no está en el archivo`);
      return [campo, i] as const;
    });
  const fijos = Object.entries(entrada.valoresFijos ?? {}).filter(
    (e): e is [string, string] => typeof e[1] === 'string',
  );
  return filas
    .filter((fila) => Array.isArray(fila) && fila.some((v) => String(v ?? '').trim() !== ''))
    .map((fila) => {
      const registro: Record<string, string> = {};
      for (const [campo, valor] of fijos) registro[campo] = valor.trim();
      for (const [campo, i] of indices) {
        const valor = String(fila[i] ?? '').trim();
        if (valor !== '' || registro[campo] === undefined) registro[campo] = valor;
      }
      return normalizarFilaCsv(tipo, registro);
    });
}

/**
 * Obtiene las filas a importar del cuerpo de la solicitud:
 * - texto (`text/csv` o `text/plain`): CSV con encabezado, o una tabla pegada con tabuladores;
 * - JSON: un arreglo de filas, un objeto `{ "datos": [...] }` o una tabla con la correspondencia
 *   de columnas `{ "tabla": { encabezados, filas }, "columnas": {...}, "valoresFijos"?: {...} }`.
 */
export function extraerFilas(tipo: TipoImportacion, cuerpo: unknown): unknown[] {
  let filas: unknown[];

  if (typeof cuerpo === 'string') {
    filas = parsearCsv(cuerpo).map((fila) => normalizarFilaCsv(tipo, fila));
  } else if (esTablaConColumnas(cuerpo)) {
    filas = aplicarColumnas(tipo, cuerpo);
  } else if (Array.isArray(cuerpo)) {
    filas = cuerpo;
  } else if (
    cuerpo !== null &&
    typeof cuerpo === 'object' &&
    Array.isArray((cuerpo as { datos?: unknown }).datos)
  ) {
    filas = (cuerpo as { datos: unknown[] }).datos;
  } else {
    throw new HttpError(
      400,
      'Envía un CSV (Content-Type: text/csv) o un JSON con la lista de filas',
    );
  }

  if (filas.length === 0) {
    throw new HttpError(400, 'El archivo no contiene filas para importar');
  }
  if (filas.length > MAX_FILAS_IMPORTACION) {
    throw new HttpError(
      413,
      `El archivo supera el máximo de ${MAX_FILAS_IMPORTACION} filas por envío`,
    );
  }

  return filas;
}
