import crypto from 'crypto';
import { EstadoAsignacion, TipoEspacio } from '@prisma/client';
import { BloqueCandidato, buscarBloqueContiguo, EspacioConexo } from './buscarBloqueContiguo';
import {
  calcularEspaciosDisponibles,
  AsignacionOcupacionInput,
} from '../services/disponibilidad.service';
import { validarSoftwareBloque } from './validarSoftware';
import { calcularCapacidadReal } from './calcularCapacidadReal';
import { priorizarBloquesPiso1 } from './accesibilidad';
import { AsignacionParalelaUbicacion, evaluarCercaniaParalelas } from './cercaniaParalelas';
import { clasificarMotivoEscalamiento, formatearMotivoEscalamiento } from './escalamiento';
import {
  AsignacionExistenteContexto,
  ResultadoOrquestacion,
  SeccionInputMotor,
} from '../types/asignacion';

export interface OrquestarAsignacionInput {
  seccion: SeccionInputMotor;
  todosLosEspacios: EspacioConexo[];
  asignacionesVigentes: AsignacionOcupacionInput[];
  obtenerVecinosContiguos: (espacioId: string) => string[];
  paralelasAsignadas?: AsignacionParalelaUbicacion[];
  asignacionPrevia?: AsignacionExistenteContexto | null;
  maxEspaciosPorBloque?: number;
  /**
   * F-21: `false` no conserva la asignación previa aunque siga sirviendo (“Buscar una mejor
   * aula”). Por defecto se conserva (Issue 2.20), salvo que haya un bloque con menos espacios.
   */
  conservar?: boolean;
  /**
   * Entre bloques con la misma cantidad de espacios, preferir los que incluyen estos (los de la
   * asignación anterior), para que los alumnos no cambien de salón sin necesidad: al buscar una
   * mejor aula (F-21) y cuando la sección cambia (p. ej. al juntar sus horas de teoría y de
   * laboratorio, sigue en el mismo laboratorio si está libre en todas sus horas).
   */
  preferirEspacioIds?: string[];
  /**
   * Software escaso: cuánto vale cada laboratorio por su software (`calcularValorSoftware`). Entre
   * laboratorios, se prefiere el que menos vale, para no gastar uno con software escaso en quien no
   * lo necesita.
   */
  valorSoftwareEspacio?: Map<string, number>;
}

/**
 * F-21: busca para una sección un bloque con MENOS espacios que el que tiene. Devuelve la nueva
 * asignación (marcada con `mejora`) o `null` si no hay una mejora clara. `asignacionesVigentes` no
 * debe incluir la asignación actual de la sección, para que sus propios espacios cuenten libres.
 *
 * Conservar es intencional (Issue 2.20: la corrida nocturna no debe mover secciones sin motivo),
 * así que solo se reemplaza una asignación cuando la mejora es medible: menos espacios.
 */
export function buscarBloqueMenor(
  input: OrquestarAsignacionInput & { espacioIdsActuales: string[] },
): ResultadoOrquestacion | null {
  const { espacioIdsActuales, ...resto } = input;
  if (espacioIdsActuales.length <= 1) return null;
  const nuevo = orquestarAsignacionSeccion({
    ...resto,
    asignacionPrevia: null,
    conservar: false,
    preferirEspacioIds: espacioIdsActuales,
  });
  if (
    nuevo.estado !== EstadoAsignacion.VIGENTE ||
    nuevo.espacioIds.length >= espacioIdsActuales.length
  ) {
    return null;
  }
  return { ...nuevo, mejora: { espacioIdsAnteriores: espacioIdsActuales } };
}

/**
 * Issue 2.21: dos bloques cuyo desperdicio de asientos cae en el mismo tramo de este tamaño se
 * consideran “de tamaño parecido”, y entre ellos decide la cercanía con las secciones del curso.
 * Fuera de ese margen gana siempre el bloque más justo: las aulas se ocupan de menor a mayor.
 */
export const MARGEN_DESPERDICIO_ASIENTOS = 10;

/**
 * Issue 2.22 (riesgo R3 de la auditoría): una asignación solo se conserva si sus espacios siguen
 * sirviendo a la sección. La huella mira solo los datos de la sección; sin esta comprobación, un
 * aula deshabilitada, con menos capacidad (PCs malogradas, aforo menor) o sin el software
 * requerido se conservaba igual y la sección nunca se movía.
 *
 * `espaciosDisponibles` son los espacios habilitados: un espacio ausente cuenta como no válido.
 */
export function espaciosSiguenSirviendo(
  seccion: SeccionInputMotor,
  espacioIds: string[],
  espaciosDisponibles: EspacioConexo[],
): boolean {
  const porId = new Map(espaciosDisponibles.map((e) => [e.id, e]));
  const espacios = espacioIds.map((id) => porId.get(id));
  if (espacios.length === 0 || espacios.includes(undefined)) return false;

  const bloque = espacios as EspacioConexo[];
  if (bloque.some((e) => e.tipo !== seccion.tipoEspacioRequerido)) return false;

  const capacidad = bloque.reduce((suma, e) => suma + calcularCapacidadReal(e), 0);
  if (capacidad < seccion.alumnosMatriculados) return false;

  if (seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO) {
    const resultado = validarSoftwareBloque(
      {
        espacios: bloque,
        espacioIds,
        capacidadTotal: capacidad,
        desperdicio: capacidad - seccion.alumnosMatriculados,
        piso: bloque[0].piso,
        pabellon: bloque[0].pabellon,
        tipo: TipoEspacio.LABORATORIO,
      },
      seccion.softwareRequerido,
    );
    if (!resultado.cumple) return false;
  }

  return true;
}

/**
 * Una asignación previa se conserva por idempotencia si sigue vigente, los datos de la sección
 * no cambiaron (misma huella) y sus espacios siguen sirviendo.
 */
export function puedeConservarse(
  seccion: SeccionInputMotor,
  asignacionPrevia: AsignacionExistenteContexto | null | undefined,
  espaciosDisponibles: EspacioConexo[],
): asignacionPrevia is AsignacionExistenteContexto {
  return Boolean(
    asignacionPrevia &&
    asignacionPrevia.estado === EstadoAsignacion.VIGENTE &&
    asignacionPrevia.huellaEntrada === calcularHuellaEntradaSeccion(seccion) &&
    asignacionPrevia.espacioIds.length > 0 &&
    espaciosSiguenSirviendo(seccion, asignacionPrevia.espacioIds, espaciosDisponibles),
  );
}

/**
 * Genera una huella digital determinista (hash SHA-256) basada en los datos y restricciones
 * de la sección. Usada para garantizar idempotencia en asignaciones repetidas.
 */
export function calcularHuellaEntradaSeccion(seccion: SeccionInputMotor): string {
  const horariosNormalizados = (seccion.horarios || [])
    .map((h) => `${h.diaSemana}:${h.horaInicio}-${h.horaFin}`)
    .sort((a, b) => a.localeCompare(b))
    .join('|');

  const softwareNormalizado = (seccion.softwareRequerido || [])
    .map((s) => `${s.nombreNormalizado}@${s.comparacionVersion}:${s.version}`)
    .sort((a, b) => a.localeCompare(b))
    .join('|');

  const payload = [
    seccion.cursoId,
    seccion.codigoSeccion,
    seccion.periodo,
    seccion.tipoEspacioRequerido,
    seccion.alumnosMatriculados,
    Boolean(seccion.movilidadReducida),
    horariosNormalizados,
    softwareNormalizado,
  ].join(':::');

  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Issue 2.10 & 2.14: Orquesta la asignación integral para una sección individual,
 * aplicando las 5 reglas del motor:
 *
 * 1. Capacidad real (aforo nominal vs PCs malogradas)
 * 2. Disponibilidad temporal estricta en todas las franjas horarias de la sección
 * 3. Contigüidad física (bloques conexos en el mismo piso y pabellón)
 * 4. Matriz de software para laboratorios (omisión automática en aulas teóricas)
 * 5. Accesibilidad (Piso 1 si movilidad reducida) y cercanía física entre secciones paralelas
 *
 * Si no es factible satisfacer las reglas, escala automáticamente a revisión manual (Issue 2.12).
 */
export function orquestarAsignacionSeccion(input: OrquestarAsignacionInput): ResultadoOrquestacion {
  const {
    seccion,
    todosLosEspacios,
    asignacionesVigentes,
    obtenerVecinosContiguos,
    paralelasAsignadas = [],
    asignacionPrevia,
    maxEspaciosPorBloque = 4,
    conservar = true,
    preferirEspacioIds,
    valorSoftwareEspacio,
  } = input;

  const huellaEntrada = calcularHuellaEntradaSeccion(seccion);

  // Idempotencia: si ya existía asignación VIGENTE, los requerimientos no cambiaron y sus
  // espacios siguen sirviendo (Issue 2.22), se conserva. F-21: salvo que ahora quepa en un bloque
  // con menos espacios, o que se pida no conservar.
  if (conservar && puedeConservarse(seccion, asignacionPrevia, todosLosEspacios)) {
    const mejor = buscarBloqueMenor({
      ...input,
      espacioIdsActuales: asignacionPrevia.espacioIds,
    });
    if (mejor) return mejor;
    return {
      seccionId: seccion.id,
      codigoSeccion: seccion.codigoSeccion,
      cursoId: seccion.cursoId,
      estado: EstadoAsignacion.VIGENTE,
      espacioIds: asignacionPrevia.espacioIds,
      huellaEntrada,
      conservadaPorIdempotencia: true,
    };
  }

  // 1. Validar horarios
  if (!seccion.horarios || seccion.horarios.length === 0) {
    const detalle = clasificarMotivoEscalamiento({
      seccion,
      todosLosEspacios,
      espaciosDisponiblesEnFranja: [],
    });

    return {
      seccionId: seccion.id,
      codigoSeccion: seccion.codigoSeccion,
      cursoId: seccion.cursoId,
      estado: EstadoAsignacion.ESCALADA,
      espacioIds: [],
      motivoEscalamiento: formatearMotivoEscalamiento(detalle),
      detalleEscalamiento: detalle,
      huellaEntrada,
    };
  }

  // 2. Calcular espacios disponibles que estén libres en TODAS las franjas horarias de la sección
  let espaciosDisponiblesEnTodasFranjas = [...todosLosEspacios];

  for (const slot of seccion.horarios) {
    const libresEnSlot = calcularEspaciosDisponibles(
      slot,
      seccion.tipoEspacioRequerido,
      todosLosEspacios,
      asignacionesVigentes,
    );
    const idsLibresEnSlot = new Set(libresEnSlot.map((e) => e.id));
    espaciosDisponiblesEnTodasFranjas = espaciosDisponiblesEnTodasFranjas.filter((e) =>
      idsLibresEnSlot.has(e.id),
    );
  }

  // 3. Buscar bloques contiguos conexos con capacidad suficiente
  const resBusqueda = buscarBloqueContiguo({
    alumnosRequeridos: seccion.alumnosMatriculados,
    tipoEspacioRequerido: seccion.tipoEspacioRequerido,
    espaciosDisponibles: espaciosDisponiblesEnTodasFranjas,
    obtenerVecinosContiguos,
    maxEspaciosPorBloque,
  });

  if (!resBusqueda.encontrado || resBusqueda.bloques.length === 0) {
    const detalle = clasificarMotivoEscalamiento({
      seccion,
      todosLosEspacios,
      espaciosDisponiblesEnFranja: espaciosDisponiblesEnTodasFranjas,
      softwareRequerido: seccion.softwareRequerido,
    });

    return {
      seccionId: seccion.id,
      codigoSeccion: seccion.codigoSeccion,
      cursoId: seccion.cursoId,
      estado: EstadoAsignacion.ESCALADA,
      espacioIds: [],
      motivoEscalamiento: formatearMotivoEscalamiento(detalle),
      detalleEscalamiento: detalle,
      huellaEntrada,
    };
  }

  // 4. Filtrar bloques por Matriz de Software (si es LABORATORIO)
  let bloquesCandidatos = resBusqueda.bloques;

  if (
    seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO &&
    seccion.softwareRequerido &&
    seccion.softwareRequerido.length > 0
  ) {
    bloquesCandidatos = bloquesCandidatos.filter((bloque) => {
      const resSoft = validarSoftwareBloque(bloque, seccion.softwareRequerido);
      return resSoft.cumple;
    });

    if (bloquesCandidatos.length === 0) {
      const detalle = clasificarMotivoEscalamiento({
        seccion,
        todosLosEspacios,
        espaciosDisponiblesEnFranja: espaciosDisponiblesEnTodasFranjas,
        softwareRequerido: seccion.softwareRequerido,
      });

      return {
        seccionId: seccion.id,
        codigoSeccion: seccion.codigoSeccion,
        cursoId: seccion.cursoId,
        estado: EstadoAsignacion.ESCALADA,
        espacioIds: [],
        motivoEscalamiento: formatearMotivoEscalamiento(detalle),
        detalleEscalamiento: detalle,
        huellaEntrada,
      };
    }
  }

  // 5. Evaluar accesibilidad y movilidad reducida (Piso 1)
  const tieneMovilidad = Boolean(seccion.movilidadReducida);
  const resPriorizacion = priorizarBloquesPiso1(bloquesCandidatos, tieneMovilidad);
  bloquesCandidatos = resPriorizacion.bloques;

  // 6. Evaluar puntuación de cercanía con secciones paralelas (Issue 2.13 & 2.14)
  interface BloqueConMetricas {
    bloque: BloqueCandidato;
    puntajeCercania: number;
    esPiso1: boolean;
  }

  const bloquesEvaluados: BloqueConMetricas[] = bloquesCandidatos.map((bloque) => ({
    bloque,
    puntajeCercania: evaluarCercaniaParalelas(bloque, paralelasAsignadas),
    esPiso1: bloque.piso === 1,
  }));

  // 7. Criterio jerárquico de selección y desempate (Issue 2.21, riesgo R2 de la auditoría:
  //    las aulas se ocupan de menor a mayor; la cercanía solo desempata entre aulas parecidas):
  // (1) Si aplica movilidad reducida: Piso 1 tiene máxima prioridad
  // (2) Menor cantidad de espacios en el bloque
  //     Los que incluyen los espacios actuales de la sección (no cambiar de salón sin necesidad)
  //     En laboratorios, el de software menos pedido (no gastar uno con software escaso)
  // (3) Menor desperdicio de aforo, por tramos de MARGEN_DESPERDICIO_ASIENTOS
  // (4) Mayor puntaje de cercanía entre secciones paralelas
  // (5) Menor desperdicio exacto
  // (6) Menor número de piso
  // (7) Orden léxico de identificadores
  const preferidos = new Set(preferirEspacioIds ?? []);
  const tramoDesperdicio = (b: BloqueConMetricas) =>
    Math.floor(b.bloque.desperdicio / MARGEN_DESPERDICIO_ASIENTOS);

  bloquesEvaluados.sort((a, b) => {
    if (tieneMovilidad) {
      if (a.esPiso1 !== b.esPiso1) {
        return a.esPiso1 ? -1 : 1;
      }
    }

    if (a.bloque.espacios.length !== b.bloque.espacios.length) {
      return a.bloque.espacios.length - b.bloque.espacios.length;
    }

    // Primero los bloques que comparten espacios con la asignación anterior.
    if (preferidos.size > 0) {
      const enComun = (x: BloqueConMetricas) =>
        x.bloque.espacioIds.filter((id) => preferidos.has(id)).length;
      if (enComun(a) !== enComun(b)) return enComun(b) - enComun(a);
    }

    // Software escaso: el laboratorio que menos secciones con software exigido podría atender.
    if (valorSoftwareEspacio && seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO) {
      const valor = (x: BloqueConMetricas) =>
        x.bloque.espacioIds.reduce((suma, id) => suma + (valorSoftwareEspacio.get(id) ?? 0), 0);
      if (valor(a) !== valor(b)) return valor(a) - valor(b);
    }

    if (tramoDesperdicio(a) !== tramoDesperdicio(b)) {
      return tramoDesperdicio(a) - tramoDesperdicio(b);
    }

    if (b.puntajeCercania !== a.puntajeCercania) {
      return b.puntajeCercania - a.puntajeCercania;
    }

    if (a.bloque.desperdicio !== b.bloque.desperdicio) {
      return a.bloque.desperdicio - b.bloque.desperdicio;
    }

    if (a.bloque.piso !== b.bloque.piso) {
      return a.bloque.piso - b.bloque.piso;
    }

    const identsA = a.bloque.espacios
      .map((e) => e.identificador)
      .sort((x, y) => x.localeCompare(y))
      .join(', ');
    const identsB = b.bloque.espacios
      .map((e) => e.identificador)
      .sort((x, y) => x.localeCompare(y))
      .join(', ');

    return identsA.localeCompare(identsB);
  });

  const seleccionado = bloquesEvaluados[0];

  return {
    seccionId: seccion.id,
    codigoSeccion: seccion.codigoSeccion,
    cursoId: seccion.cursoId,
    estado: EstadoAsignacion.VIGENTE,
    bloqueAsignado: seleccionado.bloque,
    espacioIds: seleccionado.bloque.espacioIds,
    puntajeCercania: seleccionado.puntajeCercania,
    fallbackPiso1Aplicado: tieneMovilidad ? resPriorizacion.fallbackAplicado : false,
    motivoFallbackPiso1: resPriorizacion.motivoFallback,
    huellaEntrada,
  };
}
