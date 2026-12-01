import { randomUUID } from 'crypto';
import {
  DiaSemana,
  EstadoAsignacion,
  OrigenAsignacion,
  PrismaClient,
  TipoEspacio,
  TipoEventoAuditoria,
} from '@prisma/client';
import { HttpError } from '../lib/http';
import { EspacioConexo } from '../rules/buscarBloqueContiguo';
import {
  construirEventoCambio,
  detectarCambioDeEspacios,
  emitirCambiosDeAsignacion,
} from '../events/emisores';
import { construirGrafoContiguedad, obtenerEspaciosContiguos } from './contiguedad.service';
import { mapearSoftwareInstalado, mapearSoftwareRequerido } from './software.service';
import { orquestarAsignacionSeccion } from '../rules/orquestadorAsignacion';
import { CorridaBatchInput, ejecutarCorridaBatch } from '../rules/corridaBatch';
import { ejecutarCorridaGlobal } from '../rules/motorGlobal';
import { logger } from '../lib/logger';
import { calcularValorSoftware } from '../rules/softwareEscaso';
import { consultarUbicacionesSeccionesParalelas } from '../rules/cercaniaParalelas';
import {
  AsignacionExistenteContexto,
  ResultadoCorridaBatch,
  ResultadoOrquestacion,
  SeccionInputMotor,
} from '../types/asignacion';
import { OrigenCorrida } from '../types/asignacionDemanda';
import { AsignacionFueraDePiso1, registrarAlertaAccesibilidad } from './alerta.service';
import { formatearEspacio } from '../lib/formatoEspacio';

/**
 * Carga los espacios habilitados y construye la función de vecinos contiguos desde Prisma.
 * Un espacio deshabilitado no entra al grafo, así que tampoco forma parte de un bloque contiguo.
 */
export async function cargarContextoEspacios(prisma: PrismaClient): Promise<{
  todosLosEspacios: EspacioConexo[];
  obtenerVecinos: (espacioId: string) => string[];
}> {
  const [espaciosDb, contiguosDb] = await Promise.all([
    prisma.espacio.findMany({
      where: { habilitado: true },
      include: { softwareInstaladoCatalogo: { include: { software: true } } },
    }),
    prisma.espacioContiguo.findMany(),
  ]);

  const todosLosEspacios: EspacioConexo[] = espaciosDb.map((e) => ({
    id: e.id,
    identificador: e.identificador,
    tipo: e.tipo,
    pabellon: e.pabellon,
    piso: e.piso,
    aforoNominal: e.aforoNominal,
    pcsMalogradas: e.pcsMalogradas,
    softwareInstalado: mapearSoftwareInstalado(e.softwareInstaladoCatalogo),
    distanciaAscensor: e.distanciaAscensor,
  }));

  const grafo = construirGrafoContiguedad(
    espaciosDb.map((e) => ({ id: e.id, tipo: e.tipo, identificador: e.identificador })),
    contiguosDb.map((c) => ({ idA: c.espacioIdA, idB: c.espacioIdB })),
  );

  const obtenerVecinos = (espacioId: string) => {
    try {
      return obtenerEspaciosContiguos(espacioId, grafo);
    } catch {
      return [];
    }
  };

  return { todosLosEspacios, obtenerVecinos };
}

/**
 * La sección pide el piso 1 si algún alumno matriculado tiene movilidad reducida o si su docente
 * tiene la condición aprobada (Issue 3.61, R15).
 */
export function requierePiso1(seccion: {
  matriculas: { movilidadReducida: boolean }[];
  docente?: { condicionAccesible: boolean } | null;
}): boolean {
  return (
    seccion.matriculas.some((m) => m.movilidadReducida === true) ||
    seccion.docente?.condicionAccesible === true
  );
}

/**
 * Carga los datos de una sección con sus matrículas, horarios y requerimientos.
 */
export async function cargarSeccionInputPorId(
  seccionId: string,
  prisma: PrismaClient,
): Promise<SeccionInputMotor | null> {
  const seccion = await prisma.seccion.findUnique({
    where: { id: seccionId },
    include: {
      curso: true,
      horarios: true,
      matriculas: true,
      // Issue 3.61 (R15): un docente con la condición aprobada también pide el piso 1.
      docente: { select: { condicionAccesible: true } },
      softwareRequerido: { include: { software: true } },
    },
  });

  if (!seccion) {
    return null;
  }
  // Issue 1.17 (R35): una sección que dejó de figurar en el CSV de su curso no se asigna.
  if (seccion.activa === false) {
    throw new HttpError(
      409,
      'La sección está inactiva: ya no figura en el último archivo de cursos y secciones de su curso',
    );
  }

  const tieneMovilidad = requierePiso1(seccion);

  return {
    id: seccion.id,
    cursoId: seccion.cursoId,
    codigoCurso: seccion.curso?.codigo,
    nombreCurso: seccion.curso?.nombre,
    codigoSeccion: seccion.codigoSeccion,
    periodo: seccion.periodo,
    tipoEspacioRequerido: seccion.tipoEspacioRequerido,
    softwareRequerido: mapearSoftwareRequerido(seccion.softwareRequerido),
    alumnosMatriculados: seccion.matriculas.length,
    movilidadReducida: tieneMovilidad,
    horarios: seccion.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
  };
}

/** F-21: opciones de la asignación de una sección. */
export interface OpcionesAsignacionSeccion {
  /** `false`: no conservar la asignación actual aunque siga sirviendo (“Buscar una mejor aula”). */
  conservar?: boolean;
  /** `true`: calcular sin guardar nada (vista previa). */
  simular?: boolean;
  /**
   * AC-01: simular la sección como quedaría tras “Dictar en laboratorio”, antes de aplicarlo: con
   * las franjas y los alumnos de la teoría, y sin contar como ocupadas las aulas que la teoría
   * libera. Solo se usa con `simular: true`.
   */
  fusion?: {
    horariosExtra: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
    alumnosExtra: number;
    movilidadReducida: boolean;
    liberarSeccionIds: string[];
  };
}

/** F-21: el resultado de una sección y los datos para mostrar el antes y el después. */
export interface ResultadoSeccionIndividual {
  resultado: ResultadoOrquestacion;
  /** Espacios de la asignación vigente antes de correr (vacío si no tenía). */
  espacioIdsAnteriores: string[];
  alumnos: number;
  espacios: EspacioConexo[];
}

/**
 * Motor global: frase del Historial cuando el mejor reparto del periodo mueve a una sección cuyos
 * datos no cambiaron (por ejemplo, para que otra con software escaso tenga lugar).
 */
export function detalleReacomodo(
  resultado: ResultadoOrquestacion,
  espacios: EspacioConexo[],
): string | null {
  if (!resultado.reacomodada) return null;
  const porId = new Map(espacios.map((e) => [e.id, e]));
  const nombres = (ids: string[]) =>
    ids
      .map((id) => porId.get(id))
      .filter((e): e is EspacioConexo => Boolean(e))
      .map((e) => formatearEspacio(e, 'largo'))
      .join(', ');
  return `Reacomodada de ${nombres(resultado.reacomodada.espacioIdsAnteriores)} a ${nombres(resultado.espacioIds)}: el mejor reparto del periodo necesita su espacio para otra sección`;
}

/**
 * Software escaso: frase del Historial cuando la corrida mueve una sección para dejarle su
 * laboratorio a otra que necesita su software.
 */
export function detalleReubicacion(
  resultado: ResultadoOrquestacion,
  espacios: EspacioConexo[],
): string | null {
  if (!resultado.reubicadaPara) return null;
  const porId = new Map(espacios.map((e) => [e.id, e]));
  const nombres = (ids: string[]) =>
    ids
      .map((id) => porId.get(id))
      .filter((e): e is EspacioConexo => Boolean(e))
      .map((e) => formatearEspacio(e, 'largo'))
      .join(', ');
  return `Reubicada de ${nombres(resultado.reubicadaPara.espacioIdsAnteriores)} a ${nombres(resultado.espacioIds)}: la sección ${resultado.reubicadaPara.codigoSeccion} necesita el software de ese laboratorio`;
}

/**
 * Software escaso: el valor de cada laboratorio según las secciones del periodo que exigen
 * software (`calcularValorSoftware`), para la asignación de una sola sección.
 */
async function cargarValorSoftware(
  periodo: string,
  espacios: EspacioConexo[],
  prisma: PrismaClient,
): Promise<Map<string, number> | undefined> {
  // Es una preferencia, no una regla: si la consulta falla, se asigna sin ella.
  let conSoftware;
  try {
    conSoftware = await prisma.seccion.findMany({
      where: {
        periodo,
        activa: true,
        tipoEspacioRequerido: TipoEspacio.LABORATORIO,
        softwareRequerido: { some: {} },
      },
      include: { softwareRequerido: { include: { software: true } } },
    });
  } catch (error: unknown) {
    logger.warn({ err: error, periodo }, 'No se pudo calcular el valor del software escaso');
    return undefined;
  }
  return calcularValorSoftware(
    conSoftware.map((s) => ({
      id: s.id,
      cursoId: s.cursoId,
      codigoSeccion: s.codigoSeccion,
      periodo: s.periodo,
      tipoEspacioRequerido: s.tipoEspacioRequerido,
      softwareRequerido: mapearSoftwareRequerido(s.softwareRequerido),
      alumnosMatriculados: 0,
      horarios: [],
    })),
    espacios,
  );
}

/**
 * R-07: frase del Historial cuando una sección con movilidad reducida pasa al piso 1. Va antes que
 * las demás frases porque es la razón principal del cambio, aunque además ocupe menos espacios.
 */
export function detallePiso1(
  resultado: ResultadoOrquestacion,
  espacioIdsAnteriores: string[] | undefined,
  seccion: { movilidadReducida?: boolean } | undefined,
  espacios: EspacioConexo[],
): string | null {
  if (!seccion?.movilidadReducida || resultado.estado !== EstadoAsignacion.VIGENTE) return null;
  if (!espacioIdsAnteriores || espacioIdsAnteriores.length === 0) return null;
  const porId = new Map(espacios.map((e) => [e.id, e]));
  const de = (ids: string[]) =>
    ids.map((id) => porId.get(id)).filter((e): e is EspacioConexo => Boolean(e));
  const nuevos = de(resultado.espacioIds);
  const anteriores = de(espacioIdsAnteriores);
  const enPiso1 = (lista: EspacioConexo[]) => lista.length > 0 && lista.every((e) => e.piso === 1);
  if (!enPiso1(nuevos) || enPiso1(anteriores)) return null;
  const nombres = (lista: EspacioConexo[]) =>
    lista.map((e) => formatearEspacio(e, 'largo')).join(', ');
  return `Reasignada al piso 1 (${nombres(nuevos)}) porque tiene alumnos con movilidad reducida; antes estaba en ${nombres(anteriores)}`;
}

/**
 * Frase del Historial de una sección que queda en revisión. Si ya estaba en revisión, se dice que
 * sigue así y que el motivo cambió (solo se vuelve a escribir cuando el motivo cambia).
 */
export function detalleEscalada(
  resultado: ResultadoOrquestacion,
  estadoAnterior: EstadoAsignacion | undefined,
): string {
  return estadoAnterior === EstadoAsignacion.ESCALADA
    ? `Sigue en revisión, con el motivo actualizado: ${resultado.motivoEscalamiento}`
    : `Escalada: ${resultado.motivoEscalamiento}`;
}

/** F-21: frase del Historial cuando una asignación se reemplaza por una con menos espacios. */
export function detalleMejora(
  resultado: ResultadoOrquestacion,
  espacios: EspacioConexo[],
): string | null {
  if (!resultado.mejora) return null;
  const porId = new Map(espacios.map((e) => [e.id, e]));
  const nombres = resultado.espacioIds
    .map((id) => porId.get(id))
    .filter((e): e is EspacioConexo => Boolean(e))
    .map((e) => formatearEspacio(e, 'largo'));
  const n = resultado.espacioIds.length;
  return `Reasignada: ahora cabe en ${n === 1 ? 'un solo espacio' : `${n} espacios`} (${nombres.join(', ')}); antes ocupaba ${resultado.mejora.espacioIdsAnteriores.length}`;
}

/**
 * Issue 2.10 & 2.15: Ejecuta la orquestación para una sección individual y persiste el resultado en la BD.
 * F-21: con `conservar: false` busca sin conservar la asignación actual; con `simular: true` no
 * guarda nada.
 */
export async function procesarAsignacionSeccionIndividual(
  seccionId: string,
  prisma: PrismaClient,
  opciones: OpcionesAsignacionSeccion = {},
): Promise<ResultadoOrquestacion> {
  return (await calcularAsignacionSeccion(seccionId, prisma, opciones)).resultado;
}

/** F-21: igual que `procesarAsignacionSeccionIndividual`, con los datos de la comparación. */
export async function calcularAsignacionSeccion(
  seccionId: string,
  prisma: PrismaClient,
  opciones: OpcionesAsignacionSeccion = {},
): Promise<ResultadoSeccionIndividual> {
  const { conservar = true, simular = false, fusion } = opciones;
  if (fusion && !simular) throw new Error('La simulación de una fusión no se puede guardar');
  const seccionCargada = await cargarSeccionInputPorId(seccionId, prisma);
  if (!seccionCargada) {
    throw new Error(`Sección con ID ${seccionId} no encontrada`);
  }
  const seccionInput = fusion
    ? {
        ...seccionCargada,
        alumnosMatriculados: seccionCargada.alumnosMatriculados + fusion.alumnosExtra,
        movilidadReducida: seccionCargada.movilidadReducida || fusion.movilidadReducida,
        horarios: [...seccionCargada.horarios, ...fusion.horariosExtra],
      }
    : seccionCargada;
  const excluidas = [seccionId, ...(fusion?.liberarSeccionIds ?? [])];

  const { todosLosEspacios, obtenerVecinos } = await cargarContextoEspacios(prisma);

  // Consultar asignaciones vigentes activas para disponibilidad
  const asignacionesVigentesDb = await prisma.asignacion.findMany({
    where: {
      estado: EstadoAsignacion.VIGENTE,
      seccionId: { notIn: excluidas },
      // Issue 4.64 (R52): solo cuentan las asignaciones del mismo periodo.
      seccion: { periodo: seccionInput.periodo },
    },
    include: {
      espacios: true,
      seccion: {
        include: { horarios: true },
      },
    },
  });

  const ocupacionesVigentes = asignacionesVigentesDb.map((asig) => ({
    id: asig.id,
    estado: asig.estado,
    espacioIds: asig.espacios.map((e) => e.espacioId),
    horarios: asig.seccion.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
  }));

  // Consultar ubicación de secciones paralelas del mismo curso
  const paralelas = (
    await consultarUbicacionesSeccionesParalelas(
      seccionInput.cursoId,
      seccionId,
      seccionInput.periodo,
      prisma,
    )
  ).filter((p) => !excluidas.includes(p.seccionId));

  // Consultar asignación previa de esta sección
  const asignacionPreviaDb = await prisma.asignacion.findFirst({
    where: { seccionId },
    orderBy: { fechaAsignacion: 'desc' },
    include: {
      espacios: true,
      seccion: { include: { horarios: true } },
    },
  });

  const asignacionPrevia: AsignacionExistenteContexto | null = asignacionPreviaDb
    ? {
        id: asignacionPreviaDb.id,
        seccionId: asignacionPreviaDb.seccionId,
        estado: asignacionPreviaDb.estado,
        espacioIds: asignacionPreviaDb.espacios.map((e) => e.espacioId),
        horarios: asignacionPreviaDb.seccion.horarios.map((h) => ({
          diaSemana: h.diaSemana,
          horaInicio: h.horaInicio,
          horaFin: h.horaFin,
        })),
        huellaEntrada: asignacionPreviaDb.huellaEntrada,
        motivoEscalamiento: asignacionPreviaDb.motivoEscalamiento,
      }
    : null;

  const espacioIdsAnteriores =
    asignacionPrevia?.estado === EstadoAsignacion.VIGENTE ? asignacionPrevia.espacioIds : [];
  const valorSoftwareEspacio =
    seccionInput.tipoEspacioRequerido === TipoEspacio.LABORATORIO
      ? await cargarValorSoftware(seccionInput.periodo, todosLosEspacios, prisma)
      : undefined;

  const resultadoMotor = orquestarAsignacionSeccion({
    seccion: seccionInput,
    todosLosEspacios,
    asignacionesVigentes: ocupacionesVigentes,
    obtenerVecinosContiguos: obtenerVecinos,
    paralelasAsignadas: paralelas,
    asignacionPrevia,
    conservar,
    // Preferir los espacios actuales: al buscar una mejor aula (F-21) y cuando la sección cambió
    // (p. ej. al juntar sus horas de teoría y de laboratorio, sigue en su mismo laboratorio si
    // está libre en todas sus horas).
    preferirEspacioIds: espacioIdsAnteriores,
    valorSoftwareEspacio,
  });
  // F-21: sin conservar, el motor puede devolver otro bloque del mismo tamaño. Solo cuenta como
  // cambio si usa menos espacios; si no, se mantiene la asignación actual.
  const sinMejora =
    !conservar &&
    espacioIdsAnteriores.length > 0 &&
    (resultadoMotor.estado !== EstadoAsignacion.VIGENTE ||
      resultadoMotor.espacioIds.length >= espacioIdsAnteriores.length);
  const resultado: ResultadoOrquestacion = sinMejora
    ? {
        ...resultadoMotor,
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: espacioIdsAnteriores,
        motivoEscalamiento: undefined,
        conservadaPorIdempotencia: true,
      }
    : !conservar && espacioIdsAnteriores.length > 0
      ? { ...resultadoMotor, mejora: { espacioIdsAnteriores } }
      : resultadoMotor;

  let salida: ResultadoSeccionIndividual = {
    resultado,
    espacioIdsAnteriores,
    alumnos: seccionInput.alumnosMatriculados,
    espacios: todosLosEspacios,
  };

  // Motor global: si la sección no entra en lo que está libre, se busca un reparto del periodo en
  // el que sí entre, moviendo lo mínimo a las demás. Si lo hay, se guarda como una corrida (con
  // el Historial y los avisos de cada sección que cambia); si no, la sección queda en revisión con
  // el motivo real (“ni reacomodando…”).
  if (
    resultado.estado === EstadoAsignacion.ESCALADA &&
    conservar &&
    seccionInput.horarios.length > 0
  ) {
    const global = await reacomodarPeriodo(
      seccionId,
      seccionInput,
      fusion?.liberarSeccionIds ?? [],
      prisma,
    );
    const delObjetivo = global?.resultadoBatch.resultados.find((r) => r.seccionId === seccionId);
    if (global && delObjetivo?.estado === EstadoAsignacion.VIGENTE) {
      if (!simular) {
        await persistirCorrida(global.resultadoBatch, global.entrada, 'DEMANDA', {}, prisma);
      }
      return { ...salida, resultado: delObjetivo };
    }
    if (delObjetivo) salida = { ...salida, resultado: delObjetivo };
  }
  if (simular) return salida;
  const resultadoFinal = salida.resultado;

  // Si no fue conservada por idempotencia, persistir en base de datos
  if (!resultadoFinal.conservadaPorIdempotencia) {
    await prisma.$transaction(async (tx) => {
      // Marcar asignaciones previas como HISTORICA
      await tx.asignacion.updateMany({
        where: { seccionId, estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] } },
        data: { estado: EstadoAsignacion.HISTORICA },
      });

      // Crear nueva asignación
      const nuevaAsignacion = await tx.asignacion.create({
        data: {
          seccionId,
          estado: resultadoFinal.estado,
          motivoEscalamiento: resultadoFinal.motivoEscalamiento || null,
          huellaEntrada: resultadoFinal.huellaEntrada,
          espacios: {
            create: resultadoFinal.espacioIds.map((espId) => ({
              espacioId: espId,
            })),
          },
        },
      });

      // Registrar auditoría
      await tx.registroAuditoria.create({
        data: {
          tipoEvento:
            resultadoFinal.estado === EstadoAsignacion.VIGENTE
              ? TipoEventoAuditoria.ASIGNACION
              : TipoEventoAuditoria.ESCALAMIENTO,
          asignacionId: nuevaAsignacion.id,
          origen: 'SECCION',
          espaciosIds: resultadoFinal.espacioIds,
          puntaje: resultadoFinal.puntajeCercania ?? null,
          detalle:
            detallePiso1(
              resultadoFinal,
              asignacionPrevia?.estado === EstadoAsignacion.VIGENTE
                ? asignacionPrevia.espacioIds
                : undefined,
              seccionInput,
              todosLosEspacios,
            ) ??
            detalleMejora(resultadoFinal, todosLosEspacios) ??
            (resultadoFinal.estado === EstadoAsignacion.VIGENTE
              ? `Asignación automática exitosa a espacios: [${resultadoFinal.espacioIds.join(', ')}] (Puntaje cercanía: ${resultadoFinal.puntajeCercania ?? 'N/A'})`
              : asignacionPrevia?.estado === EstadoAsignacion.ESCALADA
                ? `Sigue en revisión, con el motivo actualizado: ${resultadoFinal.motivoEscalamiento}`
                : `Sección escalada a revisión manual: ${resultadoFinal.motivoEscalamiento}`),
        },
      });

      // Issue 3.59 (riesgo R10): el plan B de accesibilidad no pasa en silencio.
      const fueraDePiso1 = asignacionFueraDePiso1(
        resultadoFinal,
        nuevaAsignacion.id,
        seccionInput,
        todosLosEspacios,
      );
      if (fueraDePiso1) await registrarAlertaAccesibilidad(fueraDePiso1, tx);
    });

    // Issue 2.16: el aviso sale una vez confirmada la transacción, nunca dentro de ella.
    const cambio = detectarCambioDeEspacios(
      asignacionPrevia,
      resultadoFinal.estado,
      resultadoFinal.espacioIds,
    );
    if (cambio) {
      emitirCambiosDeAsignacion([construirEventoCambio(seccionInput, cambio, todosLosEspacios)]);
    }
  }

  return salida;
}

/** Opciones de la corrida del periodo. */
export interface OpcionesCorrida {
  /** Issue 2.26: “Reorganizar con prioridad” (escaladas primero, sin conservar asignaciones). */
  priorizarEscaladas?: boolean;
}

/**
 * Datos que necesita la corrida de un periodo: secciones, asignaciones previas y espacios. Lo usan
 * la corrida y la simulación de la reorganización (Issue 2.26), para que calculen lo mismo.
 */
export async function cargarEntradaCorridaPeriodo(periodo: string, prisma: PrismaClient) {
  const { todosLosEspacios, obtenerVecinos } = await cargarContextoEspacios(prisma);

  // B-02: las asignaciones fijadas a mano no se mueven mientras todos sus espacios sigan
  // habilitados; sus secciones quedan fuera de la corrida y sus espacios, ocupados.
  const habilitados = new Set(todosLosEspacios.map((e) => e.id));
  const manualesDb = await prisma.asignacion.findMany({
    where: {
      seccion: { periodo, activa: true },
      estado: EstadoAsignacion.VIGENTE,
      origen: OrigenAsignacion.MANUAL,
    },
    include: { espacios: true, seccion: { include: { horarios: true } } },
  });
  const manuales = manualesDb.filter(
    (a) =>
      a.origen === OrigenAsignacion.MANUAL &&
      a.espacios.length > 0 &&
      a.espacios.every((e) => habilitados.has(e.espacioId)),
  );
  const seccionesFijas = new Set(manuales.map((a) => a.seccionId));
  const ocupacionesFijas = manuales.map((a) => ({
    id: a.id,
    estado: a.estado,
    espacioIds: a.espacios.map((e) => e.espacioId),
    horarios: a.seccion.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
  }));

  // Obtener todas las secciones activas del periodo con sus datos (Issue 1.17: las inactivas ya
  // no figuran en el CSV de su curso y no se asignan).
  const seccionesDb = await prisma.seccion.findMany({
    where: {
      periodo,
      activa: true,
      // B-02: las asignadas a mano no las toca el motor.
      ...(seccionesFijas.size > 0 && { id: { notIn: [...seccionesFijas] } }),
    },
    include: {
      curso: true,
      horarios: true,
      matriculas: true,
      docente: { select: { condicionAccesible: true } },
      softwareRequerido: { include: { software: true } },
    },
  });

  const seccionesInput: SeccionInputMotor[] = seccionesDb.map((s) => ({
    id: s.id,
    cursoId: s.cursoId,
    codigoCurso: s.curso?.codigo,
    nombreCurso: s.curso?.nombre,
    codigoSeccion: s.codigoSeccion,
    periodo: s.periodo,
    tipoEspacioRequerido: s.tipoEspacioRequerido,
    softwareRequerido: mapearSoftwareRequerido(s.softwareRequerido),
    alumnosMatriculados: s.matriculas.length,
    movilidadReducida: requierePiso1(s),
    horarios: s.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
  }));

  // Obtener asignaciones existentes del periodo
  const asignacionesExistentesDb = await prisma.asignacion.findMany({
    where: {
      seccion: { periodo },
      seccionId: { notIn: [...seccionesFijas] },
      estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
    },
    include: {
      espacios: true,
      seccion: { include: { horarios: true } },
    },
  });

  const asignacionesPrevias: AsignacionExistenteContexto[] = asignacionesExistentesDb.map((a) => ({
    id: a.id,
    seccionId: a.seccionId,
    estado: a.estado,
    espacioIds: a.espacios.map((e) => e.espacioId),
    horarios: a.seccion.horarios.map((h) => ({
      diaSemana: h.diaSemana,
      horaInicio: h.horaInicio,
      horaFin: h.horaFin,
    })),
    huellaEntrada: a.huellaEntrada,
    motivoEscalamiento: a.motivoEscalamiento,
  }));

  return {
    seccionesInput,
    asignacionesPrevias,
    ocupacionesFijas,
    todosLosEspacios,
    obtenerVecinos,
  };
}

/**
 * Issue 2.26: en la reorganización también se avisa a quien pasa de escalada a tener aula y a quien
 * pierde la suya (`detectarCambioDeEspacios` solo cubre el cambio entre dos aulas).
 */
export function cambioPorReorganizacion(
  previa: { estado: EstadoAsignacion; espacioIds: string[] } | undefined,
  estado: EstadoAsignacion,
  espacioIds: string[],
): { anteriores: string[]; nuevos: string[] } | null {
  if (!previa || previa.estado === estado) return null;
  return {
    anteriores: previa.estado === EstadoAsignacion.VIGENTE ? previa.espacioIds : [],
    nuevos: estado === EstadoAsignacion.VIGENTE ? espacioIds : [],
  };
}

/** Lo que cambiaría “Reorganizar con prioridad” (Issue 2.26), sin guardar nada. */
export interface SimulacionReorganizacion {
  /** Secciones que hoy están escaladas. */
  totalEscaladas: number;
  /** De esas, cuántas conseguirían aula. */
  escaladasConAula: number;
  /** Secciones con aula que pasarían a otra. */
  cambianDeAula: number;
  /** Secciones con aula que quedarían escaladas. */
  pierdenAula: number;
}

/** Compara la reorganización con las asignaciones actuales. */
export function compararReorganizacion(
  previas: AsignacionExistenteContexto[],
  resultados: ResultadoOrquestacion[],
): SimulacionReorganizacion {
  const previaPorSeccion = new Map(previas.map((a) => [a.seccionId, a]));
  const simulacion: SimulacionReorganizacion = {
    totalEscaladas: previas.filter((a) => a.estado === EstadoAsignacion.ESCALADA).length,
    escaladasConAula: 0,
    cambianDeAula: 0,
    pierdenAula: 0,
  };
  for (const res of resultados) {
    const previa = previaPorSeccion.get(res.seccionId);
    if (!previa) continue;
    const ahoraTieneAula = res.estado === EstadoAsignacion.VIGENTE;
    if (previa.estado === EstadoAsignacion.ESCALADA && ahoraTieneAula) {
      simulacion.escaladasConAula++;
    } else if (previa.estado === EstadoAsignacion.VIGENTE && !ahoraTieneAula) {
      simulacion.pierdenAula++;
    } else if (detectarCambioDeEspacios(previa, res.estado, res.espacioIds)) {
      simulacion.cambianDeAula++;
    }
  }
  return simulacion;
}

/**
 * Issue 2.26: calcula en memoria la reorganización con prioridad del periodo (el motor es puro) y
 * la compara con lo actual, para que Coordinación vea cuántas secciones cambiarían antes de
 * confirmar. No escribe nada.
 */
export async function simularReorganizacion(
  periodo: string,
  prisma: PrismaClient,
): Promise<SimulacionReorganizacion> {
  const entrada = await cargarEntradaCorridaPeriodo(periodo, prisma);
  const resultado = await resolverCorrida(entradaDeCorrida(periodo, entrada, true));
  return compararReorganizacion(entrada.asignacionesPrevias, resultado.resultados);
}

/**
 * Issue 2.11: Ejecuta la corrida batch para todas las secciones de un periodo en Prisma.
 * `origen` distingue la corrida pedida por Coordinación de la programada por tiempo (Issue 2.18).
 */
export async function procesarCorridaBatchPeriodo(
  periodo: string,
  prisma: PrismaClient,
  origen: OrigenCorrida = 'DEMANDA',
  opciones: OpcionesCorrida = {},
): Promise<ResultadoCorridaBatch> {
  const entrada = await cargarEntradaCorridaPeriodo(periodo, prisma);
  const resultadoBatch = await resolverCorrida(
    entradaDeCorrida(periodo, entrada, opciones.priorizarEscaladas),
  );
  await persistirCorrida(resultadoBatch, entrada, origen, opciones, prisma);
  return resultadoBatch;
}

/**
 * Guarda lo que cambió en una corrida (las asignaciones conservadas no se tocan), con su Historial,
 * las alertas de accesibilidad y los avisos de cambio de aula.
 */
async function persistirCorrida(
  resultadoBatch: ResultadoCorridaBatch,
  entrada: EntradaCorrida,
  origen: OrigenCorrida,
  opciones: OpcionesCorrida,
  prisma: PrismaClient,
): Promise<void> {
  const { seccionesInput, asignacionesPrevias, todosLosEspacios } = entrada;

  // Issue 2.16: qué secciones cambiaron de espacios respecto de su asignación VIGENTE previa.
  const previaPorSeccion = new Map(asignacionesPrevias.map((a) => [a.seccionId, a]));
  const seccionPorId = new Map(seccionesInput.map((s) => [s.id, s]));
  const eventosCambio = resultadoBatch.resultados.flatMap((res) => {
    if (res.conservadaPorIdempotencia) return [];
    const previa = previaPorSeccion.get(res.seccionId);
    const cambio =
      detectarCambioDeEspacios(previa, res.estado, res.espacioIds) ??
      (opciones.priorizarEscaladas
        ? cambioPorReorganizacion(previa, res.estado, res.espacioIds)
        : null);
    const seccion = seccionPorId.get(res.seccionId);
    return cambio && seccion ? [construirEventoCambio(seccion, cambio, todosLosEspacios)] : [];
  });

  // Persistir los resultados no conservados. Se escribe con 4 consultas masivas dentro de una sola
  // transacción (no una consulta por sección): contra una base remota, cientos de consultas
  // secuenciales superan cualquier tiempo máximo razonable de transacción.
  const nuevos = resultadoBatch.resultados.filter((res) => !res.conservadaPorIdempotencia);
  const ids = nuevos.map(() => randomUUID());
  if (nuevos.length > 0) {
    await prisma.$transaction([
      // Marcar previas como HISTORICA
      prisma.asignacion.updateMany({
        where: {
          seccionId: { in: nuevos.map((res) => res.seccionId) },
          estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
        },
        data: { estado: EstadoAsignacion.HISTORICA },
      }),
      // Crear las nuevas asignaciones de la corrida batch
      prisma.asignacion.createMany({
        data: nuevos.map((res, i) => ({
          id: ids[i],
          seccionId: res.seccionId,
          estado: res.estado,
          motivoEscalamiento: res.motivoEscalamiento || null,
          corridaId: resultadoBatch.corridaId,
          huellaEntrada: res.huellaEntrada,
        })),
      }),
      prisma.asignacionEspacio.createMany({
        data: nuevos.flatMap((res, i) =>
          res.espacioIds.map((espacioId) => ({ asignacionId: ids[i], espacioId })),
        ),
      }),
      // Auditoría
      prisma.registroAuditoria.createMany({
        data: nuevos.map((res, i) => ({
          tipoEvento:
            res.estado === EstadoAsignacion.VIGENTE
              ? TipoEventoAuditoria.ASIGNACION
              : TipoEventoAuditoria.ESCALAMIENTO,
          asignacionId: ids[i],
          corridaId: resultadoBatch.corridaId,
          origen,
          espaciosIds: res.espacioIds,
          puntaje: res.puntajeCercania ?? null,
          detalle: `[Origen: ${origen}] Corrida Batch [${resultadoBatch.corridaId}] - ${
            detallePiso1(
              res,
              previaPorSeccion.get(res.seccionId)?.estado === EstadoAsignacion.VIGENTE
                ? previaPorSeccion.get(res.seccionId)?.espacioIds
                : undefined,
              seccionPorId.get(res.seccionId),
              todosLosEspacios,
            ) ??
            detalleMejora(res, todosLosEspacios) ??
            detalleReubicacion(res, todosLosEspacios) ??
            detalleReacomodo(res, todosLosEspacios) ??
            (res.estado === EstadoAsignacion.VIGENTE
              ? `Asignada a: [${res.espacioIds.join(', ')}]`
              : detalleEscalada(res, previaPorSeccion.get(res.seccionId)?.estado))
          }`,
        })),
      }),
    ]);
  }

  // Issue 3.59 (riesgo R10): alerta para cada sección nueva que quedó fuera del piso 1 teniendo
  // alumnos con movilidad reducida. Va después de guardar la corrida, que ya es atómica.
  const fueraDePiso1 = nuevos
    .map((res, i) =>
      asignacionFueraDePiso1(res, ids[i], seccionPorId.get(res.seccionId), todosLosEspacios),
    )
    .filter((a): a is AsignacionFueraDePiso1 => a !== null);
  if (fueraDePiso1.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const afectada of fueraDePiso1) await registrarAlertaAccesibilidad(afectada, tx);
    });
  }

  // Los avisos salen una vez confirmada la transacción completa.
  emitirCambiosDeAsignacion(eventosCambio);
}

type EntradaCorrida = Awaited<ReturnType<typeof cargarEntradaCorridaPeriodo>>;

function entradaDeCorrida(
  periodo: string,
  entrada: EntradaCorrida,
  priorizarEscaladas?: boolean,
): CorridaBatchInput {
  return {
    periodo,
    secciones: entrada.seccionesInput,
    todosLosEspacios: entrada.todosLosEspacios,
    obtenerVecinosContiguos: entrada.obtenerVecinos,
    asignacionesPrevias: entrada.asignacionesPrevias,
    ocupacionesFijas: entrada.ocupacionesFijas,
    priorizarEscaladas,
  };
}

/**
 * La corrida del periodo con el motor global (el mejor reparto posible). Si el solver fallara, se
 * usa el motor voraz de siempre y queda registrado: la corrida nunca se queda sin resultado.
 */
export async function resolverCorrida(input: CorridaBatchInput): Promise<ResultadoCorridaBatch> {
  try {
    return await ejecutarCorridaGlobal(input);
  } catch (error: unknown) {
    logger.error(
      { err: error, periodo: input.periodo },
      'El motor global falló; se usa el motor voraz de respaldo',
    );
    return ejecutarCorridaBatch(input);
  }
}

/**
 * Motor global para una sola sección: el periodo con la sección como quedaría (`seccionInput`,
 * p. ej. con las horas de teoría ya sumadas) y sin las secciones que se liberan. `null` si la
 * sección no entra en la corrida (fijada a mano) o si el solver falla.
 */
async function reacomodarPeriodo(
  seccionId: string,
  seccionInput: SeccionInputMotor,
  liberarSeccionIds: string[],
  prisma: PrismaClient,
): Promise<{ entrada: EntradaCorrida; resultadoBatch: ResultadoCorridaBatch } | null> {
  try {
    const original = await cargarEntradaCorridaPeriodo(seccionInput.periodo, prisma);
    if (!original.seccionesInput.some((s) => s.id === seccionId)) return null;
    const entrada: EntradaCorrida = {
      ...original,
      seccionesInput: original.seccionesInput
        .filter((s) => !liberarSeccionIds.includes(s.id))
        .map((s) => (s.id === seccionId ? seccionInput : s)),
      asignacionesPrevias: original.asignacionesPrevias.filter(
        (a) => !liberarSeccionIds.includes(a.seccionId),
      ),
    };
    const resultadoBatch = await ejecutarCorridaGlobal(
      entradaDeCorrida(seccionInput.periodo, entrada),
    );
    return { entrada, resultadoBatch };
  } catch (error: unknown) {
    logger.error({ err: error, seccionId }, 'El motor global no pudo reacomodar el periodo');
    return null;
  }
}

/**
 * Issue 3.59 (riesgo R10): si una asignación vigente aplicó el plan B de accesibilidad (no había
 * lugar en el piso 1 para una sección con alumnos con movilidad reducida), devuelve los datos para
 * su alerta. En cualquier otro caso, `null`.
 */
export function asignacionFueraDePiso1(
  resultado: ResultadoOrquestacion,
  asignacionId: string,
  seccion: SeccionInputMotor | undefined,
  espacios: EspacioConexo[],
): AsignacionFueraDePiso1 | null {
  if (resultado.estado !== EstadoAsignacion.VIGENTE || !resultado.fallbackPiso1Aplicado) {
    return null;
  }
  const espacio = espacios.find((e) => e.id === resultado.espacioIds[0]);
  if (!espacio || !seccion) return null;
  return {
    asignacionId,
    codigoCurso: seccion.codigoCurso ?? '',
    codigoSeccion: seccion.codigoSeccion,
    espacio: { id: espacio.id, identificador: espacio.identificador, piso: espacio.piso },
  };
}
