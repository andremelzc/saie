import {
  EstadoAsignacion,
  EstadoSolicitud,
  Prisma,
  PrismaClient,
  SentidoFusion,
  TipoEspacio,
} from '@prisma/client';
import { z } from 'zod';
import { bus } from '../events/bus';
import { grupoDeSeccion } from '../lib/clasesAgrupadas';
import { HttpError } from '../lib/http';
import { logger } from '../lib/logger';
import { ResolverSolicitudInput, ResolverSolicitudSchema } from '../lib/resolucionSolicitud';
import { TokenPayload } from '../types/auth';
import { ejecutarAsignacionADemanda } from './asignacionDemanda.service';
import { registrarDecision } from './auditoriaAcciones.service';
import { haySolapamientoHorario, HorarioSlot } from './disponibilidad.service';
import { obtenerDocenteDeCuenta } from './docente.service';
import { calcularAsignacionSeccion } from './motor.service';
import { asegurarPeriodoEscribible } from './periodo.service';
import { formatearEspacios } from '../lib/formatoEspacio';

/**
 * Issue 7.17 (riesgo R22) y DO-11: cambiar el tipo de aula de un grupo.
 *
 * Cada grupo de un curso son dos secciones: la de teoría (`2`) y su laboratorio (`2-LAB`). Si el
 * docente dicta todas las horas en un mismo tipo de aula, cambiar el tipo de una deja dos
 * secciones que el motor asigna por separado y pueden caer en espacios distintos a mitad de la
 * clase. Aquí el docente lo pide con una justificación y Coordinación lo aprueba o rechaza con
 * motivo. Al aprobarlo, las franjas de la sección de origen pasan a la de destino, la de origen se
 * retira (conserva su historial) y libera su espacio, y la de destino se reasigna: como el motor
 * busca un espacio libre en todas las franjas de una sección, le toca el mismo en todas.
 *
 * `A_LABORATORIO` junta la teoría en el laboratorio; `A_TEORIA`, al revés.
 */

const SUFIJO_LABORATORIO = '-LAB';

export const CrearFusionSchema = z
  .object({
    /** La sección que el docente elige: la que se retira si se aprueba. */
    seccionId: z.string().uuid('La sección indicada no es válida'),
    sentido: z.enum(SentidoFusion, { error: 'Indica en qué tipo de aula quieres dictar todo' }),
    justificacion: z
      .string({ error: 'La justificación es obligatoria' })
      .trim()
      .min(10, 'Explica por qué necesitas el cambio (al menos 10 caracteres)')
      .max(500, 'La justificación no puede superar 500 caracteres'),
  })
  .strict();

/** Cómo se nombra el tipo de aula en el que queda todo. */
const DESTINO: Record<SentidoFusion, string> = {
  A_LABORATORIO: 'laboratorio',
  A_TEORIA: 'aula teórica',
};

/** Decisión de Coordinación: aprobar, o rechazar con un motivo que el docente verá. */
export const ResolverFusionSchema = ResolverSolicitudSchema;

export type CrearFusionInput = z.infer<typeof CrearFusionSchema>;
export type ResolverFusionInput = ResolverSolicitudInput;

export interface SeccionFusionDTO {
  id: string;
  codigoSeccion: string;
  horarios: HorarioSlot[];
  /** Espacios que ocupa hoy (vacío si no tiene asignación vigente). */
  espacios: { identificador: string; pabellon: string; piso: number }[];
  /** Software que pide la sección (“MATLAB 2024a”). */
  software: string[];
}

export interface SolicitudFusionDTO {
  id: string;
  estado: EstadoSolicitud;
  sentido: SentidoFusion;
  justificacion: string;
  fechaSolicitud: string;
  fechaResolucion: string | null;
  motivoRechazo: string | null;
  /** Al aprobarla: dónde quedó la sección fusionada. */
  resultado: string | null;
  periodo: string;
  curso: { codigo: string; nombre: string };
  grupo: string;
  docente: { codigoDocente: string; nombre: string };
  seccionTeoria: SeccionFusionDTO;
  seccionLaboratorio: SeccionFusionDTO;
}

/** AC-01: dónde quedaría el grupo si se aprueba, calculado sin guardar nada. */
export interface SimulacionFusionDTO {
  /** `true` si el motor encuentra un espacio para el grupo en todas sus franjas. */
  cabe: boolean;
  /** “Laboratorio 3 · Nuevo Pabellón, piso 2” o por qué no hay lugar, en lenguaje llano. */
  resultado: string;
}

export interface FusionesAdminDTO {
  pendientes: SolicitudFusionDTO[];
  /** Las últimas resueltas, de la más reciente a la más antigua. */
  resueltas: SolicitudFusionDTO[];
}

const MAX_RESUELTAS = 30;

const SECCION_FUSION = {
  select: {
    id: true,
    codigoSeccion: true,
    periodo: true,
    curso: { select: { codigo: true, nombre: true } },
    horarios: {
      select: { diaSemana: true, horaInicio: true, horaFin: true },
      orderBy: [{ diaSemana: 'asc' }, { horaInicio: 'asc' }],
    },
    asignaciones: {
      where: { estado: EstadoAsignacion.VIGENTE },
      select: {
        espacios: {
          select: { espacio: { select: { identificador: true, pabellon: true, piso: true } } },
        },
      },
    },
    softwareRequerido: { select: { software: { select: { nombre: true, version: true } } } },
  },
} satisfies Prisma.SeccionDefaultArgs;

const INCLUIR_FUSION = {
  docente: { select: { codigoDocente: true, nombre: true } },
  seccionTeoria: SECCION_FUSION,
  seccionLaboratorio: SECCION_FUSION,
} satisfies Prisma.SolicitudFusionLaboratorioInclude;

type FusionConDetalle = Prisma.SolicitudFusionLaboratorioGetPayload<{
  include: typeof INCLUIR_FUSION;
}>;

function aSeccionFusionDTO(s: FusionConDetalle['seccionTeoria']): SeccionFusionDTO {
  return {
    id: s.id,
    codigoSeccion: s.codigoSeccion,
    horarios: s.horarios,
    espacios: (s.asignaciones ?? []).flatMap((a) => a.espacios.map((e) => e.espacio)),
    software: (s.softwareRequerido ?? []).map(({ software }) =>
      `${software.nombre} ${software.version}`.trim(),
    ),
  };
}

export function aSolicitudFusionDTO(s: FusionConDetalle): SolicitudFusionDTO {
  return {
    id: s.id,
    estado: s.estado,
    sentido: s.sentido,
    justificacion: s.justificacion,
    fechaSolicitud: s.fechaSolicitud.toISOString(),
    fechaResolucion: s.fechaResolucion?.toISOString() ?? null,
    motivoRechazo: s.motivoRechazo,
    resultado: s.resultado,
    periodo: s.seccionTeoria.periodo,
    curso: s.seccionTeoria.curso,
    grupo: grupoDeSeccion(s.seccionTeoria.codigoSeccion),
    docente: s.docente,
    seccionTeoria: aSeccionFusionDTO(s.seccionTeoria),
    seccionLaboratorio: aSeccionFusionDTO(s.seccionLaboratorio),
  };
}

/** La sección de laboratorio del mismo grupo (`2` → `2-LAB`), activa y del mismo periodo. */
export async function buscarLaboratorioDelGrupo(
  teoria: { cursoId: string; periodo: string; codigoSeccion: string },
  db: Pick<PrismaClient, 'seccion'> | Prisma.TransactionClient,
) {
  return db.seccion.findFirst({
    where: {
      cursoId: teoria.cursoId,
      periodo: teoria.periodo,
      activa: true,
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      codigoSeccion: {
        equals: `${grupoDeSeccion(teoria.codigoSeccion)}${SUFIJO_LABORATORIO}`,
        mode: 'insensitive',
      },
    },
  });
}

/** DO-11: la sección de teoría del mismo grupo (`2-LAB` → `2`), activa y del mismo periodo. */
export async function buscarTeoriaDelGrupo(
  laboratorio: { cursoId: string; periodo: string; codigoSeccion: string },
  db: Pick<PrismaClient, 'seccion'> | Prisma.TransactionClient,
) {
  return db.seccion.findFirst({
    where: {
      cursoId: laboratorio.cursoId,
      periodo: laboratorio.periodo,
      activa: true,
      tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
      codigoSeccion: { equals: grupoDeSeccion(laboratorio.codigoSeccion), mode: 'insensitive' },
    },
  });
}

/**
 * POST /api/v1/docente/solicitudes-laboratorio — el docente pide dictar todo en laboratorio (desde
 * su teoría) o todo en aula teórica (desde su laboratorio). Su grupo debe tener la otra sección,
 * las dos deben ser suyas y no puede haber otra solicitud pendiente para el grupo.
 */
export async function crearSolicitudFusion(
  cuentaId: string,
  entrada: CrearFusionInput,
  prisma: PrismaClient,
): Promise<SolicitudFusionDTO> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);
  const origen = await prisma.seccion.findUnique({ where: { id: entrada.seccionId } });
  // Una sección ajena responde igual que una inexistente: no se revela qué secciones existen.
  if (!origen || origen.docenteId !== docente.id) {
    throw new HttpError(404, 'No encontramos esa sección entre las tuyas');
  }
  if (!origen.activa) {
    throw new HttpError(409, 'La sección ya no está activa');
  }
  const aTeoria = entrada.sentido === SentidoFusion.A_TEORIA;
  const esLaboratorio =
    origen.tipoEspacioRequerido === TipoEspacio.LABORATORIO &&
    origen.codigoSeccion.toUpperCase().endsWith(SUFIJO_LABORATORIO);
  const esTeoria =
    origen.tipoEspacioRequerido === TipoEspacio.AULA_TEORICA &&
    !origen.codigoSeccion.toUpperCase().endsWith(SUFIJO_LABORATORIO);
  if (aTeoria ? !esLaboratorio : !esTeoria) {
    throw new HttpError(
      422,
      `Solo se puede pedir desde las horas de ${aTeoria ? 'laboratorio' : 'teoría'} de una sección`,
    );
  }
  await asegurarPeriodoEscribible(prisma, origen.periodo);

  const destino = aTeoria
    ? await buscarTeoriaDelGrupo(origen, prisma)
    : await buscarLaboratorioDelGrupo(origen, prisma);
  if (!destino) {
    throw new HttpError(
      422,
      `Esta sección no tiene horas de ${aTeoria ? 'teoría' : 'laboratorio'}: pide a Coordinación que cambie su tipo de aula`,
    );
  }
  // DO-11: si la otra sección la dicta otra persona, la fusión le cambiaría su clase sin preguntarle.
  if (destino.docenteId !== docente.id) {
    throw new HttpError(
      403,
      `Las horas de ${aTeoria ? 'teoría' : 'laboratorio'} de esta sección las dicta otra persona: solo puedes pedirlo si dictas todas sus horas`,
    );
  }
  const teoria = aTeoria ? destino : origen;
  const laboratorio = aTeoria ? origen : destino;

  const pendiente = await prisma.solicitudFusionLaboratorio.findFirst({
    where: { seccionTeoriaId: teoria.id, estado: EstadoSolicitud.PENDIENTE },
  });
  if (pendiente) {
    throw new HttpError(409, 'Ya tienes una solicitud pendiente para esta sección');
  }

  const creada = await prisma.solicitudFusionLaboratorio.create({
    data: {
      docenteId: docente.id,
      seccionTeoriaId: teoria.id,
      seccionLaboratorioId: laboratorio.id,
      sentido: entrada.sentido,
      justificacion: entrada.justificacion,
    },
    include: INCLUIR_FUSION,
  });
  return aSolicitudFusionDTO(creada);
}

/** GET /api/v1/docente/solicitudes-laboratorio — las solicitudes del docente, recientes primero. */
export async function listarFusionesDeDocente(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<SolicitudFusionDTO[]> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);
  const filas = await prisma.solicitudFusionLaboratorio.findMany({
    where: { docenteId: docente.id },
    include: INCLUIR_FUSION,
    orderBy: { fechaSolicitud: 'desc' },
  });
  return filas.map(aSolicitudFusionDTO);
}

/** GET /api/v1/admin/solicitudes-laboratorio — pendientes y las últimas resueltas. */
export async function listarFusiones(prisma: PrismaClient): Promise<FusionesAdminDTO> {
  const [pendientes, resueltas] = await Promise.all([
    prisma.solicitudFusionLaboratorio.findMany({
      where: { estado: EstadoSolicitud.PENDIENTE },
      include: INCLUIR_FUSION,
      orderBy: { fechaSolicitud: 'asc' },
    }),
    prisma.solicitudFusionLaboratorio.findMany({
      where: { estado: { not: EstadoSolicitud.PENDIENTE } },
      include: INCLUIR_FUSION,
      orderBy: { fechaResolucion: 'desc' },
      take: MAX_RESUELTAS,
    }),
  ]);
  return {
    pendientes: pendientes.map(aSolicitudFusionDTO),
    resueltas: resueltas.map(aSolicitudFusionDTO),
  };
}

const NOMBRE_DIA: Record<string, string> = {
  LUNES: 'Lunes',
  MARTES: 'Martes',
  MIERCOLES: 'Miércoles',
  JUEVES: 'Jueves',
  VIERNES: 'Viernes',
  SABADO: 'Sábado',
  DOMINGO: 'Domingo',
};

function textoFranjas(franjas: HorarioSlot[]): string[] {
  return franjas.map((f) => `${NOMBRE_DIA[f.diaSemana]} ${f.horaInicio}–${f.horaFin}`);
}

/** Franjas de la teoría que se cruzan con las del laboratorio: no se pueden juntar. */
function franjasQueSeCruzan(teoria: HorarioSlot[], laboratorio: HorarioSlot[]): HorarioSlot[] {
  return teoria.filter((t) => laboratorio.some((l) => haySolapamientoHorario(t, l)));
}

/**
 * AC-01: el motivo de escalamiento sin el código interno: “[CONTIGUEDAD_NO_ALCANZADA] No hay…”
 * pasa a “No hay…”, y sin puntos repetidos al final.
 */
export function motivoLegible(
  motivo: string | null | undefined,
  porDefecto = 'no se encontró un laboratorio libre',
): string {
  const limpio = (motivo ?? '')
    .replace(/\[[A-Z0-9_]+\]\s*/g, '')
    .replace(/\.{2,}$/, '.')
    .trim();
  return limpio || porDefecto;
}

/** “Lab 03 y Lab 04 · Nuevo Pabellón, piso 2”: los espacios siempre con su pabellón. */
async function nombrarEspacios(espacioIds: string[], prisma: PrismaClient) {
  const espacios = await prisma.espacio.findMany({
    where: { id: { in: espacioIds } },
    select: { id: true, identificador: true, pabellon: true, piso: true },
  });
  return {
    espacios: espacios.map(({ id, identificador, pabellon, piso }) => ({
      id,
      identificador,
      pabellon,
      piso,
    })),
    texto: formatearEspacios(espacios, 'largo'),
  };
}

/**
 * Resultado de la reasignación, en lenguaje llano: “Laboratorio L-01 en todas sus franjas” o “quedó
 * en revisión: motivo”. Si no se pudo reasignar ahora (corrida en curso), se dice.
 */
async function reasignarFusionada(
  seccionId: string,
  prisma: PrismaClient,
): Promise<{ resultado: string; espacios: { id: string; identificador: string }[] }> {
  try {
    const resumen = await ejecutarAsignacionADemanda(seccionId, prisma);
    const r = resumen.resultados[0];
    if (r?.estado === EstadoAsignacion.VIGENTE) {
      const { espacios, texto } = await nombrarEspacios(r.espacioIds, prisma);
      return { resultado: `${texto} en todas sus horas`, espacios };
    }
    return {
      resultado: `quedó en revisión: ${motivoLegible(r?.motivoEscalamiento)}`,
      espacios: [],
    };
  } catch (error: unknown) {
    logger.warn(
      { seccionId, causa: error instanceof Error ? error.name : 'desconocido' },
      'No se pudo reasignar la sección fusionada',
    );
    return {
      resultado: 'falta reasignarla: había una corrida de asignación en curso',
      espacios: [],
    };
  }
}

/** La solicitud a resolver: 404 si no existe, 409 si ya no está pendiente. */
async function solicitudPendiente(id: string, prisma: PrismaClient): Promise<FusionConDetalle> {
  const solicitud = await prisma.solicitudFusionLaboratorio.findUnique({
    where: { id },
    include: INCLUIR_FUSION,
  });
  if (!solicitud) throw new HttpError(404, 'La solicitud no existe');
  if (solicitud.estado !== EstadoSolicitud.PENDIENTE) {
    throw new HttpError(409, 'La solicitud ya fue resuelta');
  }
  return solicitud;
}

/**
 * PATCH /api/v1/admin/solicitudes-laboratorio/:id/resolver (solo Coordinación).
 *
 * Rechazar guarda el motivo. Aprobar, en una transacción: copia las franjas de la teoría al
 * laboratorio, matricula en el laboratorio a los alumnos de la teoría que no lo estaban, retira
 * la teoría (`activa = false`) y deja su asignación como HISTORICA (libera el aula), y registra
 * ambos cambios en la auditoría. Después reasigna el laboratorio y avisa a los alumnos.
 */
export async function resolverSolicitudFusion(
  id: string,
  auth: TokenPayload,
  entrada: ResolverFusionInput,
  prisma: PrismaClient,
): Promise<SolicitudFusionDTO> {
  const solicitud = await solicitudPendiente(id, prisma);
  const resolucion = { resueltaPorId: auth.sub, fechaResolucion: new Date() };

  if (entrada.decision === 'RECHAZAR') {
    const rechazada = await prisma.solicitudFusionLaboratorio.update({
      include: INCLUIR_FUSION,
      where: { id },
      data: { estado: EstadoSolicitud.RECHAZADA, motivoRechazo: entrada.motivo, ...resolucion },
    });
    // L-05: la decisión queda en el Historial.
    await registrarDecision(prisma, {
      tipoEvento: 'DECISION_TIPO_AULA',
      cuentaId: auth.sub,
      seccionId: solicitud.seccionTeoriaId,
      detalle: `Pedido de dictar todo en ${DESTINO[solicitud.sentido]} rechazado (${solicitud.seccionTeoria.curso.codigo}). Motivo: ${entrada.motivo}`,
    });
    return aSolicitudFusionDTO(rechazada);
  }

  const preparada = await prepararFusion(solicitud, prisma);
  const { origen, destino, nuevasMatriculas } = preparada;
  const sentido = solicitud.sentido;

  // AC-01: antes de tocar nada, comprobar que el grupo cabe en un espacio en todas sus franjas.
  // Si no cabe, no se aprueba: cada sección conserva su espacio.
  const simulacion = await simularFusion(preparada, sentido, prisma);
  if (!simulacion.cabe) {
    throw new HttpError(
      409,
      `No se aprobó: ${simulacion.resultado}. La sección conserva sus aulas actuales; puedes rechazar la solicitud con ese motivo.`,
    );
  }

  const franjasQuePasan = textoFranjas(origen.horarios);
  const franjasDespues = textoFranjas([...destino.horarios, ...origen.horarios]);
  const { codigo } = solicitud.seccionTeoria.curso;
  // Teoría y laboratorio son horas de una misma sección: se nombra una vez, por su grupo.
  const nombreSeccion = `${codigo} · Grupo ${grupoDeSeccion(destino.codigoSeccion)}`;
  const horasQuePasan = sentido === SentidoFusion.A_TEORIA ? 'laboratorio' : 'teoría';

  await prisma.$transaction(async (tx) => {
    await tx.horario.createMany({
      data: origen.horarios.map((h) => ({
        seccionId: destino.id,
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      })),
    });
    if (nuevasMatriculas.length > 0) {
      await tx.matricula.createMany({
        data: nuevasMatriculas.map((m) => ({
          alumnoId: m.alumnoId,
          seccionId: destino.id,
          movilidadReducida: m.movilidadReducida,
        })),
        skipDuplicates: true,
      });
    }
    await tx.seccion.update({ where: { id: origen.id }, data: { activa: false } });
    await tx.asignacion.updateMany({
      where: {
        seccionId: origen.id,
        estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
      },
      data: { estado: EstadoAsignacion.HISTORICA },
    });
    await tx.solicitudFusionLaboratorio.update({
      where: { id },
      data: { ...resolucion, estado: EstadoSolicitud.APROBADA },
    });
  });

  const { resultado, espacios } = await reasignarFusionada(destino.id, prisma);
  // L-05: la aprobación se lee como un solo hecho, con sus cambios y su resultado.
  await registrarDecision(prisma, {
    tipoEvento: 'DECISION_TIPO_AULA',
    cuentaId: auth.sub,
    seccionId: destino.id,
    detalle: `Pedido de dictar todo en ${DESTINO[sentido]} aprobado (${nombreSeccion}): las horas de ${horasQuePasan} (${franjasQuePasan.join(', ')}) pasan a ${DESTINO[sentido]}; la sección queda con ${franjasDespues.join(', ')} en un mismo espacio. ${resultado}`,
  });
  const aprobada = await prisma.solicitudFusionLaboratorio.update({
    where: { id },
    data: { resultado },
    include: INCLUIR_FUSION,
  });

  void bus.emitir('seccion.fusionada', {
    sentido,
    seccionTeoriaId: solicitud.seccionTeoriaId,
    seccionLaboratorioId: solicitud.seccionLaboratorioId,
    codigoCurso: solicitud.seccionTeoria.curso.codigo,
    nombreCurso: solicitud.seccionTeoria.curso.nombre,
    grupo: grupoDeSeccion(destino.codigoSeccion),
    horarios:
      sentido === SentidoFusion.A_TEORIA
        ? aprobada.seccionTeoria.horarios
        : aprobada.seccionLaboratorio.horarios,
    espacios,
  });

  return aSolicitudFusionDTO(aprobada);
}

/**
 * Las dos secciones a juntar, validadas (origen: la que se retira; destino: la que queda), y las
 * matrículas del origen que faltan en el destino.
 */
async function prepararFusion(solicitud: FusionConDetalle, prisma: PrismaClient) {
  const cargar = (id: string) =>
    prisma.seccion.findUnique({
      where: { id },
      include: { horarios: true, matriculas: true },
    });
  const [teoria, laboratorio] = await Promise.all([
    cargar(solicitud.seccionTeoriaId),
    cargar(solicitud.seccionLaboratorioId),
  ]);
  if (!teoria?.activa || !laboratorio?.activa) {
    throw new HttpError(
      409,
      'Las horas de teoría o las de laboratorio de esta sección ya no están activas',
    );
  }
  // DO-11: si desde el pedido una de las dos pasó a otra persona, ya no se puede juntar.
  if (teoria.docenteId !== laboratorio.docenteId) {
    throw new HttpError(
      409,
      'Las horas de teoría y las de laboratorio ya no las dicta la misma persona: rechaza la solicitud',
    );
  }
  await asegurarPeriodoEscribible(prisma, teoria.periodo);

  const cruces = franjasQueSeCruzan(teoria.horarios, laboratorio.horarios);
  if (cruces.length > 0) {
    throw new HttpError(
      409,
      `No se puede: las horas de teoría y las de laboratorio se cruzan (${textoFranjas(cruces).join(', ')})`,
    );
  }

  const aTeoria = solicitud.sentido === SentidoFusion.A_TEORIA;
  const origen = aTeoria ? laboratorio : teoria;
  const destino = aTeoria ? teoria : laboratorio;
  const enDestino = new Set(destino.matriculas.map((m) => m.alumnoId));
  const nuevasMatriculas = origen.matriculas.filter((m) => !enDestino.has(m.alumnoId));
  return { origen, destino, nuevasMatriculas };
}

/** AC-01: corre el motor sobre la sección de destino tal como quedaría, sin guardar nada. */
async function simularFusion(
  { origen, destino, nuevasMatriculas }: Awaited<ReturnType<typeof prepararFusion>>,
  sentido: SentidoFusion,
  prisma: PrismaClient,
): Promise<SimulacionFusionDTO> {
  const { resultado, alumnos } = await calcularAsignacionSeccion(destino.id, prisma, {
    simular: true,
    fusion: {
      horariosExtra: origen.horarios.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      })),
      alumnosExtra: nuevasMatriculas.length,
      movilidadReducida: nuevasMatriculas.some((m) => m.movilidadReducida),
      liberarSeccionIds: [origen.id],
    },
  });
  if (resultado.estado === EstadoAsignacion.VIGENTE && resultado.espacioIds.length > 0) {
    const { texto } = await nombrarEspacios(resultado.espacioIds, prisma);
    return {
      cabe: true,
      resultado: `La sección (${alumnos} alumnos) quedará en ${texto} en todas sus horas`,
    };
  }
  const libre =
    sentido === SentidoFusion.A_TEORIA ? 'un aula teórica libre' : 'un laboratorio libre';
  const motivo = motivoLegible(resultado.motivoEscalamiento, `no se encontró ${libre}`);
  return {
    cabe: false,
    resultado: `no hay ${libre} para los ${alumnos} alumnos de la sección en todas sus horas (${motivo.replace(/\.$/, '')})`,
  };
}

/**
 * AC-01 — GET /api/v1/admin/solicitudes-laboratorio/:id/simulacion: qué pasaría al aprobar, para
 * mostrarlo en el diálogo antes de confirmar.
 */
export async function simularSolicitudFusion(
  id: string,
  prisma: PrismaClient,
): Promise<SimulacionFusionDTO> {
  const solicitud = await solicitudPendiente(id, prisma);
  return simularFusion(await prepararFusion(solicitud, prisma), solicitud.sentido, prisma);
}
