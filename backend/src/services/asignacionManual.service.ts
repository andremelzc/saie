import {
  EstadoAsignacion,
  OrigenAsignacion,
  PrismaClient,
  TipoEspacio,
  TipoEventoAuditoria,
} from '@prisma/client';
import { z } from 'zod';
import {
  construirEventoCambio,
  detectarCambioDeEspacios,
  emitirCambiosDeAsignacion,
} from '../events/emisores';
import { formatearEspacio } from '../lib/formatoEspacio';
import { formatearSoftware } from '../lib/software';
import { HttpError } from '../lib/http';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { cumpleRequerimiento } from '../rules/validarSoftware';
import { TokenPayload } from '../types/auth';
import { haySolapamientoHorario } from './disponibilidad.service';
import { cargarContextoEspacios, cargarSeccionInputPorId } from './motor.service';

/** B-02: un espacio que se puede fijar a mano, libre en todas las franjas de la sección. */
export interface OpcionManualDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  tipo: TipoEspacio;
  aforoReal: number;
  /** Programas que la sección exige y el espacio no tiene. */
  faltan: string[];
  /** Si es el espacio que la sección ya tiene. */
  actual: boolean;
}

export interface OpcionesManualDTO {
  seccionId: string;
  alumnosMatriculados: number;
  tipoEspacioRequerido: TipoEspacio;
  opciones: OpcionManualDTO[];
}

export const AsignacionManualSchema = z
  .object({
    espacioIds: z
      .array(z.string().uuid('El espacio indicado no es válido'))
      .min(1, 'Elige al menos un espacio')
      .max(4, 'Como máximo 4 espacios'),
    motivo: z
      .string()
      .trim()
      .min(10, 'Escribe el motivo (al menos 10 caracteres): queda en el Historial')
      .max(500, 'El motivo no puede superar los 500 caracteres'),
    /** Si al espacio le falta capacidad o software, hay que confirmarlo. */
    confirmar: z.boolean().optional(),
  })
  .strict();

export type AsignacionManualInput = z.infer<typeof AsignacionManualSchema>;

/** Espacios habilitados y libres (sin otra sección del periodo) en todas las franjas. */
async function calcularOpciones(seccionId: string, prisma: PrismaClient) {
  const seccion = await cargarSeccionInputPorId(seccionId, prisma);
  if (!seccion) throw new HttpError(404, `La sección con ID '${seccionId}' no existe`);
  if (seccion.horarios.length === 0) {
    throw new HttpError(422, 'La sección no tiene horario: primero hay que cargarlo');
  }
  const { todosLosEspacios } = await cargarContextoEspacios(prisma);
  const [vigentes, actual] = await Promise.all([
    prisma.asignacion.findMany({
      where: {
        estado: EstadoAsignacion.VIGENTE,
        seccionId: { not: seccionId },
        seccion: { periodo: seccion.periodo },
      },
      include: { espacios: true, seccion: { include: { horarios: true } } },
    }),
    prisma.asignacion.findFirst({
      where: { seccionId, estado: EstadoAsignacion.VIGENTE },
      include: { espacios: true },
    }),
  ]);
  const ocupados = new Set<string>();
  for (const a of vigentes) {
    const choca = a.seccion.horarios.some((h) =>
      seccion.horarios.some((f) => haySolapamientoHorario(h, f)),
    );
    if (choca) a.espacios.forEach((e) => ocupados.add(e.espacioId));
  }
  const actuales = new Set(actual?.espacios.map((e) => e.espacioId) ?? []);
  const opciones = todosLosEspacios
    .filter((e) => e.aforoNominal > 0 && !ocupados.has(e.id))
    .map((e) => {
      const instalado = e.softwareInstalado ?? [];
      const faltan =
        e.tipo === TipoEspacio.LABORATORIO ||
        seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO
          ? (seccion.softwareRequerido ?? [])
              .filter((r) => !instalado.some((i) => cumpleRequerimiento(i, r)))
              .map(formatearSoftware)
          : [];
      return {
        id: e.id,
        identificador: e.identificador,
        pabellon: e.pabellon,
        piso: e.piso,
        tipo: e.tipo,
        aforoReal: calcularCapacidadReal(e),
        faltan,
        actual: actuales.has(e.id),
      };
    })
    // Primero los del tipo pedido, luego los que tienen todo y alcanzan, luego por aforo.
    .sort(
      (a, b) =>
        Number(b.tipo === seccion.tipoEspacioRequerido) -
          Number(a.tipo === seccion.tipoEspacioRequerido) ||
        a.faltan.length - b.faltan.length ||
        Number(b.aforoReal >= seccion.alumnosMatriculados) -
          Number(a.aforoReal >= seccion.alumnosMatriculados) ||
        a.aforoReal - b.aforoReal,
    );
  return { seccion, todosLosEspacios, opciones, actual };
}

/** B-02 — GET /api/v1/asignaciones/seccion/:id/manual/opciones */
export async function obtenerOpcionesManual(
  seccionId: string,
  prisma: PrismaClient,
): Promise<OpcionesManualDTO> {
  const { seccion, opciones } = await calcularOpciones(seccionId, prisma);
  return {
    seccionId,
    alumnosMatriculados: seccion.alumnosMatriculados,
    tipoEspacioRequerido: seccion.tipoEspacioRequerido,
    opciones,
  };
}

/**
 * B-02 — POST /api/v1/asignaciones/seccion/:id/manual. Coordinación fija los espacios de una
 * sección con un motivo. Si les falta capacidad o software, exige `confirmar: true`. La asignación
 * queda con `origen: MANUAL` y las corridas no la mueven (salvo que un espacio se deshabilite).
 */
export async function asignarAMano(
  seccionId: string,
  entrada: AsignacionManualInput,
  auth: TokenPayload,
  prisma: PrismaClient,
): Promise<{ asignacionId: string; avisos: string[] }> {
  const { seccion, todosLosEspacios, opciones, actual } = await calcularOpciones(seccionId, prisma);
  const ids = [...new Set(entrada.espacioIds)];
  const elegidos = ids.map((id) => opciones.find((o) => o.id === id));
  if (elegidos.some((e) => !e)) {
    throw new HttpError(
      409,
      'Algún espacio ya no está libre en todas las franjas de la sección (o está deshabilitado): recarga las opciones',
    );
  }
  const espacios = elegidos as OpcionManualDTO[];

  const avisos: string[] = [];
  const aforo = espacios.reduce((t, e) => t + e.aforoReal, 0);
  if (aforo < seccion.alumnosMatriculados) {
    avisos.push(`tiene ${aforo} lugares para ${seccion.alumnosMatriculados} alumnos`);
  }
  const faltan = [...new Set(espacios.flatMap((e) => e.faltan))];
  if (faltan.length > 0) avisos.push(`le falta ${faltan.join(', ')}`);
  if (espacios.some((e) => e.tipo !== seccion.tipoEspacioRequerido)) {
    avisos.push(
      seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO
        ? 'la sección pide laboratorio'
        : 'la sección pide aula teórica',
    );
  }
  if (avisos.length > 0 && !entrada.confirmar) {
    throw new HttpError(409, `Confirma la asignación: ${avisos.join('; ')}.`);
  }

  const nombres = espacios.map((e) => formatearEspacio(e)).join(', ');
  const asignacion = await prisma.$transaction(async (tx) => {
    await tx.asignacion.updateMany({
      where: { seccionId, estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] } },
      data: { estado: EstadoAsignacion.HISTORICA },
    });
    const nueva = await tx.asignacion.create({
      data: {
        seccionId,
        estado: EstadoAsignacion.VIGENTE,
        origen: OrigenAsignacion.MANUAL,
        motivoManual: entrada.motivo,
        espacios: { create: ids.map((espacioId) => ({ espacioId })) },
      },
    });
    await tx.registroAuditoria.create({
      data: {
        tipoEvento: TipoEventoAuditoria.ASIGNACION_MANUAL,
        asignacionId: nueva.id,
        cuentaId: auth.sub,
        origen: 'MANUAL',
        seccionId,
        espaciosIds: ids,
        detalle: `Asignación manual a ${nombres}. Motivo: ${entrada.motivo}${
          avisos.length > 0 ? ` (confirmada aunque ${avisos.join('; ')})` : ''
        }`,
      },
    });
    return nueva;
  });

  // Issue 2.16: el docente se entera si cambió de aula; el aviso sale tras confirmar.
  const previa = actual
    ? {
        estado: actual.estado,
        espacioIds: actual.espacios.map((e) => e.espacioId),
      }
    : null;
  const cambio = detectarCambioDeEspacios(previa, EstadoAsignacion.VIGENTE, ids);
  if (cambio) emitirCambiosDeAsignacion([construirEventoCambio(seccion, cambio, todosLosEspacios)]);

  return { asignacionId: asignacion.id, avisos };
}
