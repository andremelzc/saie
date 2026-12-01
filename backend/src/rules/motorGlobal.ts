import crypto from 'crypto';
import { Worker } from 'worker_threads';
import { DiaSemana, EstadoAsignacion, TipoEspacio } from '@prisma/client';
import { BloqueCandidato, buscarBloqueContiguo, EspacioConexo } from './buscarBloqueContiguo';
import {
  AsignacionOcupacionInput,
  calcularEspaciosDisponibles,
  haySolapamientoHorario,
  HorarioSlot,
} from '../services/disponibilidad.service';
import { validarSoftwareBloque } from './validarSoftware';
import { AsignacionParalelaUbicacion, evaluarCercaniaParalelas } from './cercaniaParalelas';
import { clasificarMotivoEscalamiento, formatearMotivoEscalamiento } from './escalamiento';
import { calcularHuellaEntradaSeccion } from './orquestadorAsignacion';
import {
  CorridaBatchInput,
  detectarDobleReserva,
  DobleReservaError,
  ejecutarCorridaBatch,
} from './corridaBatch';
import { exigeSoftware } from './softwareEscaso';
import { formatearSoftware } from '../lib/software';
import {
  AsignacionExistenteContexto,
  DetalleEscalamiento,
  MotivoEscalamientoTipo,
  ResultadoCorridaBatch,
  ResultadoOrquestacion,
  SeccionInputMotor,
} from '../types/asignacion';

/**
 * Motor global: asigna el periodo completo de una vez, buscando la mejor combinación posible en
 * vez de ir sección por sección.
 *
 * El motor voraz (`ejecutarCorridaBatch`) ubica cada sección en el mejor espacio libre en ese
 * momento y nunca vuelve atrás: el orden decidía el resultado. Una sección sin software podía
 * quedarse con el único laboratorio que tenía el programa que otra necesitaba, y esa otra quedaba
 * en revisión aunque existiera un reparto en el que entraban las dos.
 *
 * Aquí las reglas duras (R-01 a R-06) siguen siendo las mismas funciones probadas: para cada
 * sección se calculan todos sus bloques posibles (tipo, capacidad real, contigüidad, software, sin
 * chocar con lo fijado a mano). Después un solver de programación entera (HiGHS) elige un bloque
 * por sección para todo el periodo a la vez, sin que dos secciones compartan un espacio a la
 * misma hora, minimizando un costo con estas prioridades, de mayor a menor:
 *
 * 1. Que quede asignada la mayor cantidad de secciones.
 * 2. Movilidad reducida en el piso 1 (R-07); fuera de él, lo más cerca del ascensor.
 * 3. Menos espacios por sección (R-04): una sección partida en dos aulas es peor para sus alumnos
 *    que cambiar de aula.
 * 4. Mover lo menos posible a quien ya tiene aula. En “Reorganizar con prioridad” mover cuesta
 *    poco, así el periodo entero se ordena mejor.
 * 5. Secciones del mismo curso en el mismo pabellón y piso (R-08).
 * 6. Menos asientos sobrantes (R-09).
 *
 * Una sección queda en revisión solo si no existe ningún reparto en el que entre, y el motivo
 * dice por qué (por ejemplo, más secciones que piden MATLAB a la misma hora que laboratorios
 * con MATLAB). El resultado tiene la misma forma que el del motor voraz, que queda de respaldo.
 */

/** Pesos del costo. Cada prioridad pesa más que todo lo que está por debajo en casos reales. */
export const PESOS_MOTOR_GLOBAL = {
  /** Una sección en revisión. */
  escalada: 10_000_000,
  /** Una sección con movilidad reducida fuera del piso 1. */
  fueraDePiso1: 1_000_000,
  /** Cada espacio de más en el bloque. */
  espacioExtra: 200_000,
  /** Mover a una sección que ya tenía aula (la mitad si conserva alguno de sus espacios). */
  mover: 100_000,
  /** Mover, en “Reorganizar con prioridad”. */
  moverReorganizando: 100,
  /** Cada pabellón distinto en el que queda un curso. */
  pabellonDelCurso: 500,
  /** Cada piso distinto (de un pabellón) en el que queda un curso. */
  pisoDelCurso: 300,
  /** Cada asiento sobrante. */
  asientoSobrante: 20,
} as const;

/** Tiempo máximo del solver por tipo de espacio, en segundos. */
const LIMITE_SEGUNDOS = 10;

/** Opciones que conserva cada sección (además de la que ya tenía y la del voraz). */
const MAX_OPCIONES_POR_SECCION = 15;

/** Un bloque posible para una sección, con su costo propio. */
interface Candidato {
  indice: number;
  seccion: SeccionInputMotor;
  bloque: BloqueCandidato;
  costo: number;
}

/**
 * El solver corre en un hilo aparte: su llamada es síncrona y, en el hilo principal, dejaría al
 * servidor sin responder a nadie mientras resuelve. El hilo carga HiGHS (`highs` en npm,
 * WebAssembly), arranca desde la solución dada y devuelve el valor de cada variable.
 */
const CODIGO_HILO_SOLVER = `
const { parentPort, workerData } = require('worker_threads');
const { ruta, lp, nombres, arranque, opciones } = workerData;
require(ruta)()
  .then((highs) => {
    const modelo = highs.createModel({ format: 'lp', data: lp });
    try {
      modelo.options.set(opciones);
      const columnas = nombres.map((n) => modelo.getColByName(n));
      modelo.setSolution({ indices: columnas, values: arranque });
      modelo.run();
      const valores = modelo.getSolution().colValue;
      parentPort.postMessage({ ok: true, valores: columnas.map((c) => valores[c]) });
    } finally {
      modelo.dispose();
    }
  })
  .catch((error) => parentPort.postMessage({ ok: false, error: String((error && error.stack) || error) }));
`;

/** Resuelve el modelo en un hilo aparte; devuelve el valor de cada variable de `nombres`. */
function resolverEnHilo(lp: string, nombres: string[], arranque: number[]): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const hilo = new Worker(CODIGO_HILO_SOLVER, {
      eval: true,
      workerData: {
        ruta: require.resolve('highs'),
        lp,
        nombres,
        arranque,
        opciones: {
          output_flag: false,
          mip_rel_gap: 0,
          mip_abs_gap: 0.5,
          time_limit: LIMITE_SEGUNDOS,
          presolve: 'on',
        },
      },
    });
    // Por si el hilo se colgara: el solver ya tiene su límite; esto es solo un seguro.
    const seguro = setTimeout(
      () => {
        void hilo.terminate();
        reject(new Error('El solver no respondió a tiempo'));
      },
      (LIMITE_SEGUNDOS + 30) * 1000,
    );
    hilo.once('message', (m: { ok: boolean; valores?: number[]; error?: string }) => {
      clearTimeout(seguro);
      void hilo.terminate();
      if (m.ok && m.valores) resolve(m.valores);
      else reject(new Error(m.error ?? 'El solver falló'));
    });
    hilo.once('error', (error) => {
      clearTimeout(seguro);
      reject(error);
    });
  });
}

const aMinutos = (hora: string) => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + (m || 0);
};

const NOMBRE_DIA: Record<DiaSemana, string> = {
  LUNES: 'lunes',
  MARTES: 'martes',
  MIERCOLES: 'miércoles',
  JUEVES: 'jueves',
  VIERNES: 'viernes',
  SABADO: 'sábado',
  DOMINGO: 'domingo',
};

const franjaTexto = (f: HorarioSlot) =>
  `el ${NOMBRE_DIA[f.diaSemana]} de ${f.horaInicio.slice(0, 5)} a ${f.horaFin.slice(0, 5)}`;

/** Bloques posibles de una sección: las reglas duras, sin mirar a las demás secciones del lote. */
function bloquesPosibles(
  seccion: SeccionInputMotor,
  espacios: EspacioConexo[],
  fijas: AsignacionOcupacionInput[],
  obtenerVecinosContiguos: (id: string) => string[],
  maxEspaciosPorBloque: number,
): { bloques: BloqueCandidato[]; libres: EspacioConexo[] } {
  let libres = espacios;
  for (const franja of seccion.horarios) {
    const ids = new Set(
      calcularEspaciosDisponibles(franja, seccion.tipoEspacioRequerido, espacios, fijas).map(
        (e) => e.id,
      ),
    );
    libres = libres.filter((e) => ids.has(e.id));
  }
  const busqueda = buscarBloqueContiguo({
    alumnosRequeridos: seccion.alumnosMatriculados,
    tipoEspacioRequerido: seccion.tipoEspacioRequerido,
    espaciosDisponibles: libres,
    obtenerVecinosContiguos,
    maxEspaciosPorBloque,
  });
  const bloques = busqueda.bloques.filter(
    (b) =>
      seccion.tipoEspacioRequerido !== TipoEspacio.LABORATORIO ||
      validarSoftwareBloque(b, seccion.softwareRequerido).cumple,
  );
  return { bloques, libres };
}

const mismoConjunto = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Lo que cuesta, por sí solo, poner a la sección en este bloque. */
function costoDelBloque(
  seccion: SeccionInputMotor,
  bloque: BloqueCandidato,
  previa: AsignacionExistenteContexto | undefined,
  costoMover: number,
): number {
  let costo = 0;
  costo += (bloque.espacioIds.length - 1) * PESOS_MOTOR_GLOBAL.espacioExtra;
  if (seccion.movilidadReducida && bloque.piso !== 1) {
    const distancia = Math.min(
      ...bloque.espacios.map((e) => e.distanciaAscensor ?? Number.POSITIVE_INFINITY),
    );
    // Fuera del piso 1, lo más cerca del ascensor (sin dato, como el más lejano).
    costo +=
      PESOS_MOTOR_GLOBAL.fueraDePiso1 +
      (Number.isFinite(distancia) ? Math.min(distancia, 999) : 999);
  }
  if (previa?.estado === EstadoAsignacion.VIGENTE && previa.espacioIds.length > 0) {
    const anteriores = previa.espacioIds;
    const sigueIgual = mismoConjunto(bloque.espacioIds, anteriores);
    // Juntarse en menos de sus mismos espacios no es mudarse.
    const dentroDeLosSuyos = bloque.espacioIds.every((id) => anteriores.includes(id));
    if (!sigueIgual && !dentroDeLosSuyos) {
      const conservaAlguno = bloque.espacioIds.some((id) => anteriores.includes(id));
      costo += conservaAlguno ? costoMover / 2 : costoMover;
    }
  }
  costo += Math.max(bloque.desperdicio, 0) * PESOS_MOTOR_GLOBAL.asientoSobrante;
  return costo;
}

/** Una expresión lineal en varias líneas (el formato LP limita el largo de cada una). */
function expresion(terminos: string[]): string {
  const lineas: string[] = [];
  for (let i = 0; i < terminos.length; i += 8) {
    lineas.push(terminos.slice(i, i + 8).join(' + '));
  }
  return lineas.join('\n + ');
}

/** Restricciones “a lo más una a la vez” por espacio y por instante. */
function restriccionesDeChoque(candidatos: Candidato[]): string[] {
  const porEspacio = new Map<string, Candidato[]>();
  for (const c of candidatos) {
    for (const id of c.bloque.espacioIds) {
      const lista = porEspacio.get(id) ?? [];
      lista.push(c);
      porEspacio.set(id, lista);
    }
  }
  const vistas = new Set<string>();
  const restricciones: string[] = [];
  for (const [, lista] of [...porEspacio.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    // Basta con mirar los instantes en que empieza alguna franja: si dos franjas se cruzan, el
    // inicio de una de ellas cae dentro de la otra.
    const instantes = new Map<string, { dia: DiaSemana; minuto: number }>();
    for (const c of lista) {
      for (const f of c.seccion.horarios) {
        instantes.set(`${f.diaSemana}@${aMinutos(f.horaInicio)}`, {
          dia: f.diaSemana,
          minuto: aMinutos(f.horaInicio),
        });
      }
    }
    for (const { dia, minuto } of instantes.values()) {
      const enUso = lista.filter((c) =>
        c.seccion.horarios.some(
          (f) =>
            f.diaSemana === dia && aMinutos(f.horaInicio) <= minuto && minuto < aMinutos(f.horaFin),
        ),
      );
      if (new Set(enUso.map((c) => c.seccion.id)).size < 2) continue;
      const indices = [...new Set(enUso.map((c) => c.indice))].sort((a, b) => a - b);
      const clave = indices.join(',');
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      restricciones.push(`${expresion(indices.map((i) => `x${i}`))} <= 1`);
    }
  }
  return restricciones;
}

/**
 * Por qué una sección con bloques posibles quedó en revisión: a alguna de sus horas, todos los
 * espacios que le sirven los usan otras secciones, y no hay reparto en el que entren todas.
 */
function explicarSinLugar(
  seccion: SeccionInputMotor,
  suyos: Candidato[],
  asignadas: Map<string, { seccion: SeccionInputMotor; espacioIds: string[] }>,
  espacios: EspacioConexo[],
): DetalleEscalamiento {
  const lesSirven = new Set(suyos.flatMap((c) => c.bloque.espacioIds));
  let peor: { franja: HorarioSlot; ocupantes: number } | null = null;
  for (const franja of seccion.horarios) {
    const ocupantes = [...asignadas.values()].filter(
      (a) =>
        a.espacioIds.some((id) => lesSirven.has(id)) &&
        a.seccion.horarios.some((h) => haySolapamientoHorario(h, franja)),
    ).length;
    if (!peor || ocupantes > peor.ocupantes) peor = { franja, ocupantes };
  }
  const cuando = peor ? franjaTexto(peor.franja) : 'en su horario';
  const n = lesSirven.size;
  if (exigeSoftware(seccion)) {
    const programas = (seccion.softwareRequerido ?? []).map(formatearSoftware).join(', ');
    return {
      tipo: MotivoEscalamientoTipo.SOFTWARE_FALTANTE,
      descripcion: `Ni reacomodando el periodo hay lugar: ${cuando} ${n === 1 ? 'el único laboratorio' : `los ${n} laboratorios`} con [${programas}] y capacidad para ${seccion.alumnosMatriculados} alumnos ${n === 1 ? 'lo usa' : 'los usan'} otras secciones que tampoco tienen otro lugar. Hay que instalarlo en más laboratorios o cambiar el horario.`,
      detallesTecnicos: { espacioIds: [...lesSirven], ocupantes: peor?.ocupantes ?? 0 },
    };
  }
  const tipo = seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO ? 'laboratorios' : 'aulas';
  const suyos2 = espacios.filter((e) => lesSirven.has(e.id));
  const repetidos = new Set(
    suyos2.map((e) => e.identificador).filter((nombre, i, todos) => todos.indexOf(nombre) !== i),
  );
  const nombres = suyos2
    .map((e) =>
      repetidos.has(e.identificador) ? `${e.identificador} (${e.pabellon})` : e.identificador,
    )
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 6)
    .join(', ');
  return {
    tipo: MotivoEscalamientoTipo.HORARIO_BLOQUEADO,
    descripcion: `Ni reacomodando el periodo hay lugar: ${cuando} ${n === 1 ? 'el único de los' : `los ${n}`} ${tipo} con capacidad para ${seccion.alumnosMatriculados} alumnos (${nombres}${n > 6 ? '…' : ''}) ${n === 1 ? 'lo usa' : 'los usan'} otras secciones que tampoco tienen otro lugar.`,
    detallesTecnicos: { espacioIds: [...lesSirven], ocupantes: peor?.ocupantes ?? 0 },
  };
}

/**
 * Arma y resuelve el modelo de un grupo de secciones (todas de un mismo tipo de espacio).
 * x_k = la sección usa el bloque k; y_i = la sección i queda en revisión; u = el curso ocupa ese
 * pabellón o piso. Arranca desde la solución del voraz: el solver solo la mejora, así el
 * resultado nunca es peor que el de antes aunque se acabe el tiempo.
 */
async function resolverGrupo(
  secciones: SeccionInputMotor[],
  candidatosPorSeccion: Map<string, Candidato[]>,
  vorazPorSeccion: Map<string, ResultadoOrquestacion>,
): Promise<Map<string, Candidato>> {
  const candidatos = secciones.flatMap((s) => candidatosPorSeccion.get(s.id) ?? []);
  const x = (c: Candidato) => `x${c.indice}`;
  const terminosObjetivo: string[] = candidatos
    .filter((c) => c.costo !== 0)
    .map((c) => `${c.costo} ${x(c)}`);
  secciones.forEach((_, i) => terminosObjetivo.push(`${PESOS_MOTOR_GLOBAL.escalada} y${i}`));

  const restricciones: string[] = [];
  secciones.forEach((s, i) => {
    const suyos = candidatosPorSeccion.get(s.id)!;
    restricciones.push(`${expresion([...suyos.map(x), `y${i}`])} = 1`);
  });
  restricciones.push(...restriccionesDeChoque(candidatos));

  // Cercanía (R-08): cuántos pabellones y pisos distintos ocupa cada curso con varias secciones.
  const lugares: string[] = [];
  const lugaresDe = new Map<number, string[]>();
  const porCurso = new Map<string, Candidato[]>();
  for (const c of candidatos) {
    const lista = porCurso.get(c.seccion.cursoId) ?? [];
    lista.push(c);
    porCurso.set(c.seccion.cursoId, lista);
  }
  for (const [, lista] of [...porCurso.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (new Set(lista.map((c) => c.seccion.id)).size < 2) continue;
    const variables = new Map<string, string>();
    const variable = (clave: string, peso: number) => {
      let v = variables.get(clave);
      if (!v) {
        v = `u${lugares.length}`;
        variables.set(clave, v);
        lugares.push(v);
        terminosObjetivo.push(`${peso} ${v}`);
      }
      return v;
    };
    for (const c of lista) {
      const pabellon = variable(`P:${c.bloque.pabellon}`, PESOS_MOTOR_GLOBAL.pabellonDelCurso);
      const piso = variable(
        `F:${c.bloque.pabellon}:${c.bloque.piso}`,
        PESOS_MOTOR_GLOBAL.pisoDelCurso,
      );
      lugaresDe.set(c.indice, [pabellon, piso]);
      restricciones.push(`${x(c)} - ${pabellon} <= 0`);
      restricciones.push(`${x(c)} - ${piso} <= 0`);
    }
  }

  const binarias = [...candidatos.map(x), ...secciones.map((_, i) => `y${i}`), ...lugares];
  const lp = [
    'Minimize',
    ` obj: ${expresion(terminosObjetivo)}`,
    'Subject To',
    ...restricciones.map((r, i) => ` c${i}: ${r}`),
    'Binary',
    ...Array.from(
      { length: Math.ceil(binarias.length / 10) },
      (_, i) => ` ${binarias.slice(i * 10, i * 10 + 10).join(' ')}`,
    ),
    'End',
  ].join('\n');

  // Arranque: la solución del voraz.
  const arranque = new Map<string, number>();
  secciones.forEach((s, i) => {
    const suya = vorazPorSeccion.get(s.id);
    const c =
      suya?.estado === EstadoAsignacion.VIGENTE
        ? candidatosPorSeccion
            .get(s.id)!
            .find((k) => mismoConjunto(k.bloque.espacioIds, suya.espacioIds))
        : undefined;
    if (c) {
      arranque.set(x(c), 1);
      for (const lugar of lugaresDe.get(c.indice) ?? []) arranque.set(lugar, 1);
    } else {
      arranque.set(`y${i}`, 1);
    }
  });

  const valores = await resolverEnHilo(
    lp,
    binarias,
    binarias.map((nombre) => arranque.get(nombre) ?? 0),
  );
  const elegidos = new Map<string, Candidato>();
  candidatos.forEach((c, i) => {
    if (valores[i] > 0.5) elegidos.set(c.seccion.id, c);
  });
  return elegidos;
}

/**
 * Corrida del periodo con el motor global. Recibe lo mismo que `ejecutarCorridaBatch` y devuelve
 * lo mismo, así el resto del sistema (guardado, Historial, avisos, verificación) no cambia. Si el
 * solver falla, lanza: quien llama usa el motor voraz de respaldo.
 */
export async function ejecutarCorridaGlobal(
  input: CorridaBatchInput,
): Promise<ResultadoCorridaBatch> {
  const {
    periodo,
    todosLosEspacios,
    obtenerVecinosContiguos,
    asignacionesPrevias = [],
    corridaId = crypto.randomUUID(),
    maxEspaciosPorBloque = 4,
    priorizarEscaladas = false,
    ocupacionesFijas = [],
  } = input;
  // Orden fijo de entrada: la misma entrada da siempre el mismo modelo y el mismo resultado.
  const secciones = [...input.secciones].sort((a, b) => a.id.localeCompare(b.id));
  const costoMover = priorizarEscaladas
    ? PESOS_MOTOR_GLOBAL.moverReorganizando
    : PESOS_MOTOR_GLOBAL.mover;

  const previaPorSeccion = new Map(asignacionesPrevias.map((p) => [p.seccionId, p]));
  const enLote = new Set(secciones.map((s) => s.id));
  // Lo que no se mueve: lo fijado a mano y lo vigente de secciones fuera del lote.
  const fijas: AsignacionOcupacionInput[] = [
    ...ocupacionesFijas,
    ...asignacionesPrevias
      .filter((p) => p.estado === EstadoAsignacion.VIGENTE && !enLote.has(p.seccionId))
      .map((p) => ({ id: p.id, estado: p.estado, espacioIds: p.espacioIds, horarios: p.horarios })),
  ];

  // La solución del motor voraz: punto de partida del solver y piso de calidad.
  const voraz = ejecutarCorridaBatch(input);
  const vorazPorSeccion = new Map(voraz.resultados.map((x) => [x.seccionId, x]));

  // 1. Bloques posibles de cada sección (reglas duras). Cada sección conserva sus mejores
  // opciones por costo propio, más la que ya tenía y la del voraz: así el modelo es manejable sin
  // perder las soluciones que importan.
  const candidatos: Candidato[] = [];
  const candidatosPorSeccion = new Map<string, Candidato[]>();
  const sinBloques = new Map<string, DetalleEscalamiento>();
  for (const seccion of secciones) {
    if (!seccion.horarios || seccion.horarios.length === 0) {
      sinBloques.set(
        seccion.id,
        clasificarMotivoEscalamiento({
          seccion,
          todosLosEspacios,
          espaciosDisponiblesEnFranja: [],
        }),
      );
      continue;
    }
    const { bloques, libres } = bloquesPosibles(
      seccion,
      todosLosEspacios,
      fijas,
      obtenerVecinosContiguos,
      maxEspaciosPorBloque,
    );
    if (bloques.length === 0) {
      sinBloques.set(
        seccion.id,
        clasificarMotivoEscalamiento({
          seccion,
          todosLosEspacios,
          espaciosDisponiblesEnFranja: libres,
          softwareRequerido: seccion.softwareRequerido,
        }),
      );
      continue;
    }
    const previa = previaPorSeccion.get(seccion.id);
    const suyaVoraz = vorazPorSeccion.get(seccion.id);
    const imprescindible = (b: BloqueCandidato) =>
      (previa?.estado === EstadoAsignacion.VIGENTE &&
        mismoConjunto(b.espacioIds, previa.espacioIds)) ||
      (suyaVoraz?.estado === EstadoAsignacion.VIGENTE &&
        mismoConjunto(b.espacioIds, suyaVoraz.espacioIds));
    const ordenados = bloques
      .map((bloque) => ({
        bloque,
        costo: costoDelBloque(seccion, bloque, previa, costoMover),
        clave: [...bloque.espacioIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join('|'),
      }))
      .sort((a, b) => a.costo - b.costo || a.clave.localeCompare(b.clave));
    const elegidos = ordenados.filter(
      (o, i) => i < MAX_OPCIONES_POR_SECCION || imprescindible(o.bloque),
    );
    const suyos = elegidos.map(({ bloque, costo }) => {
      const c: Candidato = { indice: candidatos.length, seccion, bloque, costo };
      candidatos.push(c);
      return c;
    });
    candidatosPorSeccion.set(seccion.id, suyos);
  }

  // 2 y 3. Aulas y laboratorios nunca comparten espacios: son dos problemas independientes, y
  // resolverlos por separado es mucho más rápido. La cercanía se mide dentro de cada tipo.
  const elegidos = new Map<string, Candidato>();
  for (const tipo of [TipoEspacio.AULA_TEORICA, TipoEspacio.LABORATORIO]) {
    const delTipo = secciones.filter(
      (s) => s.tipoEspacioRequerido === tipo && candidatosPorSeccion.has(s.id),
    );
    if (delTipo.length === 0) continue;
    const resueltos = await resolverGrupo(delTipo, candidatosPorSeccion, vorazPorSeccion);
    for (const [id, c] of resueltos) elegidos.set(id, c);
  }

  // 4. Traducir la solución al resultado de siempre.
  const asignadas = new Map<string, { seccion: SeccionInputMotor; espacioIds: string[] }>();
  for (const [id, c] of elegidos) {
    asignadas.set(id, { seccion: c.seccion, espacioIds: c.bloque.espacioIds });
  }
  const ubicacionesPorCurso = new Map<string, AsignacionParalelaUbicacion[]>();
  for (const [, c] of elegidos) {
    const lista = ubicacionesPorCurso.get(c.seccion.cursoId) ?? [];
    lista.push({
      seccionId: c.seccion.id,
      codigoSeccion: c.seccion.codigoSeccion,
      espacios: c.bloque.espacios.map((e) => ({ pabellon: e.pabellon, piso: e.piso })),
    });
    ubicacionesPorCurso.set(c.seccion.cursoId, lista);
  }

  const desglosePorTipoEspacio = {
    [TipoEspacio.AULA_TEORICA]: { total: 0, asignadas: 0, escaladas: 0, conservadas: 0 },
    [TipoEspacio.LABORATORIO]: { total: 0, asignadas: 0, escaladas: 0, conservadas: 0 },
  };
  let asignadasTotal = 0;
  let escaladasTotal = 0;
  let conservadasTotal = 0;

  const resultados: ResultadoOrquestacion[] = input.secciones.map((seccion) => {
    const huellaEntrada = calcularHuellaEntradaSeccion(seccion);
    const previa = previaPorSeccion.get(seccion.id);
    const desglose = desglosePorTipoEspacio[seccion.tipoEspacioRequerido];
    desglose.total++;
    const elegido = elegidos.get(seccion.id);

    if (elegido) {
      asignadasTotal++;
      desglose.asignadas++;
      const { bloque } = elegido;
      const vigenteAntes =
        previa?.estado === EstadoAsignacion.VIGENTE ? previa.espacioIds : ([] as string[]);
      const igual = vigenteAntes.length > 0 && mismoConjunto(bloque.espacioIds, vigenteAntes);
      const conservada = igual && previa?.huellaEntrada === huellaEntrada;
      if (conservada) {
        conservadasTotal++;
        desglose.conservadas++;
      }
      const fueraDePiso1 = Boolean(seccion.movilidadReducida) && bloque.piso !== 1;
      const resultado: ResultadoOrquestacion = {
        seccionId: seccion.id,
        codigoSeccion: seccion.codigoSeccion,
        cursoId: seccion.cursoId,
        estado: EstadoAsignacion.VIGENTE,
        bloqueAsignado: bloque,
        espacioIds: bloque.espacioIds,
        puntajeCercania: evaluarCercaniaParalelas(
          bloque,
          (ubicacionesPorCurso.get(seccion.cursoId) ?? []).filter(
            (p) => p.seccionId !== seccion.id,
          ),
        ),
        fallbackPiso1Aplicado: fueraDePiso1,
        ...(fueraDePiso1 && {
          motivoFallbackPiso1:
            'No hay forma de ubicarla en el piso 1 ni reacomodando el periodo; quedó en el piso más cercano al ascensor.',
        }),
        huellaEntrada,
        ...(conservada && { conservadaPorIdempotencia: true }),
      };
      // Sus datos no cambiaron y aun así se mueve: lo pide el reparto del periodo.
      if (!igual && vigenteAntes.length > 0) {
        if (bloque.espacioIds.length < vigenteAntes.length) {
          resultado.mejora = { espacioIdsAnteriores: vigenteAntes };
        } else if (previa?.huellaEntrada === huellaEntrada) {
          resultado.reacomodada = { espacioIdsAnteriores: vigenteAntes };
        }
      }
      return resultado;
    }

    escaladasTotal++;
    desglose.escaladas++;
    const detalle =
      sinBloques.get(seccion.id) ??
      explicarSinLugar(
        seccion,
        candidatosPorSeccion.get(seccion.id) ?? [],
        asignadas,
        todosLosEspacios,
      );
    const motivoEscalamiento = formatearMotivoEscalamiento(detalle);
    // Se reescribe si cambió el motivo, aunque sus datos sigan iguales: lo que cambió puede ser el
    // resto del periodo (otro software instalado, un espacio ocupado o liberado).
    const sigueIgual =
      previa?.estado === EstadoAsignacion.ESCALADA &&
      previa.huellaEntrada === huellaEntrada &&
      previa.motivoEscalamiento === motivoEscalamiento;
    if (sigueIgual) {
      conservadasTotal++;
      desglose.conservadas++;
    }
    return {
      seccionId: seccion.id,
      codigoSeccion: seccion.codigoSeccion,
      cursoId: seccion.cursoId,
      estado: EstadoAsignacion.ESCALADA,
      espacioIds: [],
      motivoEscalamiento,
      detalleEscalamiento: detalle,
      huellaEntrada,
      ...(sigueIgual && { conservadaPorIdempotencia: true }),
    };
  });

  // Red de seguridad de siempre (Issue 2.20): nunca se guarda una doble reserva.
  const conflictos = detectarDobleReserva(resultados, input.secciones);
  if (conflictos.length > 0) throw new DobleReservaError(conflictos);
  // Y nunca peor que el motor voraz: si dejara más secciones en revisión, algo falló.
  if (escaladasTotal > voraz.escaladas) {
    throw new Error(
      `El motor global dejó ${escaladasTotal} secciones en revisión y el voraz ${voraz.escaladas}`,
    );
  }

  return {
    corridaId,
    periodo,
    fechaEjecucion: new Date(),
    totalSecciones: input.secciones.length,
    asignadas: asignadasTotal,
    escaladas: escaladasTotal,
    conservadas: conservadasTotal,
    desglosePorTipoEspacio,
    resultados,
  };
}
