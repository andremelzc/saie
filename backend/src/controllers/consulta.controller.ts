import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import {
  obtenerAsignacionPorAlumno,
  obtenerAsignacionPorCurso,
} from '../services/consulta.service';
import { LimitadorIntentos } from '../telegram/limitador';

const CodigoAlumnoParamSchema = z.object({
  codigoAlumno: z.string().min(1, 'El código de alumno es requerido'),
});

/**
 * F-20: el código solo no basta; se pide también el DNI del alumno. Es un dato más privado que la
 * fecha de nacimiento (que cualquier conocido sabe) y el alumno lo registra en su perfil.
 */
const ConsultaAlumnoSchema = z.object({
  codigo: z
    .string({ error: 'El código de alumno es requerido' })
    .trim()
    .min(1, 'El código de alumno es requerido')
    .max(20),
  dni: z
    .string({ error: 'El DNI es requerido' })
    .trim()
    .regex(/^\d{8}$/, 'El DNI debe tener 8 dígitos'),
});

/**
 * F-20: la misma respuesta si el código no existe, si no tiene DNI registrado o si el DNI no
 * coincide, para que la consulta no confirme qué códigos existen.
 */
export const MENSAJE_ALUMNO_NO_ENCONTRADO =
  'No encontramos un alumno con esos datos. Revisa el código y el DNI. Si nunca registraste ' +
  'tu DNI, inicia sesión y agrégalo en tu perfil.';

/** F-20: 5 intentos fallidos por código bloquean ese código 15 minutos (en memoria). */
export const limitadorConsultaAlumno = new LimitadorIntentos(5, 15 * 60_000, 15 * 60_000);

/**
 * F-20 — POST /api/v1/consulta/alumno { codigo, dni }.
 */
export async function consultarAlumnoConDni(req: Request, res: Response): Promise<void> {
  const validacion = ConsultaAlumnoSchema.safeParse(req.body ?? {});
  if (!validacion.success) {
    res.status(400).json({
      success: false,
      message: 'Datos inválidos',
      errors: validacion.error.issues.map((i) => i.message),
    });
    return;
  }

  const { codigo, dni } = validacion.data;
  const bloqueo = limitadorConsultaAlumno.segundosDeBloqueo(codigo);
  if (bloqueo !== null) {
    res.set('Retry-After', String(bloqueo));
    res.status(429).json({
      success: false,
      message: `Demasiados intentos con este código. Vuelve a intentarlo en ${Math.ceil(bloqueo / 60)} minutos.`,
    });
    return;
  }

  try {
    const alumno = await prisma.alumno.findUnique({
      where: { codigo },
      select: { dni: true },
    });
    const coincide = alumno?.dni != null && alumno.dni.trim() === dni;
    const resultado = coincide ? await obtenerAsignacionPorAlumno(codigo, prisma) : null;

    if (!resultado) {
      limitadorConsultaAlumno.registrarFallo(codigo);
      res.status(404).json({ success: false, message: MENSAJE_ALUMNO_NO_ENCONTRADO });
      return;
    }

    limitadorConsultaAlumno.limpiar(codigo);
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data: resultado });
  } catch {
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

/** Minúsculas y sin tildes: “MINERÍA” se encuentra escribiendo “mineria”. */
const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const BuscarCursosSchema = z.object({
  q: z.string().trim().min(2, 'Escribe al menos 2 letras').max(80),
});

const MAX_CURSOS_ENCONTRADOS = 8;

/**
 * GET /api/v1/consulta/cursos?q=texto — cursos cuyo nombre (o código) contiene lo escrito. Casi
 * nadie recuerda el código de un curso: con esto se busca por nombre y se elige de la lista.
 * Solo cursos con secciones; se compara sin tildes ni mayúsculas, palabra por palabra.
 */
export async function buscarCursos(req: Request, res: Response): Promise<void> {
  const validacion = BuscarCursosSchema.safeParse(req.query);
  if (!validacion.success) {
    res.status(400).json({
      success: false,
      message: 'Parámetros inválidos',
      errors: validacion.error.issues.map((i) => i.message),
    });
    return;
  }
  const palabras = normalizar(validacion.data.q).split(/\s+/).filter(Boolean);
  try {
    const cursos = await prisma.curso.findMany({
      where: { secciones: { some: {} } },
      select: { codigo: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
    const encontrados = cursos
      .filter((c) => {
        const texto = normalizar(`${c.nombre} ${c.codigo}`);
        return palabras.every((p) => texto.includes(p));
      })
      .slice(0, MAX_CURSOS_ENCONTRADOS);
    res.status(200).json({ success: true, data: encontrados });
  } catch {
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
}

const CodigoCursoParamSchema = z.object({
  codigoCurso: z.string().min(1, 'El código de curso es requerido'),
});

/**
 * Controller para Issue 3.2 — Endpoint HTTP: consulta por código de alumno
 * GET /api/v1/consulta/alumno/:codigoAlumno
 */
export async function consultarPorCodigoAlumno(req: Request, res: Response): Promise<void> {
  const validacion = CodigoAlumnoParamSchema.safeParse(req.params);

  if (!validacion.success) {
    res.status(400).json({
      success: false,
      message: 'Parámetros inválidos',
      errors: validacion.error.issues.map((i) => i.message),
    });
    return;
  }

  const { codigoAlumno } = validacion.data;

  try {
    const resultado = await obtenerAsignacionPorAlumno(codigoAlumno, prisma);

    if (!resultado) {
      res.status(404).json({
        success: false,
        message: `No se encontró ningún estudiante con el código ${codigoAlumno}`,
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: resultado,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error interno del servidor';
    res.status(500).json({
      success: false,
      message,
    });
  }
}

/**
 * Controller para Issue 3.4 — Endpoint HTTP: consulta por código de curso
 * GET /api/v1/consulta/curso/:codigoCurso
 */
export async function consultarPorCodigoCurso(req: Request, res: Response): Promise<void> {
  const validacion = CodigoCursoParamSchema.safeParse(req.params);

  if (!validacion.success) {
    res.status(400).json({
      success: false,
      message: 'Parámetros inválidos',
      errors: validacion.error.issues.map((i) => i.message),
    });
    return;
  }

  const { codigoCurso } = validacion.data;

  try {
    const resultado = await obtenerAsignacionPorCurso(codigoCurso, prisma);

    if (!resultado) {
      res.status(404).json({
        success: false,
        message: `No se encontró ningún curso con el código ${codigoCurso}`,
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: resultado,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error interno del servidor';
    res.status(500).json({
      success: false,
      message,
    });
  }
}
