import {
  EstadoAsignacion,
  EstadoPedidoInstalacion,
  Prisma,
  PrismaClient,
  RolCuenta,
  TipoEspacio,
} from '@prisma/client';
import { z } from 'zod';
import { esFechaValida } from '../lib/fechaClase';
import { HttpError } from '../lib/http';
import { TokenPayload } from '../types/auth';
import { PedidoInstalacionDTO } from '../types/pedidoInstalacion';
import { verificarAccesoEspacio } from './acceso.service';
import { registrarDecision } from './auditoriaAcciones.service';
import { formatearEspacio } from '../lib/formatoEspacio';
import { formatearSeccion } from '../lib/formatoNombre';
import { formatearSoftware } from '../lib/software';

/**
 * B-01: Coordinación pide a Jefatura instalar en un laboratorio el software que le falta a una
 * sección en revisión. Jefatura lo ve en “Pendientes” y se da por atendido solo, cuando el
 * laboratorio ya tiene todo lo pedido (al guardar el software en “Cambio de laboratorio”).
 */
export const PedidoInstalacionSchema = z
  .object({
    espacioId: z.string().uuid('El laboratorio indicado no es válido'),
    softwareIds: z
      .array(z.string().uuid('El software indicado no es válido'))
      .min(1, 'Indica al menos un programa')
      .max(30, 'Como máximo 30 programas por pedido'),
    fechaLimite: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha límite debe tener el formato AAAA-MM-DD')
      .refine(esFechaValida, 'La fecha límite no existe')
      .optional(),
    nota: z.string().trim().max(500, 'La nota no puede superar los 500 caracteres').optional(),
  })
  .strict();

export type PedidoInstalacionInput = z.infer<typeof PedidoInstalacionSchema>;

const INCLUIR_PEDIDO = {
  espacio: { include: { softwareInstaladoCatalogo: { select: { softwareId: true } } } },
  seccion: {
    include: {
      curso: true,
      horarios: true,
      _count: { select: { matriculas: true } },
      asignaciones: {
        orderBy: { fechaAsignacion: 'desc' },
        take: 1,
        select: { estado: true },
      },
    },
  },
} satisfies Prisma.PedidoInstalacionInclude;

type PedidoCompleto = Prisma.PedidoInstalacionGetPayload<{ include: typeof INCLUIR_PEDIDO }>;

function aPedidoDTO(
  p: PedidoCompleto,
  software: Map<string, { nombre: string; version: string }>,
): PedidoInstalacionDTO {
  const instalados = new Set(p.espacio.softwareInstaladoCatalogo.map((s) => s.softwareId));
  return {
    id: p.id,
    estado: p.estado,
    creadoEn: p.creadoEn,
    fechaLimite: p.fechaLimite ? p.fechaLimite.toISOString().slice(0, 10) : null,
    fechaAtencion: p.fechaAtencion,
    nota: p.nota,
    espacio: {
      id: p.espacio.id,
      identificador: p.espacio.identificador,
      pabellon: p.espacio.pabellon,
      piso: p.espacio.piso,
    },
    seccion: {
      id: p.seccion.id,
      codigoCurso: p.seccion.curso.codigo,
      nombreCurso: p.seccion.curso.nombre,
      codigoSeccion: p.seccion.codigoSeccion,
      alumnosMatriculados: p.seccion._count.matriculas,
      horarios: p.seccion.horarios.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      })),
      // Si ya tiene aula, el pedido perdió urgencia (aunque sigue sirviendo).
      enRevision: p.seccion.asignaciones[0]?.estado === EstadoAsignacion.ESCALADA,
    },
    software: p.softwareIds.map((id) => ({
      id,
      nombre: software.get(id)?.nombre ?? 'Programa retirado del catálogo',
      version: software.get(id)?.version ?? '',
      instalado: instalados.has(id),
    })),
  };
}

async function nombresSoftware(
  ids: string[],
  db: Pick<PrismaClient, 'software'>,
): Promise<Map<string, { nombre: string; version: string }>> {
  const filas = await db.software.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, nombre: true, version: true },
  });
  return new Map(filas.map((s) => [s.id, { nombre: s.nombre, version: s.version }]));
}

/** POST /api/v1/admin/secciones-escaladas/:id/pedido-instalacion (solo Coordinación). */
export async function crearPedidoInstalacion(
  seccionId: string,
  entrada: PedidoInstalacionInput,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<PedidoInstalacionDTO> {
  const seccion = await prisma.seccion.findUnique({
    where: { id: seccionId },
    include: {
      asignaciones: {
        orderBy: { fechaAsignacion: 'desc' },
        take: 1,
        include: { espacios: { select: { espacioId: true } } },
      },
      curso: { select: { nombre: true } },
    },
  });
  if (!seccion) throw new HttpError(404, `La sección con ID '${seccionId}' no existe`);
  // Dos casos: la sección está sin aula (se elige dónde instalarlo) o ya tiene laboratorio y le
  // falta un programa ahí (alerta de software): entonces solo se puede pedir en el suyo.
  const ultima = seccion.asignaciones[0];
  const enSuLaboratorio =
    ultima?.estado === EstadoAsignacion.VIGENTE &&
    ultima.espacios.some((e) => e.espacioId === entrada.espacioId);
  if (ultima?.estado !== EstadoAsignacion.ESCALADA && !enSuLaboratorio) {
    throw new HttpError(
      409,
      ultima?.estado === EstadoAsignacion.VIGENTE
        ? 'La sección ya tiene laboratorio: solo se puede pedir la instalación en el suyo'
        : 'La sección ya no está en revisión: recarga la lista',
    );
  }

  const lab = await prisma.espacio.findUnique({
    where: { id: entrada.espacioId },
    include: { softwareInstaladoCatalogo: { select: { softwareId: true } } },
  });
  if (!lab || lab.tipo !== TipoEspacio.LABORATORIO || lab.aforoNominal <= 0) {
    throw new HttpError(422, 'El espacio indicado no es un laboratorio donde se dicten clases');
  }

  const ids = [...new Set(entrada.softwareIds)];
  const activos = await prisma.software.count({ where: { id: { in: ids }, activo: true } });
  if (activos !== ids.length) {
    throw new HttpError(422, 'Algún programa no existe o se dio de baja en el catálogo');
  }
  const instalados = new Set(lab.softwareInstaladoCatalogo.map((s) => s.softwareId));
  const faltantes = ids.filter((id) => !instalados.has(id));
  if (faltantes.length === 0) {
    throw new HttpError(409, `${lab.identificador} ya tiene todo lo pedido`);
  }

  const repetido = await prisma.pedidoInstalacion.findFirst({
    where: { seccionId, espacioId: lab.id, estado: EstadoPedidoInstalacion.PENDIENTE },
  });
  if (repetido) {
    throw new HttpError(
      409,
      `Ya hay un pedido pendiente para esta sección en ${lab.identificador}`,
    );
  }

  const pedido = await prisma.pedidoInstalacion.create({
    data: {
      seccionId,
      espacioId: lab.id,
      softwareIds: faltantes,
      fechaLimite: entrada.fechaLimite ? new Date(`${entrada.fechaLimite}T00:00:00Z`) : null,
      nota: entrada.nota || null,
      creadoPorId: auth.sub,
    },
    include: INCLUIR_PEDIDO,
  });
  const software = await nombresSoftware(pedido.softwareIds, prisma);
  // L-05: pedir la instalación a Jefatura es una decisión de Coordinación.
  await registrarDecision(prisma, {
    tipoEvento: 'DECISION_INSTALACION',
    cuentaId: auth.sub,
    seccionId,
    espaciosIds: [lab.id],
    detalle: `Pedido de instalación a Jefatura: ${faltantes
      .map((id) => software.get(id))
      .filter((s): s is { nombre: string; version: string } => !!s)
      .map(formatearSoftware)
      .join(', ')} en ${formatearEspacio(lab, 'largo')} para ${formatearSeccion({
      nombreCurso: seccion.curso.nombre,
      codigoSeccion: seccion.codigoSeccion,
      tipoEspacioRequerido: seccion.tipoEspacioRequerido,
    })}`,
  });
  return aPedidoDTO(pedido, software);
}

/**
 * GET /api/v1/admin/pedidos-instalacion[?estado=]. Jefatura ve solo los de sus laboratorios.
 * Los de fecha límite más cercana primero; sin fecha, al final.
 */
export async function listarPedidosInstalacion(
  estado: EstadoPedidoInstalacion | undefined,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<PedidoInstalacionDTO[]> {
  const pedidos = await prisma.pedidoInstalacion.findMany({
    where: {
      estado: estado ?? EstadoPedidoInstalacion.PENDIENTE,
      ...(auth.rol === RolCuenta.JEFATURA_LABORATORIOS && {
        espacio: { responsables: { some: { cuentaId: auth.sub } } },
      }),
    },
    include: INCLUIR_PEDIDO,
    orderBy: [{ fechaLimite: { sort: 'asc', nulls: 'last' } }, { creadoEn: 'asc' }],
    take: 200,
  });
  const software = await nombresSoftware(
    pedidos.flatMap((p) => p.softwareIds),
    prisma,
  );
  return pedidos.map((p) => aPedidoDTO(p, software));
}

/** PATCH /api/v1/admin/pedidos-instalacion/:id/anular. Jefatura, solo en sus laboratorios. */
export async function anularPedidoInstalacion(
  id: string,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<void> {
  const pedido = await prisma.pedidoInstalacion.findUnique({ where: { id } });
  if (!pedido) throw new HttpError(404, `El pedido con ID '${id}' no existe`);
  await verificarAccesoEspacio(auth, pedido.espacioId, prisma);
  const { count } = await prisma.pedidoInstalacion.updateMany({
    where: { id, estado: EstadoPedidoInstalacion.PENDIENTE },
    data: { estado: EstadoPedidoInstalacion.ANULADO, fechaAtencion: new Date() },
  });
  if (count === 0) throw new HttpError(409, 'Solo se anula un pedido que sigue pendiente');
}

/**
 * Tras guardar el software de un laboratorio: los pedidos pendientes que ya quedaron cubiertos
 * pasan a ATENDIDO. Va dentro de la misma transacción que el cambio de software.
 */
export async function atenderPedidosCubiertos(
  laboratorioId: string,
  tx: Pick<Prisma.TransactionClient, 'pedidoInstalacion' | 'espacioSoftware'>,
): Promise<number> {
  const pendientes = await tx.pedidoInstalacion.findMany({
    where: { espacioId: laboratorioId, estado: EstadoPedidoInstalacion.PENDIENTE },
    select: { id: true, softwareIds: true },
  });
  if (pendientes.length === 0) return 0;
  const instalados = new Set(
    (
      await tx.espacioSoftware.findMany({
        where: { espacioId: laboratorioId },
        select: { softwareId: true },
      })
    ).map((s) => s.softwareId),
  );
  const cubiertos = pendientes
    .filter((p) => p.softwareIds.every((id) => instalados.has(id)))
    .map((p) => p.id);
  if (cubiertos.length === 0) return 0;
  const { count } = await tx.pedidoInstalacion.updateMany({
    where: { id: { in: cubiertos } },
    data: { estado: EstadoPedidoInstalacion.ATENDIDO, fechaAtencion: new Date() },
  });
  return count;
}
