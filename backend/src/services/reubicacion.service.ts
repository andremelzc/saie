import { EstadoAlerta, EstadoAsignacion, PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import { TokenPayload } from '../types/auth';
import { conVerificacionUnica, ejecutarAsignacionADemanda } from './asignacionDemanda.service';
import { reevaluarAlertasDeEspacio } from './alerta.service';
import { ResultadoSeccionDTO } from '../types/asignacionDemanda';

export interface SeccionReubicadaDTO extends ResultadoSeccionDTO {
  codigoCurso: string;
}

/** F-09: una sección de la alerta tal como quedaría al reubicar, sin guardar nada. */
export interface SeccionSimuladaDTO {
  seccionId: string;
  codigoCurso: string;
  codigoSeccion: string;
  /** Espacios que tiene hoy, con su pabellón. */
  actual: string;
  /** Espacios que tendría; `null` si no hay alternativa. */
  propuesta: string | null;
  /** Por qué no hay alternativa (sin el código interno), o `null`. */
  motivo: string | null;
}

export interface SimulacionReubicacionDTO {
  alertaId: string;
  secciones: SeccionSimuladaDTO[];
}

/** Una sección nombrada para el resultado: «202SW0104 · 1-LAB». */
export interface SeccionNombradaDTO {
  seccionId: string;
  codigoCurso: string;
  codigoSeccion: string;
}

export interface ResultadoReubicacionDTO {
  alertaId: string;
  /** La alerta se cerró: ninguna sección sigue afectada por su causa. */
  alertaResuelta: boolean;
  secciones: SeccionReubicadaDTO[];
  /** F-09: no tenían alternativa y conservan su espacio actual; la alerta sigue abierta por ellas. */
  conservadas: SeccionNombradaDTO[];
  /** F-09: quedaron sin aula (Coordinación lo eligió, o se ocupó la alternativa mientras tanto). */
  sinAula: SeccionNombradaDTO[];
}

export interface OpcionesReubicacion {
  /** F-09: ids de las secciones sin alternativa que Coordinación decide dejar sin aula. */
  dejarSinAula?: string[];
}

interface SeccionDeAlerta {
  seccionId: string;
  codigoCurso: string;
  codigoSeccion: string;
}

const sinCodigo = (motivo: string | null) =>
  motivo ? motivo.replace(/^\[[A-Z0-9_]+\]\s*/, '').trim() : null;

async function cargarAlertaPendiente(alertaId: string, prisma: PrismaClient) {
  const alerta = await prisma.alerta.findUnique({
    where: { id: alertaId },
    include: {
      asignacionesAfectadas: {
        include: { asignacion: { include: { seccion: { include: { curso: true } } } } },
      },
    },
  });
  if (!alerta) {
    throw new HttpError(404, `La alerta con ID '${alertaId}' no existe`);
  }
  if (alerta.estado === EstadoAlerta.RESUELTA) {
    throw new HttpError(409, 'La alerta ya fue resuelta');
  }
  // Una sección puede figurar con varias asignaciones (históricas); se reevalúa una sola vez.
  const secciones = new Map<string, SeccionDeAlerta>();
  for (const { asignacion } of alerta.asignacionesAfectadas) {
    secciones.set(asignacion.seccion.id, {
      seccionId: asignacion.seccion.id,
      codigoCurso: asignacion.seccion.curso.codigo,
      codigoSeccion: asignacion.seccion.codigoSeccion,
    });
  }
  return { alerta, secciones: [...secciones.values()] };
}

/** «Lab 01 · Nuevo Pabellón, Lab 02 · Nuevo Pabellón»: los espacios con su pabellón. */
async function nombrarEspacios(ids: string[], prisma: PrismaClient): Promise<string> {
  if (ids.length === 0) return '';
  const espacios = await prisma.espacio.findMany({
    where: { id: { in: ids } },
    select: { identificador: true, pabellon: true },
    orderBy: { identificador: 'asc' },
  });
  return espacios.map((e) => `${e.identificador} · ${e.pabellon}`).join(', ');
}

async function espaciosActuales(seccionId: string, prisma: PrismaClient): Promise<string[]> {
  const vigente = await prisma.asignacion.findFirst({
    where: { seccionId, estado: EstadoAsignacion.VIGENTE },
    include: { espacios: true },
  });
  return vigente?.espacios.map((e) => e.espacioId) ?? [];
}

/** El motor para una sección, sin guardar: el mismo cálculo que «Reintentar». */
async function simularSeccion(seccionId: string, prisma: PrismaClient) {
  const resumen = await ejecutarAsignacionADemanda(seccionId, prisma, 'DEMANDA', {
    simular: true,
  });
  return resumen.resultados[0];
}

/**
 * F-09 — GET /api/v1/admin/alertas/:id/reubicar/simulacion
 *
 * Qué pasaría con cada sección de la alerta al reubicar, sin guardar nada. Cada sección se simula
 * con la ocupación actual; al confirmar se vuelven a calcular una tras otra.
 */
export async function simularReubicacionDeAlerta(
  alertaId: string,
  prisma: PrismaClient,
): Promise<SimulacionReubicacionDTO> {
  const { alerta, secciones } = await cargarAlertaPendiente(alertaId, prisma);
  const resultado: SeccionSimuladaDTO[] = [];
  for (const s of secciones) {
    const r = await simularSeccion(s.seccionId, prisma);
    const conAula = r?.estado === EstadoAsignacion.VIGENTE && r.espacioIds.length > 0;
    resultado.push({
      ...s,
      actual: await nombrarEspacios(await espaciosActuales(s.seccionId, prisma), prisma),
      propuesta: conAula ? await nombrarEspacios(r.espacioIds, prisma) : null,
      motivo: conAula ? null : sinCodigo(r?.motivoEscalamiento ?? null),
    });
  }
  return { alertaId: alerta.id, secciones: resultado };
}

/**
 * Issue 2.22 (riesgo R3 de la auditoría) / F-09: «Reubicar secciones» desde una alerta.
 *
 * Reevalúa con el motor cada sección afectada, una tras otra. Antes de mover una sección se
 * simula: si no tiene alternativa, conserva su espacio actual (aunque no alcance), salvo que
 * Coordinación haya elegido dejarla sin aula (`dejarSinAula`). Así ninguna reubicación deja a una
 * sección sin aula sin que Coordinación lo haya decidido. Al final, la alerta se reevalúa con el
 * estado nuevo: se cierra sola si ya no afecta a nadie (F-05).
 */
export async function reubicarSeccionesDeAlerta(
  alertaId: string,
  auth: TokenPayload,
  prisma: PrismaClient,
  opciones: OpcionesReubicacion = {},
): Promise<ResultadoReubicacionDTO> {
  const { alerta, secciones } = await cargarAlertaPendiente(alertaId, prisma);
  const dejarSinAula = new Set(opciones.dejarSinAula ?? []);

  const resultados: SeccionReubicadaDTO[] = [];
  const conservadas: SeccionNombradaDTO[] = [];
  const sinAula: SeccionNombradaDTO[] = [];

  // L-05: una sola comprobación al terminar, no una por sección.
  await conVerificacionUnica(
    secciones.map((s) => s.seccionId),
    prisma,
    async (opcionesDemanda) => {
      for (const s of secciones) {
        const tieneAula = (await espaciosActuales(s.seccionId, prisma)).length > 0;
        if (tieneAula && !dejarSinAula.has(s.seccionId)) {
          const simulada = await simularSeccion(s.seccionId, prisma);
          if (simulada?.estado !== EstadoAsignacion.VIGENTE) {
            conservadas.push(s);
            continue;
          }
        }
        const resumen = await ejecutarAsignacionADemanda(
          s.seccionId,
          prisma,
          'DEMANDA',
          opcionesDemanda,
        );
        for (const r of resumen.resultados) {
          resultados.push({ ...r, codigoCurso: s.codigoCurso });
          if (r.estado !== EstadoAsignacion.VIGENTE) sinAula.push(s);
        }
      }
    },
  );

  await prisma.$transaction((tx) =>
    reevaluarAlertasDeEspacio(
      alerta.espacioId,
      'se reubicaron las secciones de la alerta',
      auth.sub,
      tx,
    ),
  );
  const despues = await prisma.alerta.findUnique({
    where: { id: alerta.id },
    select: { estado: true },
  });

  return {
    alertaId: alerta.id,
    alertaResuelta: despues?.estado === EstadoAlerta.RESUELTA,
    secciones: resultados,
    conservadas,
    sinAula,
  };
}
