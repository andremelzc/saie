import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { periodoSchema } from '../lib/periodo';
import {
  MENSAJE_NOMBRE_CURSO_MEZCLADO,
  nombreCursoMezclado,
} from '../importers/cursosSecciones.importer';
import { CursoDTO } from '../types/directorio';
import { obtenerPeriodoVigente } from './periodo.service';
import { contarSecciones } from '../lib/clasesAgrupadas';

/**
 * DA-02 — cursos sueltos, sin CSV. Al crear una sección se busca su curso; si no existe, se crea
 * aquí con su código y nombre.
 */

export const FiltrosCursosSchema = z
  .object({
    /** Búsqueda por código o nombre del curso. */
    q: z.string().trim().min(1).max(80).optional(),
    /** Periodo con que se cuentan las secciones; por defecto, el vigente. */
    periodo: periodoSchema.optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

const nombreCurso = z
  .string({ error: 'El nombre del curso es requerido' })
  .trim()
  .min(1, 'El nombre del curso es requerido')
  .max(150, 'El nombre del curso no puede superar los 150 caracteres');

export const CrearCursoSchema = z
  .object({
    codigo: z
      .string({ error: 'El código del curso es requerido' })
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z0-9]{3,20}$/,
        'El código del curso tiene de 3 a 20 letras o dígitos, sin espacios',
      ),
    nombre: nombreCurso,
  })
  .strict()
  .superRefine((c, ctx) => {
    // Como en la importación: un nombre con horas u otro código de curso viene de una fila mezclada.
    if (nombreCursoMezclado(c.nombre, c.codigo)) {
      ctx.addIssue({ code: 'custom', path: ['nombre'], message: MENSAJE_NOMBRE_CURSO_MEZCLADO });
    }
  });

export const EditarCursoSchema = z.object({ nombre: nombreCurso }).strict();

export type FiltrosCursos = z.infer<typeof FiltrosCursosSchema>;
export type CrearCursoInput = z.infer<typeof CrearCursoSchema>;
export type EditarCursoInput = z.infer<typeof EditarCursoSchema>;

type Db = Pick<PrismaClient, 'curso' | 'periodo'>;

async function aCursoDTO(
  curso: { id: string; codigo: string; nombre: string },
  periodo: string | null,
  prisma: Pick<PrismaClient, 'curso'>,
): Promise<CursoDTO> {
  const conConteo = await prisma.curso.findUniqueOrThrow({
    where: { id: curso.id },
    select: {
      secciones: {
        where: { periodo: periodo ?? '', activa: true },
        select: { codigoSeccion: true },
      },
    },
  });
  return {
    id: curso.id,
    codigo: curso.codigo,
    nombre: curso.nombre,
    secciones: contarSecciones(conConteo.secciones.map((s) => ({ ...s, cursoId: curso.id }))),
  };
}

/** DA-02 — GET /api/v1/admin/cursos: buscador de cursos para la sección nueva. */
export async function listarCursos(
  filtros: FiltrosCursos,
  prisma: Db,
): Promise<{
  items: CursoDTO[];
  total: number;
  periodo: string | null;
  pagina: number;
  limite: number;
}> {
  const periodo = filtros.periodo ?? (await obtenerPeriodoVigente(prisma));
  const where: Prisma.CursoWhereInput = filtros.q
    ? {
        OR: [
          { codigo: { contains: filtros.q, mode: 'insensitive' } },
          { nombre: { contains: filtros.q, mode: 'insensitive' } },
        ],
      }
    : {};
  const [total, filas] = await Promise.all([
    prisma.curso.count({ where }),
    prisma.curso.findMany({
      where,
      select: {
        id: true,
        codigo: true,
        nombre: true,
        secciones: {
          where: { periodo: periodo ?? '', activa: true },
          select: { codigoSeccion: true },
        },
      },
      orderBy: [{ codigo: 'asc' }],
      skip: (filtros.pagina - 1) * filtros.limite,
      take: filtros.limite,
    }),
  ]);
  return {
    items: filas.map((c) => ({
      id: c.id,
      codigo: c.codigo,
      nombre: c.nombre,
      secciones: contarSecciones(c.secciones.map((s) => ({ ...s, cursoId: c.id }))),
    })),
    total,
    periodo,
    pagina: filtros.pagina,
    limite: filtros.limite,
  };
}

/** DA-02 — POST /api/v1/admin/cursos. 409 si el código ya existe. */
export async function crearCurso(entrada: CrearCursoInput, prisma: Db): Promise<CursoDTO> {
  const existente = await prisma.curso.findUnique({ where: { codigo: entrada.codigo } });
  if (existente) {
    throw new HttpError(409, `Ya existe el curso ${entrada.codigo} (${existente.nombre})`);
  }
  try {
    const curso = await prisma.curso.create({
      data: { codigo: entrada.codigo, nombre: entrada.nombre },
    });
    return { id: curso.id, codigo: curso.codigo, nombre: curso.nombre, secciones: 0 };
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new HttpError(409, `Ya existe el curso ${entrada.codigo}`);
    }
    throw error;
  }
}

/** §8.7 — PATCH /api/v1/admin/cursos/:id: corrige el nombre. El código no cambia. */
export async function editarCurso(
  id: string,
  entrada: EditarCursoInput,
  prisma: Db,
): Promise<CursoDTO> {
  const curso = await prisma.curso.findUnique({ where: { id } });
  if (!curso) throw new HttpError(404, 'El curso no existe');
  if (nombreCursoMezclado(entrada.nombre, curso.codigo)) {
    throw new HttpError(400, MENSAJE_NOMBRE_CURSO_MEZCLADO);
  }
  const actualizado = await prisma.curso.update({
    where: { id },
    data: { nombre: entrada.nombre },
  });
  return aCursoDTO(actualizado, await obtenerPeriodoVigente(prisma), prisma);
}
