import { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import { esCodigoDocente } from '../lib/formatosInstitucionales';
import { formatearSoftware } from '../lib/software';
import { formatearNombre } from '../lib/formatoNombre';
import {
  AConfirmarPdfSumDTO,
  LecturaPdfSumDTO,
  TablaImportacionDTO,
  TipoImportacion,
} from '../types/importacion';
import { CAMPOS_IMPORTACION } from './mapeoColumnas.service';

/**
 * DA-04 (auditoría) — Lector del “Reporte de Programación de Asignaturas” del SUM (opción B de
 * `docs/propuesta_importacion_pdf_sum.md`).
 *
 * El reporte es un PDF generado por sistema con una tabla por ciclo. Cada fila de la tabla es una
 * sección y su primera franja; las franjas siguientes de la misma sección van en filas propias sin
 * asignatura ni sección. Columnas que se reconocen por su encabezado (sin importar mayúsculas ni
 * tildes): Asignatura (código y nombre, juntos o con una columna “Código” a su izquierda),
 * Créditos, Sección, Docente (código y nombre, igual que la asignatura), Tope, Matriculados (o
 * “Tope/Mat.” juntos), Aula y Día y horas (juntos o en dos columnas).
 *
 * El texto se lee con sus coordenadas (`pdfjs-dist`) y cada fragmento se asigna a la columna cuyo
 * encabezado empieza a su izquierda. El resultado son las mismas filas que los CSV de docentes,
 * cursos y secciones y horarios: pasan por la misma vista previa, los mismos validadores, el
 * historial y “Deshacer”. Lo que el reporte no define va a “A confirmar”.
 *
 * Datos personales: el encabezado del reporte trae el código y el nombre de quien lo descargó. Solo
 * se leen las filas debajo del encabezado de la tabla, así que ese dato nunca se usa, y el PDF no se
 * guarda.
 */

/** Un trozo de texto del PDF con su posición (origen abajo a la izquierda, en puntos). */
export interface FragmentoPdf {
  texto: string;
  x: number;
  y: number;
  ancho: number;
}

/** Una línea del PDF: los fragmentos a la misma altura, de izquierda a derecha. */
export interface LineaPdf {
  pagina: number;
  y: number;
  fragmentos: FragmentoPdf[];
}

type Columna =
  | 'codigoCurso'
  | 'asignatura'
  | 'creditos'
  | 'seccion'
  | 'codigoDocente'
  | 'docente'
  | 'tope'
  | 'matriculados'
  | 'topeMatriculados'
  | 'aula'
  | 'dia'
  | 'horas'
  | 'diaHoras';

interface InicioColumna {
  columna: Columna;
  x: number;
}

export interface FranjaSum {
  dia: string;
  horaInicio: string;
  horaFin: string;
}

export interface SeccionSum {
  codigoCurso: string;
  nombreCurso: string;
  ciclo: number | null;
  creditos: number | null;
  codigoSeccion: string;
  codigoDocente: string | null;
  nombreDocente: string | null;
  tope: number | null;
  matriculados: number | null;
  aula: string | null;
  franjas: FranjaSum[];
  /** Franjas que no se pudieron leer, con el texto tal como venía. */
  franjasIlegibles: string[];
}

export interface ReporteSum {
  periodo: string | null;
  secciones: SeccionSum[];
  /** Líneas dentro de la tabla que no se pudieron interpretar. */
  sinLeer: string[];
}

// ---------------------------------------------------------------------------------------------
// 1. Texto con coordenadas
// ---------------------------------------------------------------------------------------------

/** Tolerancia vertical (puntos) para considerar dos fragmentos en la misma línea. */
const TOLERANCIA_LINEA = 2.5;
/** Separación horizontal máxima (puntos) para unir dos fragmentos en uno. */
const UNION_FRAGMENTOS = 3.5;

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjsCargado: Promise<Pdfjs> | null = null;

/**
 * pdfjs-dist 4 solo se publica como módulo ES: desde este backend en CommonJS se carga con
 * `import()` la primera vez que hace falta. La build “legacy” funciona en Node sin trabajador aparte.
 */
function cargarPdfjs(): Promise<Pdfjs> {
  pdfjsCargado ??= import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsCargado;
}

interface ItemTexto {
  str: string;
  transform: number[];
  width: number;
}

/**
 * Lee el texto de cada página con su posición. 400 si el archivo no es un PDF legible. Se
 * desactiva la evaluación de código de las fuentes (`isEvalSupported`) porque el PDF llega de fuera.
 */
export async function extraerLineas(contenido: Buffer): Promise<LineaPdf[]> {
  const pdfjs = await cargarPdfjs();
  let documento;
  try {
    documento = await pdfjs.getDocument({
      data: new Uint8Array(contenido),
      isEvalSupported: false,
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: 0,
    }).promise;
  } catch {
    throw new HttpError(
      400,
      'No se pudo leer el archivo. Sube el reporte en PDF tal como lo descargaste del SUM',
    );
  }

  const lineas: LineaPdf[] = [];
  try {
    for (let n = 1; n <= documento.numPages; n++) {
      const pagina = await documento.getPage(n);
      const { items } = await pagina.getTextContent();
      const fragmentos = (items as ItemTexto[])
        .filter((i) => typeof i.str === 'string' && i.str.trim() !== '')
        .map((i) => ({ texto: i.str, x: i.transform[4], y: i.transform[5], ancho: i.width }));
      lineas.push(...agruparEnLineas(fragmentos, n));
    }
  } finally {
    await documento.destroy();
  }
  return lineas;
}

/** Agrupa los fragmentos de una página en líneas (de arriba abajo) y une los que van pegados. */
export function agruparEnLineas(fragmentos: FragmentoPdf[], pagina: number): LineaPdf[] {
  const ordenados = [...fragmentos].sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas: LineaPdf[] = [];
  for (const f of ordenados) {
    const linea = lineas.find((l) => Math.abs(l.y - f.y) <= TOLERANCIA_LINEA);
    if (linea) linea.fragmentos.push(f);
    else lineas.push({ pagina, y: f.y, fragmentos: [f] });
  }
  for (const l of lineas) {
    l.fragmentos.sort((a, b) => a.x - b.x);
    const unidos: FragmentoPdf[] = [];
    for (const f of l.fragmentos) {
      const previo = unidos[unidos.length - 1];
      if (previo && f.x - (previo.x + previo.ancho) <= UNION_FRAGMENTOS) {
        const separador = f.x - (previo.x + previo.ancho) > 0.5 ? ' ' : '';
        previo.texto = `${previo.texto}${separador}${f.texto}`.replace(/\s+/g, ' ');
        previo.ancho = f.x + f.ancho - previo.x;
      } else {
        unidos.push({ ...f, texto: f.texto.replace(/\s+/g, ' ').trim() });
      }
    }
    l.fragmentos = unidos.filter((f) => f.texto !== '');
  }
  return lineas.sort((a, b) => b.y - a.y);
}

// ---------------------------------------------------------------------------------------------
// 2. Interpretación de la tabla
// ---------------------------------------------------------------------------------------------

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Qué columna es un encabezado, o `null` si no es uno conocido. */
function columnaDeEncabezado(texto: string): Columna | null {
  const t = normalizar(texto);
  if (/^(asignatura|curso|nombre( de la)? asignatura)/.test(t)) return 'asignatura';
  if (/^cod(igo)?( de)?( (asignatura|curso))?$/.test(t)) return 'codigoCurso';
  if (/^cod(igo)?( del?)? (docente|profesor)$/.test(t)) return 'codigoDocente';
  if (/^(docente|profesor)/.test(t)) return 'docente';
  if (/^(cred|creditos|cr)\b/.test(t)) return 'creditos';
  if (/^(sec|seccion|grupo)\b/.test(t)) return 'seccion';
  if (/^tope/.test(t)) return /mat/.test(t) ? 'topeMatriculados' : 'tope';
  if (/^(mat|matri|matric|matriculados|inscritos)\b/.test(t)) return 'matriculados';
  if (/^aula/.test(t)) return 'aula';
  if (/^dia/.test(t)) return /hora|horario/.test(t) ? 'diaHoras' : 'dia';
  if (/^(hora|horas|horario)\b/.test(t)) return 'horas';
  return null;
}

/** Las columnas de una línea de encabezado, o `null` si la línea no es el encabezado de la tabla. */
export function leerEncabezado(linea: LineaPdf): InicioColumna[] | null {
  const columnas: InicioColumna[] = [];
  for (const f of linea.fragmentos) {
    const columna = columnaDeEncabezado(f.texto);
    if (columna) columnas.push({ columna, x: f.x });
  }
  const tiene = (c: Columna) => columnas.some((x) => x.columna === c);
  const tieneFranja = tiene('diaHoras') || (tiene('dia') && tiene('horas')) || tiene('horas');
  if (!tiene('asignatura') || !tiene('seccion') || !tieneFranja) return null;

  // Un “Código” suelto antes del docente es el código del docente.
  const xDocente = columnas.find((c) => c.columna === 'docente')?.x ?? Infinity;
  const xAsignatura = columnas.find((c) => c.columna === 'asignatura')?.x ?? Infinity;
  for (const c of columnas) {
    if (c.columna === 'codigoCurso' && c.x > xAsignatura && c.x < xDocente) {
      c.columna = 'codigoDocente';
    }
  }
  return columnas.sort((a, b) => a.x - b.x);
}

/** Margen (puntos) por el que un valor puede empezar un poco a la izquierda de su encabezado. */
const MARGEN_COLUMNA = 4;

/** Celdas de una fila: el texto de cada columna. */
type Celdas = Partial<Record<Columna, string>>;

/** A qué columna va un fragmento según dónde empieza (`x`). */
type UbicarColumna = (x: number) => Columna;

/** Por el inicio del encabezado: el último que empieza a la izquierda del valor. */
function ubicarPorEncabezado(columnas: InicioColumna[]): UbicarColumna {
  return (x) => {
    let elegida: InicioColumna | undefined;
    for (const c of columnas) if (x + MARGEN_COLUMNA >= c.x) elegida = c;
    return (elegida ?? columnas[0]).columna;
  };
}

/** Separación (puntos) entre dos inicios de valores para que sean columnas distintas. */
const SEPARACION_COLUMNAS = 9;

/**
 * Por dónde empiezan de verdad los valores. En el reporte del SUM los datos no se alinean con su
 * encabezado: el docente empieza antes que “Docente” (debajo de “Sec.”), el aula antes que “Aula”
 * y las horas antes que “Horas Clase”. Se agrupan los inicios de los valores en columnas y se
 * emparejan en orden con los encabezados, cada grupo con el encabezado más cercano sin cruzarse.
 * Si hay más grupos que encabezados, se usa el inicio del encabezado.
 */
export function ubicarPorDatos(columnas: InicioColumna[], xs: number[]): UbicarColumna {
  const cuenta = new Map<number, number>();
  for (const x of xs) cuenta.set(Math.round(x), (cuenta.get(Math.round(x)) ?? 0) + 1);
  const ordenadas = [...cuenta.keys()].sort((a, b) => a - b);
  const todos: { desde: number; hasta: number; veces: number }[] = [];
  for (const x of ordenadas) {
    const ultimo = todos[todos.length - 1];
    if (ultimo && x - ultimo.hasta <= SEPARACION_COLUMNAS) {
      ultimo.hasta = x;
      ultimo.veces += cuenta.get(x)!;
    } else todos.push({ desde: x, hasta: x, veces: cuenta.get(x)! });
  }
  // Los inicios que aparecen pocas veces son palabras sueltas dentro de una celda (un nombre largo
  // partido), no columnas: van con la columna que tienen a la izquierda.
  const maximo = Math.max(0, ...todos.map((g) => g.veces));
  const grupos = todos.filter((g) => g.veces >= maximo * 0.1);
  const m = grupos.length;
  const n = columnas.length;
  if (m === 0 || m > n) return ubicarPorEncabezado(columnas);

  // Emparejamiento en orden de menor distancia (programación dinámica): grupo i → encabezado j.
  const costo = (i: number, j: number) => Math.abs(grupos[i].desde - columnas[j].x);
  const mejor: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(Infinity));
  for (let j = 0; j <= n; j++) mejor[0][j] = 0;
  for (let i = 1; i <= m; i++) {
    for (let j = i; j <= n; j++) {
      mejor[i][j] = Math.min(mejor[i][j - 1], mejor[i - 1][j - 1] + costo(i - 1, j - 1));
    }
  }
  const asignada: Columna[] = Array(m);
  for (let i = m, j = n; i > 0; j--) {
    if (mejor[i][j] === mejor[i - 1][j - 1] + costo(i - 1, j - 1)) {
      asignada[i - 1] = columnas[j - 1].columna;
      i--;
    }
  }
  return (x) => {
    // La columna que empieza a su izquierda (o la primera).
    const r = Math.round(x) + SEPARACION_COLUMNAS / 2;
    let indice = 0;
    grupos.forEach((g, i) => {
      if (g.desde <= r) indice = i;
    });
    return asignada[indice];
  };
}

/** El texto de cada columna en una fila de la tabla. */
function celdas(linea: LineaPdf, ubicar: UbicarColumna): Celdas {
  const salida: Celdas = {};
  for (const f of linea.fragmentos) {
    const columna = ubicar(f.x);
    salida[columna] = salida[columna] ? `${salida[columna]} ${f.texto}` : f.texto;
  }
  return salida;
}

const DIAS: Record<string, string> = {
  LUNES: 'LUNES',
  LU: 'LUNES',
  LUN: 'LUNES',
  MARTES: 'MARTES',
  MA: 'MARTES',
  MAR: 'MARTES',
  MIERCOLES: 'MIERCOLES',
  MI: 'MIERCOLES',
  MIE: 'MIERCOLES',
  JUEVES: 'JUEVES',
  JU: 'JUEVES',
  JUE: 'JUEVES',
  VIERNES: 'VIERNES',
  VI: 'VIERNES',
  VIE: 'VIERNES',
  SABADO: 'SABADO',
  SA: 'SABADO',
  SAB: 'SABADO',
  DOMINGO: 'DOMINGO',
  DO: 'DOMINGO',
  DOM: 'DOMINGO',
};

const hora = (h: string) => {
  const [hh, mm] = h.split(':');
  return `${hh.padStart(2, '0')}:${mm}`;
};

/** “LUNES 08:00 - 10:00”, “LU 8:00-10:00” o “Lunes 08:00 a 10:00” → franja; `null` si no se entiende. */
export function leerFranja(texto: string): FranjaSum | null {
  const t = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const m = /\b([A-Z]{2,9})\.?\s+(\d{1,2}:\d{2})\s*(?:-|–|A|AL)\s*(\d{1,2}:\d{2})/.exec(t);
  if (!m || !DIAS[m[1]]) return null;
  return { dia: DIAS[m[1]], horaInicio: hora(m[2]), horaFin: hora(m[3]) };
}

const ROMANOS: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
};

/** “CICLO 3”, “Ciclo: 03” o “CICLO III” → 3. */
function leerCiclo(texto: string): number | null {
  const m = /^\s*ciclo\s*:?\s*(\d{1,2}|[ivx]{1,4})\b/i.exec(texto);
  if (!m) return null;
  const valor = /^\d+$/.test(m[1]) ? Number(m[1]) : ROMANOS[m[1].toUpperCase()];
  return valor && valor >= 1 && valor <= 14 ? valor : null;
}

/** “2026-2”, “2026 - II” o “2026-II” → “2026-2”. */
export function leerPeriodo(texto: string): string | null {
  const m = /\b(20\d{2})\s*[-–]\s*(II|I|2|1|0)\b/i.exec(texto);
  if (!m) return null;
  const ciclo = { I: '1', II: '2' }[m[2].toUpperCase()] ?? m[2];
  return `${m[1]}-${ciclo}`;
}

/** Un código de curso, como `202SW0104`: letras y dígitos, con al menos un dígito. */
export const CODIGO_CURSO = /^(?=[A-Z0-9]*\d)[A-Z0-9]{5,12}$/;

/** “202SW0104 ASIGNATURA DE PRUEBA” → código y nombre. */
function separarCodigo(texto: string, esCodigo: (c: string) => boolean) {
  const [primero, ...resto] = texto.trim().split(/\s+/);
  if (primero && esCodigo(primero.toUpperCase())) {
    return { codigo: primero.toUpperCase(), nombre: resto.join(' ').trim() };
  }
  return { codigo: null, nombre: texto.trim() };
}

const entero = (t: string | undefined): number | null => {
  const m = /\d+/.exec(t ?? '');
  return m ? Number(m[0]) : null;
};

/** “01” → “1”: las secciones del SUM se escriben con cero a la izquierda. */
export const codigoSeccion = (t: string) => (/^\d+$/.test(t) ? String(Number(t)) : t.toUpperCase());

/** Docentes sin designar que el SUM escribe en lugar de un nombre. */
const SIN_DOCENTE = /^(por designar|por asignar|sin docente|a designar|-+)$/i;

/** Pie y cabecera de página que pueden caer dentro de la tabla. */
export const PIE_DE_PAGINA =
  /(?:^(?:pagina|pag|fecha|hora|usuario|total|reporte|impreso|documento verificable)\b)|(?:escanee este codigo)/i;

/** “- CÁLCULO I” → “CÁLCULO I”: el SUM separa el código del nombre con un guion. */
const sinGuion = (t: string) => t.replace(/^\s*[-–]\s*/, '').trim();

/** Una línea de la tabla con sus celdas y dónde está. */
interface FilaTabla {
  pagina: number;
  y: number;
  texto: string;
  celdas: Celdas;
}

/** Un bloque de la tabla: una sección (o la continuación de la anterior) en una o varias líneas. */
type Bloque = FilaTabla[];

/** La sección de un bloque: tiene sección y, si es la primera, el código del curso. */
const esFilaDeSeccion = (f: FilaTabla) => Boolean(f.celdas.seccion?.trim());

/**
 * Agrupa las filas en bloques. En el reporte del SUM cada sección ocupa varias líneas muy juntas
 * (el nombre del curso y el del docente se parten, y cada franja va en su línea, la primera arriba
 * de la de la sección), y entre secciones hay más espacio. Se corta donde el espacio es claramente
 * mayor que el de dentro de un bloque y, además, en cada fila con sección (por si el reporte va una
 * sección por línea): lo que queda antes de la primera es la continuación de la anterior.
 */
export function agruparEnBloques(filas: FilaTabla[][]): Bloque[] {
  const espacios = filas.flatMap((tramo) =>
    tramo
      .slice(1)
      .map((f, i) => tramo[i].y - f.y)
      .filter((d) => d > 0),
  );
  const minimo = espacios.length > 0 ? Math.min(...espacios) : 0;
  const corte = minimo * 1.6;

  const bloques: Bloque[] = [];
  for (const tramo of filas) {
    let actual: Bloque = [];
    tramo.forEach((f, i) => {
      const espacio = i > 0 ? tramo[i - 1].y - f.y : Infinity;
      if (actual.length > 0 && espacio > corte) {
        bloques.push(actual);
        actual = [];
      }
      actual.push(f);
    });
    if (actual.length > 0) bloques.push(actual);
  }

  // Un bloque con varias secciones (una por línea) se parte en cada una.
  return bloques.flatMap((bloque) => {
    const conSeccion = bloque.filter(esFilaDeSeccion);
    if (conSeccion.length <= 1) return [bloque];
    const partes: Bloque[] = [];
    let actual: Bloque = [];
    for (const f of bloque) {
      if (esFilaDeSeccion(f) && actual.some(esFilaDeSeccion)) {
        partes.push(actual);
        actual = [];
      }
      actual.push(f);
    }
    partes.push(actual);
    return partes;
  });
}

/** Une el texto de una columna en todas las líneas del bloque, de arriba abajo. */
const unir = (bloque: Bloque, ...columnas: Columna[]) =>
  bloque
    .flatMap((f) => columnas.map((c) => f.celdas[c]).filter(Boolean))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Interpreta las líneas del reporte. No toca la base. */
export function interpretarReporte(lineas: LineaPdf[]): ReporteSum {
  const reporte: ReporteSum = { periodo: null, secciones: [], sinLeer: [] };

  // 1. Las líneas de la tabla, en tramos (cada tramo, entre un encabezado o un ciclo y el siguiente),
  //    y el ciclo de cada tramo.
  type Tramo = { ciclo: number | null; columnas: InicioColumna[]; lineas: LineaPdf[] };
  const tramos: Tramo[] = [];
  let columnas: InicioColumna[] | null = null;
  let ciclo: number | null = null;
  let tramo: Tramo | null = null;
  let paginaActual = 0;
  for (const linea of lineas) {
    const textoLinea = linea.fragmentos.map((f) => f.texto).join(' ');
    if (linea.pagina !== paginaActual) {
      // La página nueva empieza un tramo nuevo. Si el reporte no repite el encabezado de la tabla
      // (el del SUM no lo repite), la tabla sigue con las mismas columnas que la página anterior.
      paginaActual = linea.pagina;
      tramo = null;
    }
    const encabezado = leerEncabezado(linea);
    if (encabezado) {
      columnas = encabezado;
      tramo = null;
      continue;
    }
    const nuevoCiclo = leerCiclo(textoLinea);
    if (nuevoCiclo !== null) {
      ciclo = nuevoCiclo;
      tramo = null;
      continue;
    }
    if (!columnas) {
      reporte.periodo ??= /periodo|semestre|ciclo academico/i.test(normalizar(textoLinea))
        ? leerPeriodo(textoLinea)
        : null;
      continue;
    }
    if (PIE_DE_PAGINA.test(normalizar(textoLinea))) continue;
    if (!tramo) {
      tramo = { ciclo, columnas, lineas: [] };
      tramos.push(tramo);
    }
    tramo.lineas.push(linea);
  }

  // 2. Las columnas, por dónde empiezan los valores (el mismo encabezado en todo el reporte).
  const ubicadores = new Map<string, UbicarColumna>();
  const ubicador = (cols: InicioColumna[]) => {
    const clave = cols.map((c) => `${c.columna}@${Math.round(c.x)}`).join('|');
    let u = ubicadores.get(clave);
    if (!u) {
      const xs = tramos
        .filter(
          (t) =>
            t.columnas === cols ||
            t.columnas.map((c) => `${c.columna}@${Math.round(c.x)}`).join('|') === clave,
        )
        .flatMap((t) => t.lineas.flatMap((l) => l.fragmentos.map((f) => f.x)));
      u = ubicarPorDatos(cols, xs);
      ubicadores.set(clave, u);
    }
    return u;
  };
  const filasPorTramo = tramos.map((t) => {
    const ubicar = ubicador(t.columnas);
    return t.lineas.map<FilaTabla>((l) => ({
      pagina: l.pagina,
      y: l.y,
      texto: l.fragmentos.map((f) => f.texto).join(' '),
      celdas: celdas(l, ubicar),
    }));
  });
  const cicloDe = new Map<FilaTabla, number | null>();
  filasPorTramo.forEach((filas, i) => filas.forEach((f) => cicloDe.set(f, tramos[i].ciclo)));

  // 3. Cada bloque es una sección o la continuación de la anterior.
  let curso: { codigo: string; nombre: string; creditos: number | null } | null = null;
  let seccion: SeccionSum | null = null;
  let cicloAnterior: number | null | undefined;
  for (const bloque of agruparEnBloques(filasPorTramo)) {
    const cicloBloque = cicloDe.get(bloque[0]) ?? null;
    if (cicloBloque !== cicloAnterior) {
      // Un ciclo nuevo no continúa la sección del anterior.
      curso = null;
      seccion = null;
      cicloAnterior = cicloBloque;
    }
    const textoAsignatura = unir(bloque, 'codigoCurso', 'asignatura');
    const textoSeccion = unir(bloque, 'seccion');
    const textoDocente = unir(bloque, 'codigoDocente', 'docente');
    const franjas = bloque.flatMap((f) => {
      const texto = [f.celdas.diaHoras, f.celdas.dia, f.celdas.horas].filter(Boolean).join(' ');
      return texto ? [texto] : [];
    });

    let nombreSuelto = '';
    if (textoAsignatura) {
      const { codigo, nombre } = separarCodigo(textoAsignatura, (x) => CODIGO_CURSO.test(x));
      if (codigo) {
        curso = { codigo, nombre: sinGuion(nombre), creditos: entero(unir(bloque, 'creditos')) };
        seccion = null;
      } else {
        nombreSuelto = sinGuion(nombre);
      }
    }

    if (textoSeccion) {
      if (!curso) {
        reporte.sinLeer.push(bloque.map((f) => f.texto).join(' '));
        continue;
      }
      if (nombreSuelto) curso.nombre = `${curso.nombre} ${nombreSuelto}`.trim();
      const docente =
        textoDocente && !SIN_DOCENTE.test(textoDocente)
          ? separarCodigo(textoDocente, esCodigoDocente)
          : null;
      const textoTopeMat = unir(bloque, 'topeMatriculados');
      const [tope, matriculados] = textoTopeMat
        ? (textoTopeMat.match(/\d+/g) ?? []).map(Number)
        : [entero(unir(bloque, 'tope')), entero(unir(bloque, 'matriculados'))];
      seccion = {
        codigoCurso: curso.codigo,
        nombreCurso: curso.nombre,
        ciclo: cicloBloque,
        creditos: curso.creditos,
        codigoSeccion: codigoSeccion(textoSeccion.split(/\s+/)[0]),
        codigoDocente: docente?.codigo ?? null,
        nombreDocente: docente ? sinGuion(docente.nombre) || null : null,
        tope: tope ?? null,
        matriculados: matriculados ?? null,
        // “--”: sin aula.
        aula:
          bloque.map((f) => f.celdas.aula?.trim()).find((a) => a && /[A-Z0-9]/i.test(a)) ?? null,
        franjas: [],
        franjasIlegibles: [],
      };
      reporte.secciones.push(seccion);
    } else {
      // Sin sección: sigue la anterior (el nombre del curso o del docente, o más franjas).
      let siguio = false;
      if (nombreSuelto && curso) {
        curso.nombre = `${curso.nombre} ${nombreSuelto}`.trim();
        if (seccion?.codigoCurso === curso.codigo) seccion.nombreCurso = curso.nombre;
        siguio = true;
      }
      if (textoDocente && seccion) {
        seccion.nombreDocente = `${seccion.nombreDocente ?? ''} ${sinGuion(textoDocente)}`.trim();
        siguio = true;
      }
      if (franjas.length === 0) {
        // Un curso con código y sin sección (su nombre en una línea aparte) también sigue.
        if (!siguio && !(textoAsignatura && curso)) {
          reporte.sinLeer.push(bloque.map((f) => f.texto).join(' '));
        }
        continue;
      }
    }

    for (const texto of franjas) {
      if (!seccion) {
        reporte.sinLeer.push(texto);
        continue;
      }
      const franja = leerFranja(texto);
      if (franja) seccion.franjas.push(franja);
      else seccion.franjasIlegibles.push(texto);
    }
  }
  return reporte;
}

// ---------------------------------------------------------------------------------------------
// 3. Filas de importación y “A confirmar”
// ---------------------------------------------------------------------------------------------

/** El sufijo con que SAIE nombra la sección de laboratorio de un grupo. */
const SUFIJO_LAB = '-LAB';

type Db = Pick<PrismaClient, 'docente' | 'seccion'>;

/** Una tabla del asistente con los campos del tipo, en su orden, ya emparejados. */
export function tablaDe(
  tipo: TipoImportacion,
  campos: string[],
  registros: Record<string, string>[],
): TablaImportacionDTO {
  const definicion = CAMPOS_IMPORTACION[tipo].filter((c) => campos.includes(c.campo));
  const encabezados = definicion.map((c) => c.etiqueta);
  return {
    hojas: [],
    hoja: '',
    encabezados,
    filas: registros.map((r) => definicion.map((c) => r[c.campo] ?? '')),
    campos: CAMPOS_IMPORTACION[tipo].map(({ campo, etiqueta, requerido }) => ({
      campo,
      etiqueta,
      requerido,
    })),
    columnasSugeridas: Object.fromEntries(definicion.map((c) => [c.campo, c.etiqueta])),
    columnasRecordadas: false,
  };
}

const seccionLegible = (s: { codigoCurso: string; nombreCurso: string }, codigo: string) =>
  `${s.nombreCurso ? formatearNombre(s.nombreCurso) : s.codigoCurso} (${s.codigoCurso}), sección ${codigo}`;

/**
 * Convierte el reporte en las filas de docentes, cursos y secciones y horarios, completando con la
 * base lo que el reporte no trae: el correo y el departamento de los docentes que ya existen y el
 * software de cada laboratorio. El software es del curso (no cambia de un periodo a otro): se toma
 * el del laboratorio del mismo grupo en el periodo y, si no existe, el del curso en el periodo más
 * reciente. Sin esto, la importación se lo quitaría.
 */
export async function filasDelReporte(reporte: ReporteSum, db: Db): Promise<LecturaPdfSumDTO> {
  const periodo = reporte.periodo;
  const aConfirmar: AConfirmarPdfSumDTO[] = [];
  const anotar = (tema: AConfirmarPdfSumDTO['tema'], titulo: string, detalle: string[]) => {
    if (detalle.length > 0) aConfirmar.push({ tema, titulo, detalle });
  };

  // --- Docentes
  const docentesDelReporte = new Map<string, string>();
  for (const s of reporte.secciones) {
    // El nombre de un docente puede salir cortado en alguna de sus secciones (su segunda línea cae
    // en otra fila de la tabla): de todas las que aparece, se queda con el más completo.
    const nombre = s.nombreDocente ?? '';
    if (
      s.codigoDocente &&
      nombre.length > (docentesDelReporte.get(s.codigoDocente)?.length ?? -1)
    ) {
      docentesDelReporte.set(s.codigoDocente, nombre);
    }
  }
  const existentes = await db.docente.findMany({
    where: { codigoDocente: { in: [...docentesDelReporte.keys()] } },
    select: { codigoDocente: true, correoInstitucional: true, departamento: true },
  });
  const docentePorCodigo = new Map(existentes.map((d) => [d.codigoDocente, d]));
  const docentesNuevos: string[] = [];
  const filasDocentes = [...docentesDelReporte].map(([codigo, nombre]) => {
    const enBase = docentePorCodigo.get(codigo);
    if (!enBase) docentesNuevos.push(`${nombre || codigo} (${codigo})`);
    return {
      codigoDocente: codigo,
      nombre,
      correoInstitucional: enBase?.correoInstitucional ?? '',
      departamento: enBase?.departamento ?? '',
    };
  });

  // --- Software de los laboratorios: del mismo grupo o, si no, del curso (el periodo más reciente)
  const labsEnBase = await db.seccion.findMany({
    where: {
      codigoSeccion: { endsWith: SUFIJO_LAB },
      curso: { codigo: { in: [...new Set(reporte.secciones.map((s) => s.codigoCurso))] } },
      softwareRequerido: { some: {} },
    },
    orderBy: { periodo: 'desc' },
    select: {
      codigoSeccion: true,
      periodo: true,
      curso: { select: { codigo: true } },
      softwareRequerido: {
        select: { software: { select: { nombre: true, version: true } } },
      },
    },
  });
  const softwareDeLab = new Map<string, string[]>();
  const softwareDeCurso = new Map<string, string[]>();
  for (const l of labsEnBase) {
    const programas = l.softwareRequerido.map((r) => formatearSoftware(r.software));
    if (l.periodo === periodo) softwareDeLab.set(`${l.curso.codigo}|${l.codigoSeccion}`, programas);
    if (!softwareDeCurso.has(l.curso.codigo)) softwareDeCurso.set(l.curso.codigo, programas);
  }

  // --- Secciones y horarios
  const filasSecciones: Record<string, string>[] = [];
  const filasHorarios: Record<string, string>[] = [];
  const unaFranja: string[] = [];
  const masDeDos: string[] = [];
  const sinFranja: string[] = [];
  const sinDocente: string[] = [];
  const ilegibles: string[] = [];
  let conAula = 0;
  let matriculadosTotal = 0;

  for (const s of reporte.secciones) {
    const comun = {
      codigoCurso: s.codigoCurso,
      nombreCurso: s.nombreCurso,
      ...(periodo ? { periodo } : {}),
      ciclo: s.ciclo === null ? '' : String(s.ciclo),
      creditos: s.creditos === null ? '' : String(s.creditos),
      codigoDocente: s.codigoDocente ?? '',
    };
    if (!s.codigoDocente) sinDocente.push(seccionLegible(s, s.codigoSeccion));
    if (s.aula) conAula++;
    matriculadosTotal += s.matriculados ?? 0;
    for (const f of s.franjasIlegibles) {
      ilegibles.push(`${seccionLegible(s, s.codigoSeccion)}: “${f}”`);
    }

    filasSecciones.push({
      ...comun,
      codigoSeccion: s.codigoSeccion,
      tipoEspacioRequerido: 'AULA_TEORICA',
    });
    const horario = (codigo: string, f: FranjaSum) =>
      filasHorarios.push({
        codigoCurso: s.codigoCurso,
        codigoSeccion: codigo,
        ...(periodo ? { periodo } : {}),
        diaSemana: f.dia,
        horaInicio: f.horaInicio,
        horaFin: f.horaFin,
      });

    if (s.franjas.length === 0) {
      sinFranja.push(seccionLegible(s, s.codigoSeccion));
      continue;
    }
    horario(s.codigoSeccion, s.franjas[0]);
    if (s.franjas.length === 1) {
      unaFranja.push(seccionLegible(s, s.codigoSeccion));
      continue;
    }
    // La regla del seed: la segunda franja es el laboratorio del grupo.
    const lab = `${s.codigoSeccion}${SUFIJO_LAB}`;
    const software =
      softwareDeLab.get(`${s.codigoCurso}|${lab}`) ?? softwareDeCurso.get(s.codigoCurso);
    filasSecciones.push({
      ...comun,
      codigoSeccion: lab,
      tipoEspacioRequerido: 'LABORATORIO',
      stackSoftwareRequerido: (software ?? []).join(' | '),
    });
    horario(lab, s.franjas[1]);
    if (s.franjas.length > 2) {
      for (const f of s.franjas.slice(2)) horario(s.codigoSeccion, f);
      masDeDos.push(
        `${seccionLegible(s, s.codigoSeccion)}: ${s.franjas.length} franjas; de la tercera en adelante se agregan a la teoría`,
      );
    }
  }

  if (!periodo) {
    anotar('periodo', 'El reporte no dice el periodo', [
      'Indica el periodo de las filas en el paso “Archivo” de cada importación.',
    ]);
  }
  anotar('laboratorio', 'Secciones con una sola franja: se importan solo como teoría', unaFranja);
  anotar('laboratorio', 'Secciones con más de dos franjas', masDeDos);
  anotar('horario', 'Secciones sin día ni hora: se importan sin horario', sinFranja);
  anotar('horario', 'Franjas que no se pudieron leer', ilegibles);
  anotar(
    'docente',
    'Docentes nuevos sin correo ni departamento: complétalos en la revisión de “Docentes”',
    docentesNuevos,
  );
  anotar('docente', 'Secciones sin docente designado', sinDocente);
  if (matriculadosTotal > 0) {
    anotar('matriculas', 'El reporte no trae la lista de alumnos', [
      `Suma ${matriculadosTotal} matriculados en ${reporte.secciones.length} secciones. Al terminar puedes cargar el reporte de alumnos matriculados (PDF), o hacerlo después desde “Importar”.`,
    ]);
  }
  if (conAula > 0) {
    anotar('aula', 'El aula que asignó el SUM no se importa', [
      `${conAula} secciones traen aula en el reporte. SAIE asigna las aulas con sus propias reglas.`,
    ]);
  }
  anotar('sin-leer', 'Líneas de la tabla que no se pudieron leer', reporte.sinLeer);

  const camposSeccion = [
    'codigoCurso',
    'nombreCurso',
    'codigoSeccion',
    ...(periodo ? ['periodo'] : []),
    'tipoEspacioRequerido',
    'stackSoftwareRequerido',
    'ciclo',
    'creditos',
    'codigoDocente',
  ];
  const camposHorario = [
    'codigoCurso',
    'codigoSeccion',
    ...(periodo ? ['periodo'] : []),
    'diaSemana',
    'horaInicio',
    'horaFin',
  ];
  return {
    periodo,
    resumen: {
      cursos: new Set(reporte.secciones.map((s) => s.codigoCurso)).size,
      grupos: reporte.secciones.length,
      secciones: filasSecciones.length,
      franjas: filasHorarios.length,
      docentes: filasDocentes.length,
    },
    tablas: {
      docentes: tablaDe(
        'docentes',
        ['codigoDocente', 'nombre', 'correoInstitucional', 'departamento'],
        filasDocentes,
      ),
      'cursos-secciones': tablaDe('cursos-secciones', camposSeccion, filasSecciones),
      horarios: tablaDe('horarios', camposHorario, filasHorarios),
    },
    aConfirmar,
  };
}

/**
 * DA-04 — POST /api/v1/import/pdf-sum: lee el reporte y devuelve las tres tablas para el asistente.
 * No escribe nada. 400 si el archivo no es el reporte del SUM.
 */
export async function leerReporteSum(contenido: Buffer, db: Db): Promise<LecturaPdfSumDTO> {
  const reporte = interpretarReporte(await extraerLineas(contenido));
  if (reporte.secciones.length === 0) {
    throw new HttpError(
      400,
      'El PDF no parece el “Reporte de Programación de Asignaturas” del SUM: no tiene una tabla con Asignatura, Sección, Docente y Día y horas',
    );
  }
  return filasDelReporte(reporte, db);
}
