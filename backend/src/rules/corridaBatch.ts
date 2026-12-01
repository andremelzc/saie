import crypto from 'crypto';
import { EstadoAsignacion, TipoEspacio } from '@prisma/client';
import { EspacioConexo } from './buscarBloqueContiguo';
import {
  AsignacionOcupacionInput,
  haySolapamientoHorario,
} from '../services/disponibilidad.service';
import { HttpError } from '../lib/http';
import { AsignacionParalelaUbicacion } from './cercaniaParalelas';
import { calcularValorSoftware, exigeSoftware, laboratoriosConSuSoftware } from './softwareEscaso';
import {
  buscarBloqueMenor,
  orquestarAsignacionSeccion,
  calcularHuellaEntradaSeccion,
  puedeConservarse,
} from './orquestadorAsignacion';
import {
  AsignacionExistenteContexto,
  ResultadoCorridaBatch,
  ResultadoOrquestacion,
  SeccionInputMotor,
} from '../types/asignacion';

export interface CorridaBatchInput {
  periodo: string;
  secciones: SeccionInputMotor[];
  todosLosEspacios: EspacioConexo[];
  obtenerVecinosContiguos: (espacioId: string) => string[];
  asignacionesPrevias?: AsignacionExistenteContexto[];
  corridaId?: string;
  maxEspaciosPorBloque?: number;
  /**
   * Issue 2.26 (riesgo R9): “Reorganizar con prioridad” al inicio del ciclo. Las secciones que
   * estaban ESCALADAS se procesan primero y ninguna asignación se conserva por idempotencia, así
   * las escaladas pueden ocupar aulas que tenían otras secciones (que se reubican después).
   */
  priorizarEscaladas?: boolean;
  /**
   * B-02: espacios ya tomados por asignaciones fijadas a mano. Sus secciones no entran a la
   * corrida (no se mueven) y nadie más puede ocupar esos espacios en sus franjas.
   */
  ocupacionesFijas?: AsignacionOcupacionInput[];
}

/**
 * Issue 2.11: Ejecuta la corrida batch de asignación para todas las secciones de un periodo académico.
 *
 * Características clave:
 * 1. **Determinismo:** Aplica ordenamiento canónico prioritario (movilidad reducida, las que tienen
 *    menos laboratorios con su software, mayor aforo y orden léxico de curso/sección).
 * 2. **Idempotencia:** Si los requerimientos de una sección no cambiaron respecto a su asignación previa
 *    vigente, se preserva íntegramente la asignación existente.
 * 3. **Acumulación de Ocupación:** Conforme se asignan secciones en el lote, sus espacios y franjas horarias
 *    quedan reservados para evitar doble asignación en las secciones subsecuentes del batch.
 * 4. **Cercanía Progresiva:** Las secciones paralelas asignadas durante la misma corrida batch sirven
 *    como referencia de cercanía para las secciones restantes del mismo curso.
 * 5. **Escalamiento Automático:** Si una sección no encuentra bloque disponible, se clasifica el motivo
 *    exacto del fallo y se marca como ESCALADA sin interrumpir la corrida de las demás secciones.
 */
export function ejecutarCorridaBatch(input: CorridaBatchInput): ResultadoCorridaBatch {
  const {
    periodo,
    secciones,
    todosLosEspacios,
    obtenerVecinosContiguos,
    asignacionesPrevias = [],
    corridaId = crypto.randomUUID(),
    maxEspaciosPorBloque = 4,
    priorizarEscaladas = false,
    ocupacionesFijas = [],
  } = input;

  const mapaEspaciosPorId = new Map<string, EspacioConexo>();
  for (const esp of todosLosEspacios) {
    mapaEspaciosPorId.set(esp.id, esp);
  }

  // Mapa de asignaciones previas indexadas por seccionId
  const mapaPrevias = new Map<string, AsignacionExistenteContexto>();
  for (const prev of asignacionesPrevias) {
    mapaPrevias.set(prev.seccionId, prev);
  }

  // Software escaso: cuánto vale cada laboratorio por su software, y cuántos laboratorios tienen
  // el software de cada sección que lo exige.
  const valorSoftwareEspacio = calcularValorSoftware(secciones, todosLosEspacios);
  const opcionesPorSoftware = new Map(
    secciones
      .filter(exigeSoftware)
      .map((s) => [s.id, laboratoriosConSuSoftware(s, todosLosEspacios).length]),
  );
  const opciones = (s: SeccionInputMotor) =>
    opcionesPorSoftware.get(s.id) ?? Number.MAX_SAFE_INTEGER;

  // Ordenamiento determinista para el lote de secciones:
  // 1. Primero las que tienen alumnos con movilidad reducida (prioridad en Piso 1)
  // 2. Las que exigen software, de la que menos laboratorios tiene con ese software a la que más:
  //    la más difícil de ubicar elige antes
  // 3. Luego por mayor número de alumnos (mayor aforo primero)
  // 4. Laboratorios antes que aulas
  // 5. Desempate por ID de sección
  // Issue 2.26: al reorganizar con prioridad, antes que todo van las que estaban escaladas.
  const estabaEscalada = (id: string) =>
    priorizarEscaladas && mapaPrevias.get(id)?.estado === EstadoAsignacion.ESCALADA ? 1 : 0;
  const seccionesOrdenadas = [...secciones].sort((a, b) => {
    const escaladaPrimero = estabaEscalada(b.id) - estabaEscalada(a.id);
    if (escaladaPrimero !== 0) {
      return escaladaPrimero;
    }

    const aMov = a.movilidadReducida ? 1 : 0;
    const bMov = b.movilidadReducida ? 1 : 0;
    if (bMov !== aMov) {
      return bMov - aMov;
    }

    if (opciones(a) !== opciones(b)) {
      return opciones(a) - opciones(b);
    }

    if (b.alumnosMatriculados !== a.alumnosMatriculados) {
      return b.alumnosMatriculados - a.alumnosMatriculados;
    }

    if (a.tipoEspacioRequerido !== b.tipoEspacioRequerido) {
      return a.tipoEspacioRequerido === TipoEspacio.LABORATORIO ? -1 : 1;
    }

    return a.id.localeCompare(b.id);
  });

  // Ocupaciones dinámicas acumuladas durante la corrida
  const ocupacionesVigentes: AsignacionOcupacionInput[] = [...ocupacionesFijas];
  // De qué sección del lote es cada reserva (las fijas y las de fuera del lote no se mueven).
  const seccionDeReserva = new Map<string, string>();

  // Mapa de ubicaciones de secciones paralelas por cursoId
  const mapaParalelasPorCurso = new Map<string, AsignacionParalelaUbicacion[]>();

  const registrarUbicacionParalela = (
    cursoId: string,
    seccionId: string,
    codigoSeccion: string,
    espacioIds: string[],
  ) => {
    const espacios = espacioIds
      .map((espId) => mapaEspaciosPorId.get(espId))
      .filter((esp): esp is EspacioConexo => esp !== undefined)
      .map((esp) => ({ pabellon: esp.pabellon, piso: esp.piso }));
    const ubicacion: AsignacionParalelaUbicacion = { seccionId, codigoSeccion, espacios };
    if (!mapaParalelasPorCurso.has(cursoId)) {
      mapaParalelasPorCurso.set(cursoId, []);
    }
    mapaParalelasPorCurso.get(cursoId)!.push(ubicacion);
  };

  // Inicializar mapa de paralelas con asignaciones previas vigentes de secciones que no están en el lote
  const idsSeccionesEnLote = new Set(secciones.map((s) => s.id));
  for (const prev of asignacionesPrevias) {
    if (prev.estado === EstadoAsignacion.VIGENTE && !idsSeccionesEnLote.has(prev.seccionId)) {
      ocupacionesVigentes.push({
        id: prev.id,
        estado: prev.estado,
        espacioIds: prev.espacioIds,
        horarios: prev.horarios,
      });
    }
  }

  // Issue 2.20 (riesgo R1 de la auditoría): las asignaciones que se van a conservar por
  // idempotencia se reservan ANTES de recorrer el lote. Si se reservaran al llegar a su sección,
  // una sección que cambió y se procesa antes vería libre el espacio y lo tomaría: doble reserva.
  // Issue 2.22 (riesgo R3): solo se conserva si sus espacios siguen sirviendo a la sección.
  // Issue 2.26: al reorganizar con prioridad no se conserva ninguna, para que las escaladas
  // puedan tomar las aulas que tenían otras secciones.
  const idsConservadas = new Set<string>();
  for (const seccion of priorizarEscaladas ? [] : secciones) {
    const previa = mapaPrevias.get(seccion.id);
    if (
      puedeConservarse(seccion, previa, todosLosEspacios) &&
      !chocaConReservadas(seccion, previa.espacioIds, ocupacionesVigentes)
    ) {
      idsConservadas.add(seccion.id);
      seccionDeReserva.set(previa.id, seccion.id);
      ocupacionesVigentes.push({
        id: previa.id,
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: previa.espacioIds,
        horarios: seccion.horarios,
      });
      registrarUbicacionParalela(
        seccion.cursoId,
        seccion.id,
        seccion.codigoSeccion,
        previa.espacioIds,
      );
    }
  }

  // F-21: una asignación conservada de varios espacios se reemplaza si ahora cabe en un bloque con
  // menos. Se busca después de reservar todas las conservadas (para no tomar espacios ajenos) y
  // quitando la reserva propia, así sus espacios cuentan libres. El nuevo bloque reemplaza a la
  // reserva anterior antes de recorrer el lote.
  const mejoras = new Map<string, ResultadoOrquestacion>();
  for (const seccion of secciones) {
    const previa = mapaPrevias.get(seccion.id);
    if (!previa || !idsConservadas.has(seccion.id) || previa.espacioIds.length <= 1) continue;
    const indice = ocupacionesVigentes.findIndex((o) => o.id === previa.id);
    const mejor = buscarBloqueMenor({
      seccion,
      todosLosEspacios,
      asignacionesVigentes: ocupacionesVigentes.filter((_, i) => i !== indice),
      obtenerVecinosContiguos,
      valorSoftwareEspacio,
      paralelasAsignadas: (mapaParalelasPorCurso.get(seccion.cursoId) ?? []).filter(
        (p) => p.seccionId !== seccion.id,
      ),
      maxEspaciosPorBloque,
      espacioIdsActuales: previa.espacioIds,
    });
    if (!mejor) continue;
    ocupacionesVigentes[indice] = { ...ocupacionesVigentes[indice], espacioIds: mejor.espacioIds };
    const paralelas = mapaParalelasPorCurso.get(seccion.cursoId) ?? [];
    mapaParalelasPorCurso.set(
      seccion.cursoId,
      paralelas.filter((p) => p.seccionId !== seccion.id),
    );
    registrarUbicacionParalela(
      seccion.cursoId,
      seccion.id,
      seccion.codigoSeccion,
      mejor.espacioIds,
    );
    idsConservadas.delete(seccion.id);
    mejoras.set(seccion.id, mejor);
  }

  const desglosePorTipoEspacio = {
    [TipoEspacio.AULA_TEORICA]: { total: 0, asignadas: 0, escaladas: 0, conservadas: 0 },
    [TipoEspacio.LABORATORIO]: { total: 0, asignadas: 0, escaladas: 0, conservadas: 0 },
  };

  const resultados: ResultadoOrquestacion[] = [];
  let contadorAsignadas = 0;
  let contadorEscaladas = 0;
  let contadorConservadas = 0;

  for (const seccion of seccionesOrdenadas) {
    const asignacionPrevia = mapaPrevias.get(seccion.id) || null;
    const huellaActual = calcularHuellaEntradaSeccion(seccion);
    const desglose = desglosePorTipoEspacio[seccion.tipoEspacioRequerido];
    desglose.total++;

    // Obtener las secciones paralelas ya ubicadas para el mismo curso
    const paralelasDelCurso = mapaParalelasPorCurso.get(seccion.cursoId) || [];

    // Idempotencia: Verificar si la asignación previa vigente sigue siendo 100% válida
    let resultado: ResultadoOrquestacion;

    const mejora = mejoras.get(seccion.id);
    if (mejora) {
      // F-21: ya reservada arriba, con menos espacios que la anterior.
      resultado = { ...mejora, huellaEntrada: huellaActual };
      contadorAsignadas++;
      desglose.asignadas++;
    } else if (asignacionPrevia && idsConservadas.has(seccion.id)) {
      resultado = {
        seccionId: seccion.id,
        codigoSeccion: seccion.codigoSeccion,
        cursoId: seccion.cursoId,
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: asignacionPrevia.espacioIds,
        huellaEntrada: huellaActual,
        conservadaPorIdempotencia: true,
      };
      contadorConservadas++;
      contadorAsignadas++;
      desglose.asignadas++;
      desglose.conservadas++;
    } else {
      // Reevaluación con el Issue 2.10
      resultado = orquestarAsignacionSeccion({
        seccion,
        todosLosEspacios,
        asignacionesVigentes: ocupacionesVigentes,
        obtenerVecinosContiguos,
        paralelasAsignadas: paralelasDelCurso,
        // La decisión de conservar ya se tomó arriba (con las reservas de toda la corrida).
        asignacionPrevia: null,
        maxEspaciosPorBloque,
        // Si cambió (p. ej. más horas), sigue en sus espacios de antes cuando están libres.
        preferirEspacioIds:
          asignacionPrevia?.estado === EstadoAsignacion.VIGENTE
            ? asignacionPrevia.espacioIds
            : undefined,
        valorSoftwareEspacio,
      });

      if (resultado.estado === EstadoAsignacion.VIGENTE) {
        contadorAsignadas++;
        desglose.asignadas++;
      } else {
        // Idempotencia de ESCALADAS: si ya estaba escalada con la misma huella, se conserva sin duplicar
        if (
          asignacionPrevia &&
          asignacionPrevia.estado === EstadoAsignacion.ESCALADA &&
          asignacionPrevia.huellaEntrada === huellaActual &&
          // Si cambió el motivo (cambió el resto del periodo), se reescribe con el actual.
          asignacionPrevia.motivoEscalamiento === resultado.motivoEscalamiento
        ) {
          resultado.conservadaPorIdempotencia = true;
          contadorConservadas++;
          desglose.conservadas++;
        }
        contadorEscaladas++;
        desglose.escaladas++;
      }
    }

    resultados.push(resultado);

    // Si fue asignada con éxito, registrar su ocupación y ubicación física para el resto de la
    // corrida. Las conservadas ya se registraron antes del recorrido.
    if (
      !idsConservadas.has(seccion.id) &&
      !mejoras.has(seccion.id) &&
      resultado.estado === EstadoAsignacion.VIGENTE &&
      resultado.espacioIds.length > 0
    ) {
      ocupacionesVigentes.push({
        id: `temp-${seccion.id}`,
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: resultado.espacioIds,
        horarios: seccion.horarios,
      });
      seccionDeReserva.set(`temp-${seccion.id}`, seccion.id);
      registrarUbicacionParalela(
        seccion.cursoId,
        seccion.id,
        seccion.codigoSeccion,
        resultado.espacioIds,
      );
    }
  }

  // Software escaso: una sección que exige software y quedó en revisión porque los laboratorios
  // con ese software están ocupados toma uno de ellos si quien lo ocupa cabe en otro espacio. Se
  // mueve a una sola sección por cada una que lo necesita, y nunca una fijada a mano.
  const seccionPorId = new Map(secciones.map((s) => [s.id, s]));
  const indicePorSeccion = new Map(resultados.map((r, i) => [r.seccionId, i]));
  for (const seccion of seccionesOrdenadas) {
    const indice = indicePorSeccion.get(seccion.id)!;
    const actual = resultados[indice];
    if (!exigeSoftware(seccion) || actual.estado !== EstadoAsignacion.ESCALADA) continue;
    if (!seccion.horarios || seccion.horarios.length === 0) continue;

    const conSuSoftware = new Set(
      laboratoriosConSuSoftware(seccion, todosLosEspacios).map((e) => e.id),
    );
    // Quienes ocupan esos laboratorios a la misma hora: primero los que no exigen software, y
    // entre ellos los más chicos (más fáciles de reubicar).
    const ocupantes = ocupacionesVigentes
      .filter(
        (o) =>
          seccionDeReserva.has(o.id) &&
          o.espacioIds.some((id) => conSuSoftware.has(id)) &&
          o.horarios.some((ho) => seccion.horarios.some((hs) => haySolapamientoHorario(ho, hs))),
      )
      .map((o) => ({ reserva: o, ocupante: seccionPorId.get(seccionDeReserva.get(o.id)!)! }))
      .filter((x) => x.ocupante !== undefined)
      .sort(
        (x, y) =>
          Number(exigeSoftware(x.ocupante)) - Number(exigeSoftware(y.ocupante)) ||
          x.ocupante.alumnosMatriculados - y.ocupante.alumnosMatriculados ||
          x.ocupante.id.localeCompare(y.ocupante.id),
      );

    for (const { reserva, ocupante } of ocupantes) {
      const sinOcupante = ocupacionesVigentes.filter((o) => o !== reserva);
      const paraSeccion = orquestarAsignacionSeccion({
        seccion,
        todosLosEspacios,
        asignacionesVigentes: sinOcupante,
        obtenerVecinosContiguos,
        paralelasAsignadas: mapaParalelasPorCurso.get(seccion.cursoId) ?? [],
        asignacionPrevia: null,
        maxEspaciosPorBloque,
        valorSoftwareEspacio,
      });
      if (paraSeccion.estado !== EstadoAsignacion.VIGENTE) continue;
      const reservaSeccion: AsignacionOcupacionInput = {
        id: `temp-${seccion.id}`,
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: paraSeccion.espacioIds,
        horarios: seccion.horarios,
      };
      const paraOcupante = orquestarAsignacionSeccion({
        seccion: ocupante,
        todosLosEspacios,
        asignacionesVigentes: [...sinOcupante, reservaSeccion],
        obtenerVecinosContiguos,
        paralelasAsignadas: (mapaParalelasPorCurso.get(ocupante.cursoId) ?? []).filter(
          (p) => p.seccionId !== ocupante.id,
        ),
        asignacionPrevia: null,
        maxEspaciosPorBloque,
        valorSoftwareEspacio,
      });
      if (paraOcupante.estado !== EstadoAsignacion.VIGENTE) continue;

      // Se aplica: las dos reservas nuevas reemplazan a la del ocupante.
      const reservaOcupante: AsignacionOcupacionInput = {
        id: `temp-${ocupante.id}`,
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: paraOcupante.espacioIds,
        horarios: ocupante.horarios,
      };
      ocupacionesVigentes.splice(
        0,
        ocupacionesVigentes.length,
        ...sinOcupante,
        reservaSeccion,
        reservaOcupante,
      );
      seccionDeReserva.set(reservaSeccion.id, seccion.id);
      seccionDeReserva.set(reservaOcupante.id, ocupante.id);

      const indiceOcupante = indicePorSeccion.get(ocupante.id)!;
      const antesOcupante = resultados[indiceOcupante];
      resultados[indice] = paraSeccion;
      resultados[indiceOcupante] = {
        ...paraOcupante,
        reubicadaPara: {
          seccionId: seccion.id,
          codigoSeccion: seccion.codigoSeccion,
          espacioIdsAnteriores: reserva.espacioIds,
        },
      };

      // Conteos: la sección pasa de escalada a asignada; el ocupante sigue asignado, pero ya no
      // conserva su asignación.
      const desgloseSeccion = desglosePorTipoEspacio[seccion.tipoEspacioRequerido];
      contadorEscaladas--;
      desgloseSeccion.escaladas--;
      contadorAsignadas++;
      desgloseSeccion.asignadas++;
      if (actual.conservadaPorIdempotencia) {
        contadorConservadas--;
        desgloseSeccion.conservadas--;
      }
      if (antesOcupante.conservadaPorIdempotencia) {
        contadorConservadas--;
        desglosePorTipoEspacio[ocupante.tipoEspacioRequerido].conservadas--;
      }

      for (const [s, espacioIds] of [
        [seccion, paraSeccion.espacioIds],
        [ocupante, paraOcupante.espacioIds],
      ] as const) {
        const paralelas = mapaParalelasPorCurso.get(s.cursoId) ?? [];
        mapaParalelasPorCurso.set(
          s.cursoId,
          paralelas.filter((p) => p.seccionId !== s.id),
        );
        registrarUbicacionParalela(s.cursoId, s.id, s.codigoSeccion, espacioIds);
      }
      break;
    }
  }

  const conflictos = detectarDobleReserva(resultados, secciones);
  if (conflictos.length > 0) {
    throw new DobleReservaError(conflictos);
  }

  return {
    corridaId,
    periodo,
    fechaEjecucion: new Date(),
    totalSecciones: secciones.length,
    asignadas: contadorAsignadas,
    escaladas: contadorEscaladas,
    conservadas: contadorConservadas,
    desglosePorTipoEspacio,
    resultados,
  };
}

/**
 * Una asignación previa que ya choca con otra reservada (dato viejo con doble reserva) no se
 * conserva: el motor la reasigna y la base se corrige sola, en vez de bloquear la corrida.
 */
function chocaConReservadas(
  seccion: SeccionInputMotor,
  espacioIds: string[],
  reservadas: AsignacionOcupacionInput[],
): boolean {
  return reservadas.some(
    (o) =>
      o.espacioIds.some((id) => espacioIds.includes(id)) &&
      o.horarios.some((ho) => seccion.horarios.some((hs) => haySolapamientoHorario(ho, hs))),
  );
}

/** Dos secciones que la corrida dejaría en el mismo espacio a la misma hora. */
export interface ConflictoDobleReserva {
  espacioId: string;
  seccionIdA: string;
  seccionIdB: string;
}

/**
 * Issue 2.20: la corrida no se guarda si deja una doble reserva. Es la red de seguridad del
 * recorrido: un error lógico del motor no debe llegar a la base.
 */
export class DobleReservaError extends HttpError {
  constructor(public readonly conflictos: ConflictoDobleReserva[]) {
    super(
      409,
      `La corrida produjo ${conflictos.length} doble(s) reserva(s) y no se guardó`,
      conflictos.map(
        (c) =>
          `Espacio ${c.espacioId}: secciones ${c.seccionIdA} y ${c.seccionIdB} a la misma hora`,
      ),
    );
    this.name = 'DobleReservaError';
  }
}

/**
 * Issue 2.20: busca pares de asignaciones vigentes de la corrida que compartan un espacio en
 * franjas que se solapan.
 */
export function detectarDobleReserva(
  resultados: ResultadoOrquestacion[],
  secciones: SeccionInputMotor[],
): ConflictoDobleReserva[] {
  const horariosPorSeccion = new Map(secciones.map((s) => [s.id, s.horarios ?? []]));
  const vigentes = resultados.filter(
    (r) => r.estado === EstadoAsignacion.VIGENTE && r.espacioIds.length > 0,
  );
  const conflictos: ConflictoDobleReserva[] = [];

  for (let i = 0; i < vigentes.length; i++) {
    for (let j = i + 1; j < vigentes.length; j++) {
      const a = vigentes[i];
      const b = vigentes[j];
      const compartidos = a.espacioIds.filter((id) => b.espacioIds.includes(id));
      if (compartidos.length === 0) continue;

      const horariosA = horariosPorSeccion.get(a.seccionId) ?? [];
      const horariosB = horariosPorSeccion.get(b.seccionId) ?? [];
      const seSolapan = horariosA.some((ha) =>
        horariosB.some((hb) => haySolapamientoHorario(ha, hb)),
      );
      if (seSolapan) {
        for (const espacioId of compartidos) {
          conflictos.push({ espacioId, seccionIdA: a.seccionId, seccionIdB: b.seccionId });
        }
      }
    }
  }

  return conflictos;
}
