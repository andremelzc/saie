import { Prisma, PrismaClient, RolCuenta } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { correoInstitucionalSchema } from '../lib/formatosInstitucionales';
import { periodoSchema } from '../lib/periodo';
import { TokenPayload } from '../types/auth';
import {
  AlumnoDetalleDTO,
  AlumnoDirectorioDTO,
  CambioAccesoDTO,
  CuentaPersonaDTO,
  DocenteDetalleDTO,
  DocenteDirectorioDTO,
  ESTADOS_CUENTA,
  EstadoCuenta,
  ListadoDirectorioDTO,
  SeccionDePersonaDTO,
} from '../types/directorio';
import { obtenerPeriodoVigente } from './periodo.service';
import { contarSecciones } from '../lib/clasesAgrupadas';

/**
 * E-01 / E-03 / E-04 — directorio de docentes y alumnos para Coordinación.
 *
 * Hasta ahora no había dónde ver a las personas: solo se las podía crear (pantallas de alta) o
 * restablecer su clave escribiendo el código a ciegas. Este servicio lista, busca y muestra el
 * detalle de cada docente y alumno con el estado de su cuenta, permite corregir sus datos y
 * desactivar o reactivar su acceso sin borrar nada.
 */

// ==========================================
// CONTRATOS ZOD
// ==========================================

export const FiltrosDirectorioSchema = z
  .object({
    /** Búsqueda por código, nombre o correo (y departamento, en docentes). */
    q: z.string().trim().min(1).max(80).optional(),
    estadoCuenta: z
      .enum(ESTADOS_CUENTA, { error: 'El estado de la cuenta no es válido' })
      .optional(),
    /** Periodo con que se cuentan las secciones; por defecto, el vigente. */
    periodo: periodoSchema.optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

export type FiltrosDirectorio = z.infer<typeof FiltrosDirectorioSchema>;

export const DetalleDirectorioQuerySchema = z
  .object({ periodo: periodoSchema.optional() })
  .strict();

const texto = (campo: string) =>
  z
    .string({ error: `${campo} es requerido` })
    .trim()
    .min(1, `${campo} es requerido`)
    .max(200, `${campo} no puede superar los 200 caracteres`);

const algunCampo = {
  message: 'Indica al menos un campo a modificar',
};

/** El código no se edita: es el usuario de acceso. */
export const EditarDocenteSchema = z
  .object({
    nombre: texto('El nombre del docente').optional(),
    correoInstitucional: correoInstitucionalSchema('Correo institucional inválido').optional(),
    departamento: texto('El departamento académico').optional(),
  })
  .strict()
  .refine((e) => Object.values(e).some((v) => v !== undefined), algunCampo);

export const EditarAlumnoSchema = z
  .object({
    nombre: texto('El nombre del alumno').optional(),
    correo: correoInstitucionalSchema('Correo electrónico inválido').optional(),
  })
  .strict()
  .refine((e) => Object.values(e).some((v) => v !== undefined), algunCampo);

export const DesactivarAccesoSchema = z
  .object({
    motivo: z
      .string({ error: 'Indica el motivo' })
      .trim()
      .min(3, 'Indica el motivo')
      .max(300, 'El motivo no puede superar los 300 caracteres'),
  })
  .strict();

export type EditarDocenteInput = z.infer<typeof EditarDocenteSchema>;
export type EditarAlumnoInput = z.infer<typeof EditarAlumnoSchema>;
export type DesactivarAccesoInput = z.infer<typeof DesactivarAccesoSchema>;

// ==========================================
// CUENTAS
// ==========================================

interface CuentaLeida {
  usuarioLogin: string;
  fechaCreacion: Date;
  debeCambiarClave: boolean;
  activa: boolean;
  fechaBaja: Date | null;
  motivoBaja: string | null;
}

const SELECT_CUENTA = {
  usuarioLogin: true,
  fechaCreacion: true,
  debeCambiarClave: true,
  activa: true,
  fechaBaja: true,
  motivoBaja: true,
} satisfies Prisma.CuentaSelect;

export function estadoDeCuenta(
  cuenta: Pick<CuentaLeida, 'activa' | 'debeCambiarClave'> | null,
): EstadoCuenta {
  if (!cuenta) return 'SIN_CUENTA';
  if (!cuenta.activa) return 'DESACTIVADA';
  return cuenta.debeCambiarClave ? 'DEBE_CAMBIAR_CLAVE' : 'ACTIVA';
}

function aCuentaDTO(cuenta: CuentaLeida | null): CuentaPersonaDTO {
  return {
    estado: estadoDeCuenta(cuenta),
    usuarioLogin: cuenta?.usuarioLogin ?? null,
    fechaCreacion: cuenta?.fechaCreacion.toISOString() ?? null,
    fechaBaja: cuenta?.fechaBaja?.toISOString() ?? null,
    motivoBaja: cuenta?.motivoBaja ?? null,
  };
}

/** Condición de Prisma para un estado de cuenta (la persona tiene `cuentaId` y `cuenta`). */
function dondeDeEstadoCuenta(estado: EstadoCuenta) {
  switch (estado) {
    case 'SIN_CUENTA':
      return { cuentaId: null };
    case 'DESACTIVADA':
      return { cuenta: { is: { activa: false } } };
    case 'DEBE_CAMBIAR_CLAVE':
      return { cuenta: { is: { activa: true, debeCambiarClave: true } } };
    case 'ACTIVA':
      return { cuenta: { is: { activa: true, debeCambiarClave: false } } };
  }
}

const fecha = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

async function periodoConsultado(
  periodo: string | undefined,
  prisma: Pick<PrismaClient, 'periodo'>,
): Promise<string | null> {
  return periodo ?? (await obtenerPeriodoVigente(prisma));
}

/** Sin periodo vigente no se cuenta nada (ninguna sección tiene periodo vacío). */
const enPeriodo = (periodo: string | null) => ({ periodo: periodo ?? '' });

// ==========================================
// SECCIONES DE UNA PERSONA
// ==========================================

const INCLUIR_SECCION_PERSONA = {
  curso: { select: { codigo: true, nombre: true } },
  horarios: { orderBy: [{ diaSemana: 'asc' }, { horaInicio: 'asc' }] },
} satisfies Prisma.SeccionInclude;

type SeccionDePersona = Prisma.SeccionGetPayload<{ include: typeof INCLUIR_SECCION_PERSONA }>;

function aSeccionDePersona(s: SeccionDePersona): SeccionDePersonaDTO {
  return {
    seccionId: s.id,
    codigoCurso: s.curso.codigo,
    nombreCurso: s.curso.nombre,
    codigoSeccion: s.codigoSeccion,
    periodo: s.periodo,
    tipoEspacioRequerido: s.tipoEspacioRequerido,
    activa: s.activa,
    horarios: s.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
  };
}

const porCursoYSeccion = (a: SeccionDePersonaDTO, b: SeccionDePersonaDTO) =>
  a.codigoCurso.localeCompare(b.codigoCurso) || a.codigoSeccion.localeCompare(b.codigoSeccion);

// ==========================================
// DOCENTES
// ==========================================

function dondeDocente(q: string | undefined): Prisma.DocenteWhereInput {
  if (!q) return {};
  return {
    OR: [
      { codigoDocente: { contains: q, mode: 'insensitive' } },
      { nombre: { contains: q, mode: 'insensitive' } },
      { correoInstitucional: { contains: q, mode: 'insensitive' } },
      { departamento: { contains: q, mode: 'insensitive' } },
    ],
  };
}

/** E-01 — GET /api/v1/admin/directorio/docentes */
export async function listarDirectorioDocentes(
  filtros: FiltrosDirectorio,
  prisma: Pick<PrismaClient, 'docente' | 'periodo'>,
): Promise<ListadoDirectorioDTO<DocenteDirectorioDTO>> {
  const periodo = await periodoConsultado(filtros.periodo, prisma);
  const base = dondeDocente(filtros.q);
  const where: Prisma.DocenteWhereInput = filtros.estadoCuenta
    ? { AND: [base, dondeDeEstadoCuenta(filtros.estadoCuenta)] }
    : base;

  const cifras = await Promise.all(
    ESTADOS_CUENTA.map((e) =>
      prisma.docente.count({ where: { AND: [base, dondeDeEstadoCuenta(e)] } }),
    ),
  );
  const [total, filas] = await Promise.all([
    prisma.docente.count({ where }),
    prisma.docente.findMany({
      where,
      include: {
        cuenta: { select: SELECT_CUENTA },
        secciones: {
          where: { ...enPeriodo(periodo), activa: true },
          select: { cursoId: true, codigoSeccion: true },
        },
      },
      orderBy: [{ nombre: 'asc' }, { codigoDocente: 'asc' }],
      skip: (filtros.pagina - 1) * filtros.limite,
      take: filtros.limite,
    }),
  ]);

  return {
    items: filas.map((d) => ({
      id: d.id,
      codigo: d.codigoDocente,
      nombre: d.nombre,
      correo: d.correoInstitucional,
      departamento: d.departamento,
      seccionesQueDicta: contarSecciones(d.secciones),
      condicionAccesible: d.condicionAccesible,
      estadoCuenta: estadoDeCuenta(d.cuenta),
    })),
    total,
    conteos: Object.fromEntries(ESTADOS_CUENTA.map((e, i) => [e, cifras[i]])) as Record<
      EstadoCuenta,
      number
    >,
    periodo,
    pagina: filtros.pagina,
    limite: filtros.limite,
  };
}

/** E-01 — GET /api/v1/admin/directorio/docentes/:id */
export async function obtenerDocenteDetalle(
  id: string,
  periodoPedido: string | undefined,
  prisma: Pick<PrismaClient, 'docente' | 'periodo'>,
): Promise<DocenteDetalleDTO> {
  const periodo = await periodoConsultado(periodoPedido, prisma);
  const docente = await prisma.docente.findUnique({
    where: { id },
    include: {
      cuenta: { select: SELECT_CUENTA },
      secciones: { where: enPeriodo(periodo), include: INCLUIR_SECCION_PERSONA },
    },
  });
  if (!docente) throw new HttpError(404, 'El docente no existe');

  const secciones = docente.secciones.map(aSeccionDePersona).sort(porCursoYSeccion);
  return {
    id: docente.id,
    rol: RolCuenta.DOCENTE,
    codigo: docente.codigoDocente,
    nombre: docente.nombre,
    correo: docente.correoInstitucional,
    departamento: docente.departamento,
    seccionesQueDicta: contarSecciones(
      secciones
        .filter((s) => s.activa)
        .map((s) => ({ cursoId: s.codigoCurso, codigoSeccion: s.codigoSeccion })),
    ),
    estadoCuenta: estadoDeCuenta(docente.cuenta),
    cuenta: aCuentaDTO(docente.cuenta),
    secciones,
    accesibilidad: {
      condicionAccesible: docente.condicionAccesible,
      condicionAccesibleHasta: fecha(docente.condicionAccesibleHasta),
    },
  };
}

/** E-01 — PATCH /api/v1/admin/docentes/:id: corrige nombre, correo o departamento. */
export async function editarDocente(
  id: string,
  entrada: EditarDocenteInput,
  prisma: Pick<PrismaClient, 'docente' | 'periodo'>,
): Promise<DocenteDetalleDTO> {
  const existe = await prisma.docente.findUnique({ where: { id }, select: { id: true } });
  if (!existe) throw new HttpError(404, 'El docente no existe');
  await prisma.docente.update({ where: { id }, data: entrada });
  return obtenerDocenteDetalle(id, undefined, prisma);
}

// ==========================================
// ALUMNOS
// ==========================================

function dondeAlumno(q: string | undefined): Prisma.AlumnoWhereInput {
  if (!q) return {};
  return {
    OR: [
      { codigo: { contains: q, mode: 'insensitive' } },
      { nombre: { contains: q, mode: 'insensitive' } },
      { correo: { contains: q, mode: 'insensitive' } },
    ],
  };
}

/** E-01 — GET /api/v1/admin/directorio/alumnos */
export async function listarDirectorioAlumnos(
  filtros: FiltrosDirectorio,
  prisma: Pick<PrismaClient, 'alumno' | 'periodo'>,
): Promise<ListadoDirectorioDTO<AlumnoDirectorioDTO>> {
  const periodo = await periodoConsultado(filtros.periodo, prisma);
  const base = dondeAlumno(filtros.q);
  const where: Prisma.AlumnoWhereInput = filtros.estadoCuenta
    ? { AND: [base, dondeDeEstadoCuenta(filtros.estadoCuenta)] }
    : base;

  const cifras = await Promise.all(
    ESTADOS_CUENTA.map((e) =>
      prisma.alumno.count({ where: { AND: [base, dondeDeEstadoCuenta(e)] } }),
    ),
  );
  const [total, filas] = await Promise.all([
    prisma.alumno.count({ where }),
    prisma.alumno.findMany({
      where,
      include: {
        cuenta: { select: SELECT_CUENTA },
        matriculas: {
          where: { seccion: { ...enPeriodo(periodo), activa: true } },
          select: { seccion: { select: { cursoId: true, codigoSeccion: true } } },
        },
      },
      orderBy: [{ nombre: 'asc' }, { codigo: 'asc' }],
      skip: (filtros.pagina - 1) * filtros.limite,
      take: filtros.limite,
    }),
  ]);

  return {
    items: filas.map((a) => ({
      id: a.id,
      codigo: a.codigo,
      nombre: a.nombre,
      correo: a.correo,
      seccionesMatriculadas: contarSecciones(a.matriculas.map((m) => m.seccion)),
      movilidadReducida: a.condicionAccesible,
      estadoCuenta: estadoDeCuenta(a.cuenta),
    })),
    total,
    conteos: Object.fromEntries(ESTADOS_CUENTA.map((e, i) => [e, cifras[i]])) as Record<
      EstadoCuenta,
      number
    >,
    periodo,
    pagina: filtros.pagina,
    limite: filtros.limite,
  };
}

/** E-01 — GET /api/v1/admin/directorio/alumnos/:id */
export async function obtenerAlumnoDetalle(
  id: string,
  periodoPedido: string | undefined,
  prisma: Pick<PrismaClient, 'alumno' | 'periodo'>,
): Promise<AlumnoDetalleDTO> {
  const periodo = await periodoConsultado(periodoPedido, prisma);
  const alumno = await prisma.alumno.findUnique({
    where: { id },
    include: {
      cuenta: { select: SELECT_CUENTA },
      matriculas: {
        where: { seccion: enPeriodo(periodo) },
        include: {
          seccion: {
            include: { ...INCLUIR_SECCION_PERSONA, docente: { select: { nombre: true } } },
          },
        },
      },
    },
  });
  if (!alumno) throw new HttpError(404, 'El alumno no existe');

  const matriculas = alumno.matriculas
    .map((m) => ({ ...aSeccionDePersona(m.seccion), docente: m.seccion.docente?.nombre ?? null }))
    .sort(porCursoYSeccion);
  return {
    id: alumno.id,
    rol: RolCuenta.ALUMNO,
    codigo: alumno.codigo,
    nombre: alumno.nombre,
    correo: alumno.correo,
    seccionesMatriculadas: contarSecciones(
      matriculas
        .filter((m) => m.activa)
        .map((m) => ({ cursoId: m.codigoCurso, codigoSeccion: m.codigoSeccion })),
    ),
    estadoCuenta: estadoDeCuenta(alumno.cuenta),
    cuenta: aCuentaDTO(alumno.cuenta),
    matriculas,
    accesibilidad: {
      condicionAccesible: alumno.condicionAccesible,
      condicionAccesibleHasta: fecha(alumno.condicionAccesibleHasta),
    },
  };
}

/** E-01 — PATCH /api/v1/admin/alumnos/:id: corrige nombre o correo. */
export async function editarAlumno(
  id: string,
  entrada: EditarAlumnoInput,
  prisma: Pick<PrismaClient, 'alumno' | 'periodo'>,
): Promise<AlumnoDetalleDTO> {
  const existe = await prisma.alumno.findUnique({ where: { id }, select: { id: true } });
  if (!existe) throw new HttpError(404, 'El alumno no existe');

  // IM-07: el correo identifica al alumno; no puede repetirse.
  if (entrada.correo) {
    const otro = await prisma.alumno.findFirst({
      where: { correo: entrada.correo, id: { not: id } },
      select: { codigo: true, nombre: true },
    });
    if (otro) {
      throw new HttpError(
        409,
        `El correo ${entrada.correo} ya lo usa el alumno ${otro.codigo} (${otro.nombre})`,
      );
    }
  }
  await prisma.alumno.update({ where: { id }, data: entrada });
  return obtenerAlumnoDetalle(id, undefined, prisma);
}

// ==========================================
// ACCESO (E-04)
// ==========================================

export type TipoPersona = 'docente' | 'alumno';

interface Persona {
  id: string;
  codigo: string;
  nombre: string;
  cuenta: (CuentaLeida & { id: string; rol: RolCuenta }) | null;
}

async function buscarPersona(
  tipo: TipoPersona,
  id: string,
  prisma: Pick<PrismaClient, 'docente' | 'alumno'>,
): Promise<Persona> {
  const cuenta = { select: { ...SELECT_CUENTA, id: true, rol: true } };
  if (tipo === 'docente') {
    const d = await prisma.docente.findUnique({ where: { id }, include: { cuenta } });
    if (!d) throw new HttpError(404, 'El docente no existe');
    return { id: d.id, codigo: d.codigoDocente, nombre: d.nombre, cuenta: d.cuenta };
  }
  const a = await prisma.alumno.findUnique({ where: { id }, include: { cuenta } });
  if (!a) throw new HttpError(404, 'El alumno no existe');
  return { id: a.id, codigo: a.codigo, nombre: a.nombre, cuenta: a.cuenta };
}

function cuentaDePersona(persona: Persona): NonNullable<Persona['cuenta']> {
  if (!persona.cuenta) {
    throw new HttpError(422, `${persona.nombre} no tiene una cuenta de acceso`);
  }
  // Las cuentas de Coordinación y Jefatura son de sistema: no se gestionan desde aquí.
  if (persona.cuenta.rol !== RolCuenta.ALUMNO && persona.cuenta.rol !== RolCuenta.DOCENTE) {
    throw new HttpError(403, 'Las cuentas de Coordinación y Jefatura no se gestionan por aquí');
  }
  return persona.cuenta;
}

/**
 * E-04 — POST /api/v1/admin/{docentes|alumnos}/:id/desactivar
 *
 * Quita el acceso sin borrar datos: la persona conserva sus secciones, matrículas y solicitudes,
 * pero ya no inicia sesión. Guarda cuándo, por qué y quién lo hizo.
 *
 * Limitación: un token emitido antes de la baja sigue sirviendo hasta que expire (no hay lista
 * de revocación), salvo para cambiar la clave, que comprueba la cuenta.
 */
export async function desactivarAcceso(
  tipo: TipoPersona,
  id: string,
  entrada: DesactivarAccesoInput,
  auth: TokenPayload,
  prisma: Pick<PrismaClient, 'docente' | 'alumno' | 'cuenta'>,
): Promise<CambioAccesoDTO> {
  const persona = await buscarPersona(tipo, id, prisma);
  const cuenta = cuentaDePersona(persona);
  if (!cuenta.activa) {
    throw new HttpError(409, `El acceso de ${persona.nombre} ya está desactivado`);
  }
  const actualizada = await prisma.cuenta.update({
    where: { id: cuenta.id },
    data: { activa: false, fechaBaja: new Date(), motivoBaja: entrada.motivo, bajaPorId: auth.sub },
    select: SELECT_CUENTA,
  });
  return {
    id: persona.id,
    codigo: persona.codigo,
    nombre: persona.nombre,
    rol: cuenta.rol,
    cuenta: aCuentaDTO(actualizada),
  };
}

/** E-04 — POST /api/v1/admin/{docentes|alumnos}/:id/reactivar */
export async function reactivarAcceso(
  tipo: TipoPersona,
  id: string,
  prisma: Pick<PrismaClient, 'docente' | 'alumno' | 'cuenta'>,
): Promise<CambioAccesoDTO> {
  const persona = await buscarPersona(tipo, id, prisma);
  const cuenta = cuentaDePersona(persona);
  if (cuenta.activa) {
    throw new HttpError(409, `El acceso de ${persona.nombre} ya está activo`);
  }
  const actualizada = await prisma.cuenta.update({
    where: { id: cuenta.id },
    data: { activa: true, fechaBaja: null, motivoBaja: null, bajaPorId: null },
    select: SELECT_CUENTA,
  });
  return {
    id: persona.id,
    codigo: persona.codigo,
    nombre: persona.nombre,
    rol: cuenta.rol,
    cuenta: aCuentaDTO(actualizada),
  };
}
