import { EstadoAsignacion, PrismaClient, TipoEventoAuditoria } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { esCodigoAlumno } from '../lib/formatosInstitucionales';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { TokenPayload } from '../types/auth';
import {
  AlumnoMatriculadoDTO,
  ResultadoMatriculaDTO,
} from '../types/directorio';
import { registrarAccionDePersona } from './auditoriaAcciones.service';
import { estadoDeCuenta } from './directorio.service';
import { asegurarPeriodoEscribible } from './periodo.service';

/**
 * DA-03 — matricular y retirar a un alumno desde la sección, sin CSV.
 *
 * La importación de matrículas reemplaza todas las de cada sección incluida en el archivo (DA-01);
 * estas operaciones tocan una sola matrícula y no cambian ninguna otra.
 */

export const MatricularSchema = z
  .object({
    codigo: z
      .string({ error: 'Indica el código del alumno' })
      .trim()
      .min(1, 'Indica el código del alumno')
      .refine(esCodigoAlumno, 'El código del alumno debe tener 8 dígitos (ej. 20200001)'),
  })
  .strict();

export type MatricularInput = z.infer<typeof MatricularSchema>;

type Db = PrismaClient;

const INCLUIR_SECCION = {
  curso: { select: { codigo: true } },
  _count: { select: { matriculas: true } },
  asignaciones: {
    where: { estado: EstadoAsignacion.VIGENTE },
    orderBy: { fechaAsignacion: 'desc' as const },
    take: 1,
    include: { espacios: { include: { espacio: true } } },
  },
};

async function seccionEditable(seccionId: string, prisma: Db) {
  const seccion = await prisma.seccion.findUnique({
    where: { id: seccionId },
    include: INCLUIR_SECCION,
  });
  if (!seccion) throw new HttpError(404, `La sección con ID '${seccionId}' no existe`);
  await asegurarPeriodoEscribible(prisma, seccion.periodo);
  return seccion;
}

type SeccionLeida = Awaited<ReturnType<typeof seccionEditable>>;

const nombreSeccion = (s: SeccionLeida) => `${s.curso.codigo}-${s.codigoSeccion}`;

/**
 * Avisos tras matricular: el aula asignada ya no alcanza, o un alumno con movilidad reducida
 * quedó en una sección fuera del piso 1. No se reasigna solo: Coordinación decide.
 */
function avisosDeAula(
  seccion: SeccionLeida,
  alumnos: number,
  conMovilidad: { nombre: string }[],
): string[] {
  const asignacion = seccion.asignaciones[0];
  if (!asignacion || asignacion.espacios.length === 0) return [];
  const avisos: string[] = [];
  const capacidad = asignacion.espacios.reduce(
    (suma, ae) => suma + calcularCapacidadReal(ae.espacio),
    0,
  );
  if (alumnos > capacidad) {
    avisos.push(
      `La sección tiene ${alumnos} alumnos y su aula admite ${capacidad}: conviene reasignarla`,
    );
  }
  const fueraDelPiso1 = asignacion.espacios.some((ae) => ae.espacio.piso !== 1);
  if (fueraDelPiso1) {
    for (const a of conMovilidad) {
      avisos.push(
        `${a.nombre} necesita clases en el piso 1 y la sección no está en el piso 1: conviene reasignarla`,
      );
    }
  }
  return avisos;
}

/** DA-03 — POST /api/v1/admin/secciones/:id/matriculas */
export async function matricularAlumno(
  seccionId: string,
  entrada: MatricularInput,
  auth: TokenPayload,
  prisma: Db,
): Promise<ResultadoMatriculaDTO> {
  const seccion = await seccionEditable(seccionId, prisma);
  if (!seccion.activa) {
    throw new HttpError(409, 'La sección está desactivada: no se puede matricular en ella');
  }

  const alumno = await prisma.alumno.findUnique({
    where: { codigo: entrada.codigo },
    include: { cuenta: { select: { activa: true, debeCambiarClave: true } } },
  });
  if (!alumno) {
    throw new HttpError(
      404,
      `No hay un alumno con el código ${entrada.codigo}: créalo primero con «Nuevo alumno»`,
    );
  }
  const ya = await prisma.matricula.findUnique({
    where: { alumnoId_seccionId: { alumnoId: alumno.id, seccionId: seccion.id } },
  });
  if (ya) {
    throw new HttpError(409, `${alumno.nombre} ya está matriculado en esta sección`);
  }

  const total = seccion._count.matriculas + 1;
  await prisma.$transaction(async (tx) => {
    await tx.matricula.create({
      data: {
        alumnoId: alumno.id,
        seccionId: seccion.id,
        // Issue 3.59: la matrícula lleva la movilidad reducida aprobada del alumno.
        movilidadReducida: alumno.condicionAccesible,
      },
    });
    await registrarAccionDePersona(tx, {
      tipoEvento: TipoEventoAuditoria.EDICION_SECCION,
      cuentaId: auth.sub,
      seccionId: seccion.id,
      descripcion: `Alumno ${alumno.codigo} matriculado en ${nombreSeccion(seccion)}`,
      cambios: [{ campo: 'alumnosMatriculados', anterior: total - 1, nuevo: total }],
    });
  });

  return {
    seccionId: seccion.id,
    alumno: aAlumnoMatriculado(alumno),
    alumnosMatriculados: total,
    advertencias: avisosDeAula(seccion, total, alumno.condicionAccesible ? [alumno] : []),
  };
}

function aAlumnoMatriculado(alumno: {
  id: string;
  codigo: string;
  nombre: string;
  correo: string;
  condicionAccesible: boolean;
  cuenta: { activa: boolean; debeCambiarClave: boolean } | null;
}): AlumnoMatriculadoDTO {
  return {
    alumnoId: alumno.id,
    codigo: alumno.codigo,
    nombre: alumno.nombre,
    correo: alumno.correo,
    movilidadReducida: alumno.condicionAccesible,
    estadoCuenta: estadoDeCuenta(alumno.cuenta),
  };
}

/**
 * DA-03 — DELETE /api/v1/admin/secciones/:id/matriculas/:alumnoId
 *
 * Devuelve al alumno retirado, para que la pantalla ofrezca «Deshacer» (volver a matricularlo
 * con el mismo código).
 */
export async function retirarAlumno(
  seccionId: string,
  alumnoId: string,
  auth: TokenPayload,
  prisma: Db,
): Promise<ResultadoMatriculaDTO> {
  const seccion = await seccionEditable(seccionId, prisma);
  const matricula = await prisma.matricula.findUnique({
    where: { alumnoId_seccionId: { alumnoId, seccionId: seccion.id } },
    include: {
      alumno: { include: { cuenta: { select: { activa: true, debeCambiarClave: true } } } },
    },
  });
  if (!matricula) {
    throw new HttpError(404, 'El alumno no está matriculado en esta sección');
  }

  const total = seccion._count.matriculas - 1;
  await prisma.$transaction(async (tx) => {
    await tx.matricula.delete({ where: { id: matricula.id } });
    await registrarAccionDePersona(tx, {
      tipoEvento: TipoEventoAuditoria.EDICION_SECCION,
      cuentaId: auth.sub,
      seccionId: seccion.id,
      descripcion: `Alumno ${matricula.alumno.codigo} retirado de ${nombreSeccion(seccion)}`,
      cambios: [{ campo: 'alumnosMatriculados', anterior: total + 1, nuevo: total }],
    });
  });

  return {
    seccionId: seccion.id,
    alumno: aAlumnoMatriculado(matricula.alumno),
    alumnosMatriculados: total,
    advertencias: [],
  };
}

/** DA-03 — GET /api/v1/admin/secciones/:id/matriculas: los alumnos de la sección, por nombre. */
export async function listarMatriculados(
  seccionId: string,
  prisma: Pick<PrismaClient, 'seccion' | 'matricula'>,
): Promise<AlumnoMatriculadoDTO[]> {
  const seccion = await prisma.seccion.findUnique({
    where: { id: seccionId },
    select: { id: true },
  });
  if (!seccion) throw new HttpError(404, `La sección con ID '${seccionId}' no existe`);
  const matriculas = await prisma.matricula.findMany({
    where: { seccionId },
    include: {
      alumno: { include: { cuenta: { select: { activa: true, debeCambiarClave: true } } } },
    },
    orderBy: { alumno: { nombre: 'asc' } },
  });
  return matriculas.map((m) => aAlumnoMatriculado(m.alumno));
}
