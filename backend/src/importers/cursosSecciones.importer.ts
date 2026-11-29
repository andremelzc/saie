import { rotuloSeccionPorCodigo } from '../lib/clasesAgrupadas';
import {
  ComparacionVersion,
  EstadoAsignacion,
  ModoImportacion,
  PrismaClient,
  TipoEspacio,
} from '@prisma/client';
import { z } from 'zod';
import { parsearNombreVersion } from '../lib/software';
import { resolverSoftwarePorNombre } from '../services/software.service';
import { periodoSchema } from '../lib/periodo';
import { codigoDocenteSchema } from '../lib/formatosInstitucionales';
import { filaDeHoja } from '../lib/filaDeHoja';
import {
  anotar,
  DatosSeccion,
  mismoSoftware,
  modoDe,
  OpcionesImportador,
} from '../lib/registroCambios';

/** Una hora como `08:00`: un nombre de curso no lleva horarios. */
const HORA = /\b\d{1,2}:\d{2}\b/;
/** Un código de curso (letras y dígitos juntos, como `202SW0303`). */
const CODIGO_CURSO = /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,}\b/g;

/** DA-04: el docente de una sección debe estar registrado antes de importarla. */
export function mensajeDocenteNoRegistrado(codigo: string): string {
  return `el docente ${codigo} no está registrado: impórtalo en «Docentes» antes que las secciones`;
}

export const MENSAJE_NOMBRE_CURSO_MEZCLADO =
  'El nombre del curso trae datos de otro curso (horas, otro código o «--»): revisa que no se hayan pegado dos cursos';

/**
 * Issue 1.20 (riesgo R47): al extraer el horario de un PDF se pegaron dos cursos en uno y el
 * nombre de `202SW0302` arrastraba créditos, horarios y el código de `202SW0303`. Un nombre con
 * horas, con el separador `--` o con el código de otro curso se rechaza.
 */
export function nombreCursoMezclado(nombre: string, codigoCurso: string): boolean {
  if (HORA.test(nombre) || nombre.includes('--')) return true;
  return (nombre.toUpperCase().match(CODIGO_CURSO) ?? []).some(
    (codigo) => codigo !== codigoCurso.toUpperCase(),
  );
}

/**
 * §8.7: un número entero opcional. Una celda vacía equivale a no traer el dato (el curso conserva
 * el que tenía); el CSV y el Excel lo traen como texto.
 */
function enteroOpcional(campo: string, minimo: number, maximo: number) {
  return z.preprocess(
    (v) => (v === '' || v === null ? undefined : typeof v === 'string' ? Number(v.trim()) : v),
    z
      .number({ error: `${campo} debe ser un número` })
      .int(`${campo} debe ser un número entero`)
      .min(minimo, `${campo} debe estar entre ${minimo} y ${maximo}`)
      .max(maximo, `${campo} debe estar entre ${minimo} y ${maximo}`)
      .optional(),
  );
}

export const CursoSeccionSchema = z
  .object({
    codigoCurso: z.string().min(1, 'El código del curso es requerido'),
    nombreCurso: z.string().min(1, 'El nombre del curso es requerido'),
    codigoSeccion: z.string().min(1, 'El código de la sección es requerido'),
    periodo: periodoSchema,
    tipoEspacioRequerido: z.enum([TipoEspacio.AULA_TEORICA, TipoEspacio.LABORATORIO]),
    /** Nombres con versión opcional (`"Python 3.12"`): se resuelven contra el catálogo. */
    stackSoftwareRequerido: z.array(z.string()).optional().default([]),
    /** §8.7: ciclo del plan de estudios (1 a 14) y créditos del curso; opcionales. */
    ciclo: enteroOpcional('El ciclo', 1, 14),
    creditos: enteroOpcional('Los créditos', 0, 30),
    /**
     * DA-04: docente de la sección (el reporte del SUM lo trae). Opcional: sin él, la sección
     * conserva el que tenía. El docente debe estar registrado.
     */
    codigoDocente: z.preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      codigoDocenteSchema.optional(),
    ),
  })
  .superRefine((fila, ctx) => {
    if (nombreCursoMezclado(fila.nombreCurso, fila.codigoCurso)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nombreCurso'],
        message: MENSAJE_NOMBRE_CURSO_MEZCLADO,
      });
    }
  });

export type CursoSeccionInput = z.infer<typeof CursoSeccionSchema>;

export interface ResultadoImportacionCursos {
  cursosProcesados: number;
  seccionesProcesadas: number;
  /** Issue 1.17 (R35): secciones de un curso del archivo que ya no figuran en él. */
  seccionesInactivadas: number;
  errores: string[];
}

/** Clave de un curso en un periodo: el ámbito en que el archivo manda sobre sus secciones. */
export function claveCursoPeriodo(cursoId: string, periodo: string): string {
  return `${cursoId}|${periodo}`;
}

/**
 * Issue 1.17 (riesgo R35): las secciones de cada curso y periodo del archivo que no figuran en él
 * se marcan inactivas (no se borran: tienen historial) y su asignación pasa a HISTORICA, así el
 * motor no las considera y su aula queda libre. Los cursos que no aparecen en el archivo no se
 * tocan, para poder cargar por partes.
 */
async function inactivarSeccionesAusentes(
  enArchivo: Map<string, Set<string>>,
  prisma: PrismaClient,
  opciones?: OpcionesImportador,
): Promise<number> {
  let inactivadas = 0;
  for (const [clave, seccionIds] of enArchivo) {
    const [cursoId, periodo] = clave.split('|');
    const ausentes = await prisma.seccion.findMany({
      where: { cursoId, periodo, activa: true, id: { notIn: [...seccionIds] } },
      select: { id: true, codigoSeccion: true, curso: { select: { codigo: true } } },
    });
    if (ausentes.length === 0) continue;
    const ids = ausentes.map((s) => s.id);
    await prisma.$transaction([
      prisma.seccion.updateMany({ where: { id: { in: ids } }, data: { activa: false } }),
      prisma.asignacion.updateMany({
        where: {
          seccionId: { in: ids },
          estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
        },
        data: { estado: EstadoAsignacion.HISTORICA },
      }),
    ]);
    for (const s of ausentes) {
      anotar(opciones, {
        e: 'seccion',
        a: 'inactivar',
        id: s.id,
        clave: `${rotuloSeccionPorCodigo(s.curso?.codigo ?? '', s.codigoSeccion)} (${periodo})`,
      });
    }
    inactivadas += ids.length;
  }
  return inactivadas;
}

interface RequerimientoResuelto {
  softwareId: string;
  comparacionVersion: ComparacionVersion;
}

/**
 * Issue 4.28: convierte los nombres de software de una fila en requerimientos del catálogo.
 * Un nombre desconocido es un error de fila (`SOFTWARE_NO_REGISTRADO`): nunca se guarda como
 * texto libre. Se conserva el comportamiento anterior con `EXACTA` cuando el texto declara
 * versión y `CUALQUIERA` cuando solo indica el nombre.
 */
async function resolverRequerimientos(
  textos: string[],
  prisma: Pick<PrismaClient, 'software'>,
): Promise<{ requerimientos: RequerimientoResuelto[]; noRegistrados: string[] }> {
  const requerimientos: RequerimientoResuelto[] = [];
  const noRegistrados: string[] = [];
  const vistos = new Set<string>();

  for (const texto of textos) {
    const parseado = parsearNombreVersion(texto);
    const software = await resolverSoftwarePorNombre(texto, undefined, prisma);

    if (!software) {
      noRegistrados.push(texto);
      continue;
    }
    if (vistos.has(software.id)) continue;
    vistos.add(software.id);
    requerimientos.push({
      softwareId: software.id,
      comparacionVersion:
        parseado.version === '' ? ComparacionVersion.CUALQUIERA : ComparacionVersion.EXACTA,
    });
  }

  return { requerimientos, noRegistrados };
}

/**
 * DA-01: en modo `AGREGAR` (por defecto) lo que viene se crea o actualiza y lo que no viene se deja
 * como está. En modo `SINCRONIZAR` además se inactivan las secciones de cada curso y periodo del
 * archivo que no figuran en él (el comportamiento de la Issue 1.17).
 */
export async function importarCursosYSecciones(
  datos: unknown[],
  prisma: PrismaClient,
  opciones?: OpcionesImportador,
): Promise<ResultadoImportacionCursos> {
  // IM-05: un curso ocupa una fila por sección; se cuenta una sola vez.
  const cursos = new Set<string>();
  let seccionesProcesadas = 0;
  const errores: string[] = [];
  // Issue 1.17: secciones que el archivo indica para cada curso y periodo.
  const enArchivo = new Map<string, Set<string>>();
  // DA-05: un curso se anota una sola vez aunque ocupe varias filas.
  const cursosAnotados = new Set<string>();

  for (let i = 0; i < datos.length; i++) {
    const validacion = CursoSeccionSchema.safeParse(datos[i]);

    if (!validacion.success) {
      errores.push(
        `Fila ${filaDeHoja(i)}: ${validacion.error.issues.map((e) => e.message).join(', ')}`,
      );
      continue;
    }

    const {
      codigoCurso,
      nombreCurso,
      codigoSeccion,
      periodo,
      tipoEspacioRequerido,
      stackSoftwareRequerido,
    } = validacion.data;

    const textosSoftware =
      tipoEspacioRequerido === TipoEspacio.LABORATORIO ? stackSoftwareRequerido : [];
    const { requerimientos, noRegistrados } = await resolverRequerimientos(textosSoftware, prisma);

    // DA-04: el docente de la sección, si el archivo lo trae.
    let docenteId: string | undefined;
    if (validacion.data.codigoDocente) {
      const docente = await prisma.docente.findUnique({
        where: { codigoDocente: validacion.data.codigoDocente },
        select: { id: true },
      });
      if (!docente) {
        errores.push(
          `Fila ${filaDeHoja(i)} (${rotuloSeccionPorCodigo(codigoCurso, codigoSeccion)}): ${mensajeDocenteNoRegistrado(validacion.data.codigoDocente)}`,
        );
        continue;
      }
      docenteId = docente.id;
    }

    if (noRegistrados.length > 0) {
      errores.push(
        `Fila ${filaDeHoja(i)} (${rotuloSeccionPorCodigo(codigoCurso, codigoSeccion)}): software que no está en el catálogo: ${noRegistrados.join(', ')}`,
      );
      continue;
    }

    try {
      // 1. Inserción o actualización idempotente de Curso. Ciclo y créditos solo se cambian si el
      // archivo los trae (§8.7).
      const cursoAntes = opciones?.registro
        ? await prisma.curso.findUnique({ where: { codigo: codigoCurso } })
        : null;
      const datosCurso = {
        nombre: nombreCurso,
        ...(validacion.data.ciclo !== undefined ? { ciclo: validacion.data.ciclo } : {}),
        ...(validacion.data.creditos !== undefined ? { creditos: validacion.data.creditos } : {}),
      };
      const curso = await prisma.curso.upsert({
        where: { codigo: codigoCurso },
        update: datosCurso,
        create: { codigo: codigoCurso, ...datosCurso },
      });
      if (opciones?.registro && !cursosAnotados.has(codigoCurso)) {
        cursosAnotados.add(codigoCurso);
        if (!cursoAntes) {
          anotar(opciones, { e: 'curso', a: 'crear', id: curso.id, codigo: codigoCurso });
        } else if (
          cursoAntes.nombre !== curso.nombre ||
          (cursoAntes.ciclo ?? null) !== (curso.ciclo ?? null) ||
          (cursoAntes.creditos ?? null) !== (curso.creditos ?? null)
        ) {
          anotar(opciones, {
            e: 'curso',
            a: 'actualizar',
            id: curso.id,
            codigo: codigoCurso,
            antes: {
              nombre: cursoAntes.nombre,
              ciclo: cursoAntes.ciclo ?? null,
              creditos: cursoAntes.creditos ?? null,
            },
            despues: {
              nombre: curso.nombre,
              ciclo: curso.ciclo ?? null,
              creditos: curso.creditos ?? null,
            },
          });
        }
      }
      cursos.add(codigoCurso);

      const relaciones = requerimientos.map((r) => ({
        softwareId: r.softwareId,
        comparacionVersion: r.comparacionVersion,
      }));

      const claveUnica = {
        cursoId_codigoSeccion_periodo: { cursoId: curso.id, codigoSeccion, periodo },
      };
      const seccionAntes = opciones?.registro
        ? await prisma.seccion.findUnique({
            where: claveUnica,
            include: { softwareRequerido: true },
          })
        : null;

      // 2. Inserción o actualización idempotente de Sección, reemplazando sus requerimientos.
      // Si estaba inactiva y vuelve a figurar en el archivo, se reactiva (Issue 1.17).
      const seccion = await prisma.seccion.upsert({
        where: claveUnica,
        update: {
          tipoEspacioRequerido,
          activa: true,
          ...(docenteId !== undefined ? { docenteId } : {}),
          softwareRequerido: {
            deleteMany: {},
            create: relaciones,
          },
        },
        create: {
          cursoId: curso.id,
          codigoSeccion,
          periodo,
          tipoEspacioRequerido,
          ...(docenteId !== undefined ? { docenteId } : {}),
          softwareRequerido: { create: relaciones },
        },
      });
      const claveLegible = `${rotuloSeccionPorCodigo(codigoCurso, codigoSeccion)} (${periodo})`;
      if (!opciones?.registro) {
        // Sin registro no hay nada que anotar.
      } else if (!seccionAntes) {
        anotar(opciones, { e: 'seccion', a: 'crear', id: seccion.id, clave: claveLegible });
      } else {
        const antes: DatosSeccion = {
          tipoEspacioRequerido: seccionAntes.tipoEspacioRequerido,
          activa: seccionAntes.activa,
          software: (seccionAntes.softwareRequerido ?? []).map((r) => ({
            softwareId: r.softwareId,
            comparacionVersion: r.comparacionVersion,
          })),
          ...(docenteId !== undefined ? { docenteId: seccionAntes.docenteId ?? null } : {}),
        };
        const despues: DatosSeccion = {
          tipoEspacioRequerido,
          activa: true,
          software: relaciones,
          ...(docenteId !== undefined ? { docenteId } : {}),
        };
        if (
          antes.tipoEspacioRequerido !== despues.tipoEspacioRequerido ||
          antes.activa !== despues.activa ||
          antes.docenteId !== despues.docenteId ||
          !mismoSoftware(antes.software, despues.software)
        ) {
          anotar(opciones, {
            e: 'seccion',
            a: 'actualizar',
            id: seccion.id,
            clave: claveLegible,
            antes,
            despues,
          });
        }
      }
      seccionesProcesadas++;
      const clave = claveCursoPeriodo(curso.id, periodo);
      const delCurso = enArchivo.get(clave) ?? new Set<string>();
      delCurso.add(seccion.id);
      enArchivo.set(clave, delCurso);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errores.push(
        `Fila ${filaDeHoja(i)} (${rotuloSeccionPorCodigo(codigoCurso, codigoSeccion)}): ${msg}`,
      );
    }
  }

  // DA-01: solo en modo SINCRONIZAR. Como en matrículas y horarios, si alguna fila falló no se
  // inactiva nada.
  const seccionesInactivadas =
    errores.length === 0 && modoDe(opciones) === ModoImportacion.SINCRONIZAR
      ? await inactivarSeccionesAusentes(enArchivo, prisma, opciones)
      : 0;

  return {
    cursosProcesados: cursos.size,
    seccionesProcesadas,
    seccionesInactivadas,
    errores,
  };
}
