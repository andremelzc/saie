import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { responderError } from '../lib/http';
import { TIPOS_IMPORTACION } from '../types/importacion';
import { deshacerLote, listarLotes, obtenerLote } from '../services/loteImportacion.service';
import { importacionEnCurso } from '../services/trabajosImportacion';
import { obtenerEstadoPeriodo } from '../services/estadoPeriodo.service';
import { ListaMatriculasSchema, matricularLista } from '../services/listaMatriculas.service';

const periodoSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d+$/, 'El periodo debe tener formato AAAA-N (ej. 2026-1)');

const FiltroHistorialSchema = z
  .object({
    tipo: z.enum(TIPOS_IMPORTACION, { error: 'El tipo de importación no es válido' }).optional(),
    periodo: periodoSchema.optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    porPagina: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

/** DA-05 — GET /api/v1/admin/importaciones[?tipo=&periodo=&pagina=&porPagina=] */
export async function listarImportaciones(req: Request, res: Response): Promise<void> {
  try {
    const filtro = FiltroHistorialSchema.parse(req.query);
    const data = await listarLotes(prisma, filtro);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** DA-05 — GET /api/v1/admin/importaciones/:id: el lote con sus errores (“Ver errores”). */
export async function obtenerImportacion(req: Request, res: Response): Promise<void> {
  try {
    const data = await obtenerLote(prisma, String(req.params.id));
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** DA-05 — POST /api/v1/admin/importaciones/:id/deshacer */
export async function deshacerImportacion(req: Request, res: Response): Promise<void> {
  try {
    const data = await deshacerLote(
      prisma,
      String(req.params.id),
      req.auth?.sub ?? null,
      importacionEnCurso,
    );
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** A-02 / A-03 / A-05 — GET /api/v1/admin/periodo/estado[?periodo=] */
export async function consultarEstadoPeriodo(req: Request, res: Response): Promise<void> {
  try {
    const { periodo } = z.object({ periodo: periodoSchema.optional() }).strict().parse(req.query);
    const data = await obtenerEstadoPeriodo(prisma, periodo);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** §8.6 C — POST /api/v1/admin/secciones/:id/matriculas/lote (“Pegar lista”). */
export async function matricularListaPegada(req: Request, res: Response): Promise<void> {
  try {
    const entrada = ListaMatriculasSchema.parse(req.body ?? {});
    const data = await matricularLista(
      prisma,
      String(req.params.id),
      entrada,
      req.auth?.sub ?? null,
    );
    // F-04: si se crearon alumnos, sus credenciales iniciales no se guardan en ninguna caché.
    if (data.clavesIniciales) res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}
