import ExcelJS from 'exceljs';
import { parse } from 'csv-parse/sync';
import { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import { extraerFilas } from '../lib/archivoImportacion';
import {
  ContextoImportacion,
  MODOS_IMPORTACION,
  ModoImportacionDTO,
  ORIGENES_IMPORTACION,
  OrigenImportacionDTO,
  TablaImportacionDTO,
  TipoImportacion,
} from '../types/importacion';
import { obtenerPeriodoVigente } from './periodo.service';
import { CAMPOS_IMPORTACION, columnasGuardadas, sugerirColumnas } from './mapeoColumnas.service';

/**
 * DA-01 / §8.5 / §8.6: lo que llega en un envío de importación, venga de un CSV, de un Excel con
 * su correspondencia de columnas o de una tabla pegada, se convierte en las mismas filas que leen
 * los validadores y los importadores.
 */

function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : undefined;
}

/**
 * Modo, origen y nombre del archivo del envío. Se leen del cuerpo JSON (`modo`, `origen`,
 * `nombreArchivo`) o, si el cuerpo es un CSV, de la consulta (`?modo=sincronizar&nombreArchivo=`).
 * 400 si el modo o el origen no son válidos.
 */
export function leerContexto(
  cuerpo: unknown,
  consulta: Record<string, unknown>,
): ContextoImportacion {
  const json =
    cuerpo !== null && typeof cuerpo === 'object' && !Array.isArray(cuerpo)
      ? (cuerpo as Record<string, unknown>)
      : {};
  const modo = (texto(json.modo) ?? texto(consulta.modo) ?? 'agregar').toLowerCase();
  if (!(MODOS_IMPORTACION as readonly string[]).includes(modo)) {
    throw new HttpError(400, 'El modo debe ser «agregar» o «sincronizar»');
  }
  const origenPorDefecto: OrigenImportacionDTO =
    typeof cuerpo === 'string' ? 'csv' : json.tabla ? 'texto' : 'json';
  const origen = (texto(json.origen) ?? texto(consulta.origen) ?? origenPorDefecto).toLowerCase();
  if (!(ORIGENES_IMPORTACION as readonly string[]).includes(origen)) {
    throw new HttpError(400, `El origen debe ser uno de: ${ORIGENES_IMPORTACION.join(', ')}`);
  }
  const columnas =
    json.columnas && typeof json.columnas === 'object' && !Array.isArray(json.columnas)
      ? Object.fromEntries(
          Object.entries(json.columnas as Record<string, unknown>).filter(
            (e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '',
          ),
        )
      : null;
  return {
    modo: modo as ModoImportacionDTO,
    origen: origen as OrigenImportacionDTO,
    nombreArchivo: texto(json.nombreArchivo) ?? texto(consulta.nombreArchivo) ?? null,
    columnas: origen === 'xlsx' ? columnas : null,
  };
}

/**
 * §8.6 B: un Excel de matrículas suele traer solo el código del alumno, el curso y la sección.
 * Para los alumnos que ya existen se completan el nombre y el correo desde la base; el periodo,
 * si falta, es el vigente. Lo demás lo validan los esquemas de siempre.
 */
export async function completarMatriculas(
  filas: unknown[],
  prisma: Pick<PrismaClient, 'alumno' | 'periodo'>,
): Promise<unknown[]> {
  const incompletas = filas.filter((f): f is Record<string, unknown> => {
    if (f === null || typeof f !== 'object') return false;
    const r = f as Record<string, unknown>;
    return !texto(r.nombre) || !texto(r.correo) || !texto(r.periodo);
  });
  if (incompletas.length === 0) return filas;

  const codigos = [
    ...new Set(incompletas.map((f) => texto(f.codigoAlumno)).filter((c): c is string => !!c)),
  ];
  const alumnos =
    codigos.length === 0
      ? []
      : await prisma.alumno.findMany({
          where: { codigo: { in: codigos } },
          select: { codigo: true, nombre: true, correo: true },
        });
  const porCodigo = new Map(alumnos.map((a) => [a.codigo, a]));
  const faltaPeriodo = incompletas.some((f) => !texto(f.periodo));
  const vigente = faltaPeriodo ? await obtenerPeriodoVigente(prisma) : null;

  return filas.map((f) => {
    if (f === null || typeof f !== 'object') return f;
    const r = { ...(f as Record<string, unknown>) };
    const alumno = porCodigo.get(texto(r.codigoAlumno) ?? '');
    // Sin el alumno en la base, el campo vacío hace que el validador diga qué falta.
    if (!texto(r.nombre)) r.nombre = alumno?.nombre ?? '';
    if (!texto(r.correo)) r.correo = alumno?.correo ?? '';
    if (!texto(r.periodo) && vigente) r.periodo = vigente;
    return r;
  });
}

/** Filas y contexto de un envío, listas para validar e importar. */
export async function leerEnvio(
  tipo: TipoImportacion,
  cuerpo: unknown,
  consulta: Record<string, unknown>,
  prisma: Pick<PrismaClient, 'alumno' | 'periodo'>,
): Promise<{ filas: unknown[]; contexto: ContextoImportacion }> {
  const contexto = leerContexto(cuerpo, consulta);
  let filas = extraerFilas(tipo, cuerpo);
  if (tipo === 'matriculas') filas = await completarMatriculas(filas, prisma);
  return { filas, contexto };
}

// ---------------------------------------------------------------------------------------------
// Excel (§8.6 B)
// ---------------------------------------------------------------------------------------------

/** Texto de una celda tal como se ve en Excel (fechas, fórmulas y texto enriquecido incluidos). */
function textoDeCelda(celda: ExcelJS.Cell): string {
  const v = celda.value;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    // Una hora sola (08:00) llega como fecha de 1899-12-30.
    if (v.getUTCFullYear() < 1901) {
      return `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`;
    }
    return v.toISOString().slice(0, 10);
  }
  try {
    return (celda.text ?? '').trim();
  } catch {
    return String(v).trim();
  }
}

/**
 * §8.6 B — Lee un `.xlsx` tal como llega: la hoja indicada (o la primera con datos), su primera
 * fila no vacía como encabezados y el resto como filas de texto. 400 si no se puede leer.
 */
export async function leerXlsx(
  contenido: Buffer,
  hojaPedida?: string,
): Promise<{ hojas: string[]; hoja: string; encabezados: string[]; filas: string[][] }> {
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(contenido as unknown as ExcelJS.Buffer);
  } catch {
    throw new HttpError(
      400,
      'No se pudo leer el archivo. Guárdalo como Excel (.xlsx) y vuelve a subirlo',
    );
  }
  const hojas = libro.worksheets.map((h) => h.name);
  if (hojas.length === 0) throw new HttpError(400, 'El archivo no tiene hojas');
  const hoja = hojaPedida
    ? libro.getWorksheet(hojaPedida)
    : (libro.worksheets.find((h) => h.actualRowCount > 0) ?? libro.worksheets[0]);
  if (!hoja) throw new HttpError(400, `El archivo no tiene una hoja llamada «${hojaPedida}»`);

  const filasHoja: string[][] = [];
  const columnas = hoja.columnCount;
  hoja.eachRow({ includeEmpty: false }, (fila) => {
    const valores: string[] = [];
    for (let c = 1; c <= columnas; c++) valores.push(textoDeCelda(fila.getCell(c)));
    if (valores.some((v) => v !== '')) filasHoja.push(valores);
  });
  if (filasHoja.length === 0) {
    return { hojas, hoja: hoja.name, encabezados: [], filas: [] };
  }

  const encabezados = nombrarEncabezados(filasHoja[0]);
  return { hojas, hoja: hoja.name, encabezados, filas: filasHoja.slice(1) };
}

/**
 * Lee un CSV o una tabla pegada sin interpretar sus columnas: encabezados y filas como texto, igual
 * que un Excel. Así el asistente puede excluir o corregir filas antes de importar (§8.5).
 */
export function leerTablaTexto(texto: string): {
  hojas: string[];
  hoja: string;
  encabezados: string[];
  filas: string[][];
} {
  const sinBom = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  const primeraLinea = sinBom.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = primeraLinea.includes('\t')
    ? '\t'
    : primeraLinea.includes(';') && !primeraLinea.includes(',')
      ? ';'
      : ',';
  let filas: string[][];
  try {
    filas = parse(sinBom, {
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
      delimiter,
    }) as string[][];
  } catch (error: unknown) {
    const detalle = error instanceof Error ? error.message : 'formato desconocido';
    throw new HttpError(400, `El archivo CSV no es válido: ${detalle}`);
  }
  const conDatos = filas.filter((f) => f.some((v) => v !== ''));
  if (conDatos.length === 0) return { hojas: [], hoja: '', encabezados: [], filas: [] };
  const ancho = Math.max(...conDatos.map((f) => f.length));
  const encabezados = nombrarEncabezados(
    Array.from({ length: ancho }, (_, i) => conDatos[0][i] ?? ''),
  );
  const cuerpo = conDatos.slice(1).map((f) => Array.from({ length: ancho }, (_, i) => f[i] ?? ''));
  return { hojas: [], hoja: '', encabezados, filas: cuerpo };
}

/** Los encabezados vacíos o repetidos reciben un nombre propio para poder elegirlos. */
function nombrarEncabezados(crudos: string[]): string[] {
  const vistos = new Map<string, number>();
  return crudos.map((e, i) => {
    const base = e || `Columna ${i + 1}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

/**
 * §8.6 B y §8.5 — POST /api/v1/import/:tipo/tabla (y su alias `/xlsx`): la tabla de un Excel
 * (cuerpo binario) o de un CSV o texto pegado (cuerpo de texto), con la correspondencia de columnas
 * propuesta. Para Excel, la guardada si sus encabezados siguen en el archivo; si no, por nombre.
 */
export async function prepararTablaXlsx(
  tipo: TipoImportacion,
  contenido: Buffer | string,
  hojaPedida: string | undefined,
  prisma: Pick<PrismaClient, 'mapeoColumnasImportacion'>,
): Promise<TablaImportacionDTO> {
  const esTexto = typeof contenido === 'string';
  const leida = esTexto ? leerTablaTexto(contenido) : await leerXlsx(contenido, hojaPedida);
  const guardadas = esTexto ? null : await columnasGuardadas(prisma, tipo, leida.encabezados);
  return {
    ...leida,
    campos: CAMPOS_IMPORTACION[tipo].map(({ campo, etiqueta, requerido }) => ({
      campo,
      etiqueta,
      requerido,
    })),
    columnasSugeridas: guardadas ?? sugerirColumnas(tipo, leida.encabezados),
    columnasRecordadas: guardadas !== null,
  };
}
