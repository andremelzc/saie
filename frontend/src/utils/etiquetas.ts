import type { TonoBadge } from '../components/ui/BadgeEstado';
import type {
  ComparacionVersion,
  EstadoAlerta,
  EstadoAsignacion,
  ReglaVerificacion,
  ResultadoVerificacionDTO,
  TipoAlerta,
  TipoEventoAuditoria,
  TipoEspacio,
} from '../types/admin';
import type { RolCuenta } from '../types/auth';
import type { DiaSemana } from '../types/consulta';
import type { EstadoAsignacionDTO } from '../types/horario';
import { grupoDeSeccion, rotuloClase } from './horario';
import {
  ESTADO_ASIGNACION as DICCIONARIO_ESTADO_ASIGNACION,
  EVENTO_AUDITORIA as DICCIONARIO_EVENTO_AUDITORIA,
} from './diccionarios';

/**
 * Vocabulario único de la interfaz. Los valores internos del backend (enums, códigos) nunca se
 * muestran tal cual: cada pantalla los traduce aquí, para que un mismo estado se llame igual y
 * tenga el mismo color en todo el producto.
 */

export interface EstadoVisual {
  etiqueta: string;
  tono: TonoBadge;
}

export const ETIQUETA_ROL: Record<RolCuenta, string> = {
  ALUMNO: 'Estudiante',
  DOCENTE: 'Docente',
  COORDINACION_ACADEMICA: 'Coordinación Académica',
  JEFATURA_LABORATORIOS: 'Jefatura de Laboratorios',
};

export const ETIQUETA_TIPO_ESPACIO: Record<TipoEspacio, string> = {
  AULA_TEORICA: 'Aula teórica',
  LABORATORIO: 'Laboratorio',
};

/** Plural para los filtros (“Aulas teóricas”, “Laboratorios”). */
export const ETIQUETA_TIPO_ESPACIO_PLURAL: Record<TipoEspacio, string> = {
  AULA_TEORICA: 'Aulas teóricas',
  LABORATORIO: 'Laboratorios',
};

export const ETIQUETA_TIPO_ALERTA: Record<TipoAlerta, string> = {
  SOFTWARE: 'Software',
  CAPACIDAD: 'Capacidad',
  ACCESIBILIDAD: 'Accesibilidad',
  ESPACIO_DESHABILITADO: 'Espacio deshabilitado',
};

export const ESTADO_ALERTA: Record<EstadoAlerta, EstadoVisual> = {
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'peligro' },
  RESUELTA: { etiqueta: 'Resuelta', tono: 'exito' },
};

/**
 * Estado de una asignación tal como lo ve quien coordina. “Escalada” es jerga del motor: para
 * la persona significa que la sección espera revisión. T-04: el texto sale de `diccionarios.ts`.
 */
export const ESTADO_ASIGNACION: Record<EstadoAsignacion, EstadoVisual> = {
  VIGENTE: DICCIONARIO_ESTADO_ASIGNACION.VIGENTE,
  ESCALADA: DICCIONARIO_ESTADO_ASIGNACION.ESCALADA,
  HISTORICA: DICCIONARIO_ESTADO_ASIGNACION.HISTORICA,
};

/** Situación de una sección en el panel: lo que le importa a quien coordina es si tiene aula. */
export type EstadoSeccion = 'CON_AULA' | 'EN_REVISION' | 'SIN_ASIGNAR';

export const ESTADO_SECCION: Record<EstadoSeccion, EstadoVisual> = {
  CON_AULA: { etiqueta: 'Con aula', tono: 'exito' },
  EN_REVISION: { etiqueta: 'En revisión', tono: 'advertencia' },
  SIN_ASIGNAR: { etiqueta: 'Sin asignar', tono: 'neutro' },
};

/** Estado de la asignación de una clase, en las vistas del alumno y en la consulta pública. */
export const ESTADO_CLASE_ASIGNADA: Record<EstadoAsignacionDTO, EstadoVisual> = {
  VIGENTE: { etiqueta: 'Espacio confirmado', tono: 'exito' },
  ESCALADA: { etiqueta: 'En revisión', tono: 'advertencia' },
  PENDIENTE: { etiqueta: 'Sin aula asignada', tono: 'neutro' },
};

/** L-05: un solo vocabulario de eventos: el de `utils/diccionarios.ts`. */
export const EVENTO_AUDITORIA = DICCIONARIO_EVENTO_AUDITORIA as Record<
  TipoEventoAuditoria,
  EstadoVisual
>;

export const ETIQUETA_COMPARACION_VERSION: Record<ComparacionVersion, string> = {
  CUALQUIERA: 'Cualquier versión',
  MINIMA: 'Versión mínima o superior',
  EXACTA: 'Versión exacta',
};

/** Nombre legible de cada regla dura del verificador (Issue 2.17). */
export const ETIQUETA_REGLA_VERIFICACION: Record<ReglaVerificacion, string> = {
  DOBLE_RESERVA: 'Sin doble reserva',
  CAPACIDAD_SUFICIENTE: 'Capacidad suficiente',
  TIPO_HOMOGENEO: 'Tipo de espacio correcto',
  BLOQUE_CONTIGUO: 'Bloque contiguo',
  SOFTWARE_COMPLETO: 'Software completo',
  ESCALADA_CON_MOTIVO: 'Secciones en revisión con motivo',
  UNA_VIGENTE_POR_SECCION: 'Una asignación vigente por sección',
  SIN_CHOQUES_POR_FECHA: 'Sin choques en las clases de un solo día',
};

const DIA_CORTO: Record<DiaSemana, string> = {
  LUNES: 'Lun',
  MARTES: 'Mar',
  MIERCOLES: 'Mié',
  JUEVES: 'Jue',
  VIERNES: 'Vie',
  SABADO: 'Sáb',
  DOMINGO: 'Dom',
};

const DIA_LARGO: Record<DiaSemana, string> = {
  LUNES: 'Lunes',
  MARTES: 'Martes',
  MIERCOLES: 'Miércoles',
  JUEVES: 'Jueves',
  VIERNES: 'Viernes',
  SABADO: 'Sábado',
  DOMINGO: 'Domingo',
};

/** “Lunes” o “Lun” a partir del enum; si llega un valor desconocido se devuelve tal cual. */
export function etiquetaDia(dia: string, corto = false): string {
  const tabla = corto ? DIA_CORTO : DIA_LARGO;
  return tabla[dia as DiaSemana] ?? dia;
}

/** “Sábado 10:00–12:00”: la única forma de escribir un día con su hora (T-02). */
export function formatearBloqueHorario(
  diaSemana: string,
  horaInicio: string,
  horaFin: string,
): string {
  return `${etiquetaDia(diaSemana)} ${horaInicio.slice(0, 5)}–${horaFin.slice(0, 5)}`;
}

/** “1 sección”, “3 secciones”: plural sencillo para los conteos de la interfaz. */
export function plural(cantidad: number, singular: string, pluralTexto = `${singular}s`): string {
  return `${cantidad} ${cantidad === 1 ? singular : pluralTexto}`;
}

/**
 * Resumen en una línea del verificador: “Verificación correcta · 229 asignaciones · 0 problemas”.
 * Es lo único que la pantalla necesita mostrar; el detalle por regla se abre bajo demanda.
 */
export function textoResumenVerificacion(verificacion: ResultadoVerificacionDTO | null): string {
  if (!verificacion) return 'Sin asignaciones que verificar';
  const revisadas = plural(verificacion.totalRevisadas, 'asignación', 'asignaciones');
  if (verificacion.conforme) return `Verificación correcta · ${revisadas} · 0 problemas`;
  return `Verificación con problemas · ${revisadas} · ${plural(verificacion.totalViolaciones, 'problema')}`;
}

/** Lo mínimo de un espacio para nombrarlo siempre con su pabellón (T-03). */
export interface EspacioConUbicacion {
  identificador: string;
  /** Sin pabellón (dato ausente) solo se puede escribir el identificador. */
  pabellon?: string | null;
  piso?: number | null;
}

/** `corto` para espacios reducidos; `largo` para detalles. */
export type FormaEspacio = 'corto' | 'largo';

/** “Aula 306 - Laboratorio 07”: el identificador de un laboratorio incluye su aula. */
const LABORATORIO_CON_AULA = /^\s*(aula\s+\S+)\s*[-–]\s*laboratorio\s+(\S+)\s*$/i;

function partesDelNombre(identificador: string): { nombre: string; aula: string } {
  const lab = LABORATORIO_CON_AULA.exec(identificador);
  return lab
    ? { nombre: `Lab ${lab[2]}`, aula: ` (${lab[1]})` }
    : { nombre: identificador, aula: '' };
}

/** Un espacio en piezas, para mostrarlo jerarquizado: “Lab 08”, “Aula 307”, “Nuevo Pabellón, piso 3”. */
export interface PiezasEspacio {
  nombre: string;
  /** El aula de un laboratorio (“Aula 307”); vacío en un aula teórica. */
  aula: string;
  /** Pabellón y piso; vacío si el dato no llegó. */
  lugar: string;
}

export function piezasEspacio(e: EspacioConUbicacion): PiezasEspacio {
  const { nombre, aula } = partesDelNombre(e.identificador);
  return {
    nombre,
    aula: aula.replace(/^\s*\(|\)\s*$/g, ''),
    lugar: e.pabellon
      ? `${nombrePabellon(e.pabellon)}${e.piso != null ? `, piso ${e.piso}` : ''}`
      : '',
  };
}

/**
 * El nombre sin la ubicación, para tablas que ya tienen una columna de ubicación: “Aula 203” o
 * “Lab 08 (Aula 104)”, nunca el identificador crudo “Aula 104 - Laboratorio 08”.
 */
export function nombreEspacio(identificador: string): string {
  const { nombre, aula } = partesDelNombre(identificador);
  return `${nombre}${aula}`;
}

/** “Nuevo” en la forma corta; “Nuevo Pabellón” o “Pabellón C” en la larga. */
export function nombrePabellon(pabellon: string, forma: FormaEspacio = 'largo'): string {
  // En la forma corta, “C” a secas no diría que es un pabellón: se conserva la palabra.
  if (forma === 'corto' && !/^pabell/i.test(pabellon)) {
    const corto = pabellon.replace(/\s+pabell[oó]n$/i, '');
    if (corto.length > 2) return corto;
  }
  return /pabell/i.test(pabellon) ? pabellon : `Pabellón ${pabellon}`;
}

function ubicacion(e: EspacioConUbicacion, forma: FormaEspacio): string {
  if (!e.pabellon) return '';
  const piso = forma === 'largo' && e.piso != null ? `, piso ${e.piso}` : '';
  return ` · ${nombrePabellon(e.pabellon, forma)}${piso}`;
}

/**
 * Nombre único de un espacio (T-03): “Aula 203 · Antiguo” o “Aula 203 · Antiguo Pabellón,
 * piso 2”. Los laboratorios: “Lab 07 · Nuevo (Aula 306)”.
 */
export function formatearEspacio(e: EspacioConUbicacion, forma: FormaEspacio = 'corto'): string {
  const { nombre, aula } = partesDelNombre(e.identificador);
  return `${nombre}${ubicacion(e, forma)}${aula}`;
}

/**
 * C-11: el único orden de los espacios en todo el panel: pabellón, piso y número. Con nombres
 * repetidos entre pabellones (“Laboratorio 01” en los dos), ordenar solo por nombre los mezcla.
 * Los laboratorios se ordenan por su número de laboratorio (“Lab 01, Lab 02…”), no por su aula.
 */
export function compararEspacios(a: EspacioConUbicacion, b: EspacioConUbicacion): number {
  const nombre = (e: EspacioConUbicacion) => partesDelNombre(e.identificador).nombre;
  return (
    (a.pabellon ?? '').localeCompare(b.pabellon ?? '', 'es') ||
    (a.piso ?? 0) - (b.piso ?? 0) ||
    nombre(a).localeCompare(nombre(b), 'es', { numeric: true })
  );
}

function unirConY(partes: string[]): string {
  return partes.length < 2
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/**
 * Varios espacios; si todos están en el mismo lugar, la ubicación se escribe una vez:
 * “Aula 203 y Aula 204 · Antiguo”. Sin espacios devuelve una cadena vacía.
 */
export function formatearEspacios(
  espacios: readonly EspacioConUbicacion[],
  forma: FormaEspacio = 'corto',
): string {
  const lugares = new Set(espacios.map((e) => ubicacion(e, forma)));
  if (espacios.length > 1 && lugares.size === 1) {
    const nombres = espacios.map((e) => {
      const { nombre, aula } = partesDelNombre(e.identificador);
      return `${nombre}${aula}`;
    });
    return `${unirConY(nombres)}${[...lugares][0]}`;
  }
  return unirConY(espacios.map((e) => formatearEspacio(e, forma)));
}

/**
 * ES-02: el bloque de espacios de una sección, dicho al alumno: “Tu sección usa 3 laboratorios
 * contiguos: Lab 08 (Aula 307), Lab 04 (Aula 303) y Lab 06 (Aula 305), piso 3 del Nuevo
 * Pabellón. Siéntate en cualquiera.” El backend arma la misma frase para la ruta.
 */
export function fraseBloque(
  espacios: readonly (EspacioConUbicacion & { tipo?: TipoEspacio })[],
): string {
  const sonLaboratorios = espacios.every(
    (e) => e.tipo === 'LABORATORIO' || /laboratorio/i.test(e.identificador),
  );
  const clase = sonLaboratorios ? 'laboratorios contiguos' : 'aulas contiguas';
  const [primero] = espacios;
  const mismoLugar = espacios.every(
    (e) => e.pabellon === primero.pabellon && e.piso === primero.piso,
  );
  // Si no comparten pabellón y piso, cada uno lleva su ubicación.
  const lista = unirConY(
    espacios.map((e) => {
      if (!mismoLugar) return formatearEspacio(e, 'largo');
      const { nombre, aula } = partesDelNombre(e.identificador);
      return `${nombre}${aula}`;
    }),
  );
  const lugar =
    mismoLugar && primero.pabellon && primero.piso != null
      ? `, piso ${primero.piso} del ${nombrePabellon(primero.pabellon)}`
      : '';
  return `Tu sección usa ${espacios.length} ${clase}: ${lista}${lugar}. Siéntate en cualquiera.`;
}

/** Palabras que van en minúscula dentro de un nombre (“Bases de Datos”, “Redes y Transmisión”). */
const PALABRAS_MENORES = new Set(
  'a al con de del e el en la las los o para por sin sobre u y'.split(' '),
);
const NUMERO_ROMANO = /^(?:x{0,3})(?:ix|iv|v?i{0,3})$/i;

/**
 * Nombre de una persona o de un curso que viene del SUM en mayúsculas, en formato título y sin
 * espacio antes de la coma (T-05). Un texto que ya trae minúsculas se respeta tal cual.
 */
export function formatearNombre(texto: string): string {
  const limpio = texto
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (limpio !== limpio.toLocaleUpperCase('es')) return limpio;
  let primera = true;
  return limpio.toLocaleLowerCase('es').replace(/\p{L}+/gu, (palabra) => {
    const esPrimera = primera;
    primera = false;
    if (palabra && NUMERO_ROMANO.test(palabra)) return palabra.toLocaleUpperCase('es');
    if (!esPrimera && PALABRAS_MENORES.has(palabra)) return palabra;
    return palabra.charAt(0).toLocaleUpperCase('es') + palabra.slice(1);
  });
}

/**
 * “Redes y Transmisión de Datos · Grupo 2 · Laboratorio”: la sección por su curso y su grupo
 * (T-01). El código del curso, si hace falta, va aparte como dato secundario.
 */
export function formatearSeccion(seccion: SeccionNombrable): string {
  return `${formatearNombre(seccion.nombreCurso)} · ${grupoYTipo(seccion)}`;
}

/** Lo mínimo para nombrar una sección (T-01). */
export interface SeccionNombrable {
  nombreCurso: string;
  codigoSeccion: string;
  /**
   * Si no llega, se deduce del código: “2-LAB” es de laboratorio. Sin el sufijo no se sabe, y el
   * rótulo queda en “Grupo 2”, sin inventar el tipo.
   */
  tipoEspacioRequerido?: TipoEspacio | null;
}

/** “Grupo 2 · Laboratorio”, o solo “Grupo 2” si el tipo no se conoce. */
export function grupoYTipo(seccion: Omit<SeccionNombrable, 'nombreCurso'>): string {
  const tipo =
    seccion.tipoEspacioRequerido ??
    (/-LAB$/i.test(seccion.codigoSeccion.trim()) ? 'LABORATORIO' : null);
  return tipo
    ? rotuloClase({ codigoSeccion: seccion.codigoSeccion, tipoEspacioRequerido: tipo })
    : `Grupo ${grupoDeSeccion(seccion.codigoSeccion)}`;
}

/** “GAMARRA MORENO, JUAN CARLOS” → “Juan”; sin coma, la primera palabra. Para los saludos. */
export function primerNombre(completo: string | undefined | null): string {
  if (!completo) return '';
  const nombres = completo.includes(',') ? completo.split(',')[1] : completo;
  return formatearNombre(nombres.trim().split(/\s+/)[0] ?? '');
}
