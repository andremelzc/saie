import {
  EstadoAsignacion,
  EstadoClaseEnFecha,
  Prisma,
  PrismaClient,
  RolCuenta,
  TipoEspacio,
  TipoEventoAuditoria,
} from '@prisma/client';
import { z } from 'zod';
import { bus } from '../events/bus';
import {
  aFechaDb,
  esFechaValida,
  diaDeISO,
  esUrgente,
  fechasDeDia,
  isoDeFechaDb,
  isoEnLima,
  seCruzanHoras,
  textoFecha,
  yaTermino,
} from '../lib/fechaClase';
import { formatearEspacios } from '../lib/formatoEspacio';
import { nombreDia } from '../lib/horario';
import { HttpError } from '../lib/http';
import { logger } from '../lib/logger';
import { TokenPayload } from '../types/auth';
import { buscarBloqueContiguo, EspacioConexo } from '../rules/buscarBloqueContiguo';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { validarSoftwareLaboratorio } from '../rules/validarSoftware';
import {
  ClaseEnFechaDTO,
  ClasesDeEspacioDTO,
  ClasesEnFechaAdminDTO,
  EspacioOpcionDTO,
  OpcionesClaseEnFechaDTO,
  SeccionParaClaseDTO,
} from '../types/clasesEnFecha';
import {
  aEspacioAsignado,
  cargarClasesEnFecha,
  ClaseConDetalle,
  ESTADOS_CON_RESERVA,
  espaciosDeClase,
  franjaDeClase,
  INCLUIR_CLASE_EN_FECHA,
  nombreDeSeccion,
  ocupacionEnFecha,
  OcupacionEnFecha,
} from './aulaEnFecha.service';
import { registrarAccionDePersona, registrarDecision } from './auditoriaAcciones.service';
import { obtenerDocenteDeCuenta } from './docente.service';
import { asegurarPeriodoEscribible, obtenerPeriodoVigente } from './periodo.service';
import { mapearSoftwareInstalado, mapearSoftwareRequerido } from './software.service';

/**
 * DO-12: clases de un solo día. Solo cambia el aula, no la hora; una recuperación es una clase más
 * de la sección en una fecha y hora. El docente lo pide y el espacio queda reservado hasta que
 * Coordinación lo apruebe; Coordinación y Jefatura pueden hacerlo directamente. No hay antelación
 * mínima: se puede pedir hasta que termina la clase.
 */

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const uuid = (mensaje: string) => z.string({ error: mensaje }).uuid(mensaje);
const hora = z.string().regex(HORA, 'La hora debe tener formato HH:mm');

const camposDeFranja = {
  seccionId: uuid('Elige la sección'),
  /** La franja semanal que cambia de aula; sin ella es una recuperación. */
  horarioId: uuid('La clase indicada no es válida').optional(),
  fecha: z
    .string({ error: 'Elige la fecha' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Elige la fecha')
    .refine(esFechaValida, 'La fecha no es válida'),
  horaInicio: hora.optional(),
  horaFin: hora.optional(),
};

function validarHoras(
  v: { horarioId?: string; horaInicio?: string; horaFin?: string },
  ctx: z.RefinementCtx,
) {
  if (v.horarioId) {
    if (v.horaInicio || v.horaFin) {
      ctx.addIssue({
        code: 'custom',
        path: ['horaInicio'],
        message: 'Un cambio de aula no cambia la hora de la clase',
      });
    }
    return;
  }
  if (!v.horaInicio || !v.horaFin) {
    ctx.addIssue({
      code: 'custom',
      path: ['horaInicio'],
      message: 'Indica la hora de inicio y de fin de la recuperación',
    });
  } else if (v.horaFin <= v.horaInicio) {
    ctx.addIssue({
      code: 'custom',
      path: ['horaFin'],
      message: 'La hora de fin debe ser posterior a la de inicio',
    });
  }
}

export const OpcionesClaseSchema = z
  .object({ ...camposDeFranja, tipo: z.enum(TipoEspacio, { error: 'Elige el tipo de espacio' }) })
  .strict()
  .superRefine(validarHoras);

export const CrearClaseEnFechaSchema = z
  .object({
    ...camposDeFranja,
    espacioIds: z
      .array(uuid('El espacio indicado no es válido'))
      .min(1, 'Elige un espacio')
      .max(4, 'Elige como máximo 4 espacios'),
    motivo: z
      .string({ error: 'El motivo es obligatorio' })
      .trim()
      .min(5, 'Explica el motivo (al menos 5 caracteres)')
      .max(300, 'El motivo no puede superar 300 caracteres'),
  })
  .strict()
  .superRefine(validarHoras);

export const AnularClaseSchema = z
  .object({
    motivo: z
      .string({ error: 'El motivo es obligatorio' })
      .trim()
      .min(5, 'Explica el motivo (al menos 5 caracteres)')
      .max(300, 'El motivo no puede superar 300 caracteres'),
  })
  .strict();

export type FranjaPedida = z.infer<z.ZodObject<typeof camposDeFranja>>;
export type CrearClaseEnFechaInput = z.infer<typeof CrearClaseEnFechaSchema>;
export type OpcionesClaseInput = z.infer<typeof OpcionesClaseSchema>;

type Db = PrismaClient | Prisma.TransactionClient;

const INCLUIR_SECCION_PEDIDO = {
  curso: true,
  docente: true,
  horarios: true,
  matriculas: { select: { alumnoId: true, movilidadReducida: true } },
  softwareRequerido: { include: { software: true } },
  asignaciones: {
    where: { estado: EstadoAsignacion.VIGENTE },
    orderBy: { fechaAsignacion: 'desc' },
    take: 1,
    include: { espacios: { include: { espacio: true } } },
  },
} satisfies Prisma.SeccionInclude;

type SeccionPedido = Prisma.SeccionGetPayload<{ include: typeof INCLUIR_SECCION_PEDIDO }>;

interface Pedido {
  seccion: SeccionPedido;
  horarioId: string | null;
  fecha: string;
  horaInicio: string;
  horaFin: string;
}

/**
 * Quién actúa: un docente (solo sus secciones), Coordinación (cualquier espacio) o Jefatura (solo
 * los espacios a su cargo, como en el resto del sistema: Issue 4.8).
 */
export interface ActorClase {
  cuentaId: string;
  docenteId?: string;
  /** Jefatura: los espacios que tiene a cargo. Sin él, todos. */
  espaciosPermitidos?: Set<string>;
}

/** Jefatura solo mueve clases a los espacios que tiene a cargo. */
function asegurarEspaciosPermitidos(actor: ActorClase, contexto: Contexto, ids: string[]): void {
  const ajeno = ids.find((id) => actor.espaciosPermitidos && !actor.espaciosPermitidos.has(id));
  if (!ajeno) return;
  const nombre = contexto.espacios.find((e) => e.id === ajeno)?.identificador ?? 'ese espacio';
  throw new HttpError(403, `No tienes a cargo ${nombre}: elige uno de tus laboratorios`);
}

/** La sección, la franja y la fecha pedidas, comprobadas: dentro del periodo y sin haber pasado. */
async function prepararPedido(
  entrada: FranjaPedida,
  actor: ActorClase,
  db: Db,
  ahora: Date,
): Promise<Pedido> {
  const seccion = await db.seccion.findUnique({
    where: { id: entrada.seccionId },
    include: INCLUIR_SECCION_PEDIDO,
  });
  // Una sección ajena responde igual que una inexistente.
  if (!seccion || (actor.docenteId && seccion.docenteId !== actor.docenteId)) {
    throw new HttpError(
      404,
      actor.docenteId ? 'No encontramos esa sección entre las tuyas' : 'No encontramos esa sección',
    );
  }
  if (!seccion.activa) throw new HttpError(409, 'La sección ya no está activa');
  await asegurarPeriodoEscribible(db, seccion.periodo);
  if ((await obtenerPeriodoVigente(db)) !== seccion.periodo) {
    throw new HttpError(409, 'Solo se puede pedir para clases del periodo vigente');
  }

  const horario = entrada.horarioId
    ? seccion.horarios.find((h) => h.id === entrada.horarioId)
    : null;
  if (entrada.horarioId && !horario) {
    throw new HttpError(404, 'Esa clase no es de la sección elegida');
  }
  if (horario && diaDeISO(entrada.fecha) !== horario.diaSemana) {
    throw new HttpError(
      422,
      `Esa clase se dicta los ${nombreDia(horario.diaSemana).toLowerCase()}: elige una fecha de ese día`,
    );
  }
  const horaInicio = horario?.horaInicio ?? entrada.horaInicio!;
  const horaFin = horario?.horaFin ?? entrada.horaFin!;
  if (yaTermino(entrada.fecha, horaFin, ahora)) {
    throw new HttpError(422, 'Esa clase ya pasó: elige otra fecha');
  }

  const periodo = await db.periodo.findUnique({
    where: { codigo: seccion.periodo },
    select: { fechaInicio: true, fechaFin: true },
  });
  const inicio = periodo?.fechaInicio ? isoDeFechaDb(periodo.fechaInicio) : null;
  const fin = periodo?.fechaFin ? isoDeFechaDb(periodo.fechaFin) : null;
  if ((inicio && entrada.fecha < inicio) || (fin && entrada.fecha > fin)) {
    throw new HttpError(422, `La fecha está fuera del periodo ${seccion.periodo}`);
  }

  return { seccion, horarioId: horario?.id ?? null, fecha: entrada.fecha, horaInicio, horaFin };
}

const habitualesDe = (seccion: SeccionPedido) =>
  seccion.asignaciones[0]?.espacios.map((e) => e.espacio) ?? [];

/** Algún alumno matriculado o su docente necesitan el piso 1 (mismo criterio que el motor). */
const requierePiso1 = (s: SeccionPedido): boolean =>
  s.matriculas.some((m) => m.movilidadReducida) || s.docente?.condicionAccesible === true;

interface Contexto {
  pedido: Pedido;
  /** Usos de esa fecha que se cruzan con la hora pedida (sin contar la clase que se mueve). */
  ocupadas: OcupacionEnFecha[];
  espacios: (EspacioConexo & { habilitado: boolean })[];
  vecinos: Map<string, string[]>;
}

async function cargarContexto(
  pedido: Pedido,
  db: Db,
  excluir: string | string[] = [],
): Promise<Contexto> {
  const excluirClaseIds = typeof excluir === 'string' ? [excluir] : excluir;
  const [ocupacion, filas, contiguos] = await Promise.all([
    ocupacionEnFecha(db, pedido.fecha, pedido.seccion.periodo, { excluirClaseIds }),
    db.espacio.findMany({
      include: { softwareInstaladoCatalogo: { include: { software: true } } },
    }),
    db.espacioContiguo.findMany(),
  ]);
  const vecinos = new Map<string, string[]>();
  for (const { espacioIdA, espacioIdB } of contiguos) {
    vecinos.set(espacioIdA, [...(vecinos.get(espacioIdA) ?? []), espacioIdB]);
    vecinos.set(espacioIdB, [...(vecinos.get(espacioIdB) ?? []), espacioIdA]);
  }
  return {
    pedido,
    ocupadas: ocupacion.filter(
      (o) =>
        seCruzanHoras(o, pedido) &&
        // La franja semanal que se mueve deja libre su aula para este mismo cambio.
        !(!o.claseEnFecha && pedido.horarioId && o.horarioId === pedido.horarioId),
    ),
    espacios: filas.map((e) => ({
      ...e,
      softwareInstalado: mapearSoftwareInstalado(e.softwareInstaladoCatalogo),
    })),
    vecinos,
  };
}

/** Por qué un espacio, por sí solo, no sirve para la clase; `null` si sirve. */
function motivoNoSirve(
  espacio: Contexto['espacios'][number],
  { pedido, ocupadas }: Contexto,
): string | null {
  const nombre = espacio.identificador;
  if (!espacio.habilitado) return `${nombre} está fuera de servicio`;
  const ocupada = ocupadas.find((o) => o.espacioIds.includes(espacio.id));
  if (ocupada) {
    return `${nombre} ya está ocupada a esa hora (${ocupada.nombre}, ${ocupada.horaInicio}–${ocupada.horaFin})`;
  }
  if (requierePiso1(pedido.seccion) && espacio.piso !== 1) {
    return `${nombre} no está en el piso 1 y la clase lo necesita`;
  }
  if (espacio.tipo === TipoEspacio.LABORATORIO) {
    const { cumple, softwareFaltante } = validarSoftwareLaboratorio(
      espacio.softwareInstalado,
      mapearSoftwareRequerido(pedido.seccion.softwareRequerido),
    );
    if (!cumple) return `${nombre} no tiene ${softwareFaltante.join(', ')}`;
  }
  return null;
}

function aOpcion(espacios: Contexto['espacios'], alumnos: number): EspacioOpcionDTO {
  const capacidad = espacios.reduce((suma, e) => suma + calcularCapacidadReal(e), 0);
  return {
    espacioIds: espacios.map((e) => e.id),
    espacios: espacios.map((e) =>
      aEspacioAsignado({
        ...e,
        tipo: e.tipo as TipoEspacio,
        distanciaAscensor: e.distanciaAscensor ?? null,
      }),
    ),
    capacidad,
    // Más del doble de lugares que alumnos: Coordinación lo ve al aprobar.
    holgado: alumnos > 0 && capacidad > alumnos * 2,
  };
}

const mismosIds = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

const MAXIMO_OPCIONES = 30;

/**
 * Los espacios libres que sirven ese día, del que mejor se ajusta al que menos. Si ninguno basta
 * solo, se ofrecen bloques contiguos. No se ofrece el aula habitual.
 */
function opcionesDe(
  contexto: Contexto,
  tipo: TipoEspacio,
  permitidos?: Set<string>,
): EspacioOpcionDTO[] {
  const { pedido, vecinos } = contexto;
  const alumnos = pedido.seccion.matriculas.length;
  const habituales = pedido.horarioId ? habitualesDe(pedido.seccion).map((e) => e.id) : [];
  const { bloques } = buscarBloqueContiguo({
    alumnosRequeridos: alumnos,
    tipoEspacioRequerido: tipo,
    espaciosDisponibles: contexto.espacios.filter(
      (e) => (!permitidos || permitidos.has(e.id)) && !motivoNoSirve(e, contexto),
    ),
    obtenerVecinosContiguos: (id) => vecinos.get(id) ?? [],
  });
  const utiles = bloques.filter((b) => !mismosIds(b.espacioIds, habituales));
  const minimo = Math.min(...utiles.map((b) => b.espacios.length));
  return utiles
    .filter((b) => b.espacios.length === minimo)
    .slice(0, MAXIMO_OPCIONES)
    .map((b) => aOpcion(b.espacios as Contexto['espacios'], alumnos));
}

/** Comprueba los espacios elegidos; lanza con el motivo si no sirven. */
function validarEspacios(contexto: Contexto, ids: string[]): void {
  const elegidos = ids.map((id) => contexto.espacios.find((e) => e.id === id));
  if (elegidos.some((e) => !e) || new Set(ids).size !== ids.length) {
    throw new HttpError(404, 'No encontramos ese espacio');
  }
  const espacios = elegidos as Contexto['espacios'];
  for (const espacio of espacios) {
    const motivo = motivoNoSirve(espacio, contexto);
    if (motivo) throw new HttpError(409, motivo);
  }
  if (espacios.some((e) => e.tipo !== espacios[0].tipo)) {
    throw new HttpError(422, 'No se pueden mezclar aulas y laboratorios');
  }
  const conectados = new Set([ids[0]]);
  for (let i = 0; i < ids.length; i += 1) {
    for (const id of conectados) {
      for (const vecino of contexto.vecinos.get(id) ?? []) {
        if (ids.includes(vecino)) conectados.add(vecino);
      }
    }
  }
  if (conectados.size !== ids.length) {
    throw new HttpError(422, 'Los espacios elegidos no son contiguos');
  }
  const alumnos = contexto.pedido.seccion.matriculas.length;
  const { capacidad } = aOpcion(espacios, alumnos);
  if (capacidad < alumnos) {
    throw new HttpError(422, `No alcanza: ${capacidad} lugares para ${alumnos} alumnos`);
  }
}

/** Recuperaciones: el docente no puede tener otra clase; de los alumnos solo se informa. */
async function chocesDeRecuperacion(
  pedido: Pedido,
  db: Db,
): Promise<{ docenteOcupado: string | null; alumnosConOtraClase: number }> {
  const { seccion, fecha } = pedido;
  const alumnoIds = seccion.matriculas.map((m) => m.alumnoId);
  const dia = diaDeISO(fecha);
  const [otras, delDia] = await Promise.all([
    db.seccion.findMany({
      where: {
        periodo: seccion.periodo,
        activa: true,
        horarios: { some: { diaSemana: dia } },
        OR: [
          { id: seccion.id },
          ...(seccion.docenteId ? [{ docenteId: seccion.docenteId }] : []),
          { matriculas: { some: { alumnoId: { in: alumnoIds } } } },
        ],
      },
      include: {
        curso: true,
        horarios: true,
        matriculas: { where: { alumnoId: { in: alumnoIds } }, select: { alumnoId: true } },
      },
    }),
    cargarClasesEnFecha(db, { desde: fecha, hasta: fecha, estados: ESTADOS_CON_RESERVA }),
  ]);

  const esDelDocente = (s: { id: string; docenteId: string | null }) =>
    s.id === seccion.id || (!!seccion.docenteId && s.docenteId === seccion.docenteId);
  const ocupados = new Set<string>();
  let docenteOcupado: string | null = null;

  for (const otra of otras) {
    for (const h of otra.horarios) {
      if (h.diaSemana !== dia || !seCruzanHoras(h, pedido)) continue;
      if (esDelDocente(otra)) {
        docenteOcupado ??= `${nombreDeSeccion(otra)}, ${h.horaInicio}–${h.horaFin}`;
      }
      if (otra.id !== seccion.id) otra.matriculas.forEach((m) => ocupados.add(m.alumnoId));
    }
  }

  const recuperaciones = delDia.filter(
    (c) => !c.horarioId && seCruzanHoras(franjaDeClase(c), pedido),
  );
  for (const c of recuperaciones) {
    const f = franjaDeClase(c);
    if (esDelDocente(c.seccion)) {
      docenteOcupado ??= `${nombreDeSeccion(c.seccion)} (recuperación), ${f.horaInicio}–${f.horaFin}`;
    }
  }
  if (recuperaciones.length > 0) {
    const matriculados = await db.matricula.findMany({
      where: {
        alumnoId: { in: alumnoIds },
        seccionId: { in: recuperaciones.map((c) => c.seccionId).filter((id) => id !== seccion.id) },
      },
      select: { alumnoId: true },
    });
    matriculados.forEach((m) => ocupados.add(m.alumnoId));
  }

  return { docenteOcupado, alumnosConOtraClase: ocupados.size };
}

/** DO-12 — los espacios libres para una fecha y hora, y los choques de una recuperación. */
export async function consultarOpciones(
  entrada: OpcionesClaseInput,
  actor: ActorClase,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<OpcionesClaseEnFechaDTO> {
  const pedido = await prepararPedido(entrada, actor, prisma, ahora);
  const contexto = await cargarContexto(pedido, prisma);
  const choques = pedido.horarioId
    ? { docenteOcupado: null, alumnosConOtraClase: 0 }
    : await chocesDeRecuperacion(pedido, prisma);
  return {
    alumnos: pedido.seccion.matriculas.length,
    urgente: esUrgente(pedido.fecha, pedido.horaInicio, ahora),
    ...choques,
    opciones: opcionesDe(contexto, entrada.tipo, actor.espaciosPermitidos),
  };
}

// ---------------------------------------------------------------- Lectura

export function aClaseDTO(
  c: ClaseConDetalle,
  habituales: ClaseEnFechaDTO['espaciosHabituales'],
  ahora: Date,
): ClaseEnFechaDTO {
  const fecha = isoDeFechaDb(c.fecha);
  const { horaInicio, horaFin } = franjaDeClase(c);
  const alumnos = c.seccion._count.matriculas;
  const capacidad = c.espacios.reduce((s, e) => s + calcularCapacidadReal(e.espacio), 0);
  const finalizada = yaTermino(fecha, horaFin, ahora);
  return {
    id: c.id,
    tipo: c.horarioId ? 'CAMBIO' : 'RECUPERACION',
    estado: c.estado,
    fecha,
    horaInicio,
    horaFin,
    motivo: c.motivo,
    motivoRechazo: c.motivoRechazo,
    sinAula: c.sinAula,
    finalizada,
    urgente:
      c.estado === EstadoClaseEnFecha.PENDIENTE &&
      !finalizada &&
      esUrgente(fecha, horaInicio, ahora),
    creadaEn: c.creadaEn.toISOString(),
    seccionId: c.seccionId,
    curso: { codigo: c.seccion.curso.codigo, nombre: c.seccion.curso.nombre },
    codigoSeccion: c.seccion.codigoSeccion,
    docente: c.seccion.docente?.nombre ?? null,
    pedidaPorDocente: c.docenteId !== null,
    alumnos,
    holgado: alumnos > 0 && capacidad > alumnos * 2,
    espacios: espaciosDeClase(c),
    espaciosHabituales: habituales,
  };
}

async function aDTOs(clases: ClaseConDetalle[], db: Db, ahora: Date): Promise<ClaseEnFechaDTO[]> {
  const asignaciones =
    clases.length === 0
      ? []
      : await db.asignacion.findMany({
          where: {
            estado: EstadoAsignacion.VIGENTE,
            seccionId: { in: clases.filter((c) => c.horarioId).map((c) => c.seccionId) },
          },
          include: { espacios: { include: { espacio: true } } },
        });
  return clases.map((c) =>
    aClaseDTO(
      c,
      c.horarioId
        ? (asignaciones.find((a) => a.seccionId === c.seccionId)?.espacios ?? []).map((e) =>
            aEspacioAsignado(e.espacio),
          )
        : [],
      ahora,
    ),
  );
}

async function claseDTO(id: string, db: Db, ahora: Date): Promise<ClaseEnFechaDTO> {
  const clase = await db.claseEnFecha.findUniqueOrThrow({
    where: { id },
    include: INCLUIR_CLASE_EN_FECHA,
  });
  return (await aDTOs([clase], db, ahora))[0];
}

/** Secciones activas del periodo vigente con sus franjas y las próximas fechas de cada una. */
export async function listarSeccionesParaClase(
  actor: ActorClase,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<SeccionParaClaseDTO[]> {
  const codigo = await obtenerPeriodoVigente(prisma);
  if (!codigo) return [];
  const [periodo, secciones] = await Promise.all([
    prisma.periodo.findUnique({ where: { codigo }, select: { fechaInicio: true, fechaFin: true } }),
    prisma.seccion.findMany({
      where: {
        periodo: codigo,
        activa: true,
        ...(actor.docenteId && { docenteId: actor.docenteId }),
      },
      include: { curso: true, horarios: true, _count: { select: { matriculas: true } } },
      orderBy: [{ curso: { codigo: 'asc' } }, { codigoSeccion: 'asc' }],
    }),
  ]);
  const hoy = isoEnLima(ahora);
  const inicio = periodo?.fechaInicio ? isoDeFechaDb(periodo.fechaInicio) : hoy;
  const fin = periodo?.fechaFin ? isoDeFechaDb(periodo.fechaFin) : null;
  const desde = inicio > hoy ? inicio : hoy;

  return secciones.map((s) => ({
    seccionId: s.id,
    codigoCurso: s.curso.codigo,
    nombreCurso: s.curso.nombre,
    codigoSeccion: s.codigoSeccion,
    tipoEspacioRequerido: s.tipoEspacioRequerido,
    alumnos: s._count.matriculas,
    primeraFecha: desde,
    ultimaFecha: fin,
    franjas: s.horarios
      .map((h) => ({
        horarioId: h.id,
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
        fechas: fechasDeDia(h.diaSemana, desde, fin, 17).filter(
          (f) => !yaTermino(f, h.horaFin, ahora),
        ),
      }))
      .sort((a, b) => (a.fechas[0] ?? '9').localeCompare(b.fechas[0] ?? '9')),
  }));
}

/** Los pedidos del docente (y los cambios que Coordinación hizo en sus secciones). */
export async function listarClasesDeDocente(
  cuentaId: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClaseEnFechaDTO[]> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);
  const clases = await prisma.claseEnFecha.findMany({
    where: { OR: [{ docenteId: docente.id }, { seccion: { docenteId: docente.id } }] },
    include: INCLUIR_CLASE_EN_FECHA,
    orderBy: { creadaEn: 'desc' },
    take: 50,
  });
  return aDTOs(clases, prisma, ahora);
}

/** La bandeja de Coordinación: pendientes (urgentes primero), las sin aula y las próximas. */
export async function listarClasesParaCoordinacion(
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClasesEnFechaAdminDTO> {
  const periodo = await obtenerPeriodoVigente(prisma);
  const hoy = isoEnLima(ahora);
  const clases = (
    await cargarClasesEnFecha(prisma, { desde: hoy, estados: ESTADOS_CON_RESERVA })
  ).filter((c) => c.seccion.periodo === periodo);
  const vigentes = (await aDTOs(clases, prisma, ahora)).filter((c) => !c.finalizada);
  const totales = periodo
    ? await prisma.claseEnFecha.findMany({
        where: {
          estado: EstadoClaseEnFecha.APROBADA,
          docenteId: { not: null },
          seccion: { periodo },
        },
        select: { docente: { select: { nombre: true } } },
      })
    : [];
  const porDocente = new Map<string, number>();
  for (const { docente } of totales) {
    if (docente) porDocente.set(docente.nombre, (porDocente.get(docente.nombre) ?? 0) + 1);
  }
  const porFecha = (a: ClaseEnFechaDTO, b: ClaseEnFechaDTO) =>
    `${a.fecha} ${a.horaInicio}`.localeCompare(`${b.fecha} ${b.horaInicio}`);
  return {
    sinAula: vigentes.filter((c) => c.sinAula).sort(porFecha),
    // Las urgentes son las que empiezan antes: el orden por fecha las deja primero.
    pendientes: vigentes.filter((c) => !c.sinAula && c.estado === 'PENDIENTE').sort(porFecha),
    proximas: vigentes.filter((c) => !c.sinAula && c.estado === 'APROBADA').sort(porFecha),
    porDocente: [...porDocente]
      .map(([docente, total]) => ({ docente, total }))
      .sort((a, b) => b.total - a.total || a.docente.localeCompare(b.docente)),
  };
}

/**
 * Todos los espacios para «Mover clases de este día»: también las aulas teóricas y los que están
 * fuera de servicio, aunque Jefatura no sea su responsable.
 */
export async function listarEspaciosParaMover(
  actor: ActorClase,
  prisma: Pick<PrismaClient, 'espacio'>,
) {
  const espacios = await prisma.espacio.findMany({
    // Jefatura ve solo los espacios a su cargo.
    ...(actor.espaciosPermitidos && { where: { id: { in: [...actor.espaciosPermitidos] } } }),
    orderBy: [{ pabellon: 'asc' }, { piso: 'asc' }, { identificador: 'asc' }],
  });
  return espacios.map(aEspacioAsignado);
}

/** «Mover clases de este día»: qué se dicta en un espacio una fecha. */
export async function listarClasesDeEspacio(
  espacioId: string,
  fecha: string,
  actor: ActorClase,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClasesDeEspacioDTO> {
  const espacio = await prisma.espacio.findUnique({ where: { id: espacioId } });
  if (!espacio) throw new HttpError(404, 'No encontramos ese espacio');
  if (actor.espaciosPermitidos && !actor.espaciosPermitidos.has(espacioId)) {
    throw new HttpError(403, `No tienes a cargo ${espacio.identificador}`);
  }
  const periodo = await obtenerPeriodoVigente(prisma);
  const usos = periodo
    ? (await ocupacionEnFecha(prisma, fecha, periodo)).filter((o) =>
        o.espacioIds.includes(espacioId),
      )
    : [];
  const alumnos = await prisma.matricula.groupBy({
    by: ['seccionId'],
    where: { seccionId: { in: usos.map((u) => u.seccionId) } },
    _count: { _all: true },
  });
  return {
    espacio: aEspacioAsignado(espacio),
    fecha,
    clases: usos
      .map((u) => ({
        seccionId: u.seccionId,
        horarioId: u.horarioId,
        claseEnFechaId: u.claseEnFecha?.id ?? null,
        nombre: u.nombre,
        horaInicio: u.horaInicio,
        horaFin: u.horaFin,
        alumnos: alumnos.find((a) => a.seccionId === u.seccionId)?._count._all ?? 0,
        estado: (u.claseEnFecha?.estado ?? 'SEMANAL') as 'SEMANAL' | 'PENDIENTE' | 'APROBADA',
        finalizada: yaTermino(fecha, u.horaFin, ahora),
      }))
      .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
  };
}

// ---------------------------------------------------------------- Escritura

/**
 * Serializa las reservas de una fecha: dos pedidos a la vez no pueden tomar el mismo espacio. El
 * candado dura lo que la transacción.
 */
export async function conCandadoDeFecha<T>(
  prisma: PrismaClient,
  fecha: string,
  accion: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`clases_en_fecha:${fecha}`}))`;
      return accion(tx);
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}

const textoClase = (fecha: string, horaInicio: string, horaFin: string) =>
  `Aula del ${textoFecha(fecha)} ${horaInicio}–${horaFin}`;

/**
 * Crea una clase de un solo día. La del docente queda pendiente (y reserva su espacio); la de
 * Coordinación o Jefatura queda aprobada y reemplaza el pedido que hubiera para esa franja y fecha.
 */
export async function crearClaseEnFecha(
  entrada: CrearClaseEnFechaInput,
  actor: ActorClase,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClaseEnFechaDTO> {
  const directo = !actor.docenteId;
  const { id, urgente } = await conCandadoDeFecha(prisma, entrada.fecha, async (tx) => {
    const pedido = await prepararPedido(entrada, actor, tx, ahora);
    const anteriores = pedido.horarioId
      ? await tx.claseEnFecha.findMany({
          where: {
            horarioId: pedido.horarioId,
            fecha: aFechaDb(pedido.fecha),
            estado: { in: ESTADOS_CON_RESERVA },
          },
        })
      : [];
    if (anteriores.length > 0 && !directo) {
      throw new HttpError(409, 'Esa clase ya tiene un cambio pedido para esa fecha');
    }
    if (!pedido.horarioId) {
      const { docenteOcupado } = await chocesDeRecuperacion(pedido, tx);
      if (docenteOcupado) {
        throw new HttpError(409, `El docente tiene clase a esa hora: ${docenteOcupado}`);
      }
    }
    // Lo que se reemplaza deja libre su espacio para este mismo cambio.
    const contexto = await cargarContexto(
      pedido,
      tx,
      anteriores.map((a) => a.id),
    );
    asegurarEspaciosPermitidos(actor, contexto, entrada.espacioIds);
    validarEspacios(contexto, entrada.espacioIds);
    if (anteriores.length > 0) {
      // El docente lo ve en «Mis solicitudes»: su pedido quedó anulado y dónde será la clase.
      const nuevos = contexto.espacios.filter((e) => entrada.espacioIds.includes(e.id));
      await tx.claseEnFecha.updateMany({
        where: { id: { in: anteriores.map((a) => a.id) } },
        data: {
          estado: EstadoClaseEnFecha.ANULADA,
          resueltaPorId: actor.cuentaId,
          fechaResolucion: ahora,
          motivoRechazo: `Se cambió directamente a ${formatearEspacios(nuevos, 'largo')}`,
        },
      });
    }

    const creada = await tx.claseEnFecha.create({
      data: {
        seccionId: pedido.seccion.id,
        horarioId: pedido.horarioId,
        fecha: aFechaDb(pedido.fecha),
        horaInicio: pedido.horarioId ? null : pedido.horaInicio,
        horaFin: pedido.horarioId ? null : pedido.horaFin,
        motivo: entrada.motivo,
        docenteId: actor.docenteId ?? null,
        creadaPorId: actor.cuentaId,
        ...(directo && {
          estado: EstadoClaseEnFecha.APROBADA,
          resueltaPorId: actor.cuentaId,
          fechaResolucion: ahora,
        }),
        espacios: { create: entrada.espacioIds.map((espacioId) => ({ espacioId })) },
      },
    });
    if (directo) {
      await registrarCambio(tx, actor.cuentaId, pedido, entrada.espacioIds, contexto);
    }
    return { id: creada.id, urgente: esUrgente(pedido.fecha, pedido.horaInicio, ahora) };
  });

  // Los avisos salen después de confirmar la transacción.
  if (directo) void bus.emitir('clase.enFecha', { claseEnFechaId: id, suceso: 'APROBADA' });
  else if (urgente) void bus.emitir('clase.enFecha', { claseEnFechaId: id, suceso: 'URGENTE' });
  return claseDTO(id, prisma, ahora);
}

async function registrarCambio(
  tx: Prisma.TransactionClient,
  cuentaId: string,
  pedido: Pedido,
  espacioIds: string[],
  contexto: Contexto,
  /** L-05: al aprobar el pedido de un docente, el asiento es la decisión de Coordinación. */
  aprobacion = false,
) {
  const nuevos = contexto.espacios.filter((e) => espacioIds.includes(e.id));
  await registrarAccionDePersona(tx, {
    tipoEvento: aprobacion ? 'DECISION_CLASE_EN_FECHA' : TipoEventoAuditoria.EDICION_SECCION,
    cuentaId,
    seccionId: pedido.seccion.id,
    descripcion: `${aprobacion ? 'Pedido de clase de un solo día aprobado' : 'Clase de un solo día'} de ${nombreDeSeccion(pedido.seccion)}`,
    cambios: [
      {
        campo: textoClase(pedido.fecha, pedido.horaInicio, pedido.horaFin),
        anterior: pedido.horarioId
          ? formatearEspacios(habitualesDe(pedido.seccion), 'largo') || 'sin aula'
          : 'sin clase',
        nuevo: formatearEspacios(nuevos, 'largo'),
      },
    ],
  });
}

async function buscarClase(id: string, db: Db): Promise<ClaseConDetalle> {
  const clase = await db.claseEnFecha.findUnique({
    where: { id },
    include: INCLUIR_CLASE_EN_FECHA,
  });
  if (!clase) throw new HttpError(404, 'No encontramos ese pedido');
  return clase;
}

/** Coordinación aprueba (si el espacio sigue sirviendo) o rechaza con motivo (y lo libera). */
export async function resolverClaseEnFecha(
  id: string,
  auth: TokenPayload,
  decision: { decision: 'APROBAR' } | { decision: 'RECHAZAR'; motivo: string },
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClaseEnFechaDTO> {
  const previa = await buscarClase(id, prisma);
  await conCandadoDeFecha(prisma, isoDeFechaDb(previa.fecha), async (tx) => {
    const clase = await buscarClase(id, tx);
    if (clase.estado !== EstadoClaseEnFecha.PENDIENTE) {
      throw new HttpError(409, 'La solicitud ya fue resuelta');
    }
    const resolucion = { resueltaPorId: auth.sub, fechaResolucion: ahora };
    if (decision.decision === 'RECHAZAR') {
      await tx.claseEnFecha.update({
        where: { id },
        data: {
          ...resolucion,
          estado: EstadoClaseEnFecha.RECHAZADA,
          motivoRechazo: decision.motivo,
        },
      });
      await registrarDecision(tx, {
        tipoEvento: 'DECISION_CLASE_EN_FECHA',
        cuentaId: auth.sub,
        seccionId: clase.seccionId,
        detalle: `Pedido de clase de un solo día rechazado: ${nombreDeSeccion(clase.seccion)}, ${textoClase(isoDeFechaDb(clase.fecha), franjaDeClase(clase).horaInicio, franjaDeClase(clase).horaFin)}. Motivo: ${decision.motivo}`,
      });
      return;
    }
    if (clase.sinAula) {
      throw new HttpError(409, 'Se quedó sin aula: recházala o elige otra desde «Mover clases»');
    }
    const fecha = isoDeFechaDb(clase.fecha);
    const { horaInicio, horaFin } = franjaDeClase(clase);
    const pedido = await prepararPedido(
      {
        seccionId: clase.seccionId,
        horarioId: clase.horarioId ?? undefined,
        fecha,
        horaInicio,
        horaFin,
      },
      { cuentaId: auth.sub },
      tx,
      ahora,
    );
    const contexto = await cargarContexto(pedido, tx, id);
    const espacioIds = clase.espacios.map((e) => e.espacioId);
    validarEspacios(contexto, espacioIds);
    await tx.claseEnFecha.update({
      where: { id },
      data: { ...resolucion, estado: EstadoClaseEnFecha.APROBADA },
    });
    await registrarCambio(tx, auth.sub, pedido, espacioIds, contexto, true);
  });

  void bus.emitir('clase.enFecha', {
    claseEnFechaId: id,
    suceso: decision.decision === 'APROBAR' ? 'APROBADA' : 'RECHAZADA',
  });
  return claseDTO(id, prisma, ahora);
}

/** Coordinación deshace una clase ya aprobada: vuelve el aula habitual y se avisa otra vez. */
export async function anularClaseEnFecha(
  id: string,
  auth: TokenPayload,
  motivo: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClaseEnFechaDTO> {
  const clase = await buscarClase(id, prisma);
  if (clase.estado !== EstadoClaseEnFecha.APROBADA) {
    throw new HttpError(409, 'Solo se puede anular una clase aprobada');
  }
  const fecha = isoDeFechaDb(clase.fecha);
  const { horaInicio, horaFin } = franjaDeClase(clase);
  if (yaTermino(fecha, horaFin, ahora)) throw new HttpError(409, 'Esa clase ya pasó');

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.claseEnFecha.updateMany({
      where: { id, estado: EstadoClaseEnFecha.APROBADA },
      data: {
        estado: EstadoClaseEnFecha.ANULADA,
        resueltaPorId: auth.sub,
        fechaResolucion: ahora,
        motivoRechazo: motivo,
      },
    });
    if (count === 0) throw new HttpError(409, 'La clase ya cambió: recarga la lista');
    await registrarAccionDePersona(tx, {
      tipoEvento: 'DECISION_CLASE_EN_FECHA',
      cuentaId: auth.sub,
      seccionId: clase.seccionId,
      descripcion: `Clase de un solo día anulada: ${nombreDeSeccion(clase.seccion)}. Motivo: ${motivo}`,
      cambios: [
        {
          campo: textoClase(fecha, horaInicio, horaFin),
          anterior: formatearEspacios(espaciosDeClase(clase), 'largo') || 'sin aula',
          nuevo: 'anulada',
        },
      ],
    });
  });

  void bus.emitir('clase.enFecha', { claseEnFechaId: id, suceso: 'ANULADA' });
  return claseDTO(id, prisma, ahora);
}

/** El docente retira su pedido antes de que se resuelva; el espacio queda libre. */
export async function retirarClaseEnFecha(
  id: string,
  cuentaId: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ClaseEnFechaDTO> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);
  const clase = await buscarClase(id, prisma);
  if (clase.docenteId !== docente.id) throw new HttpError(404, 'No encontramos ese pedido');
  const { count } = await prisma.claseEnFecha.updateMany({
    where: { id, estado: EstadoClaseEnFecha.PENDIENTE },
    data: { estado: EstadoClaseEnFecha.RETIRADA, fechaResolucion: ahora },
  });
  if (count === 0) throw new HttpError(409, 'Solo puedes retirar un pedido que sigue pendiente');
  return claseDTO(id, prisma, ahora);
}

/** El actor de una petición: el docente solo actúa sobre sus secciones. */
export async function actorDe(
  auth: TokenPayload,
  prisma: Pick<PrismaClient, 'docente' | 'espacioResponsable'>,
): Promise<ActorClase> {
  if (auth.rol === RolCuenta.JEFATURA_LABORATORIOS) {
    const aCargo = await prisma.espacioResponsable.findMany({
      where: { cuentaId: auth.sub },
      select: { espacioId: true },
    });
    return { cuentaId: auth.sub, espaciosPermitidos: new Set(aCargo.map((r) => r.espacioId)) };
  }
  if (auth.rol !== RolCuenta.DOCENTE) return { cuentaId: auth.sub };
  const docente = await obtenerDocenteDeCuenta(auth.sub, prisma);
  return { cuentaId: auth.sub, docenteId: docente.id };
}

// ---------------------------------------------------------------- Corridas

/**
 * DO-12: el motor asigna por semana y no mira las clases por fecha. Tras una corrida, si una de
 * ellas quedó en un espacio ya tomado (o fuera de servicio), se le busca otro; si no hay, queda
 * marcada «sin aula» y encabeza la bandeja de Coordinación. Nada choca en silencio.
 */
export async function reubicarClasesEnChoque(
  periodo: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<{ reubicadas: number; sinAula: number }> {
  const resumen = { reubicadas: 0, sinAula: 0 };
  const pendientes = (
    await cargarClasesEnFecha(prisma, { desde: isoEnLima(ahora), estados: ESTADOS_CON_RESERVA })
  ).filter(
    (c) =>
      c.seccion.periodo === periodo &&
      !yaTermino(isoDeFechaDb(c.fecha), franjaDeClase(c).horaFin, ahora),
  );

  for (const clase of pendientes) {
    const fecha = isoDeFechaDb(clase.fecha);
    // Un fallo aquí no puede dar por fallida la corrida, que ya guardó sus asignaciones: el
    // verificador sigue señalando el choque.
    const suceso = await conCandadoDeFecha(prisma, fecha, async (tx) => {
      const seccion = await tx.seccion.findUniqueOrThrow({
        where: { id: clase.seccionId },
        include: INCLUIR_SECCION_PEDIDO,
      });
      const { horaInicio, horaFin } = franjaDeClase(clase);
      const pedido = { seccion, horarioId: clase.horarioId, fecha, horaInicio, horaFin };
      const contexto = await cargarContexto(pedido, tx, clase.id);
      const actuales = clase.espacios.map((e) => e.espacio);
      const choca = actuales.some(
        (e) => !e.habilitado || contexto.ocupadas.some((o) => o.espacioIds.includes(e.id)),
      );
      if (!choca && !clase.sinAula) return null;

      const tipo = actuales[0]?.tipo ?? seccion.tipoEspacioRequerido;
      const [opcion] = opcionesDe(contexto, tipo);
      if (!opcion && clase.sinAula) return null;
      await tx.claseEnFechaEspacio.deleteMany({ where: { claseEnFechaId: clase.id } });
      await tx.claseEnFecha.update({
        where: { id: clase.id },
        data: {
          sinAula: !opcion,
          ...(opcion && {
            espacios: { create: opcion.espacioIds.map((espacioId) => ({ espacioId })) },
          }),
        },
      });
      return opcion ? ('REUBICADA' as const) : ('SIN_AULA' as const);
    }).catch((error: unknown) => {
      const tipo = error instanceof Error ? error.name : 'desconocido';
      logger.error({ claseEnFechaId: clase.id, tipo }, 'No se pudo reubicar una clase por fecha');
      return null;
    });
    if (!suceso) continue;
    if (suceso === 'REUBICADA') resumen.reubicadas += 1;
    else resumen.sinAula += 1;
    void bus.emitir('clase.enFecha', { claseEnFechaId: clase.id, suceso });
  }
  return resumen;
}
