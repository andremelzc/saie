import { Request, Response } from 'express';
import { responderError } from '../lib/http';
import { prisma } from '../lib/prisma';
import { listarCambiosAulaAlumno } from '../services/cambiosAulaAlumno.service';

/** AC-07 — GET /api/v1/estudiante/cambios-aula: sus secciones que cambiaron de aula hace poco. */
export async function obtenerCambiosAula(req: Request, res: Response): Promise<void> {
  try {
    const data = await listarCambiosAulaAlumno(req.auth!.sub, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}
