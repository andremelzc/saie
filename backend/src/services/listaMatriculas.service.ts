import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { codigoAlumnoSchema, correoInstitucionalSchema } from '../lib/formatosInstitucionales';
import { ListaMatriculasDTO } from '../types/importacion';
import { iniciarTrabajoImportacion, obtenerTrabajoImportacion } from './trabajosImportacion';

/**
 * §8.6 C (auditoría) — “Pegar lista”: POST /api/v1/admin/secciones/:id/matriculas/lote.
 *
 * Se pega una columna de códigos copiada de cualquier lado (correo, Excel, el SUM). Sin
 * `confirmar`, responde cuáles se matriculan, cuáles ya estaban, cuáles no existen y qué líneas no
 * traen un código. Con `confirmar: true` matricula a los que existen (y crea a los que vengan en
 * `nuevos` con su nombre y correo) por la misma importación de matrículas en modo “Agregar”: nunca
 * retira a nadie, queda en el historial y se puede deshacer.
 */

export const ListaMatriculasSchema = z
  .object({
    /** Texto pegado (una o varias líneas) o una lista de códigos. */
    codigos: z.union([z.string().max(200_000), z.array(z.string().max(200)).max(5000)]),
    confirmar: z.boolean().optional().default(false),
    /** Alumnos que no existen y se crean en el mismo paso. */
    nuevos: z
      .array(
        z.object({
          codigo: codigoAlumnoSchema,
          nombre: z.string().trim().min(1, 'El nombre del alumno es requerido'),
          correo: correoInstitucionalSchema('Correo electrónico inválido'),
        }),
      )
      .max(500)
      .optional()
      .default([]),
  })
  .strict();

export type ListaMatriculasInput = z.infer<typeof ListaMatriculasSchema>;

const CODIGO = /(?<!\d)\d{8}(?!\d)/;

/**
 * Lee los códigos de un texto pegado: de cada línea (o de cada celda separada por comas o
 * tabuladores, si la línea no trae uno) se toma el primer número de 8 dígitos. Se conservan el
 * orden y la primera aparición.
 */
export function leerCodigos(entrada: string | string[]): {
  codigos: string[];
  invalidos: string[];
} {
  const lineas = (Array.isArray(entrada) ? entrada : entrada.split(/\r?\n/))
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const codigos: string[] = [];
  const invalidos: string[] = [];
  const vistos = new Set<string>();
  for (const linea of lineas) {
    // Una línea con varios códigos (“20200001, 20200002”) aporta todos.
    const encontrados = linea.match(new RegExp(CODIGO.source, 'g')) ?? [];
    if (encontrados.length === 0) {
      invalidos.push(linea.slice(0, 80));
      continue;
    }
    for (const c of encontrados) {
      if (vistos.has(c)) continue;
      vistos.add(c);
      codigos.push(c);
    }
  }
  return { codigos, invalidos };
}

export async function matricularLista(
  prisma: PrismaClient,
  seccionId: string,
  entrada: ListaMatriculasInput,
  cuentaId: string | null,
): Promise<ListaMatriculasDTO> {
  const seccion = await prisma.seccion.findUnique({
    where: { id: seccionId },
    include: {
      curso: { select: { codigo: true, nombre: true } },
      matriculas: { select: { alumno: { select: { codigo: true, nombre: true } } } },
    },
  });
  if (!seccion) throw new HttpError(404, 'La sección no existe');
  if (!seccion.activa) throw new HttpError(409, 'La sección está inactiva');

  const { codigos, invalidos } = leerCodigos(entrada.codigos);
  const nuevosPorCodigo = new Map(entrada.nuevos.map((n) => [n.codigo, n]));
  const todos = [...new Set([...codigos, ...nuevosPorCodigo.keys()])];
  if (todos.length === 0 && invalidos.length === 0) {
    throw new HttpError(400, 'Pega al menos un código de alumno');
  }

  const yaMatriculados = new Map(seccion.matriculas.map((m) => [m.alumno.codigo, m.alumno]));
  const alumnos =
    todos.length === 0
      ? []
      : await prisma.alumno.findMany({
          where: { codigo: { in: todos } },
          select: { codigo: true, nombre: true, correo: true },
        });
  const existentes = new Map(alumnos.map((a) => [a.codigo, a]));

  const seMatriculan: { codigo: string; nombre: string }[] = [];
  const yaEstaban: { codigo: string; nombre: string }[] = [];
  const noExisten: string[] = [];
  const filas: Record<string, unknown>[] = [];
  for (const codigo of todos) {
    const ya = yaMatriculados.get(codigo);
    if (ya) {
      yaEstaban.push({ codigo, nombre: ya.nombre });
      continue;
    }
    const alumno = existentes.get(codigo);
    const nuevo = nuevosPorCodigo.get(codigo);
    if (!alumno && !nuevo) {
      noExisten.push(codigo);
      continue;
    }
    const datos = alumno ?? { codigo, nombre: nuevo!.nombre, correo: nuevo!.correo };
    seMatriculan.push({ codigo, nombre: datos.nombre });
    filas.push({
      codigoAlumno: codigo,
      nombre: datos.nombre,
      correo: datos.correo,
      codigoCurso: seccion.curso.codigo,
      codigoSeccion: seccion.codigoSeccion,
      periodo: seccion.periodo,
    });
  }

  const base: ListaMatriculasDTO = {
    seccion: {
      id: seccion.id,
      codigoCurso: seccion.curso.codigo,
      nombreCurso: seccion.curso.nombre,
      codigoSeccion: seccion.codigoSeccion,
      periodo: seccion.periodo,
    },
    seMatriculan,
    yaEstaban,
    noExisten,
    invalidos,
    guardado: false,
    loteId: null,
  };
  if (!entrada.confirmar || filas.length === 0) return base;

  // La misma importación de matrículas, en modo “Agregar” y sin asignar el periodo completo: la
  // pantalla ofrece reasignar la sección después.
  const { terminado } = iniciarTrabajoImportacion('matriculas', filas, prisma, cuentaId, false, {
    modo: 'agregar',
    origen: 'texto',
    nombreArchivo: null,
  });
  const { id } = await terminado;
  const trabajo = obtenerTrabajoImportacion(id, cuentaId);
  if (trabajo.estado === 'FALLIDO' || !trabajo.resultado) {
    throw new HttpError(500, trabajo.error ?? 'No se pudo matricular');
  }
  const resultado = trabajo.resultado;
  if (!resultado.exitosa) {
    throw new HttpError(422, 'No se matriculó a nadie: revisa los datos', resultado.errores);
  }
  return {
    ...base,
    guardado: true,
    loteId: resultado.loteId ?? null,
    ...(resultado.clavesIniciales ? { clavesIniciales: resultado.clavesIniciales } : {}),
  };
}
