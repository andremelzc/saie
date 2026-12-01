import { EstadoAsignacion, EstadoClaseEnFecha, Prisma, PrismaClient } from '@prisma/client';
import { marcarAccesibilidad } from '../lib/accesibilidad';
import {
  aFechaDb,
  diaDeISO,
  isoDeFechaDb,
  isoEnLima,
  proximaFechaDeClase,
  sumarDias,
  yaTermino,
} from '../lib/fechaClase';
import { EspacioAsignadoDTO } from '../types/consulta';
import { ClasePublicaEnFechaDTO, SesionDTO } from '../types/portal';

/**
 * DO-12: la única respuesta a “¿dónde es esta clase este día?”. Toda vista que muestre una clase
 * concreta (con fecha) pasa por aquí: la semana sigue siendo la asignación semanal y encima van
 * las clases de un solo día **aprobadas**. Las pendientes solo reservan su espacio.
 */

export const INCLUIR_CLASE_EN_FECHA = {
  seccion: {
    include: {
      curso: true,
      docente: true,
      _count: { select: { matriculas: true } },
    },
  },
  horario: true,
  espacios: { include: { espacio: true } },
} satisfies Prisma.ClaseEnFechaInclude;

export type ClaseConDetalle = Prisma.ClaseEnFechaGetPayload<{
  include: typeof INCLUIR_CLASE_EN_FECHA;
}>;

type Db = Pick<PrismaClient, 'claseEnFecha' | 'asignacion'> | Prisma.TransactionClient;

/** Los estados que reservan un espacio. */
export const ESTADOS_CON_RESERVA: EstadoClaseEnFecha[] = [
  EstadoClaseEnFecha.PENDIENTE,
  EstadoClaseEnFecha.APROBADA,
];

/** Día y hora de la clase: los de su franja semanal o, en una recuperación, los propios. */
export function franjaDeClase(c: ClaseConDetalle) {
  return {
    diaSemana: diaDeISO(isoDeFechaDb(c.fecha)),
    horaInicio: c.horario?.horaInicio ?? c.horaInicio ?? '00:00',
    horaFin: c.horario?.horaFin ?? c.horaFin ?? '00:00',
  };
}

type FilaEspacio = {
  id: string;
  identificador: string;
  tipo: EspacioAsignadoDTO['tipo'];
  pabellon: string;
  piso: number;
  distanciaAscensor: number | null;
};

export function aEspacioAsignado(e: FilaEspacio): EspacioAsignadoDTO {
  return {
    id: e.id,
    identificador: e.identificador,
    tipo: e.tipo,
    pabellon: e.pabellon,
    piso: e.piso,
    ...marcarAccesibilidad({ piso: e.piso, distanciaAscensor: e.distanciaAscensor }),
  };
}

export function espaciosDeClase(c: ClaseConDetalle): EspacioAsignadoDTO[] {
  return c.espacios.map((e) => aEspacioAsignado(e.espacio));
}

export interface FiltroClasesEnFecha {
  desde: string;
  hasta?: string;
  seccionIds?: string[];
  estados?: EstadoClaseEnFecha[];
}

/** Clases de un solo día de secciones activas, por fecha. Por defecto, solo las aprobadas. */
export async function cargarClasesEnFecha(
  db: Db,
  { desde, hasta, seccionIds, estados = [EstadoClaseEnFecha.APROBADA] }: FiltroClasesEnFecha,
): Promise<ClaseConDetalle[]> {
  if (seccionIds && seccionIds.length === 0) return [];
  // Un cliente sin el modelo (dobles de prueba) no tiene clases por fecha.
  const filas = await db.claseEnFecha?.findMany({
    where: {
      fecha: { gte: aFechaDb(desde), ...(hasta && { lte: aFechaDb(hasta) }) },
      estado: { in: estados },
      seccion: { activa: true },
      ...(seccionIds && { seccionId: { in: seccionIds } }),
    },
    include: INCLUIR_CLASE_EN_FECHA,
    orderBy: [{ fecha: 'asc' }, { creadaEn: 'asc' }],
  });
  return filas ?? [];
}

/**
 * Dónde es una clase una fecha: el espacio del cambio aprobado si lo hay y, si no, el de la
 * asignación semanal. `espacios` vacío = ese día no tiene aula.
 */
export async function aulaDeClaseEnFecha(
  seccionId: string,
  horarioId: string,
  fecha: string,
  db: Db,
): Promise<{ espacios: EspacioAsignadoDTO[]; cambio: ClaseConDetalle | null }> {
  const clases = await cargarClasesEnFecha(db, {
    desde: fecha,
    hasta: fecha,
    seccionIds: [seccionId],
  });
  const cambio = clases.find((c) => c.horarioId === horarioId) ?? null;
  if (cambio) return { espacios: espaciosDeClase(cambio), cambio };
  const asignacion = await db.asignacion.findFirst({
    where: { seccionId, estado: EstadoAsignacion.VIGENTE },
    orderBy: { fechaAsignacion: 'desc' },
    include: { espacios: { include: { espacio: true } } },
  });
  return {
    espacios: (asignacion?.espacios ?? []).map((e) => aEspacioAsignado(e.espacio)),
    cambio: null,
  };
}

/**
 * Aplica las clases de un solo día a las sesiones de una persona. Cada sesión se refiere a la
 * próxima vez que se dicta: si ese día tiene un cambio aprobado, `espacios` es el aula de ese día
 * y `cambioEnFecha` guarda la habitual. Las recuperaciones de los próximos 7 días se agregan.
 */
export async function aplicarClasesEnFecha(
  sesiones: SesionDTO[],
  seccionIds: string[],
  db: Db,
  ahora: Date = new Date(),
): Promise<SesionDTO[]> {
  const hoy = isoEnLima(ahora);
  const clases = await cargarClasesEnFecha(db, {
    desde: hoy,
    hasta: sumarDias(hoy, 7),
    seccionIds,
  });
  if (clases.length === 0) return sesiones;

  const conCambios = sesiones.map((sesion) => {
    const fecha = proximaFechaDeClase(sesion, ahora);
    const cambio = clases.find(
      (c) =>
        c.horario &&
        c.seccionId === sesion.seccionId &&
        c.horario.diaSemana === sesion.diaSemana &&
        c.horario.horaInicio === sesion.horaInicio &&
        isoDeFechaDb(c.fecha) === fecha,
    );
    if (!cambio) return sesion;
    return {
      ...sesion,
      espacios: espaciosDeClase(cambio),
      cambioEnFecha: {
        id: cambio.id,
        fecha,
        tipo: 'CAMBIO' as const,
        sinAula: cambio.sinAula,
        espaciosHabituales: sesion.espacios,
      },
    };
  });

  const ultimaFecha = sumarDias(hoy, 6);
  const recuperaciones: SesionDTO[] = clases
    .filter((c) => {
      const fecha = isoDeFechaDb(c.fecha);
      return !c.horarioId && fecha <= ultimaFecha && !yaTermino(fecha, c.horaFin ?? '', ahora);
    })
    .map((c) => ({
      seccionId: c.seccionId,
      codigoCurso: c.seccion.curso.codigo,
      nombreCurso: c.seccion.curso.nombre,
      codigoSeccion: c.seccion.codigoSeccion,
      tipoEspacioRequerido: c.seccion.tipoEspacioRequerido,
      docenteNombre: c.seccion.docente?.nombre ?? null,
      ...franjaDeClase(c),
      espacios: espaciosDeClase(c),
      estadoAsignacion: 'VIGENTE' as const,
      cambioEnFecha: {
        id: c.id,
        fecha: isoDeFechaDb(c.fecha),
        tipo: 'RECUPERACION' as const,
        sinAula: c.sinAula,
        espaciosHabituales: [],
      },
    }));

  return [...conCambios, ...recuperaciones];
}

/** Lo que se publica de una clase de un solo día de una sección. */
export function aClasePublica(c: ClaseConDetalle): ClasePublicaEnFechaDTO {
  return {
    fecha: isoDeFechaDb(c.fecha),
    ...franjaDeClase(c),
    tipo: c.horarioId ? 'CAMBIO' : 'RECUPERACION',
    sinAula: c.sinAula,
    espacios: espaciosDeClase(c),
  };
}

type SesionBase = Pick<SesionDTO, 'diaSemana' | 'horaInicio' | 'horaFin' | 'espacios'> &
  Pick<SesionDTO, 'cambioEnFecha'>;

/**
 * La próxima sesión de una sección contando sus clases por fecha: la franja semanal que toca (con
 * el aula de ese día si cambió) o una recuperación anterior a ella.
 */
export function proximaSesionConFechas(
  proxima: SesionBase | null,
  clases: ClaseConDetalle[],
  ahora: Date,
): SesionBase | null {
  const fechaProxima = proxima ? proximaFechaDeClase(proxima, ahora) : null;
  const recuperacion = clases.find((c) => {
    if (c.horarioId) return false;
    const fecha = isoDeFechaDb(c.fecha);
    const { horaInicio, horaFin } = franjaDeClase(c);
    if (yaTermino(fecha, horaFin, ahora)) return false;
    return !proxima || `${fecha} ${horaInicio}` < `${fechaProxima} ${proxima.horaInicio}`;
  });
  if (recuperacion) {
    return {
      ...franjaDeClase(recuperacion),
      espacios: espaciosDeClase(recuperacion),
      cambioEnFecha: {
        id: recuperacion.id,
        fecha: isoDeFechaDb(recuperacion.fecha),
        tipo: 'RECUPERACION',
        sinAula: recuperacion.sinAula,
        espaciosHabituales: [],
      },
    };
  }
  const cambio = clases.find(
    (c) =>
      proxima &&
      c.horario?.diaSemana === proxima.diaSemana &&
      c.horario.horaInicio === proxima.horaInicio &&
      isoDeFechaDb(c.fecha) === fechaProxima,
  );
  if (!proxima || !cambio) return proxima;
  return {
    ...proxima,
    espacios: espaciosDeClase(cambio),
    cambioEnFecha: {
      id: cambio.id,
      fecha: isoDeFechaDb(cambio.fecha),
      tipo: 'CAMBIO',
      sinAula: cambio.sinAula,
      espaciosHabituales: proxima.espacios,
    },
  };
}

/** Un uso de uno o varios espacios en una fecha concreta. */
export interface OcupacionEnFecha {
  seccionId: string;
  /** Franja semanal que se dicta ahí; `null` en una recuperación. */
  horarioId: string | null;
  /** `null` = la asignación semanal. */
  claseEnFecha: ClaseConDetalle | null;
  asignacionId: string | null;
  espacioIds: string[];
  horaInicio: string;
  horaFin: string;
  /** “Redes (Grupo 2)”, para los mensajes. */
  nombre: string;
}

export const nombreDeSeccion = (s: { codigoSeccion: string; curso: { nombre: string } }): string =>
  `${s.curso.nombre} (sección ${s.codigoSeccion})`;

/**
 * Quién usa cada espacio en una fecha: las asignaciones semanales de ese día (salvo las franjas
 * que ese día se movieron con un cambio aprobado) y las clases de un solo día. Con
 * `incluirPendientes` las pendientes cuentan: su espacio está reservado.
 */
export async function ocupacionEnFecha(
  db: Db,
  fecha: string,
  periodo: string,
  { incluirPendientes = true, excluirClaseIds = [] as string[] } = {},
): Promise<OcupacionEnFecha[]> {
  const dia = diaDeISO(fecha);
  const [asignaciones, clases] = await Promise.all([
    db.asignacion.findMany({
      where: {
        estado: EstadoAsignacion.VIGENTE,
        seccion: { periodo, activa: true, horarios: { some: { diaSemana: dia } } },
      },
      include: {
        espacios: true,
        seccion: { include: { curso: true, horarios: true } },
      },
    }),
    cargarClasesEnFecha(db, {
      desde: fecha,
      hasta: fecha,
      estados: incluirPendientes ? ESTADOS_CON_RESERVA : [EstadoClaseEnFecha.APROBADA],
    }),
  ]);
  const delPeriodo = clases.filter(
    (c) => c.seccion.periodo === periodo && !excluirClaseIds.includes(c.id),
  );
  const movidas = new Set(
    delPeriodo
      .filter((c) => c.estado === EstadoClaseEnFecha.APROBADA && c.horarioId)
      .map((c) => c.horarioId),
  );

  const semanales: OcupacionEnFecha[] = asignaciones.flatMap((a) =>
    a.seccion.horarios
      .filter((h) => h.diaSemana === dia && !movidas.has(h.id))
      .map((h) => ({
        seccionId: a.seccionId,
        horarioId: h.id,
        claseEnFecha: null,
        asignacionId: a.id,
        espacioIds: a.espacios.map((e) => e.espacioId),
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
        nombre: nombreDeSeccion(a.seccion),
      })),
  );
  const porFecha: OcupacionEnFecha[] = delPeriodo.map((c) => ({
    seccionId: c.seccionId,
    horarioId: c.horarioId,
    claseEnFecha: c,
    asignacionId: null,
    espacioIds: c.espacios.map((e) => e.espacioId),
    ...franjaDeClase(c),
    nombre: nombreDeSeccion(c.seccion),
  }));
  return [...semanales, ...porFecha];
}
