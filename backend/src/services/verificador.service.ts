import {
  EstadoAlerta,
  EstadoAsignacion,
  OrigenAsignacion,
  PrismaClient,
  TipoAlerta,
  TipoEventoAuditoria,
} from '@prisma/client';
import { emitirAlertasCreadas } from '../events/emisores';
import { logger } from '../lib/logger';
import {
  AsignacionVerificable,
  REGLAS_VERIFICACION,
  ResultadoVerificacion,
  verificarCorrida,
  ViolacionVerificacion,
} from '../rules/verificadorCorrida';
import {
  cargarClasesEnFecha,
  ESTADOS_CON_RESERVA,
  franjaDeClase,
  nombreDeSeccion,
  ocupacionEnFecha,
} from './aulaEnFecha.service';
import { isoDeFechaDb, isoEnLima, seCruzanHoras, textoFecha } from '../lib/fechaClase';
import { AlertaRegistradaDTO } from '../types/alertas';
import {
  reevaluarAlertasDeEspacio,
  registrarAlertaDesdeDeteccion,
  TIPOS_CON_CAUSA,
} from './alerta.service';
import { afectadasPorCausaActual } from './deteccionAlertas.service';
import { cargarContextoEspacios } from './motor.service';
import { mapearSoftwareRequerido } from './software.service';

/**
 * Issue 2.17 — Verificación posterior a la corrida.
 *
 * Arma las entradas de la regla pura `verificarCorrida` a partir del estado persistido y la
 * registra en la auditoría. Se ejecuta sobre las asignaciones VIGENTE y ESCALADA del periodo
 * completo: así el modo por sección también detecta dobles reservas cruzadas con otras secciones.
 */
export async function verificarCorridaPeriodo(
  periodo: string,
  prisma: PrismaClient,
  corridaId?: string,
): Promise<ResultadoVerificacion> {
  const [contexto, asignacionesDb] = await Promise.all([
    cargarContextoEspacios(prisma),
    prisma.asignacion.findMany({
      where: {
        seccion: { periodo },
        estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
      },
      include: {
        espacios: true,
        seccion: {
          include: {
            horarios: true,
            matriculas: true,
            softwareRequerido: { include: { software: true } },
          },
        },
      },
    }),
  ]);

  const asignaciones: AsignacionVerificable[] = asignacionesDb.map((asignacion) => ({
    id: asignacion.id,
    seccionId: asignacion.seccionId,
    codigoSeccion: asignacion.seccion.codigoSeccion,
    estado: asignacion.estado,
    espacioIds: asignacion.espacios.map((e) => e.espacioId),
    motivoEscalamiento: asignacion.motivoEscalamiento,
    manual: asignacion.origen === OrigenAsignacion.MANUAL,
    alumnosMatriculados: asignacion.seccion.matriculas.length,
    tipoEspacioRequerido: asignacion.seccion.tipoEspacioRequerido,
    softwareRequerido: mapearSoftwareRequerido(asignacion.seccion.softwareRequerido),
    horarios: asignacion.seccion.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
  }));

  const verificacion = verificarCorrida({
    asignaciones,
    espacios: contexto.todosLosEspacios,
    obtenerVecinosContiguos: contexto.obtenerVecinos,
    porFecha: await revisarClasesEnFecha(periodo, prisma),
  });

  await registrarVerificacionEnAuditoria(verificacion, prisma, corridaId);
  await reabrirAlertasPorVerificacion(verificacion, asignacionesDb, prisma);
  await cerrarAlertasSinCausa(prisma);

  return verificacion;
}

/**
 * DO-12: ningún espacio con dos clases la misma fecha y hora. Revisa cada clase de un solo día por
 * delante contra lo que se dicta ese día; sin ninguna, la regla no aparece.
 */
async function revisarClasesEnFecha(periodo: string, prisma: PrismaClient) {
  const clases = (
    await cargarClasesEnFecha(prisma, {
      desde: isoEnLima(new Date()),
      estados: ESTADOS_CON_RESERVA,
    })
  ).filter((c) => c.seccion.periodo === periodo && !c.sinAula);
  if (clases.length === 0) return undefined;

  const violaciones: ViolacionVerificacion[] = [];
  for (const clase of clases) {
    const fecha = isoDeFechaDb(clase.fecha);
    const franja = franjaDeClase(clase);
    const usos = await ocupacionEnFecha(prisma, fecha, periodo, { excluirClaseIds: [clase.id] });
    const choque = usos.find(
      (u) =>
        // Su propia franja semanal es la que se mueve.
        !(!u.claseEnFecha && u.horarioId === clase.horarioId) &&
        seCruzanHoras(u, franja) &&
        clase.espacios.some((e) => u.espacioIds.includes(e.espacioId)),
    );
    if (!choque) continue;
    violaciones.push({
      regla: REGLAS_VERIFICACION.SIN_CHOQUES_POR_FECHA,
      asignacionId: choque.asignacionId ?? clase.id,
      seccionId: clase.seccionId,
      codigoSeccion: clase.seccion.codigoSeccion,
      detalle: `La clase del ${textoFecha(fecha)} de ${nombreDeSeccion(clase.seccion)} comparte espacio con ${choque.nombre}.`,
    });
  }
  return { revisadas: clases.length, violaciones };
}

/**
 * AC-03: si la comprobación encuentra software faltante o capacidad insuficiente, vuelve a abrir
 * la alerta del espacio (o crea una nueva), aunque alguien la haya marcado como resuelta. Así
 * ningún incumplimiento queda sin una alerta visible. Un fallo aquí no tumba la verificación.
 */
async function reabrirAlertasPorVerificacion(
  verificacion: ResultadoVerificacion,
  asignacionesDb: { id: string; espacios: { espacioId: string }[] }[],
  prisma: PrismaClient,
): Promise<void> {
  const tipoPorRegla: Partial<Record<string, TipoAlerta>> = {
    [REGLAS_VERIFICACION.SOFTWARE_COMPLETO]: TipoAlerta.SOFTWARE,
    [REGLAS_VERIFICACION.CAPACIDAD_SUFICIENTE]: TipoAlerta.CAPACIDAD,
  };
  const espaciosPorAsignacion = new Map(
    asignacionesDb.map((a) => [a.id, a.espacios.map((e) => e.espacioId)]),
  );
  const pares = new Map<string, { espacioId: string; tipo: TipoAlerta }>();
  for (const regla of verificacion.reglas) {
    const tipo = tipoPorRegla[regla.regla];
    if (!tipo) continue;
    for (const v of regla.violaciones) {
      for (const espacioId of espaciosPorAsignacion.get(v.asignacionId) ?? []) {
        pares.set(`${tipo}:${espacioId}`, { espacioId, tipo });
      }
    }
  }
  if (pares.size === 0) return;

  try {
    const creadas: AlertaRegistradaDTO[] = [];
    for (const { espacioId, tipo } of pares.values()) {
      const alerta = await prisma.$transaction(async (tx) => {
        const afectadas = await afectadasPorCausaActual(espacioId, tipo, tx);
        if (afectadas.length === 0) return null;
        const espacio = await tx.espacio.findUnique({
          where: { id: espacioId },
          select: { identificador: true },
        });
        return registrarAlertaDesdeDeteccion(
          tipo,
          espacioId,
          espacio?.identificador ?? espacioId,
          afectadas,
          tx,
        );
      });
      if (alerta?.creada) creadas.push(alerta);
    }
    emitirAlertasCreadas(creadas);
  } catch (error: unknown) {
    logger.warn(
      { causa: error instanceof Error ? error.name : 'desconocido' },
      'No se pudieron reabrir las alertas de la verificación',
    );
  }
}

/**
 * F-05: tras una corrida, las secciones pueden haber dejado el espacio de una alerta pendiente.
 * Se reevalúan las alertas de software, de capacidad y de espacio deshabilitado que siguen abiertas: las que ya no tienen
 * asignaciones afectadas se cierran solas. Un fallo aquí no tumba la verificación.
 */
async function cerrarAlertasSinCausa(prisma: PrismaClient): Promise<void> {
  try {
    const espacios = await prisma.alerta.findMany({
      where: {
        estado: EstadoAlerta.PENDIENTE,
        tipo: { in: TIPOS_CON_CAUSA },
      },
      select: { espacioId: true },
      distinct: ['espacioId'],
    });
    for (const { espacioId } of espacios) {
      await prisma.$transaction((tx) =>
        reevaluarAlertasDeEspacio(espacioId, 'las secciones del espacio se reasignaron', null, tx),
      );
    }
  } catch (error: unknown) {
    logger.warn(
      { causa: error instanceof Error ? error.name : 'desconocido' },
      'No se pudieron reevaluar las alertas tras la verificación',
    );
  }
}

/**
 * Deja constancia del resultado en `registros_auditoria` con un único asiento por corrida, para
 * que la trazabilidad responda "¿cómo sabemos que la corrida quedó correcta?".
 */
async function registrarVerificacionEnAuditoria(
  verificacion: ResultadoVerificacion,
  prisma: PrismaClient,
  corridaId?: string,
): Promise<void> {
  const etiquetaCorrida = corridaId ? ` (corrida ${corridaId})` : '';
  const detalle = verificacion.conforme
    ? `Verificación conforme${etiquetaCorrida}: ${verificacion.totalRevisadas} asignaciones revisadas sin violaciones.`
    : `Verificación con ${verificacion.totalViolaciones} violación(es)${etiquetaCorrida}: ${verificacion.reglas
        .filter((r) => r.violaciones.length > 0)
        .map((r) => `${r.regla} (${r.violaciones.length})`)
        .join(', ')}.`;

  await prisma.registroAuditoria.create({
    data: {
      tipoEvento: TipoEventoAuditoria.VERIFICACION,
      corridaId: corridaId ?? null,
      detalle,
    },
  });
}
