import bcrypt from 'bcrypt';
import { Prisma, PrismaClient, RolCuenta } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { generarClaveInicial } from '../lib/claves';
import {
  codigoAlumnoSchema,
  codigoDocenteSchema,
  correoInstitucionalSchema,
} from '../lib/formatosInstitucionales';

const RONDAS_BCRYPT = 10;

const texto = (campo: string) =>
  z
    .string({ error: `${campo} es requerido` })
    .trim()
    .min(1, `${campo} es requerido`)
    .max(200);
const opcional = z
  .string()
  .trim()
  .max(200)
  .transform((v) => (v ? v : undefined))
  .optional();

export const AltaAlumnoSchema = z
  .object({
    // AC-08: 8 dígitos y correo @unmsm.edu.pe, igual que en la importación.
    codigo: codigoAlumnoSchema,
    nombre: texto('El nombre del alumno'),
    correo: correoInstitucionalSchema('Correo electrónico inválido'),
    dni: opcional,
    telefono: opcional,
    direccion: opcional,
    fechaNacimiento: z.coerce.date({ error: 'La fecha de nacimiento no es válida' }).optional(),
  })
  .strict();

export const AltaDocenteSchema = z
  .object({
    // AC-08: el formato de los códigos de docente de la Facultad y correo @unmsm.edu.pe.
    codigoDocente: codigoDocenteSchema,
    nombre: texto('El nombre del docente'),
    correoInstitucional: correoInstitucionalSchema('Correo institucional inválido'),
    departamento: texto('El departamento académico'),
  })
  .strict();

export type AltaAlumnoInput = z.infer<typeof AltaAlumnoSchema>;
export type AltaDocenteInput = z.infer<typeof AltaDocenteSchema>;

export interface UsuarioCreadoDTO {
  id: string;
  codigo: string;
  nombre: string;
  rol: RolCuenta;
  /**
   * F-04: clave aleatoria, la misma regla que la importación. Se muestra una sola vez (la
   * respuesta va con `Cache-Control: no-store`) y la cuenta debe cambiarla en su primer ingreso.
   */
  claveInicial: string;
  debeCambiarClave: true;
}

function esCodigoDuplicado(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Issue 4.17 / F-04: Coordinación da de alta un alumno suelto, con su cuenta de acceso (usuario =
 * código y clave inicial aleatoria, igual que la carga masiva). 409 si el código ya existe.
 */
export async function crearAlumno(
  entrada: AltaAlumnoInput,
  prisma: Pick<PrismaClient, 'alumno' | 'cuenta'>,
): Promise<UsuarioCreadoDTO> {
  const mensajeDuplicado = `Ya existe un alumno o cuenta con el código '${entrada.codigo}'`;

  const existe = await Promise.all([
    prisma.alumno.findUnique({ where: { codigo: entrada.codigo } }),
    prisma.cuenta.findUnique({ where: { usuarioLogin: entrada.codigo } }),
  ]);
  if (existe.some(Boolean)) {
    throw new HttpError(409, mensajeDuplicado);
  }
  // IM-07: el correo identifica a la persona; no puede repetirse entre alumnos.
  const conCorreo = await prisma.alumno.findUnique({
    where: { correo: entrada.correo },
    select: { codigo: true, nombre: true },
  });
  if (conCorreo) {
    throw new HttpError(
      409,
      `El correo ${entrada.correo} ya lo usa el alumno ${conCorreo.codigo} (${conCorreo.nombre})`,
    );
  }

  const claveInicial = generarClaveInicial();
  try {
    const alumno = await prisma.alumno.create({
      data: {
        codigo: entrada.codigo,
        nombre: entrada.nombre,
        correo: entrada.correo,
        dni: entrada.dni,
        telefono: entrada.telefono,
        direccion: entrada.direccion,
        fechaNacimiento: entrada.fechaNacimiento,
        cuenta: {
          create: {
            rol: RolCuenta.ALUMNO,
            usuarioLogin: entrada.codigo,
            claveHash: await bcrypt.hash(claveInicial, RONDAS_BCRYPT),
            debeCambiarClave: true,
          },
        },
      },
    });
    return {
      id: alumno.id,
      codigo: alumno.codigo,
      nombre: alumno.nombre,
      rol: RolCuenta.ALUMNO,
      claveInicial,
      debeCambiarClave: true,
    };
  } catch (error: unknown) {
    if (esCodigoDuplicado(error)) {
      throw new HttpError(409, mensajeDuplicado);
    }
    throw error;
  }
}

/** Issue 4.18: igual que `crearAlumno`, para un docente (carga masiva equivalente: Issue 1.8). */
export async function crearDocente(
  entrada: AltaDocenteInput,
  prisma: Pick<PrismaClient, 'docente' | 'cuenta'>,
): Promise<UsuarioCreadoDTO> {
  const mensajeDuplicado = `Ya existe un docente o cuenta con el código '${entrada.codigoDocente}'`;

  const existe = await Promise.all([
    prisma.docente.findUnique({ where: { codigoDocente: entrada.codigoDocente } }),
    prisma.cuenta.findUnique({ where: { usuarioLogin: entrada.codigoDocente } }),
  ]);
  if (existe.some(Boolean)) {
    throw new HttpError(409, mensajeDuplicado);
  }

  const claveInicial = generarClaveInicial();
  try {
    const docente = await prisma.docente.create({
      data: {
        codigoDocente: entrada.codigoDocente,
        nombre: entrada.nombre,
        correoInstitucional: entrada.correoInstitucional,
        departamento: entrada.departamento,
        cuenta: {
          create: {
            rol: RolCuenta.DOCENTE,
            usuarioLogin: entrada.codigoDocente,
            claveHash: await bcrypt.hash(claveInicial, RONDAS_BCRYPT),
            debeCambiarClave: true,
          },
        },
      },
    });
    return {
      id: docente.id,
      codigo: docente.codigoDocente,
      nombre: docente.nombre,
      rol: RolCuenta.DOCENTE,
      claveInicial,
      debeCambiarClave: true,
    };
  } catch (error: unknown) {
    if (esCodigoDuplicado(error)) {
      throw new HttpError(409, mensajeDuplicado);
    }
    throw error;
  }
}
