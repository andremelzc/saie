import { EstadoIncidencia, Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { TokenPayload } from '../types/auth';
import { FiltrosIncidencias, IncidenciaAdminDTO } from '../types/incidencias';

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
  db: Pick<PrismaClient, 'incidencia'>,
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
  return incidencias.map(aIncidenciaDTO).sort((a, b) => peso[a.prioridad] - peso[b.prioridad]);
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
  })
  .strict();

export type CerrarIncidenciaInput = z.infer<typeof CerrarIncidenciaSchema>;

/**
 * Issue 7.6 / F-02: Jefatura resuelve o descarta una incidencia pendiente, con comentario de
 * cierre, en cualquier espacio (laboratorio o aula teórica). Una ya cerrada responde 409.
 */
export async function cerrarIncidencia(
  incidenciaId: string,
  entrada: CerrarIncidenciaInput,
  auth: TokenPayload,
  prisma: Pick<PrismaClient, '$transaction'>,
): Promise<IncidenciaAdminDTO> {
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
