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

/** F-20: el código solo no basta; se pide también la fecha de nacimiento del alumno. */
const ConsultaAlumnoSchema = z.object({
  codigo: z
    .string({ error: 'El código de alumno es requerido' })
    .trim()
    .min(1, 'El código de alumno es requerido')
    .max(20),
  fechaNacimiento: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato AAAA-MM-DD'),
});

/**
 * F-20: la misma respuesta si el código no existe, si no tiene fecha registrada o si la fecha no
 * coincide, para que la consulta no confirme qué códigos existen.
 */
export const MENSAJE_ALUMNO_NO_ENCONTRADO =
  'No encontramos un alumno con esos datos. Revisa el código y la fecha de nacimiento. Si nunca ' +
  'registraste tu fecha de nacimiento, inicia sesión y agrégala en tu perfil.';

/** F-20: 5 intentos fallidos por código bloquean ese código 15 minutos (en memoria). */
export const limitadorConsultaAlumno = new LimitadorIntentos(5, 15 * 60_000, 15 * 60_000);

/**
 * F-20 — POST /api/v1/consulta/alumno { codigo, fechaNacimiento }.
 */
export async function consultarAlumnoConFecha(req: Request, res: Response): Promise<void> {
  const validacion = ConsultaAlumnoSchema.safeParse(req.body ?? {});
  if (!validacion.success) {
    res.status(400).json({
      success: false,
      message: 'Datos inválidos',
      errors: validacion.error.issues.map((i) => i.message),
    });
    return;
  }

  const { codigo, fechaNacimiento } = validacion.data;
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
    const fecha = await prisma.alumno.findUnique({
      where: { codigo },
      select: { fechaNacimiento: true },
    });
    const coincide =
      fecha?.fechaNacimiento != null &&
      fecha.fechaNacimiento.toISOString().slice(0, 10) === fechaNacimiento;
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
