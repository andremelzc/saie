import { logger } from '../lib/logger';
import { DiaSemana, EstadoAsignacion, PrismaClient, TipoEspacio } from '@prisma/client';
import { agruparClases, encabezadoGrupo, etiquetaTipoClase } from '../lib/clasesAgrupadas';
import { diaYMinutosEnLima } from '../lib/horario';
import { obtenerPeriodoVigente } from '../services/periodo.service';
import { ClienteTelegram } from './cliente';
import { ColaEnvios, colaEnvios } from './cola';
import { enviarConReintentos } from './notificador';
import { formatearEspacio } from '../lib/formatoEspacio';
import { isoDeFechaDb, sumarDias } from '../lib/fechaClase';
import {
  cargarClasesEnFecha,
  ClaseConDetalle,
  espaciosDeClase,
  franjaDeClase,
} from '../services/aulaEnFecha.service';

const ZONA_HORARIA = 'America/Lima';

const NOMBRE_DIA: Record<DiaSemana, string> = {
  LUNES: 'Lunes',
  MARTES: 'Martes',
  MIERCOLES: 'Miércoles',
  JUEVES: 'Jueves',
  VIERNES: 'Viernes',
  SABADO: 'Sábado',
  DOMINGO: 'Domingo',
};

export interface ClaseDelDia {
  horaInicio: string;
  horaFin: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  /** Teoría (`AULA_TEORICA`) o laboratorio (`LABORATORIO`). */
  tipoEspacioRequerido: TipoEspacio;
  /** Vacío si la sección todavía no tiene un aula vigente. */
  espacios: string[];
}

export interface ResumenDiario {
  destinatarios: number;
  enviados: number;
  /** Vinculados que no tienen clases ese día: no reciben nada. */
  sinClases: number;
  desactivados: number;
  fallidos: number;
}

export interface DependenciasResumen {
  prisma: PrismaClient;
  cliente: ClienteTelegram;
  cola?: ColaEnvios;
  esperar?: (ms: number) => Promise<void>;
}

/** Fecha de calendario en Lima como `AAAA-MM-DD`. */
export function fechaEnLima(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instante);
}

/**
 * Texto del resumen. Solo clases, aulas y horarios: nunca datos de salud ni movilidad (RNF-11).
 * Las clases van agrupadas por curso y grupo, con su tipo (Issue 3.62).
 */
export function formatearResumenDiario(
  dia: DiaSemana,
  fecha: string,
  clases: ClaseDelDia[],
  manana: string[] = [],
): string {
  const [, mes, diaDelMes] = fecha.split('-');
  const lineas = agruparClases(clases).flatMap((grupo) => [
    '',
    encabezadoGrupo(grupo),
    ...grupo.clases.map(
      (c) =>
        `   ${etiquetaTipoClase(c.tipoEspacioRequerido)}: ${c.horaInicio}-${c.horaFin}  ` +
        (c.espacios.length > 0 ? c.espacios.join(', ') : 'aula por confirmar'),
    ),
  ]);
  const hoy =
    clases.length > 0
      ? [`Tus clases de hoy, ${NOMBRE_DIA[dia]} ${diaDelMes}/${mes}`, ...lineas]
      : [`Hoy, ${NOMBRE_DIA[dia]} ${diaDelMes}/${mes}, no tienes clases.`];
  // DO-12: el aviso del día anterior.
  const aviso = manana.length > 0 ? ['', 'Mañana, atención:', ...manana] : [];
  return [...hoy, ...aviso].join('\n');
}

const nombresDe = (c: ClaseConDetalle): string[] =>
  espaciosDeClase(c).map((e) => formatearEspacio(e));

/** DO-12: “• Redes, 18:00: cambia de aula a Lab 04 · Nuevo”. */
function lineaDeManana(c: ClaseConDetalle): string {
  const lugar = nombresDe(c).join(', ') || 'aula por confirmar';
  const que = c.horarioId ? 'cambia de aula a' : 'recuperación en';
  return `• ${c.seccion.curso.nombre}, ${franjaDeClase(c).horaInicio}: ${que} ${lugar}`;
}

/**
 * Issue 3.27: envía a cada alumno con Telegram vinculado y con clases hoy (hora de Lima) un
 * resumen de sus clases, aulas y horarios. Quien no tiene clases no recibe nada.
 *
 * Idempotente: antes de enviar se "reclama" el día en `fecha_ultimo_resumen` con una
 * actualización condicional; si otra ejecución ya lo reclamó, esta lo omite. Si el envío
 * falla se restaura el valor anterior, para que una nueva ejecución pueda reintentarlo.
 */
export async function enviarResumenesDiarios(
  { prisma, cliente, cola = colaEnvios, esperar }: DependenciasResumen,
  ahora: Date = new Date(),
): Promise<ResumenDiario> {
  const resumen: ResumenDiario = {
    destinatarios: 0,
    enviados: 0,
    sinClases: 0,
    desactivados: 0,
    fallidos: 0,
  };

  const periodo = await obtenerPeriodoVigente(prisma);
  if (!periodo) return resumen;

  const { dia } = diaYMinutosEnLima(ahora);
  const fecha = fechaEnLima(ahora);
  const hoy = new Date(`${fecha}T00:00:00.000Z`);
  const conClasesHoy = { periodo, activa: true, horarios: { some: { diaSemana: dia } } };
  // DO-12: las clases de un solo día aprobadas para hoy y mañana.
  const fechaManana = sumarDias(fecha, 1);
  const especiales = await cargarClasesEnFecha(prisma, { desde: fecha, hasta: fechaManana });
  const idsEspeciales = [...new Set(especiales.map((c) => c.seccionId))];

  const vinculaciones = await prisma.vinculacionTelegram.findMany({
    where: {
      activo: true,
      OR: [{ fechaUltimoResumen: null }, { fechaUltimoResumen: { lt: hoy } }],
      alumno: {
        matriculas: {
          some:
            idsEspeciales.length > 0
              ? { OR: [{ seccion: conClasesHoy }, { seccionId: { in: idsEspeciales } }] }
              : { seccion: conClasesHoy },
        },
      },
    },
    select: {
      id: true,
      chatId: true,
      fechaUltimoResumen: true,
      alumno: {
        select: {
          matriculas: {
            where:
              idsEspeciales.length > 0
                ? { OR: [{ seccion: conClasesHoy }, { seccionId: { in: idsEspeciales } }] }
                : { seccion: conClasesHoy },
            select: {
              seccionId: true,
              seccion: {
                select: {
                  codigoSeccion: true,
                  tipoEspacioRequerido: true,
                  curso: { select: { codigo: true, nombre: true } },
                  horarios: {
                    where: { diaSemana: dia },
                    select: { id: true, horaInicio: true, horaFin: true },
                  },
                  asignaciones: {
                    where: { estado: EstadoAsignacion.VIGENTE },
                    orderBy: { fechaAsignacion: 'desc' },
                    take: 1,
                    select: {
                      espacios: {
                        select: {
                          espacio: {
                            select: { identificador: true, pabellon: true, piso: true },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  resumen.destinatarios = vinculaciones.length;

  for (const vinculacion of vinculaciones) {
    const matriculas = vinculacion.alumno.matriculas;
    const suyas = especiales.filter((c) => matriculas.some((m) => m.seccionId === c.seccionId));
    const deHoy = suyas.filter((c) => isoDeFechaDb(c.fecha) === fecha);
    const clases: ClaseDelDia[] = matriculas.flatMap(({ seccion }) =>
      seccion.horarios.map((h) => {
        // DO-12: si hoy esa franja se movió, vale el aula de hoy.
        const cambio = deHoy.find((c) => c.horarioId === h.id);
        return {
          horaInicio: h.horaInicio,
          horaFin: h.horaFin,
          codigoCurso: seccion.curso.codigo,
          nombreCurso: seccion.curso.nombre,
          codigoSeccion: seccion.codigoSeccion,
          tipoEspacioRequerido: seccion.tipoEspacioRequerido,
          espacios: cambio
            ? nombresDe(cambio)
            : (seccion.asignaciones[0]?.espacios ?? []).map((e) => formatearEspacio(e.espacio)),
        };
      }),
    );
    for (const c of deHoy.filter((x) => !x.horarioId)) {
      clases.push({
        ...franjaDeClase(c),
        codigoCurso: c.seccion.curso.codigo,
        nombreCurso: c.seccion.curso.nombre,
        codigoSeccion: c.seccion.codigoSeccion,
        tipoEspacioRequerido: c.seccion.tipoEspacioRequerido,
        espacios: nombresDe(c),
      });
    }
    clases.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
    const manana = suyas.filter((c) => isoDeFechaDb(c.fecha) === fechaManana).map(lineaDeManana);

    if (clases.length === 0 && manana.length === 0) {
      resumen.sinClases++;
      continue;
    }

    // Reclamar el día: solo una ejecución puede enviar el resumen de hoy a esta vinculación.
    const { count } = await prisma.vinculacionTelegram.updateMany({
      where: {
        id: vinculacion.id,
        OR: [{ fechaUltimoResumen: null }, { fechaUltimoResumen: { lt: hoy } }],
      },
      data: { fechaUltimoResumen: hoy },
    });
    if (count === 0) continue;

    const resultado = await enviarConReintentos(
      cliente,
      vinculacion.chatId,
      formatearResumenDiario(dia, fecha, clases, manana),
      cola,
      esperar,
    );

    if (resultado === 'ENVIADO') {
      resumen.enviados++;
      continue;
    }

    if (resultado === 'BLOQUEADO') {
      await prisma.vinculacionTelegram.updateMany({
        where: { id: vinculacion.id },
        data: { activo: false, fechaBaja: new Date() },
      });
      resumen.desactivados++;
      logger.warn(
        { vinculacionId: vinculacion.id },
        'Vinculación de Telegram desactivada: el alumno bloqueó el bot',
      );
    } else {
      // No se pudo enviar: se libera el día para que otra ejecución lo reintente.
      await prisma.vinculacionTelegram.updateMany({
        where: { id: vinculacion.id },
        data: { fechaUltimoResumen: vinculacion.fechaUltimoResumen },
      });
      resumen.fallidos++;
      logger.error({ vinculacionId: vinculacion.id }, 'No se pudo enviar el resumen por Telegram');
    }
  }

  return resumen;
}
