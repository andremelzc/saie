import { generarCodigoVinculacion } from '../telegram/vinculacion.service';
import { DiaSemana, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import {
  agruparPorDia,
  construirSesiones,
  estadoDeSeccion,
  INCLUIR_SECCION_CON_ASIGNACION,
  mapearEspacios,
  proximaSesion,
} from '../lib/horario';
import {
  CursoMatriculadoDTO,
  EstadoTelegramDTO,
  HorarioSemanalDTO,
  PerfilAlumnoDTO,
} from '../types/portal';
import { obtenerPeriodoVigente } from './periodo.service';
import {
  aplicarClasesEnFecha,
  cargarClasesEnFecha,
  franjaDeClase,
  proximaSesionConFechas,
} from './aulaEnFecha.service';
import { isoEnLima, sumarDias, yaTermino } from '../lib/fechaClase';
import { construirGrafoContiguedad } from './contiguedad.service';
import { calcularRutaReferencia } from './rutaReferencia.service';
import {
  desvincularPorAlumno,
  EstadoVinculacionAlumno,
  obtenerVinculacionDeAlumno,
} from '../telegram/vinculacion.service';

/**
 * Resuelve el alumno dueño de la cuenta del token. Todas las consultas del portal parten de
 * aquí: el id sale del JWT, nunca de un parámetro de la petición, así que un alumno solo puede
 * llegar a sus propios datos.
 */
async function obtenerAlumnoDeCuenta(cuentaId: string, prisma: Pick<PrismaClient, 'alumno'>) {
  const alumno = await prisma.alumno.findUnique({ where: { cuentaId } });
  if (!alumno) {
    throw new HttpError(404, 'No hay un alumno asociado a esta cuenta');
  }
  return alumno;
}

async function cargarSeccionesMatriculadas(
  alumnoId: string,
  periodo: string,
  prisma: Pick<PrismaClient, 'matricula'>,
) {
  const matriculas = await prisma.matricula.findMany({
    where: { alumnoId, seccion: { periodo, activa: true } },
    include: { seccion: { include: INCLUIR_SECCION_CON_ASIGNACION } },
  });
  return matriculas.map((m) => m.seccion);
}

/**
 * Issue 3.10: horario semanal completo del alumno autenticado, agrupado por día.
 * Con `dia` devuelve solo ese día (vista por día); sin él, la semana completa.
 */
export async function obtenerHorarioAlumno(
  cuentaId: string,
  dia: DiaSemana | undefined,
  prisma: PrismaClient,
): Promise<HorarioSemanalDTO> {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);
  const periodo = await obtenerPeriodoVigente(prisma);

  const secciones = periodo ? await cargarSeccionesMatriculadas(alumno.id, periodo, prisma) : [];
  // DO-12: las clases de un solo día van sobre el horario semanal.
  const sesiones = await aplicarClasesEnFecha(
    construirSesiones(secciones),
    secciones.map((s) => s.id),
    prisma,
  );

  return {
    periodo,
    vista: dia ? 'dia' : 'semana',
    dias: agruparPorDia(sesiones, dia),
  };
}

/**
 * Issue 3.11: cursos matriculados del alumno en el periodo vigente, con docente, horario y el
 * espacio de la siguiente sesión a partir de `ahora`.
 */
export async function listarCursosAlumno(
  cuentaId: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<{ periodo: string | null; cursos: CursoMatriculadoDTO[] }> {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);
  const periodo = await obtenerPeriodoVigente(prisma);

  if (!periodo) {
    return { periodo, cursos: [] };
  }

  const secciones = await cargarSeccionesMatriculadas(alumno.id, periodo, prisma);
  const hoy = isoEnLima(ahora);
  const clases = await cargarClasesEnFecha(prisma, {
    desde: hoy,
    hasta: sumarDias(hoy, 7),
    seccionIds: secciones.map((s) => s.id),
  });

  const cursos = secciones
    .map((seccion): CursoMatriculadoDTO => {
      const horarios = seccion.horarios.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      }));
      const espacios = mapearEspacios(seccion);
      const semanal = proximaSesion(horarios, ahora);
      const proxima = proximaSesionConFechas(
        semanal && { ...semanal, espacios },
        clases.filter((c) => c.seccionId === seccion.id),
        ahora,
      );

      return {
        asignacionId: seccion.asignaciones[0]?.id ?? null,
        codigoCurso: seccion.curso.codigo,
        nombreCurso: seccion.curso.nombre,
        codigoSeccion: seccion.codigoSeccion,
        periodo: seccion.periodo,
        docenteNombre: seccion.docente ? seccion.docente.nombre : null,
        horarios,
        estadoAsignacion: estadoDeSeccion(seccion),
        espacios,
        proximaSesion: proxima,
      };
    })
    .sort((a, b) => a.codigoCurso.localeCompare(b.codigoCurso));

  return { periodo, cursos };
}

// ---------------------------------------------------------------------------
// Issue 3.12 — Datos personales. ES-06: SAIE ya no pide ni guarda datos de salud.
// ---------------------------------------------------------------------------

const textoOpcional = (max: number) => z.string().trim().max(max).nullable().optional();

export const ActualizarPerfilSchema = z
  .object({
    datosPersonales: z
      .object({
        // El DNI es obligatorio (con él se consulta sin iniciar sesión): se cambia, no se borra.
        dni: z
          .string({ error: 'El DNI es obligatorio' })
          .trim()
          .regex(/^\d{8}$/, 'El DNI debe tener 8 dígitos')
          .optional(),
        fechaNacimiento: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de nacimiento debe tener formato AAAA-MM-DD')
          .refine((v) => {
            const fecha = new Date(`${v}T00:00:00.000Z`);
            return (
              !Number.isNaN(fecha.getTime()) &&
              fecha.toISOString().startsWith(v) &&
              fecha.getUTCFullYear() >= 1900 &&
              fecha.getTime() <= Date.now()
            );
          }, 'La fecha de nacimiento no es válida')
          .nullable()
          .optional(),
        telefono: z
          .string()
          .trim()
          .regex(/^\+?\d{7,15}$/, 'El teléfono debe tener entre 7 y 15 dígitos')
          .nullable()
          .optional(),
        direccion: textoOpcional(200),
      })
      .strict()
      .optional(),
  })
  .strict();

export type ActualizarPerfilInput = z.infer<typeof ActualizarPerfilSchema>;

function armarPerfil(alumno: {
  codigo: string;
  nombre: string;
  correo: string;
  dni: string | null;
  fechaNacimiento: Date | null;
  telefono: string | null;
  direccion: string | null;
}): PerfilAlumnoDTO {
  return {
    alumno: {
      codigo: alumno.codigo,
      nombre: alumno.nombre,
      correo: alumno.correo,
      dni: alumno.dni,
      fechaNacimiento: alumno.fechaNacimiento
        ? alumno.fechaNacimiento.toISOString().slice(0, 10)
        : null,
      telefono: alumno.telefono,
      direccion: alumno.direccion,
    },
  };
}

/** Lectura del perfil del propio alumno (el id sale del token, no de la URL). */
export async function obtenerPerfilAlumno(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<PerfilAlumnoDTO> {
  return armarPerfil(await obtenerAlumnoDeCuenta(cuentaId, prisma));
}

/**
 * Edición del perfil del propio alumno. Solo se pueden modificar los campos del esquema
 * (DNI, fecha de nacimiento, teléfono y dirección); `strict()` rechaza el resto. Un `null` borra
 * el dato; un campo ausente no se toca. El pedido de piso 1 va aparte (ES-07).
 */
export async function actualizarPerfilAlumno(
  cuentaId: string,
  entrada: ActualizarPerfilInput,
  prisma: PrismaClient,
): Promise<PerfilAlumnoDTO> {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);
  const { datosPersonales } = entrada;
  if (!datosPersonales) return armarPerfil(alumno);

  const actualizado = await prisma.alumno.update({
    where: { id: alumno.id },
    data: {
      ...(datosPersonales.dni !== undefined && { dni: datosPersonales.dni }),
      ...(datosPersonales.telefono !== undefined && { telefono: datosPersonales.telefono }),
      ...(datosPersonales.direccion !== undefined && { direccion: datosPersonales.direccion }),
      ...(datosPersonales.fechaNacimiento !== undefined && {
        fechaNacimiento: datosPersonales.fechaNacimiento
          ? new Date(`${datosPersonales.fechaNacimiento}T00:00:00.000Z`)
          : null,
      }),
    },
  });
  return armarPerfil(actualizado);
}

/**
 * Issue 3.14 / 3.15: Obtiene la ruta de referencia hacia el espacio asignado de una asignación.
 * Verifica que la asignación pertenezca a una sección donde el alumno autenticado esté matriculado,
 * o que sea una asignación activa del periodo si se consulta directamente.
 */
export async function obtenerRutaAlumnoPorAsignacionId(
  cuentaId: string,
  asignacionId: string,
  prisma: PrismaClient,
) {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);

  // Buscar la asignación con sus espacios y sección
  const asignacion = await prisma.asignacion.findUnique({
    where: { id: asignacionId },
    include: {
      seccion: {
        include: {
          matriculas: {
            where: { alumnoId: alumno.id },
          },
        },
      },
      espacios: {
        include: {
          espacio: true,
        },
      },
    },
  });

  if (!asignacion) {
    throw new HttpError(404, 'La asignación solicitada no existe');
  }

  // Verificar que el alumno esté matriculado en la sección asignada
  const matricula = asignacion.seccion.matriculas[0];
  if (!matricula) {
    throw new HttpError(
      403,
      'No tienes permiso para ver la ruta de una sección en la que no estás matriculado',
    );
  }

  const movilidadReducida = matricula.movilidadReducida;

  // Construir grafo de contigüidad si existen relaciones de contigüidad
  const [espaciosDb, contiguosDb] = await Promise.all([
    prisma.espacio.findMany({ select: { id: true, tipo: true, identificador: true } }),
    prisma.espacioContiguo.findMany({ select: { espacioIdA: true, espacioIdB: true } }),
  ]);

  const grafo = construirGrafoContiguedad(
    espaciosDb || [],
    (contiguosDb || []).map((c) => ({ idA: c.espacioIdA, idB: c.espacioIdB })),
  );

  // DO-12: si hoy la próxima clase de la sección es en otra aula, la ruta va a esa.
  const ahora = new Date();
  const hoy = isoEnLima(ahora);
  const deHoy = (
    await cargarClasesEnFecha(prisma, {
      desde: hoy,
      hasta: hoy,
      seccionIds: [asignacion.seccionId],
    })
  ).find((c) => c.espacios.length > 0 && !yaTermino(hoy, franjaDeClase(c).horaFin, ahora));

  const espaciosParaRuta = (deHoy ?? asignacion).espacios.map((ae) => ({
    id: ae.espacio.id,
    identificador: ae.espacio.identificador,
    pabellon: ae.espacio.pabellon,
    piso: ae.espacio.piso,
    tipo: ae.espacio.tipo,
    distanciaAscensor: ae.espacio.distanciaAscensor,
  }));

  return calcularRutaReferencia({
    asignacionId: asignacion.id,
    espacios: espaciosParaRuta,
    grafoContiguedad: grafo,
    movilidadReducida,
  });
}

// ---------------------------------------------------------------------------
// Issue 3.28 — Vinculación de Telegram en el perfil del alumno
// ---------------------------------------------------------------------------

function armarEstadoTelegram(vinculacion: EstadoVinculacionAlumno | null): EstadoTelegramDTO {
  return {
    vinculado: Boolean(vinculacion?.activo),
    fechaVinculacion: vinculacion?.fechaVinculacion?.toISOString() ?? null,
    fechaBaja: vinculacion?.fechaBaja?.toISOString() ?? null,
    botUsername: process.env.TELEGRAM_BOT_USERNAME ?? null,
  };
}

/**
 * Issue 3.28: estado de la vinculación con el bot de Telegram del propio alumno. El alumno sale
 * del token de la sesión, así que nadie puede consultar la vinculación de otro.
 */
export async function obtenerEstadoTelegramAlumno(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<EstadoTelegramDTO> {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);
  return armarEstadoTelegram(await obtenerVinculacionDeAlumno(alumno.id, prisma));
}

/** ES-05: código de un solo uso para vincular Telegram, con el enlace directo al bot. */
export interface CodigoTelegramDTO {
  codigo: string;
  venceEn: string;
  /** `https://t.me/<bot>?start=<código>`, o `null` si no está configurado el usuario del bot. */
  enlace: string | null;
}

/**
 * ES-05: genera el código de vinculación del propio alumno (el alumno sale del token). Reemplaza
 * el que tuviera; vence a los 10 minutos y sirve una sola vez.
 */
export async function generarCodigoTelegramAlumno(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<CodigoTelegramDTO> {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);
  const { codigo, venceEn } = await generarCodigoVinculacion(alumno.id, prisma);
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  return {
    codigo,
    venceEn: venceEn.toISOString(),
    enlace: bot ? `https://t.me/${bot}?start=${codigo}` : null,
  };
}

/**
 * Issue 3.28: baja de la vinculación de Telegram del propio alumno. Idempotente: si no había una
 * vinculación activa, responde igual con el estado ya desvinculado.
 */
export async function darDeBajaTelegramAlumno(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<EstadoTelegramDTO> {
  const alumno = await obtenerAlumnoDeCuenta(cuentaId, prisma);
  await desvincularPorAlumno(alumno.id, prisma);
  return armarEstadoTelegram(await obtenerVinculacionDeAlumno(alumno.id, prisma));
}
