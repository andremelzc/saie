import {
  EstadoAsignacion,
  EstadoIncidencia,
  Prisma,
  PrismaClient,
  TipoEspacio,
} from '@prisma/client';
import { z } from 'zod';
import { esUrgente, instanteEnLima, proximaFechaDeClase } from '../lib/fechaClase';
import { HttpError } from '../lib/http';
import { TokenPayload } from '../types/auth';
import { FiltrosIncidencias, IncidenciaAdminDTO, ProximaClaseDTO } from '../types/incidencias';
import { registrarCambioLaboratorio } from './cambioLaboratorio.service';
import { obtenerPeriodoVigente } from './periodo.service';

const INCLUIR_INCIDENCIA = {
  espacio: true,
  docente: true,
  // Issue 7.19: solo si hay foto; los bytes se piden aparte.
  imagen: { select: { id: true } },
  asignacion: { include: { seccion: { include: { curso: true } } } },
} satisfies Prisma.IncidenciaInclude;

type IncidenciaConDetalle = Prisma.IncidenciaGetPayload<{ include: typeof INCLUIR_INCIDENCIA }>;

function aIncidenciaDTO(i: IncidenciaConDetalle): IncidenciaAdminDTO {
  return {
    id: i.id,
    identificadorSeguimiento: i.identificadorSeguimiento,
    tipo: i.tipo,
    prioridad: i.prioridad,
    estado: i.estado,
    descripcion: i.descripcion,
    evidencia: i.evidencia,
    tieneImagen: Boolean(i.imagen),
    fechaReporte: i.fechaReporte,
    comentarioCierre: i.comentarioCierre,
    fechaCierre: i.fechaCierre,
    espacio: {
      id: i.espacio.id,
      identificador: i.espacio.identificador,
      pabellon: i.espacio.pabellon,
      piso: i.espacio.piso,
      tipo: i.espacio.tipo,
      aforoNominal: i.espacio.aforoNominal,
      pcsMalogradas: i.espacio.pcsMalogradas,
    },
    docente: { codigo: i.docente.codigoDocente, nombre: i.docente.nombre },
    asignacion: {
      id: i.asignacionId,
      codigoCurso: i.asignacion.seccion.curso.codigo,
      nombreCurso: i.asignacion.seccion.curso.nombre,
      codigoSeccion: i.asignacion.seccion.codigoSeccion,
    },
  };
}

/**
 * Issue 7.6 / F-02: incidencias reportadas por docentes. Jefatura es el soporte técnico de todos
 * los espacios y ve todas, de laboratorios y de aulas teóricas (antes solo las de sus
 * laboratorios, y las de aulas no le llegaban a nadie). Por defecto, las pendientes.
 * Orden: mayor prioridad primero y, a igual prioridad, las más antiguas primero.
 */
export async function listarIncidencias(
  filtros: FiltrosIncidencias,
  auth: TokenPayload,
  db: Pick<PrismaClient, 'incidencia' | 'asignacion' | 'periodo'>,
  ahora: Date = new Date(),
): Promise<IncidenciaAdminDTO[]> {
  const pagina = filtros.pagina ?? 1;
  const limite = filtros.limite ?? 50;

  const incidencias = await db.incidencia.findMany({
    where: {
      estado: filtros.estado ?? EstadoIncidencia.PENDIENTE,
      ...(filtros.prioridad && { prioridad: filtros.prioridad }),
      ...(filtros.espacioId && { espacioId: filtros.espacioId }),
    },
    include: INCLUIR_INCIDENCIA,
    orderBy: { fechaReporte: 'asc' },
    skip: (pagina - 1) * limite,
    take: limite,
  });

  const peso = { ALTA: 0, MEDIA: 1, BAJA: 2 } as const;
  const proximas = await proximasClases(
    [...new Set(incidencias.map((i) => i.espacioId))],
    db,
    ahora,
  );
  const dtos = incidencias.map((i) => ({
    ...aIncidenciaDTO(i),
    proximaClase:
      i.estado === EstadoIncidencia.PENDIENTE ? (proximas.get(i.espacioId) ?? null) : null,
  }));
  // J-20: la urgencia real la da la próxima clase en el espacio; después, la prioridad.
  const cuando = (d: IncidenciaAdminDTO) => d.proximaClase?.inicio ?? '9999';
  return dtos.sort(
    (a, b) =>
      Number(Boolean(b.proximaClase?.urgente)) - Number(Boolean(a.proximaClase?.urgente)) ||
      peso[a.prioridad] - peso[b.prioridad] ||
      cuando(a).localeCompare(cuando(b)),
  );
}

/**
 * J-20: la próxima clase de cada espacio en los próximos 7 días (por su horario semanal), y si
 * empieza en menos de dos horas o ya empezó.
 */
async function proximasClases(
  espacioIds: string[],
  db: Pick<PrismaClient, 'asignacion' | 'periodo'>,
  ahora: Date,
): Promise<Map<string, ProximaClaseDTO>> {
  const resultado = new Map<string, ProximaClaseDTO>();
  const periodo = espacioIds.length > 0 ? await obtenerPeriodoVigente(db) : null;
  if (!periodo) return resultado;
  const asignaciones = await db.asignacion.findMany({
    where: {
      estado: EstadoAsignacion.VIGENTE,
      seccion: { periodo, activa: true },
      espacios: { some: { espacioId: { in: espacioIds } } },
    },
    include: { espacios: true, seccion: { include: { curso: true, horarios: true } } },
  });
  for (const a of asignaciones) {
    for (const h of a.seccion.horarios) {
      const fecha = proximaFechaDeClase(h, ahora);
      const inicio = instanteEnLima(fecha, h.horaInicio).toISOString();
      for (const { espacioId } of a.espacios) {
        const actual = resultado.get(espacioId);
        if (actual && actual.inicio <= inicio) continue;
        resultado.set(espacioId, {
          inicio,
          fecha,
          horaInicio: h.horaInicio,
          horaFin: h.horaFin,
          nombreCurso: a.seccion.curso.nombre,
          codigoSeccion: a.seccion.codigoSeccion,
          tipoEspacioRequerido: a.seccion.tipoEspacioRequerido,
          urgente: esUrgente(fecha, h.horaInicio, ahora),
        });
      }
    }
  }
  return resultado;
}

export const CerrarIncidenciaSchema = z
  .object({
    estado: z.enum([EstadoIncidencia.RESUELTA, EstadoIncidencia.DESCARTADA], {
      error: 'El estado debe ser RESUELTA o DESCARTADA',
    }),
    comentario: z
      .string({ error: 'El comentario de cierre es requerido' })
      .trim()
      .min(3, 'El comentario de cierre debe tener al menos 3 caracteres')
      .max(1000, 'El comentario de cierre no puede superar los 1000 caracteres'),
    /**
     * J-08: al resolver, el número de PCs fuera de servicio con el que queda el laboratorio
     * («Marcar 1 PC fuera de servicio y cerrar»). Se guarda junto con el cierre.
     */
    pcsMalogradas: z
      .number({ error: 'pcsMalogradas debe ser un número entero' })
      .int('pcsMalogradas debe ser un número entero')
      .min(0, 'pcsMalogradas no puede ser negativo')
      .optional(),
  })
  .strict()
  .refine((e) => e.pcsMalogradas === undefined || e.estado === EstadoIncidencia.RESUELTA, {
    message: 'Solo se cambia el laboratorio al resolver la incidencia',
    path: ['pcsMalogradas'],
  });

export type CerrarIncidenciaInput = z.infer<typeof CerrarIncidenciaSchema>;

/**
 * Issue 7.6 / F-02: Jefatura resuelve o descarta una incidencia pendiente, con comentario de
 * cierre, en cualquier espacio (laboratorio o aula teórica). Una ya cerrada responde 409.
 */
export async function cerrarIncidencia(
  incidenciaId: string,
  entrada: CerrarIncidenciaInput,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<IncidenciaAdminDTO> {
  if (entrada.pcsMalogradas !== undefined) {
    // J-08: el laboratorio y la incidencia cambian juntos, o ninguno.
    const incidencia = await prisma.incidencia.findUnique({
      where: { id: incidenciaId },
      include: { espacio: true },
    });
    if (!incidencia) throw new HttpError(404, `La incidencia con ID '${incidenciaId}' no existe`);
    if (incidencia.estado !== EstadoIncidencia.PENDIENTE) {
      throw new HttpError(409, 'La incidencia ya fue cerrada');
    }
    if (incidencia.espacio.tipo !== TipoEspacio.LABORATORIO) {
      throw new HttpError(422, 'Solo un laboratorio tiene PCs que marcar fuera de servicio');
    }
    await registrarCambioLaboratorio(
      incidencia.espacioId,
      {
        pcsMalogradas: entrada.pcsMalogradas,
        cerrarIncidencias: { ids: [incidencia.id], comentario: entrada.comentario },
      },
      auth,
      prisma,
    );
    const cerrada = await prisma.incidencia.findUniqueOrThrow({
      where: { id: incidencia.id },
      include: INCLUIR_INCIDENCIA,
    });
    return aIncidenciaDTO(cerrada);
  }
  return prisma.$transaction(async (tx) => {
    const incidencia = await tx.incidencia.findUnique({ where: { id: incidenciaId } });
    if (!incidencia) {
      throw new HttpError(404, `La incidencia con ID '${incidenciaId}' no existe`);
    }

    if (incidencia.estado !== EstadoIncidencia.PENDIENTE) {
      throw new HttpError(409, 'La incidencia ya fue cerrada');
    }

    const cerrada = await tx.incidencia.update({
      where: { id: incidencia.id },
      data: {
        estado: entrada.estado,
        comentarioCierre: entrada.comentario,
        fechaCierre: new Date(),
      },
      include: INCLUIR_INCIDENCIA,
    });

    return aIncidenciaDTO(cerrada);
  });
}
