import { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import { esCodigoAlumno } from '../lib/formatosInstitucionales';
import { formatearNombre } from '../lib/formatoNombre';
import { AConfirmarPdfSumDTO, LecturaPdfMatriculasDTO } from '../types/importacion';
import {
  CODIGO_CURSO,
  codigoSeccion,
  extraerLineas,
  leerPeriodo,
  PIE_DE_PAGINA,
  tablaDe,
  type LineaPdf,
} from './pdfSum.service';

/**
 * §8.6 A (auditoría) — Lector del “Reporte de alumnos matriculados por asignatura”.
 *
 * No hay todavía un ejemplo real del SUM: el formato sigue al “Reporte de Programación de
 * Asignaturas” (mismo encabezado y misma tabla por ciclo) y es el de
 * `demo/2026-2/reporte_matriculados_2026-2.pdf`, generado con
 * `backend/scripts/generarReporteMatriculados.ts`. Para que un reporte real necesite pocos ajustes,
 * las columnas se reconocen por su encabezado (sin importar mayúsculas ni tildes): Asignatura
 * (código y nombre), Sec., N°, Código, Apellidos y Nombres y Correo. Cada valor va a la columna
 * cuyo centro le queda más cerca, así da igual si la celda está alineada a la izquierda o al
 * centro.
 *
 * La asignatura y la sección van en una celda combinada, centrada en vertical junto a sus alumnos:
 * por eso cada sección empieza donde el N° vuelve a 1, y su asignatura es el texto de esa celda
 * que cae a la altura de sus alumnos. Una sección que sigue en otra página continúa la numeración.
 *
 * El resultado son las filas del CSV de matrículas: pasan por la misma vista previa, los mismos
 * validadores, el historial y “Deshacer”. Cada alumno va a la teoría y al laboratorio de su grupo
 * (el SUM matricula en el grupo; SAIE los separa). Del alumno que ya existe se conservan su nombre
 * y su correo; del nuevo se toman del reporte.
 */

export interface SeccionMatriculados {
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  /** El último N° de la lista: si no coincide con los alumnos leídos, faltó alguno. */
  declarados: number | null;
  alumnos: { codigo: string; nombre: string; correo: string | null }[];
}

export interface ReporteMatriculados {
  periodo: string | null;
  secciones: SeccionMatriculados[];
  sinLeer: string[];
}

const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

type ColumnaLista = 'asignatura' | 'seccion' | 'numero' | 'codigo' | 'nombre' | 'correo';

/** La columna de un encabezado de la tabla, o `null`. */
function columnaDe(texto: string): ColumnaLista | null {
  const t = normalizar(texto).replace(/[.:]/g, '');
  if (/^(asignatura|curso)/.test(t)) return 'asignatura';
  if (/^(sec|seccion|grupo)$/.test(t)) return 'seccion';
  if (/^(n|no|n°|nº|nro|num|numero|item)$/.test(t)) return 'numero';
  if (/^codigo( (de )?(alumno|matricula|estudiante))?$/.test(t)) return 'codigo';
  if (/apellidos|nombres|alumno|estudiante/.test(t)) return 'nombre';
  if (/correo|email|e-mail/.test(t)) return 'correo';
  return null;
}

interface CentroColumna {
  columna: ColumnaLista;
  centro: number;
}

/** El encabezado de la tabla: tiene al menos el código y el nombre del alumno. */
function leerEncabezadoLista(linea: LineaPdf): CentroColumna[] | null {
  const columnas = linea.fragmentos.flatMap((f) => {
    const columna = columnaDe(f.texto);
    return columna ? [{ columna, centro: f.x + f.ancho / 2 }] : [];
  });
  const tiene = (c: ColumnaLista) => columnas.some((x) => x.columna === c);
  return tiene('codigo') && tiene('nombre') ? columnas : null;
}

/** La columna cuyo centro queda más cerca del centro del valor. */
function celdasLista(linea: LineaPdf, columnas: CentroColumna[]) {
  const salida: Partial<Record<ColumnaLista, string>> = {};
  for (const f of linea.fragmentos) {
    const centro = f.x + f.ancho / 2;
    let elegida = columnas[0];
    for (const c of columnas) {
      if (Math.abs(c.centro - centro) < Math.abs(elegida.centro - centro)) elegida = c;
    }
    salida[elegida.columna] = salida[elegida.columna]
      ? `${salida[elegida.columna]} ${f.texto}`
      : f.texto;
  }
  return salida;
}

/** Interpreta las líneas del reporte. No toca la base. */
export function interpretarMatriculados(lineas: LineaPdf[]): ReporteMatriculados {
  const reporte: ReporteMatriculados = { periodo: null, secciones: [], sinLeer: [] };

  // 1. Las filas de la tabla: alumnos y trozos de la celda de la asignatura, con su altura.
  type Alumno = {
    pagina: number;
    y: number;
    numero: number | null;
  } & SeccionMatriculados['alumnos'][number];
  type Rotulo = { pagina: number; y: number; asignatura: string; seccion: string };
  const alumnos: Alumno[] = [];
  const rotulos: Rotulo[] = [];
  let columnas: CentroColumna[] | null = null;
  for (const linea of lineas) {
    const texto = linea.fragmentos.map((f) => f.texto).join(' ');
    const plano = normalizar(texto);
    if (!reporte.periodo && /periodo|semestre/.test(plano)) reporte.periodo = leerPeriodo(texto);
    const encabezado = leerEncabezadoLista(linea);
    if (encabezado) {
      columnas = encabezado;
      continue;
    }
    // Antes del primer encabezado está la cabecera del reporte (y los datos de quien lo bajó).
    if (!columnas || PIE_DE_PAGINA.test(plano) || /^ciclo\b/.test(plano)) continue;
    const c = celdasLista(linea, columnas);
    const codigo = c.codigo?.split(/\s+/).find(esCodigoAlumno);
    if (codigo) {
      // Un nombre largo puede quedar pegado al correo en el mismo trozo: el correo es la palabra
      // con “@”, esté en la columna que esté.
      const palabras = `${c.nombre ?? ''} ${c.correo ?? ''}`.trim().split(/\s+/);
      alumnos.push({
        pagina: linea.pagina,
        y: linea.y,
        numero: /^\d+$/.test(c.numero?.trim() ?? '') ? Number(c.numero) : null,
        codigo,
        nombre: palabras.filter((p) => !p.includes('@')).join(' '),
        correo: palabras.find((p) => p.includes('@'))?.toLowerCase() ?? null,
      });
    }
    if (c.asignatura || c.seccion) {
      rotulos.push({
        pagina: linea.pagina,
        y: linea.y,
        asignatura: c.asignatura?.trim() ?? '',
        seccion: c.seccion?.trim() ?? '',
      });
    } else if (!codigo && (c.nombre || c.correo)) {
      reporte.sinLeer.push(texto);
    }
  }

  // 2. Cada sección empieza donde el N° vuelve a 1 (o, si no hay N°, en la primera fila).
  const grupos: Alumno[][] = [];
  for (const a of alumnos) {
    if (grupos.length === 0 || a.numero === 1) grupos.push([]);
    grupos[grupos.length - 1].push(a);
  }

  // 3. La celda de la asignatura de cada sección: el texto que cae a la altura de sus alumnos, en
  //    la primera página donde aparece (una sección partida repite la celda en la siguiente).
  const tramos = grupos.flatMap((g, indice) =>
    [...new Set(g.map((a) => a.pagina))].map((pagina) => {
      const ys = g.filter((a) => a.pagina === pagina).map((a) => a.y);
      return { indice, pagina, arriba: Math.max(...ys), abajo: Math.min(...ys) };
    }),
  );
  const textos = grupos.map(() => new Map<number, Rotulo[]>());
  for (const r of rotulos) {
    const enPagina = tramos.filter((t) => t.pagina === r.pagina);
    if (enPagina.length === 0) continue;
    // El tramo que contiene la altura del rótulo o, si no, el más cercano (celdas más altas que sus
    // alumnos: un nombre de curso largo en una sección de un solo alumno).
    const distancia = (t: (typeof tramos)[number]) =>
      r.y > t.arriba ? r.y - t.arriba : r.y < t.abajo ? t.abajo - r.y : 0;
    const tramo = enPagina.reduce((m, t) => (distancia(t) < distancia(m) ? t : m), enPagina[0]);
    const porPagina = textos[tramo.indice];
    porPagina.set(r.pagina, [...(porPagina.get(r.pagina) ?? []), r]);
  }

  grupos.forEach((g, i) => {
    const [primera] = [...textos[i].values()];
    const asignatura = (primera ?? [])
      .map((r) => r.asignatura)
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const seccion = (primera ?? []).map((r) => r.seccion).find(Boolean) ?? '';
    const [codigoCurso, ...resto] = asignatura.split(/\s+/);
    if (!codigoCurso || !CODIGO_CURSO.test(codigoCurso.toUpperCase()) || !seccion) {
      reporte.sinLeer.push(
        ...g.map((a) => `${a.codigo} ${a.nombre}`.trim() + (asignatura ? ` (${asignatura})` : '')),
      );
      return;
    }
    const numeros = g.map((a) => a.numero).filter((n): n is number => n !== null);
    reporte.secciones.push({
      codigoCurso: codigoCurso.toUpperCase(),
      nombreCurso: resto
        .join(' ')
        .replace(/^\s*[-–]\s*/, '')
        .trim(),
      codigoSeccion: codigoSeccion(seccion.split(/\s+/)[0].replace(/-LAB$/i, '')),
      declarados: numeros.length > 0 ? Math.max(...numeros) : null,
      alumnos: g.map(({ codigo, nombre, correo }) => ({ codigo, nombre, correo })),
    });
  });
  return reporte;
}

/** “ARIAS OTÁROLA, LUIS” → “Luis Arias Otárola”, como se guardan los alumnos. */
export function nombreDeAlumno(texto: string): string {
  const limpio = formatearNombre(texto);
  const [apellidos, nombres] = limpio.split(/\s*,\s*/);
  return nombres ? `${nombres} ${apellidos}`.trim() : limpio;
}

type Db = Pick<PrismaClient, 'seccion' | 'alumno'>;

/** Convierte el reporte en las filas de matrículas, completando con la base lo que falta. */
export async function filasDeMatriculados(
  reporte: ReporteMatriculados,
  db: Db,
): Promise<LecturaPdfMatriculasDTO> {
  const periodo = reporte.periodo;
  const aConfirmar: AConfirmarPdfSumDTO[] = [];
  const anotar = (tema: AConfirmarPdfSumDTO['tema'], titulo: string, detalle: string[]) => {
    if (detalle.length > 0) aConfirmar.push({ tema, titulo, detalle });
  };
  const legible = (s: SeccionMatriculados) =>
    `${s.nombreCurso ? formatearNombre(s.nombreCurso) : s.codigoCurso} (${s.codigoCurso}), sección ${s.codigoSeccion}`;

  // Las secciones del periodo de esos cursos: la teoría y el laboratorio de cada grupo.
  const cursos = [...new Set(reporte.secciones.map((s) => s.codigoCurso))];
  const enBase =
    periodo === null
      ? []
      : await db.seccion.findMany({
          where: { periodo, curso: { codigo: { in: cursos } } },
          select: { codigoSeccion: true, curso: { select: { codigo: true, nombre: true } } },
        });
  const delGrupo = new Map<string, string[]>();
  for (const s of enBase) {
    const clave = `${s.curso.codigo}|${s.codigoSeccion.replace(/-LAB$/i, '')}`;
    delGrupo.set(clave, [...(delGrupo.get(clave) ?? []), s.codigoSeccion]);
  }

  // Los alumnos que ya existen conservan su nombre y su correo.
  const codigos = [...new Set(reporte.secciones.flatMap((s) => s.alumnos.map((a) => a.codigo)))];
  const existentes = await db.alumno.findMany({
    where: { codigo: { in: codigos } },
    select: { codigo: true, nombre: true, correo: true },
  });
  const alumnoPorCodigo = new Map(existentes.map((a) => [a.codigo, a]));

  const filas: Record<string, string>[] = [];
  const sinSeccion: string[] = [];
  const noCuadran: string[] = [];
  const nuevos = new Map<string, string>();
  const nuevosSinCorreo: string[] = [];
  let seccionesLeidas = 0;

  for (const s of reporte.secciones) {
    if (s.declarados !== null && s.declarados !== s.alumnos.length) {
      noCuadran.push(`${legible(s)}: llega al N° ${s.declarados} y se leyeron ${s.alumnos.length}`);
    }
    const destino = delGrupo.get(`${s.codigoCurso}|${s.codigoSeccion}`);
    if (!destino) {
      sinSeccion.push(legible(s));
      continue;
    }
    seccionesLeidas++;
    for (const a of s.alumnos) {
      const enBaseAlumno = alumnoPorCodigo.get(a.codigo);
      const nombre = enBaseAlumno?.nombre ?? nombreDeAlumno(a.nombre);
      const correo = enBaseAlumno?.correo ?? a.correo ?? '';
      if (!enBaseAlumno && !nuevos.has(a.codigo)) {
        nuevos.set(a.codigo, `${nombre} (${a.codigo})`);
        if (!correo) nuevosSinCorreo.push(`${nombre} (${a.codigo})`);
      }
      // La teoría primero y luego el laboratorio, como en la lista de secciones.
      for (const codigo of [...destino].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
        filas.push({
          codigoAlumno: a.codigo,
          nombre,
          correo,
          codigoCurso: s.codigoCurso,
          codigoSeccion: codigo,
          ...(periodo ? { periodo } : {}),
        });
      }
    }
  }

  // Grupos del periodo, de los mismos cursos, que el reporte no trae.
  const delReporte = new Set(reporte.secciones.map((s) => `${s.codigoCurso}|${s.codigoSeccion}`));
  const faltan = [...delGrupo.keys()]
    .filter((k) => !delReporte.has(k))
    .map((k) => {
      const [curso, grupo] = k.split('|');
      const nombre = enBase.find((s) => s.curso.codigo === curso)?.curso.nombre ?? curso;
      return `${formatearNombre(nombre)} (${curso}), sección ${grupo}`;
    });

  if (!periodo) {
    anotar('periodo', 'El reporte no dice el periodo', [
      'Indica el periodo de las filas en el paso “Archivo” de la importación.',
    ]);
  }
  anotar(
    'seccion',
    'Secciones que no están en SAIE: sus alumnos no se importan; importa antes la programación',
    sinSeccion,
  );
  anotar(
    'sin-leer',
    'Secciones con alumnos que no se pudieron leer: la numeración salta',
    noCuadran,
  );
  anotar(
    'alumnos',
    'Alumnos nuevos sin correo: complétalo en la revisión o no se podrán crear',
    nuevosSinCorreo,
  );
  anotar('sin-leer', 'Filas que no se pudieron leer: no se importan', reporte.sinLeer);
  anotar('alumnos', 'Alumnos nuevos: se crean con su cuenta de acceso y su clave inicial', [
    ...nuevos.values(),
  ]);
  anotar(
    'seccion',
    'Secciones del periodo que el reporte no trae: con “Sincronizar” quedarían sin alumnos',
    faltan,
  );

  return {
    periodo,
    resumen: {
      secciones: seccionesLeidas,
      alumnos: new Set(filas.map((f) => f.codigoAlumno)).size,
      alumnosNuevos: nuevos.size,
      matriculas: filas.length,
    },
    tabla: tablaDe(
      'matriculas',
      [
        'codigoAlumno',
        'nombre',
        'correo',
        'codigoCurso',
        'codigoSeccion',
        ...(periodo ? ['periodo'] : []),
      ],
      filas,
    ),
    aConfirmar,
  };
}

/**
 * §8.6 A — POST /api/v1/import/pdf-matriculas: lee el reporte de matriculados y devuelve la tabla de
 * matrículas para el asistente. No escribe nada. 400 si el archivo no tiene secciones con alumnos.
 */
export async function leerReporteMatriculados(
  contenido: Buffer,
  db: Db,
): Promise<LecturaPdfMatriculasDTO> {
  const reporte = interpretarMatriculados(await extraerLineas(contenido));
  if (!reporte.secciones.some((s) => s.alumnos.length > 0)) {
    throw new HttpError(
      400,
      'El PDF no parece un reporte de alumnos matriculados: no tiene una tabla con Asignatura, Sec., Código y Apellidos y Nombres',
    );
  }
  return filasDeMatriculados(reporte, db);
}
