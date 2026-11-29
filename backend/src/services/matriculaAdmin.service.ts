import { EstadoAsignacion, PrismaClient, TipoEventoAuditoria } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { esCodigoAlumno } from '../lib/formatosInstitucionales';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { TokenPayload } from '../types/auth';
import {
  AlumnoMatriculadoDTO,
  ResultadoMatriculaDTO,
  ResultadoMatriculaLoteDTO,
} from '../types/directorio';
import { registrarAccionDePersona } from './auditoriaAcciones.service';
import { estadoDeCuenta } from './directorio.service';
import { asegurarPeriodoEscribible } from './periodo.service';

/**
 * DA-03 — matricular y retirar a un alumno desde la sección, sin CSV.
 *
 * La importación de matrículas reemplaza todas las de cada sección incluida en el archivo (DA-01);
 * estas operaciones tocan una sola matrícula (o la lista pegada) y no cambian ninguna otra.
 */

const MAX_CODIGOS_LOTE = 500;

export const MatricularSchema = z
  .object({
    codigo: z
      .string({ error: 'Indica el código del alumno' })
      .trim()
      .min(1, 'Indica el código del alumno')
      .refine(esCodigoAlumno, 'El código del alumno debe tener 8 dígitos (ej. 20200001)'),
  })
  .strict();

/**
 * §8.6 C — «Pegar lista»: los códigos copiados de cualquier lado. Sin `confirmar` solo devuelve
 * la vista previa; con `confirmar: true` matricula a los que existen y aún no estaban.
 */
export const MatricularLoteSchema = z
  .object({
    codigos: z
      .array(z.string().max(40), { error: 'Pega al menos un código' })
      .min(1, 'Pega al menos un código')
      .max(MAX_CODIGOS_LOTE, `Pega como máximo ${MAX_CODIGOS_LOTE} códigos a la vez`),
    confirmar: z.boolean().default(false),
  })
  .strict();

export type MatricularInput = z.infer<typeof MatricularSchema>;
export type MatricularLoteInput = z.infer<typeof MatricularLoteSchema>;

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

/** Separa lo pegado en códigos: acepta saltos de línea, comas, punto y coma y espacios. */
function trocearCodigos(codigos: string[]): string[] {
  const vistos = new Set<string>();
  for (const bloque of codigos) {
    for (const trozo of bloque.split(/[\s,;]+/)) {
      const codigo = trozo.trim();
      if (codigo) vistos.add(codigo);
    }
  }
  return [...vistos];
}

/** §8.6 C / DA-03 — POST /api/v1/admin/secciones/:id/matriculas/lote */
export async function matricularLote(
  seccionId: string,
  entrada: MatricularLoteInput,
  auth: TokenPayload,
  prisma: Db,
): Promise<ResultadoMatriculaLoteDTO> {
  const seccion = await seccionEditable(seccionId, prisma);
  if (!seccion.activa) {
    throw new HttpError(409, 'La sección está desactivada: no se puede matricular en ella');
  }

  const codigos = trocearCodigos(entrada.codigos);
  if (codigos.length > MAX_CODIGOS_LOTE) {
    throw new HttpError(400, `Pega como máximo ${MAX_CODIGOS_LOTE} códigos a la vez`);
  }
  const invalidos = codigos.filter((c) => !esCodigoAlumno(c));
  const validos = codigos.filter(esCodigoAlumno);

  const alumnos = await prisma.alumno.findMany({
    where: { codigo: { in: validos } },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      condicionAccesible: true,
      matriculas: { where: { seccionId: seccion.id }, select: { id: true } },
    },
  });
  const porCodigo = new Map(alumnos.map((a) => [a.codigo, a]));
  const noExisten = validos.filter((c) => !porCodigo.has(c));
  const encontrados = validos.flatMap((c) => {
    const a = porCodigo.get(c);
    return a ? [a] : [];
  });
  const nuevos = encontrados.filter((a) => a.matriculas.length === 0);
  const yaEstaban = encontrados.filter((a) => a.matriculas.length > 0);

  const total = seccion._count.matriculas + nuevos.length;
  if (entrada.confirmar && nuevos.length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.matricula.createMany({
        data: nuevos.map((a) => ({
          alumnoId: a.id,
          seccionId: seccion.id,
          movilidadReducida: a.condicionAccesible,
        })),
        skipDuplicates: true,
      });
      await registrarAccionDePersona(tx, {
        tipoEvento: TipoEventoAuditoria.EDICION_SECCION,
        cuentaId: auth.sub,
        seccionId: seccion.id,
        descripcion: `${nuevos.length} alumno(s) matriculado(s) en ${nombreSeccion(seccion)} con una lista`,
        cambios: [
          { campo: 'alumnosMatriculados', anterior: seccion._count.matriculas, nuevo: total },
        ],
      });
    });
  }

  const resumen = (a: { codigo: string; nombre: string }) => ({
    codigo: a.codigo,
    nombre: a.nombre,
  });
  return {
    seccionId: seccion.id,
    aplicado: entrada.confirmar,
    seMatriculan: nuevos.map(resumen),
    yaEstaban: yaEstaban.map(resumen),
    noExisten,
    invalidos,
    alumnosMatriculados: entrada.confirmar ? total : seccion._count.matriculas,
    advertencias: avisosDeAula(
      seccion,
      total,
      nuevos.filter((a) => a.condicionAccesible),
    ),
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
