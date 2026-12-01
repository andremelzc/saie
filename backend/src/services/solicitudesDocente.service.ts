import { EstadoSolicitud, PrismaClient, SentidoFusion } from '@prisma/client';
import { z } from 'zod';
import { formatearSoftware, normalizarNombreSoftware } from '../lib/software';
import { textoFecha } from '../lib/fechaClase';
import { obtenerDocenteDeCuenta } from './docente.service';
import { listarClasesDeDocente } from './clasesEnFecha.service';

/** DO-06: los cuatro tipos de pedido del docente, en un mismo formato. */
export type TipoSolicitudDocente = 'SOFTWARE' | 'TIPO_AULA' | 'ACCESIBILIDAD' | 'CLASE_DIA';

export interface SolicitudDocenteDTO {
  tipo: TipoSolicitudDocente;
  id: string;
  /** PENDIENTE, APROBADA, RECHAZADA, y en las clases de un día también RETIRADA o ANULADA. */
  estado: string;
  creadaEn: string;
  /** Qué se pidió: “MATLAB R2023b para INF101 Programación I (01)”. */
  resumen: string;
  /** Lo que escribió el docente. */
  motivo: string | null;
  /** Lo que respondió Coordinación: el motivo del rechazo o el resultado de aprobarla. */
  respuesta: string | null;
  fechaRespuesta: string | null;
}

function seccionTexto(s: { codigoSeccion: string; curso: { codigo: string; nombre: string } }) {
  return `${s.curso.codigo} ${s.curso.nombre} (${s.codigoSeccion})`;
}

/**
 * GET /api/v1/docente/solicitudes: software, tipo de aula, aulas en el piso 1 y clases de un día,
 * de la más reciente a la más antigua. Las clases de un día que movió Coordinación no son pedidos
 * del docente y no se incluyen.
 */
export async function listarSolicitudesDocente(
  cuentaId: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<SolicitudDocenteDTO[]> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);
  const seccion = { include: { curso: { select: { codigo: true, nombre: true } } } } as const;

  const [software, fusiones, accesibilidad, clases] = await Promise.all([
    prisma.solicitudSoftware.findMany({
      where: { docenteId: docente.id },
      include: { seccion },
      orderBy: { fechaSolicitud: 'desc' },
      take: 100,
    }),
    prisma.solicitudFusionLaboratorio.findMany({
      where: { docenteId: docente.id },
      include: { seccionTeoria: seccion },
      orderBy: { fechaSolicitud: 'desc' },
      take: 100,
    }),
    prisma.solicitudAccesibilidad.findMany({
      where: { docenteId: docente.id },
      orderBy: { fechaSolicitud: 'desc' },
      take: 20,
    }),
    listarClasesDeDocente(cuentaId, prisma, ahora),
  ]);

  const filas: SolicitudDocenteDTO[] = [
    ...software.map((s) => ({
      tipo: 'SOFTWARE' as const,
      id: s.id,
      estado: s.estado,
      creadaEn: s.fechaSolicitud.toISOString(),
      resumen:
        `${s.softwareId && s.estado === EstadoSolicitud.PENDIENTE ? 'Agregar como requisito ' : ''}` +
        `${formatearSoftware(s)}${s.seccion ? ` para ${seccionTexto(s.seccion)}` : ''}`,
      motivo: s.justificacion,
      respuesta: s.motivoRechazo,
      fechaRespuesta: s.fechaResolucion?.toISOString() ?? null,
    })),
    ...fusiones.map((f) => ({
      tipo: 'TIPO_AULA' as const,
      id: f.id,
      estado: f.estado,
      creadaEn: f.fechaSolicitud.toISOString(),
      resumen: `${
        f.sentido === SentidoFusion.A_TEORIA
          ? 'Dictar todo en aula teórica'
          : 'Dictar todo en laboratorio'
      }: ${seccionTexto(f.seccionTeoria)}`,
      motivo: f.justificacion,
      respuesta: f.motivoRechazo ?? f.resultado,
      fechaRespuesta: f.fechaResolucion?.toISOString() ?? null,
    })),
    ...accesibilidad.map((a) => ({
      tipo: 'ACCESIBILIDAD' as const,
      id: a.id,
      estado: a.estado,
      creadaEn: a.fechaSolicitud.toISOString(),
      resumen: `Aulas en el piso 1${
        a.fechaFin ? ` hasta el ${textoFecha(a.fechaFin.toISOString().slice(0, 10))}` : ''
      }`,
      motivo: a.comentario,
      respuesta: a.motivoRechazo ?? a.resultado,
      fechaRespuesta: a.fechaResolucion?.toISOString() ?? null,
    })),
    ...clases
      .filter((c) => c.pedidaPorDocente)
      .map((c) => ({
        tipo: 'CLASE_DIA' as const,
        id: c.id,
        estado: c.estado,
        creadaEn: c.creadaEn,
        resumen: `${c.tipo === 'RECUPERACION' ? 'Recuperar la clase' : 'Cambiar el aula'} del ${textoFecha(
          c.fecha,
        )}, ${c.horaInicio}–${c.horaFin}: ${c.curso.codigo} ${c.curso.nombre} (${c.codigoSeccion})`,
        motivo: c.motivo,
        respuesta: c.motivoRechazo,
        fechaRespuesta: null,
      })),
  ];

  return filas.sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
}

// ==========================================
// DO-09: el catálogo, antes de pedir un programa
// ==========================================

export const BusquedaCatalogoSchema = z
  .object({
    q: z
      .string({ error: 'Escribe el nombre del programa' })
      .trim()
      .min(2, 'Escribe al menos 2 letras')
      .max(100, 'El texto es muy largo'),
  })
  .strict();

export interface SoftwareDelCatalogoDTO {
  id: string;
  nombre: string;
  version: string;
  categoria: string;
  /** En cuántos laboratorios está instalado. */
  laboratorios: number;
}

/** GET /api/v1/docente/software?q=: los programas activos del catálogo cuyo nombre contiene `q`. */
export async function buscarEnCatalogo(
  q: string,
  prisma: PrismaClient,
): Promise<SoftwareDelCatalogoDTO[]> {
  const texto = normalizarNombreSoftware(q);
  const filas = await prisma.software.findMany({
    where: { activo: true, nombreNormalizado: { contains: texto } },
    select: {
      id: true,
      nombre: true,
      version: true,
      categoria: true,
      _count: { select: { espacios: true } },
    },
    orderBy: [{ nombreNormalizado: 'asc' }, { version: 'desc' }],
    take: 20,
  });
  return filas.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    version: s.version,
    categoria: s.categoria,
    laboratorios: s._count.espacios,
  }));
}
