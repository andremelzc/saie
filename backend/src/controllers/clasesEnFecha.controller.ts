import { Request, Response } from 'express';
import { z } from 'zod';
import { esFechaValida } from '../lib/fechaClase';
import { responderError } from '../lib/http';
import { prisma } from '../lib/prisma';
import { ResolverSolicitudSchema } from '../lib/resolucionSolicitud';
import {
  actorDe,
  AnularClaseSchema,
  anularClaseEnFecha,
  consultarOpciones,
  CrearClaseEnFechaSchema,
  crearClaseEnFecha,
  listarClasesDeDocente,
  listarClasesDeEspacio,
  listarEspaciosParaMover,
  listarClasesParaCoordinacion,
  listarSeccionesParaClase,
  OpcionesClaseSchema,
  resolverClaseEnFecha,
  retirarClaseEnFecha,
} from '../services/clasesEnFecha.service';

const IdSchema = z.object({ id: z.string().min(1, 'El id del pedido es requerido') });
const EspacioSchema = z.object({ espacioId: z.string().min(1, 'El espacio es requerido') });
const FechaSchema = z.object({
  fecha: z
    .string({ error: 'Elige la fecha' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato AAAA-MM-DD')
    // Una fecha imposible («2026-02-31») responde 422, no un error interno.
    .refine(esFechaValida, 'La fecha no es válida'),
});

/** Envuelve un manejador de DO-12 con la respuesta y los errores habituales. */
const responder =
  (accion: (req: Request) => Promise<unknown>, estado = 200) =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      res.status(estado).json({ success: true, data: await accion(req) });
    } catch (error: unknown) {
      responderError(res, error);
    }
  };

/** GET …/clases-en-fecha/secciones: secciones y fechas válidas (el docente, solo las suyas). */
export const seccionesParaClase = responder(async (req) =>
  listarSeccionesParaClase(await actorDe(req.auth!, prisma), prisma),
);

/** POST …/clases-en-fecha/opciones: espacios libres para esa fecha y hora. */
export const opcionesDeClase = responder(async (req) => {
  const entrada = OpcionesClaseSchema.parse(req.body);
  return consultarOpciones(entrada, await actorDe(req.auth!, prisma), prisma);
});

/** POST …/clases-en-fecha: el docente la pide; Coordinación y Jefatura la hacen directamente. */
export const crearClase = responder(async (req) => {
  const entrada = CrearClaseEnFechaSchema.parse(req.body);
  return crearClaseEnFecha(entrada, await actorDe(req.auth!, prisma), prisma);
}, 201);

/** GET /docente/clases-en-fecha */
export const misClases = responder((req) => listarClasesDeDocente(req.auth!.sub, prisma));

/** POST /docente/clases-en-fecha/:id/retirar */
export const retirarClase = responder((req) =>
  retirarClaseEnFecha(IdSchema.parse(req.params).id, req.auth!.sub, prisma),
);

/** GET /admin/clases-en-fecha */
export const clasesParaCoordinacion = responder(() => listarClasesParaCoordinacion(prisma));

/** PATCH /admin/clases-en-fecha/:id/resolver { decision, motivo? } */
export const resolverClase = responder((req) =>
  resolverClaseEnFecha(
    IdSchema.parse(req.params).id,
    req.auth!,
    ResolverSolicitudSchema.parse(req.body),
    prisma,
  ),
);

/** PATCH /admin/clases-en-fecha/:id/anular { motivo } */
export const anularClase = responder((req) =>
  anularClaseEnFecha(
    IdSchema.parse(req.params).id,
    req.auth!,
    AnularClaseSchema.parse(req.body).motivo,
    prisma,
  ),
);

/** GET /admin/clases-en-fecha/espacios */
export const espaciosParaMover = responder(async (req) =>
  listarEspaciosParaMover(await actorDe(req.auth!, prisma), prisma),
);

/** GET /admin/espacios/:espacioId/clases?fecha=AAAA-MM-DD */
export const clasesDeEspacio = responder(async (req) =>
  listarClasesDeEspacio(
    EspacioSchema.parse(req.params).espacioId,
    FechaSchema.parse(req.query).fecha,
    await actorDe(req.auth!, prisma),
    prisma,
  ),
);
