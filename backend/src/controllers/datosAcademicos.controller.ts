import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { responderError } from '../lib/http';
import {
  crearCurso,
  CrearCursoSchema,
  editarCurso,
  EditarCursoSchema,
  FiltrosCursosSchema,
  listarCursos,
} from '../services/cursoAdmin.service';
import {
  crearSeccion,
  CrearSeccionSchema,
  desactivarSeccion,
  reactivarSeccion,
} from '../services/seccionAdmin.service';
import {
  listarMatriculados,
  matricularAlumno,
  MatricularLoteSchema,
  matricularLote,
  MatricularSchema,
  retirarAlumno,
} from '../services/matriculaAdmin.service';
import {
  DesactivarAccesoSchema,
  desactivarAcceso,
  DetalleDirectorioQuerySchema,
  editarAlumno,
  EditarAlumnoSchema,
  editarDocente,
  EditarDocenteSchema,
  FiltrosDirectorioSchema,
  listarDirectorioAlumnos,
  listarDirectorioDocentes,
  obtenerAlumnoDetalle,
  obtenerDocenteDetalle,
  reactivarAcceso,
  TipoPersona,
} from '../services/directorio.service';

/**
 * Datos académicos (auditoría §8): directorio de docentes y alumnos (E-01, E-03, E-04), cursos y
 * secciones sin CSV (DA-02) y matrícula individual (DA-03). Todo es solo de Coordinación.
 */

const IdParam = z.object({ id: z.string().trim().min(1, 'El id es requerido') });
const MatriculaParam = z.object({
  id: z.string().trim().min(1, 'El id de la sección es requerido'),
  alumnoId: z.string().trim().min(1, 'El id del alumno es requerido'),
});

type Manejador = (req: Request, res: Response) => Promise<{ status?: number; data: unknown }>;

function manejar(fn: Manejador) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const { status = 200, data } = await fn(req, res);
      res.status(status).json({ success: true, data });
    } catch (error: unknown) {
      responderError(res, error);
    }
  };
}

// ---------- Directorio (E-01) ----------

/** GET /api/v1/admin/directorio/docentes[?q=&estadoCuenta=&periodo=&pagina=&limite=] */
export const directorioDocentes = manejar(async (req) => ({
  data: await listarDirectorioDocentes(FiltrosDirectorioSchema.parse(req.query), prisma),
}));

/** GET /api/v1/admin/directorio/alumnos[?q=&estadoCuenta=&periodo=&pagina=&limite=] */
export const directorioAlumnos = manejar(async (req) => ({
  data: await listarDirectorioAlumnos(FiltrosDirectorioSchema.parse(req.query), prisma),
}));

/** GET /api/v1/admin/directorio/docentes/:id[?periodo=] */
export const detalleDocente = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  const { periodo } = DetalleDirectorioQuerySchema.parse(req.query);
  return { data: await obtenerDocenteDetalle(id, periodo, prisma) };
});

/** GET /api/v1/admin/directorio/alumnos/:id[?periodo=] */
export const detalleAlumno = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  const { periodo } = DetalleDirectorioQuerySchema.parse(req.query);
  return { data: await obtenerAlumnoDetalle(id, periodo, prisma) };
});

/** PATCH /api/v1/admin/docentes/:id */
export const modificarDocente = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return { data: await editarDocente(id, EditarDocenteSchema.parse(req.body), prisma) };
});

/** PATCH /api/v1/admin/alumnos/:id */
export const modificarAlumno = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return { data: await editarAlumno(id, EditarAlumnoSchema.parse(req.body), prisma) };
});

// ---------- Acceso (E-04) ----------

/** POST /api/v1/admin/{docentes|alumnos}/:id/desactivar  { motivo } */
export function desactivarAccesoDe(tipo: TipoPersona) {
  return manejar(async (req) => {
    const { id } = IdParam.parse(req.params);
    const entrada = DesactivarAccesoSchema.parse(req.body);
    return { data: await desactivarAcceso(tipo, id, entrada, req.auth!, prisma) };
  });
}

/** POST /api/v1/admin/{docentes|alumnos}/:id/reactivar */
export function reactivarAccesoDe(tipo: TipoPersona) {
  return manejar(async (req) => {
    const { id } = IdParam.parse(req.params);
    return { data: await reactivarAcceso(tipo, id, prisma) };
  });
}

// ---------- Cursos y secciones (DA-02) ----------

/** GET /api/v1/admin/cursos[?q=&periodo=&pagina=&limite=] */
export const buscarCursos = manejar(async (req) => ({
  data: await listarCursos(FiltrosCursosSchema.parse(req.query), prisma),
}));

/** POST /api/v1/admin/cursos  { codigo, nombre } */
export const altaCurso = manejar(async (req) => ({
  status: 201,
  data: await crearCurso(CrearCursoSchema.parse(req.body), prisma),
}));

/** PATCH /api/v1/admin/cursos/:id  { nombre } */
export const modificarCurso = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return { data: await editarCurso(id, EditarCursoSchema.parse(req.body), prisma) };
});

/** POST /api/v1/admin/secciones */
export const altaSeccion = manejar(async (req) => ({
  status: 201,
  data: await crearSeccion(CrearSeccionSchema.parse(req.body), req.auth!, prisma),
}));

/** DELETE /api/v1/admin/secciones/:id (baja lógica) */
export const bajaSeccion = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return { data: await desactivarSeccion(id, req.auth!, prisma) };
});

/** POST /api/v1/admin/secciones/:id/reactivar */
export const reactivacionSeccion = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return { data: await reactivarSeccion(id, req.auth!, prisma) };
});

// ---------- Matrícula individual (DA-03) ----------

/** POST /api/v1/admin/secciones/:id/matriculas  { codigo } */
export const matricular = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return {
    status: 201,
    data: await matricularAlumno(id, MatricularSchema.parse(req.body), req.auth!, prisma),
  };
});

/** POST /api/v1/admin/secciones/:id/matriculas/lote  { codigos, confirmar? } */
export const matricularLista = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return {
    data: await matricularLote(id, MatricularLoteSchema.parse(req.body), req.auth!, prisma),
  };
});

/** DELETE /api/v1/admin/secciones/:id/matriculas/:alumnoId */
export const retirar = manejar(async (req) => {
  const { id, alumnoId } = MatriculaParam.parse(req.params);
  return { data: await retirarAlumno(id, alumnoId, req.auth!, prisma) };
});

/** GET /api/v1/admin/secciones/:id/matriculas */
export const matriculados = manejar(async (req) => {
  const { id } = IdParam.parse(req.params);
  return { data: await listarMatriculados(id, prisma) };
});
