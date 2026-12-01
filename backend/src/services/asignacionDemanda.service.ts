import { EstadoAsignacion, PrismaClient } from '@prisma/client';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { EspacioConexo } from '../rules/buscarBloqueContiguo';
import { HttpError } from '../lib/http';
import { ResultadoVerificacion } from '../rules/verificadorCorrida';
import { ResultadoOrquestacion } from '../types/asignacion';
import {
  ComparacionAsignacionDTO,
  EspacioComparadoDTO,
  ResumenAsignacionDTO,
  ResultadoSeccionDTO,
  OrigenCorrida,
} from '../types/asignacionDemanda';
import {
  calcularAsignacionSeccion,
  OpcionesAsignacionSeccion,
  procesarAsignacionSeccionIndividual,
  ResultadoSeccionIndividual,
  procesarCorridaBatchPeriodo,
} from './motor.service';
import { asegurarPeriodoEscribible, obtenerPeriodoVigente } from './periodo.service';
import { verificarCorridaPeriodo } from './verificador.service';
import { guardarResumenCorrida } from './ultimaCorrida.service';
import { reubicarClasesEnChoque } from './clasesEnFecha.service';
import { verificacionDiferida } from '../lib/verificacionUnica';

// Issue 2.15 & 5.33 (R28): una corrida no debe pisarse con otra, ni en este proceso ni entre
// instancias. El candado (memoria + advisory lock en una sesión propia, segura con el pooler de
// Supabase) vive en `lib/candadoCorrida`; todas las corridas lo toman aquí y lo sueltan en
// `finally`, así un error nunca lo deja tomado.
import { adquirirCandado, liberarCandado } from '../lib/candadoCorrida';

export { adquirirCandado, hayCorridaEnCurso, liberarCandado } from '../lib/candadoCorrida';

function mapearResultado(r: ResultadoOrquestacion): ResultadoSeccionDTO {
  return {
    seccionId: r.seccionId,
    codigoSeccion: r.codigoSeccion,
    estado: r.estado,
    espacioIds: r.espacioIds,
    motivoEscalamiento: r.motivoEscalamiento ?? null,
    conservada: Boolean(r.conservadaPorIdempotencia),
  };
}

function resumir(
  modo: ResumenAsignacionDTO['modo'],
  periodo: string | null,
  corridaId: string | null,
  resultados: ResultadoOrquestacion[],
  verificacion: ResultadoVerificacion | null,
): ResumenAsignacionDTO {
  const mapeados = resultados.map(mapearResultado);
  const vigentes = mapeados.filter((r) => r.estado === EstadoAsignacion.VIGENTE);

  return {
    modo,
    periodo,
    corridaId,
    totalSecciones: mapeados.length,
    asignadas: vigentes.filter((r) => !r.conservada).length,
    mantenidas: vigentes.filter((r) => r.conservada).length,
    escaladas: mapeados.filter((r) => r.estado === EstadoAsignacion.ESCALADA).length,
    verificacion,
    resultados: mapeados,
  };
}

/** F-21: el antes y el después de “Buscar una mejor aula”. */
function comparar(
  calculo: ResultadoSeccionIndividual,
  simulada: boolean,
): ComparacionAsignacionDTO {
  const porId = new Map(calculo.espacios.map((e) => [e.id, e]));
  const aDTO = (ids: string[]): EspacioComparadoDTO[] =>
    ids
      .map((id) => porId.get(id))
      .filter((e): e is EspacioConexo => Boolean(e))
      .map((e) => ({
        id: e.id,
        identificador: e.identificador,
        pabellon: e.pabellon,
        piso: e.piso,
        capacidad: calcularCapacidadReal(e),
      }));
  const { resultado, espacioIdsAnteriores } = calculo;
  return {
    simulada,
    alumnos: calculo.alumnos,
    antes: aDTO(espacioIdsAnteriores),
    despues: aDTO(resultado.estado === EstadoAsignacion.VIGENTE ? resultado.espacioIds : []),
    mejora: Boolean(resultado.mejora),
  };
}

/**
 * Comprueba el periodo tras reasignar una sección. L-05: dentro de `conVerificacionUnica` solo
 * anota el periodo; la comprobación se hace una vez al terminar la operación.
 */
async function verificarTrasSeccion(
  periodo: string,
  prisma: PrismaClient,
): Promise<ResultadoVerificacion | null> {
  const diferida = verificacionDiferida();
  if (diferida) {
    diferida.add(periodo);
    return null;
  }
  return verificarCorridaPeriodo(periodo, prisma);
}

/**
 * Issue 2.26: “Reorganizar con prioridad”. Corre el periodo procesando primero las escaladas y sin
 * conservar asignaciones, con el mismo candado que las demás corridas (409 si hay otra en curso).
 * Quien llama decide si la reorganización está permitida (ventana al inicio del ciclo).
 */
export async function ejecutarReorganizacionConPrioridad(
  periodo: string,
  prisma: PrismaClient,
): Promise<ResumenAsignacionDTO> {
  const bloqueado = await adquirirCandado();
  if (!bloqueado) {
    throw new HttpError(
      409,
      'Ya hay una corrida de asignación en curso. Intenta de nuevo al terminar.',
    );
  }
  try {
    await asegurarPeriodoEscribible(prisma, periodo);
    const batch = await procesarCorridaBatchPeriodo(periodo, prisma, 'DEMANDA', {
      priorizarEscaladas: true,
    });
    await reubicarClasesEnChoque(periodo, prisma); // DO-12
    const verificacion = await verificarCorridaPeriodo(periodo, prisma, batch.corridaId);
    return resumir('periodo', periodo, batch.corridaId, batch.resultados, verificacion);
  } finally {
    await liberarCandado();
  }
}

/**
 * Issue 2.15: dispara el motor a demanda para Coordinación Académica.
 *
 * - Con `seccionId` ejecuta solo esa sección (Issue 2.10). Si estaba ESCALADA se reevalúa con
 *   los datos actuales: el motor solo conserva asignaciones VIGENTES sin cambios.
 * - Sin `seccionId` ejecuta la corrida completa del periodo vigente (Issue 2.11).
 * - Si ya hay una corrida en curso responde 409 y no lanza otra.
 * - Sección inexistente: 404.
 * - `origen` (Issue 2.18) marca en la auditoría si la corrida vino de Coordinación o de la
 *   tarea programada por tiempo.
 * - F-21: en el modo por sección, `conservar: false` busca sin conservar la asignación actual
 *   (“Buscar una mejor aula”) y `simular: true` devuelve la propuesta sin guardar.
 */
export async function ejecutarAsignacionADemanda(
  seccionId: string | undefined,
  prisma: PrismaClient,
  origen: OrigenCorrida = 'DEMANDA',
  opciones: OpcionesAsignacionSeccion = {},
): Promise<ResumenAsignacionDTO> {
  const bloqueado = await adquirirCandado();
  if (!bloqueado) {
    throw new HttpError(
      409,
      'Ya hay una corrida de asignación en curso. Intenta de nuevo al terminar.',
    );
  }

  try {
    if (seccionId) {
      const seccion = await prisma.seccion.findUnique({
        where: { id: seccionId },
        select: { id: true, periodo: true },
      });
      if (!seccion) {
        throw new HttpError(404, `La sección con ID '${seccionId}' no existe`);
      }

      // Issue 4.64 (R50): no se reasigna una sección de un periodo cerrado.
      await asegurarPeriodoEscribible(prisma, seccion.periodo);

      if (opciones.conservar !== false && opciones.simular !== true) {
        // Reintentar de siempre (conserva si sigue sirviendo; F-21: mejora si cabe en menos).
        const resultado = await procesarAsignacionSeccionIndividual(seccionId, prisma);
        await reubicarClasesEnChoque(seccion.periodo, prisma); // DO-12
        const verificacion = await verificarTrasSeccion(seccion.periodo, prisma);
        return resumir('seccion', seccion.periodo, null, [resultado], verificacion);
      }

      const calculo = await calcularAsignacionSeccion(seccionId, prisma, opciones);
      const simulada = opciones.simular === true;
      // Issue 2.17: la verificación cubre el periodo completo para detectar dobles reservas
      // cruzadas con otras secciones, además de revisar la asignación recién recalculada. Una
      // simulación no guardó nada: no hay qué verificar.
      if (!simulada) await reubicarClasesEnChoque(seccion.periodo, prisma); // DO-12
      const verificacion = simulada ? null : await verificarTrasSeccion(seccion.periodo, prisma);
      const resumen = resumir('seccion', seccion.periodo, null, [calculo.resultado], verificacion);
      return opciones.conservar === false
        ? { ...resumen, comparacion: comparar(calculo, simulada) }
        : resumen;
    }

    const periodo = await obtenerPeriodoVigente(prisma);
    if (!periodo) {
      // Periodo sin datos: no hay nada que asignar ni que verificar.
      return resumir('periodo', null, null, [], null);
    }

    // F-01: un periodo sin secciones no es “conforme”: no hay nada que asignar. A demanda se le
    // dice a Coordinación; la corrida programada no falla y devuelve el resumen vacío.
    const secciones = await prisma.seccion.count({ where: { periodo, activa: true } });
    if (secciones === 0) {
      if (origen === 'DEMANDA') {
        throw new HttpError(422, `No hay secciones que asignar en ${periodo}`);
      }
      return resumir('periodo', periodo, null, [], null);
    }

    const batch = await procesarCorridaBatchPeriodo(periodo, prisma, origen);
    await reubicarClasesEnChoque(periodo, prisma); // DO-12
    const verificacion = await verificarCorridaPeriodo(periodo, prisma, batch.corridaId);
    const resumen = resumir('periodo', periodo, batch.corridaId, batch.resultados, verificacion);
    // A-01 / F-10: el Inicio muestra la última corrida al recargar, también la automática.
    await guardarResumenCorrida(resumen, origen, prisma);
    return resumen;
  } finally {
    await liberarCandado();
  }
}
