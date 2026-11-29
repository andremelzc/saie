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
 * DA-04 (auditoría) — Lector del «Reporte de Programación de Asignaturas» del SUM (opción B de
 * `docs/propuesta_importacion_pdf_sum.md`).
 *
 * El reporte es un PDF generado por sistema con una tabla por ciclo. Cada fila de la tabla es una
 * sección y su primera franja; las franjas siguientes de la misma sección van en filas propias sin
 * asignatura ni sección. Columnas que se reconocen por su encabezado (sin importar mayúsculas ni
 * tildes): Asignatura (código y nombre, juntos o con una columna «Código» a su izquierda),
 * Créditos, Sección, Docente (código y nombre, igual que la asignatura), Tope, Matriculados (o
 * «Tope/Mat.» juntos), Aula y Día y horas (juntos o en dos columnas).
 *
 * El texto se lee con sus coordenadas (`pdfjs-dist`) y cada fragmento se asigna a la columna cuyo
 * encabezado empieza a su izquierda. El resultado son las mismas filas que los CSV de docentes,
 * cursos y secciones y horarios: pasan por la misma vista previa, los mismos validadores, el
 * historial y «Deshacer». Lo que el reporte no define va a «A confirmar».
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

let pdfjsCargado: typeof import('pdfjs-dist') | null = null;

/**
 * La build «legacy» de pdfjs-dist 3 es CommonJS y funciona en Node sin trabajador aparte. Al
 * cargarse avisa que no tiene `canvas` (solo sirve para dibujar páginas, que aquí no se usa); ese
 * aviso se calla para no ensuciar el registro.
 */
function cargarPdfjs(): typeof import('pdfjs-dist') {
  if (pdfjsCargado) return pdfjsCargado;
  const avisar = console.warn;
  console.warn = () => undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    pdfjsCargado = require('pdfjs-dist/legacy/build/pdf.js') as typeof import('pdfjs-dist');
  } finally {
    console.warn = avisar;
  }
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
  const pdfjs = cargarPdfjs();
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
  if (/^(mat|matriculados|inscritos)\b/.test(t)) return 'matriculados';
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

  // Un «Código» suelto antes del docente es el código del docente.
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

/** El texto de cada columna en una fila de la tabla. */
function celdas(linea: LineaPdf, columnas: InicioColumna[]): Partial<Record<Columna, string>> {
  const salida: Partial<Record<Columna, string>> = {};
  for (const f of linea.fragmentos) {
    let elegida: InicioColumna | undefined;
    for (const c of columnas) if (f.x + MARGEN_COLUMNA >= c.x) elegida = c;
    const columna = (elegida ?? columnas[0]).columna;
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

/** «LUNES 08:00 - 10:00», «LU 8:00-10:00» o «Lunes 08:00 a 10:00» → franja; `null` si no se entiende. */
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

/** «CICLO 3», «Ciclo: 03» o «CICLO III» → 3. */
function leerCiclo(texto: string): number | null {
  const m = /^\s*ciclo\s*:?\s*(\d{1,2}|[ivx]{1,4})\b/i.exec(texto);
  if (!m) return null;
  const valor = /^\d+$/.test(m[1]) ? Number(m[1]) : ROMANOS[m[1].toUpperCase()];
  return valor && valor >= 1 && valor <= 14 ? valor : null;
}

/** «2026-2», «2026 - II» o «2026-II» → «2026-2». */
export function leerPeriodo(texto: string): string | null {
  const m = /\b(20\d{2})\s*[-–]\s*(II|I|2|1|0)\b/i.exec(texto);
  if (!m) return null;
  const ciclo = { I: '1', II: '2' }[m[2].toUpperCase()] ?? m[2];
  return `${m[1]}-${ciclo}`;
}

/** Un código de curso, como `202SW0104`: letras y dígitos, con al menos un dígito. */
const CODIGO_CURSO = /^(?=[A-Z0-9]*\d)[A-Z0-9]{5,12}$/;

/** «202SW0104 ASIGNATURA DE PRUEBA» → código y nombre. */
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

/** «01» → «1»: las secciones del SUM se escriben con cero a la izquierda. */
const codigoSeccion = (t: string) => (/^\d+$/.test(t) ? String(Number(t)) : t.toUpperCase());

/** Docentes sin designar que el SUM escribe en lugar de un nombre. */
const SIN_DOCENTE = /^(por designar|por asignar|sin docente|a designar|-+)$/i;

/** Pie y cabecera de página que pueden caer dentro de la tabla. */
const PIE_DE_PAGINA = /^(pagina|pag|fecha|hora|usuario|total|reporte|impreso)\b/i;

/** Interpreta las líneas del reporte. No toca la base. */
export function interpretarReporte(lineas: LineaPdf[]): ReporteSum {
  const reporte: ReporteSum = { periodo: null, secciones: [], sinLeer: [] };
  let columnas: InicioColumna[] | null = null;
  let ciclo: number | null = null;
  let curso: { codigo: string; nombre: string; creditos: number | null } | null = null;
  let seccion: SeccionSum | null = null;
  let paginaActual = 0;

  for (const linea of lineas) {
    const textoLinea = linea.fragmentos.map((f) => f.texto).join(' ');
    if (linea.pagina !== paginaActual) {
      // Cada página repite su cabecera; hasta ver el encabezado de la tabla no se lee nada.
      paginaActual = linea.pagina;
      columnas = null;
    }
    const encabezado = leerEncabezado(linea);
    if (encabezado) {
      columnas = encabezado;
      continue;
    }
    const nuevoCiclo = leerCiclo(textoLinea);
    if (nuevoCiclo !== null) {
      ciclo = nuevoCiclo;
      curso = null;
      seccion = null;
      continue;
    }
    if (!columnas) {
      reporte.periodo ??= /periodo|semestre|ciclo academico/i.test(normalizar(textoLinea))
        ? leerPeriodo(textoLinea)
        : null;
      continue;
    }
    if (PIE_DE_PAGINA.test(normalizar(textoLinea))) continue;

    const c = celdas(linea, columnas);
    const textoFranja = [c.diaHoras, c.dia, c.horas].filter(Boolean).join(' ');
    const franja = textoFranja ? leerFranja(textoFranja) : null;

    // Asignatura: en una columna o con su código en otra.
    const textoAsignatura = [c.codigoCurso, c.asignatura].filter(Boolean).join(' ');
    let continuacion = false;
    if (textoAsignatura) {
      const { codigo, nombre } = separarCodigo(textoAsignatura, (x) => CODIGO_CURSO.test(x));
      if (codigo) {
        curso = { codigo, nombre, creditos: entero(c.creditos) };
        seccion = null;
      } else if (curso && !c.seccion) {
        // El nombre de la asignatura siguió en la línea de abajo (puede compartirla con una franja).
        curso.nombre = `${curso.nombre} ${nombre}`.trim();
        if (seccion?.codigoCurso === curso.codigo) seccion.nombreCurso = curso.nombre;
        continuacion = true;
      } else if (!c.seccion) {
        reporte.sinLeer.push(textoLinea);
        continue;
      }
    }

    if (c.seccion) {
      if (!curso) {
        reporte.sinLeer.push(textoLinea);
        continue;
      }
      const textoDocente = [c.codigoDocente, c.docente].filter(Boolean).join(' ').trim();
      const docente =
        textoDocente && !SIN_DOCENTE.test(textoDocente)
          ? separarCodigo(textoDocente, esCodigoDocente)
          : null;
      const [tope, matriculados] = c.topeMatriculados
        ? (c.topeMatriculados.match(/\d+/g) ?? []).map(Number)
        : [entero(c.tope), entero(c.matriculados)];
      seccion = {
        codigoCurso: curso.codigo,
        nombreCurso: curso.nombre,
        ciclo,
        creditos: curso.creditos,
        codigoSeccion: codigoSeccion(c.seccion.trim().split(/\s+/)[0]),
        codigoDocente: docente?.codigo ?? null,
        nombreDocente: docente ? docente.nombre || null : null,
        tope: tope ?? null,
        matriculados: matriculados ?? null,
        aula: c.aula?.trim() || null,
        franjas: [],
        franjasIlegibles: [],
      };
      reporte.secciones.push(seccion);
    } else {
      if (c.docente && seccion) {
        // El nombre del docente siguió en la línea de abajo.
        seccion.nombreDocente = `${seccion.nombreDocente ?? ''} ${c.docente}`.trim();
        continuacion = true;
      }
      if (!textoFranja) {
        // Ni sección ni franja: si tampoco continuaba un nombre, es texto suelto en la tabla.
        if (!continuacion) reporte.sinLeer.push(textoLinea);
        continue;
      }
    }

    if (textoFranja) {
      if (!seccion) {
        reporte.sinLeer.push(textoLinea);
      } else if (franja) {
        seccion.franjas.push(franja);
      } else {
        seccion.franjasIlegibles.push(textoFranja);
      }
    }
  }
  return reporte;
}

// ---------------------------------------------------------------------------------------------
// 3. Filas de importación y «A confirmar»
// ---------------------------------------------------------------------------------------------

/** El sufijo con que SAIE nombra la sección de laboratorio de un grupo. */
const SUFIJO_LAB = '-LAB';

type Db = Pick<PrismaClient, 'docente' | 'seccion'>;

/** Una tabla del asistente con los campos del tipo, en su orden, ya emparejados. */
function tablaDe(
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
 * software de los laboratorios que ya existen (si no, la importación se lo quitaría).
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
    if (s.codigoDocente && !docentesDelReporte.has(s.codigoDocente)) {
      docentesDelReporte.set(s.codigoDocente, s.nombreDocente ?? '');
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

  // --- Software actual de los laboratorios que ya existen
  const labsEnBase =
    periodo === null
      ? []
      : await db.seccion.findMany({
          where: {
            periodo,
            codigoSeccion: { endsWith: SUFIJO_LAB },
            curso: { codigo: { in: [...new Set(reporte.secciones.map((s) => s.codigoCurso))] } },
          },
          select: {
            codigoSeccion: true,
            curso: { select: { codigo: true } },
            softwareRequerido: {
              select: { software: { select: { nombre: true, version: true } } },
            },
          },
        });
  const softwareDeLab = new Map(
    labsEnBase.map((s) => [
      `${s.curso.codigo}|${s.codigoSeccion}`,
      s.softwareRequerido.map((r) => formatearSoftware(r.software)),
    ]),
  );

  // --- Secciones y horarios
  const filasSecciones: Record<string, string>[] = [];
  const filasHorarios: Record<string, string>[] = [];
  const unaFranja: string[] = [];
  const masDeDos: string[] = [];
  const sinFranja: string[] = [];
  const sinDocente: string[] = [];
  const labsSinSoftware: string[] = [];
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
      ilegibles.push(`${seccionLegible(s, s.codigoSeccion)}: «${f}»`);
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
    const software = softwareDeLab.get(`${s.codigoCurso}|${lab}`);
    if (!software || software.length === 0) labsSinSoftware.push(seccionLegible(s, lab));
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
      'Indica el periodo de las filas en el paso «Archivo» de cada importación.',
    ]);
  }
  anotar('laboratorio', 'Secciones con una sola franja: se importan solo como teoría', unaFranja);
  anotar('laboratorio', 'Secciones con más de dos franjas', masDeDos);
  anotar('horario', 'Secciones sin día ni hora: se importan sin horario', sinFranja);
  anotar('horario', 'Franjas que no se pudieron leer', ilegibles);
  anotar(
    'docente',
    'Docentes nuevos sin correo ni departamento: complétalos en la revisión de «Docentes»',
    docentesNuevos,
  );
  anotar('docente', 'Secciones sin docente designado', sinDocente);
  anotar(
    'software',
    'Laboratorios sin software requerido: indícalo después en Secciones',
    labsSinSoftware,
  );
  if (matriculadosTotal > 0) {
    anotar('matriculas', 'El reporte no trae la lista de alumnos', [
      `Suma ${matriculadosTotal} matriculados en ${reporte.secciones.length} grupos. Carga las matrículas aparte («Importar ▾» › Matrículas).`,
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
      'El PDF no parece el «Reporte de Programación de Asignaturas» del SUM: no tiene una tabla con Asignatura, Sección, Docente y Día y horas',
    );
  }
  return filasDelReporte(reporte, db);
}
