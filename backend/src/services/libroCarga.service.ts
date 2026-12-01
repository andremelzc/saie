import ExcelJS from 'exceljs';
import { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import {
  AConfirmarPdfSumDTO,
  LecturaLibroCargaDTO,
  TablaImportacionDTO,
  TipoImportacion,
} from '../types/importacion';
import { CAMPOS_IMPORTACION, sugerirColumnas } from './mapeoColumnas.service';
import { leerXlsx, prepararTablaXlsx } from './entradaImportacion.service';

/**
 * Libro de carga: un solo Excel con una hoja por tabla (Docentes, Cursos y secciones, Horarios y
 * Matrículas) que se importa de una vez, como el reporte del SUM: se revisa todo lo leído y luego
 * cada hoja pasa por el asistente de siempre en el orden en que dependen una de otra. Así no hay
 * que cargar los cursos sin saber todavía qué horarios y alumnos vienen.
 *
 * Cada hoja se reconoce por su nombre (“Docentes”, “Cursos y secciones”, “Horarios”, “Matrículas”,
 * sin importar mayúsculas ni tildes) o, si se llama de otra forma, por sus columnas: la tabla cuyas
 * columnas obligatorias están todas. Las columnas se emparejan como en un Excel suelto (por nombre
 * o por la última correspondencia guardada).
 */

/** Orden de importación: las secciones necesitan a sus docentes; horarios y matrículas, a sus secciones. */
export const ORDEN_LIBRO: TipoImportacion[] = [
  'docentes',
  'cursos-secciones',
  'horarios',
  'matriculas',
];

/** El nombre de la hoja de cada tabla en la plantilla. */
export const HOJA_DE: Record<TipoImportacion, string> = {
  docentes: 'Docentes',
  'cursos-secciones': 'Cursos y secciones',
  horarios: 'Horarios',
  matriculas: 'Matrículas',
};

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** La tabla que dice el nombre de una hoja, o `null`. */
function tipoPorNombre(nombre: string): TipoImportacion | null {
  const n = normalizar(nombre);
  if (/docente/.test(n)) return 'docentes';
  if (/horario|franja/.test(n)) return 'horarios';
  if (/matricula|alumno/.test(n)) return 'matriculas';
  if (/curso|seccion/.test(n)) return 'cursos-secciones';
  return null;
}

/** La tabla que dicen las columnas de una hoja: la que las tiene todas obligatorias y más. */
function tipoPorColumnas(encabezados: string[], libres: TipoImportacion[]): TipoImportacion | null {
  let mejor: { tipo: TipoImportacion; puntos: number } | null = null;
  for (const tipo of libres) {
    const sugeridas = sugerirColumnas(tipo, encabezados);
    const obligatorias = CAMPOS_IMPORTACION[tipo].filter((c) => c.requerido);
    if (!obligatorias.every((c) => sugeridas[c.campo])) continue;
    const puntos = Object.keys(sugeridas).length;
    if (!mejor || puntos > mejor.puntos) mejor = { tipo, puntos };
  }
  return mejor?.tipo ?? null;
}

/** Los periodos que aparecen en la columna “periodo” de una tabla ya emparejada. */
function periodosDe(tabla: TablaImportacionDTO): string[] {
  const columna = tabla.columnasSugeridas.periodo;
  const indice = columna ? tabla.encabezados.indexOf(columna) : -1;
  if (indice < 0) return [];
  return [...new Set(tabla.filas.map((f) => (f[indice] ?? '').trim()).filter(Boolean))];
}

/**
 * POST /api/v1/import/libro: lee el libro y devuelve una tabla por hoja reconocida, más lo que hay
 * que confirmar. No escribe nada.
 */
export async function leerLibroCarga(
  contenido: Buffer,
  prisma: Pick<PrismaClient, 'mapeoColumnasImportacion'>,
): Promise<LecturaLibroCargaDTO> {
  const { hojas } = await leerXlsx(contenido);
  const tablas: Partial<Record<TipoImportacion, TablaImportacionDTO>> = {};
  const hojaDe: Partial<Record<TipoImportacion, string>> = {};
  const sinReconocer: string[] = [];
  const repetidas: string[] = [];

  // 1. Por el nombre de la hoja.
  const pendientes: { hoja: string; encabezados: string[] }[] = [];
  for (const hoja of hojas) {
    const leida = await leerXlsx(contenido, hoja);
    if (leida.encabezados.length === 0 || leida.filas.length === 0) continue; // Vacía o instrucciones.
    const tipo = tipoPorNombre(hoja);
    if (tipo && !hojaDe[tipo]) hojaDe[tipo] = hoja;
    else if (tipo) repetidas.push(`“${hoja}”: ya se toma “${hojaDe[tipo]}” para ${HOJA_DE[tipo]}`);
    else pendientes.push({ hoja, encabezados: leida.encabezados });
  }
  // 2. Las demás, por sus columnas.
  for (const { hoja, encabezados } of pendientes) {
    const tipo = tipoPorColumnas(
      encabezados,
      ORDEN_LIBRO.filter((t) => !hojaDe[t]),
    );
    if (tipo) hojaDe[tipo] = hoja;
    else if (!/instruc|leeme|ayuda|guia/.test(normalizar(hoja))) sinReconocer.push(`“${hoja}”`);
  }

  for (const tipo of ORDEN_LIBRO) {
    const hoja = hojaDe[tipo];
    if (hoja) tablas[tipo] = await prepararTablaXlsx(tipo, contenido, hoja, prisma);
  }
  if (Object.keys(tablas).length === 0) {
    throw new HttpError(
      400,
      'El libro no tiene hojas de Docentes, Cursos y secciones, Horarios ni Matrículas con datos. Descarga la plantilla del libro de carga y vuelve a intentarlo',
    );
  }

  const aConfirmar: AConfirmarPdfSumDTO[] = [];
  const anotar = (tema: AConfirmarPdfSumDTO['tema'], titulo: string, detalle: string[]) => {
    if (detalle.length > 0) aConfirmar.push({ tema, titulo, detalle });
  };
  const periodos = [
    ...new Set(Object.values(tablas).flatMap((t) => (t ? periodosDe(t) : []))),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  anotar(
    'periodo',
    'El libro trae más de un periodo: cada fila se importa en el suyo',
    periodos.length > 1 ? periodos : [],
  );
  anotar('sin-leer', 'Hojas que no se reconocieron: no se importan', sinReconocer);
  anotar('sin-leer', 'Hojas repetidas: se importa solo la primera', repetidas);
  anotar(
    'hojas',
    'Tablas que el libro no trae: se omiten',
    ORDEN_LIBRO.filter((t) => !tablas[t]).map((t) => HOJA_DE[t]),
  );

  return {
    periodo: periodos.length === 1 ? periodos[0] : null,
    hojas: hojaDe,
    tablas,
    aConfirmar,
  };
}

/** Un ejemplo por campo para la plantilla (datos ficticios). */
const EJEMPLO: Record<TipoImportacion, Record<string, string>> = {
  docentes: {
    codigoDocente: '0A1234',
    nombre: 'PÉREZ GÓMEZ, ANA MARÍA',
    correoInstitucional: 'ana.perez@unmsm.edu.pe',
    departamento: 'Ingeniería de Software',
  },
  'cursos-secciones': {
    codigoCurso: '202SW0104',
    nombreCurso: 'CÁLCULO I',
    codigoSeccion: '1',
    periodo: '2026-2',
    tipoEspacioRequerido: 'AULA_TEORICA',
    stackSoftwareRequerido: '',
    ciclo: '1',
    creditos: '4',
    codigoDocente: '0A1234',
  },
  horarios: {
    codigoCurso: '202SW0104',
    codigoSeccion: '1',
    periodo: '2026-2',
    diaSemana: 'LUNES',
    horaInicio: '08:00',
    horaFin: '10:00',
  },
  matriculas: {
    codigoAlumno: '26200001',
    nombre: 'Luis Quispe Flores',
    correo: 'luis.quispef@unmsm.edu.pe',
    codigoCurso: '202SW0104',
    codigoSeccion: '1',
    periodo: '2026-2',
    movilidadReducida: 'NO',
    crearCuentaAcceso: 'SI',
  },
};

/** Segunda fila de ejemplo de Cursos y secciones: el laboratorio del mismo grupo. */
const LABORATORIO = {
  ...EJEMPLO['cursos-secciones'],
  codigoSeccion: '1-LAB',
  tipoEspacioRequerido: 'LABORATORIO',
  stackSoftwareRequerido: 'MATLAB R2024a',
};

/**
 * GET /api/v1/import/libro/plantilla: el libro de carga vacío, con una hoja de instrucciones y una
 * hoja por tabla con sus columnas (las obligatorias en negrita) y una fila de ejemplo.
 */
export async function plantillaLibroCarga(): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'SAIE';
  const guia = libro.addWorksheet('Instrucciones');
  guia.getColumn(1).width = 110;
  [
    'Libro de carga de SAIE: una hoja por tabla, que se importan juntas desde “Importar ▾ › Libro de carga (Excel)”.',
    '',
    'Orden de importación: Docentes → Cursos y secciones → Horarios → Matrículas. Puedes dejar una hoja vacía o borrarla: se omite.',
    'Las columnas en negrita son obligatorias. Borra la fila de ejemplo de cada hoja antes de importar.',
    'Teoría y laboratorio de un grupo van en filas aparte en “Cursos y secciones” y “Horarios”: la sección del laboratorio lleva el sufijo -LAB (1 y 1-LAB).',
    'En “Matrículas”, cada alumno va una vez por cada sección: la teoría y su laboratorio.',
    'Tipo de aula: AULA_TEORICA o LABORATORIO. Día: LUNES a SABADO. Horas: HH:MM (08:00).',
    'Nada se guarda hasta confirmar cada hoja, y cada importación queda en el historial, donde se puede deshacer.',
  ].forEach((linea, i) => {
    const celda = guia.getCell(i + 1, 1);
    celda.value = linea;
    if (i === 0) celda.font = { bold: true, size: 12 };
  });

  for (const tipo of ORDEN_LIBRO) {
    const hoja = libro.addWorksheet(HOJA_DE[tipo]);
    const campos = CAMPOS_IMPORTACION[tipo];
    hoja.addRow(campos.map((c) => c.etiqueta));
    hoja.addRow(campos.map((c) => EJEMPLO[tipo][c.campo] ?? ''));
    if (tipo === 'cursos-secciones')
      hoja.addRow(campos.map((c) => LABORATORIO[c.campo as keyof typeof LABORATORIO] ?? ''));
    campos.forEach((c, i) => {
      const columna = hoja.getColumn(i + 1);
      columna.width = Math.max(14, c.etiqueta.length + 4);
      const celda = hoja.getCell(1, i + 1);
      celda.font = { bold: c.requerido };
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6E6E6' } };
    });
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}
