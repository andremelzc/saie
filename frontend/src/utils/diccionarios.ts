import { TEXTO_NO_DISPONIBLE } from '../config/textos';
import type { RolCuenta } from '../types/auth';

/**
 * Diccionarios únicos de los códigos del backend: cada código se traduce aquí a un texto para
 * personas y a un tono visual. Ninguna pantalla debe mostrar un código crudo ni mantener su
 * propia copia del mapa. Un código desconocido nunca rompe la pantalla: se muestra un texto
 * neutro y se avisa una sola vez en la consola.
 */

export type TonoEstado = 'exito' | 'peligro' | 'advertencia' | 'neutro' | 'info';

export interface EntradaEstado {
  etiqueta: string;
  tono: TonoEstado;
}

const avisados = new Set<string>();

/** Registra en consola, una sola vez por código, que falta una traducción. */
function avisarCodigoDesconocido(diccionario: string, codigo: string): void {
  const clave = `${diccionario}:${codigo}`;
  if (avisados.has(clave)) return;
  avisados.add(clave);
  console.warn(`[SAIE] El código «${codigo}» no tiene traducción en «${diccionario}».`);
}

/** Busca un código en un diccionario; si no existe devuelve `porDefecto` y lo registra. */
export function buscarEnDiccionario<T>(
  nombre: string,
  diccionario: Record<string, T>,
  codigo: string | null | undefined,
  porDefecto: T,
): T {
  if (codigo != null && Object.prototype.hasOwnProperty.call(diccionario, codigo)) {
    return diccionario[codigo];
  }
  if (codigo) avisarCodigoDesconocido(nombre, codigo);
  return porDefecto;
}

const DESCONOCIDO: EntradaEstado = { etiqueta: TEXTO_NO_DISPONIBLE, tono: 'neutro' };

/**
 * Estado de una asignación de aula en el panel (T-04): un solo vocabulario, «Vigente», «En
 * revisión» y «Reemplazada», con el mismo color en todas las pantallas.
 */
export const ESTADO_ASIGNACION: Record<string, EntradaEstado> = {
  VIGENTE: { etiqueta: 'Vigente', tono: 'exito' },
  ESCALADA: { etiqueta: 'En revisión', tono: 'advertencia' },
  PENDIENTE: { etiqueta: 'Sin aula asignada', tono: 'neutro' },
  HISTORICA: { etiqueta: 'Reemplazada', tono: 'neutro' },
};

/**
 * La misma asignación dicha a alumnos, docentes y la consulta pública: a ellos les importa si su
 * aula está confirmada. Solo cambia el texto de VIGENTE; los tonos son los del panel.
 */
export const ESTADO_ASIGNACION_PORTAL: Record<string, EntradaEstado> = {
  ...ESTADO_ASIGNACION,
  VIGENTE: { etiqueta: 'Aula confirmada', tono: 'exito' },
};

/** Para quién se rotula el estado: el panel administrativo o los portales y la consulta. */
export type AudienciaEstado = 'panel' | 'portal';

export function describirEstadoAsignacion(
  estado: string | null | undefined,
  audiencia: AudienciaEstado = 'panel',
): EntradaEstado {
  return buscarEnDiccionario(
    'estado de asignación',
    audiencia === 'portal' ? ESTADO_ASIGNACION_PORTAL : ESTADO_ASIGNACION,
    estado,
    DESCONOCIDO,
  );
}

/** Tipo de evento del registro de auditoría. */
export const EVENTO_AUDITORIA: Record<string, EntradaEstado> = {
  ASIGNACION: { etiqueta: 'Aula asignada', tono: 'exito' },
  ESCALAMIENTO: { etiqueta: 'Enviada a revisión', tono: 'advertencia' },
  // AC-04: el asiento se registra al resolver la alerta.
  ALERTA: { etiqueta: 'Alerta resuelta', tono: 'exito' },
  VERIFICACION: { etiqueta: 'Comprobación', tono: 'info' },
  EDICION_ESPACIO: { etiqueta: 'Espacio editado', tono: 'neutro' },
  EDICION_SECCION: { etiqueta: 'Sección editada', tono: 'neutro' },
  CAMBIO_LABORATORIO: { etiqueta: 'Laboratorio editado', tono: 'neutro' },
  CAMBIO_PERIODO: { etiqueta: 'Periodo modificado', tono: 'info' },
  // L-05: importaciones y decisiones de Coordinación. Las decisiones cambian de color según se
  // aprueben o rechacen (`insigniaDecision` en utils/historial.ts).
  IMPORTACION: { etiqueta: 'Importación', tono: 'info' },
  IMPORTACION_DESHECHA: { etiqueta: 'Importación deshecha', tono: 'advertencia' },
  DECISION_PISO_1: { etiqueta: 'Pedido de piso 1', tono: 'neutro' },
  DECISION_SOFTWARE: { etiqueta: 'Pedido de software', tono: 'neutro' },
  DECISION_TIPO_AULA: { etiqueta: 'Pedido de tipo de aula', tono: 'neutro' },
  DECISION_CLASE_EN_FECHA: { etiqueta: 'Clase de un solo día', tono: 'neutro' },
  DECISION_INSTALACION: { etiqueta: 'Pedido de instalación', tono: 'info' },
  ASIGNACION_MANUAL: { etiqueta: 'Asignada a mano', tono: 'exito' },
};

export function describirEventoAuditoria(tipo: string | null | undefined): EntradaEstado {
  return buscarEnDiccionario('evento de auditoría', EVENTO_AUDITORIA, tipo, DESCONOCIDO);
}

/** Tipo de espacio. */
export const TIPO_ESPACIO: Record<string, string> = {
  AULA_TEORICA: 'Aula teórica',
  LABORATORIO: 'Laboratorio',
};

export function etiquetaTipoEspacio(tipo: string | null | undefined): string {
  return buscarEnDiccionario('tipo de espacio', TIPO_ESPACIO, tipo, TEXTO_NO_DISPONIBLE);
}

/** Tipo de alerta. */
export const TIPO_ALERTA: Record<string, string> = {
  SOFTWARE: 'Software',
  CAPACIDAD: 'Capacidad',
  ACCESIBILIDAD: 'Accesibilidad',
  ESPACIO_DESHABILITADO: 'Espacio deshabilitado',
};

export function etiquetaTipoAlerta(tipo: string | null | undefined): string {
  return buscarEnDiccionario('tipo de alerta', TIPO_ALERTA, tipo, TEXTO_NO_DISPONIBLE);
}

/** Nombre del rol de la sesión. */
export const ROL: Record<RolCuenta, string> = {
  COORDINACION_ACADEMICA: 'Coordinación Académica',
  JEFATURA_LABORATORIOS: 'Jefatura de Laboratorios',
  ALUMNO: 'Estudiante',
  DOCENTE: 'Docente',
};

/** Campos de un espacio, con el artículo para frases como «puedes editar el código». */
export const CAMPO_ESPACIO: Record<string, string> = {
  identificador: 'el código',
  pabellon: 'el pabellón',
  piso: 'el piso',
  aforoNominal: 'la capacidad',
  contiguos: 'los espacios contiguos',
  habilitado: 'el estado',
  descripcionUso: 'el uso previsto',
  softwareIds: 'el software instalado',
  pcsMalogradas: 'las PCs malogradas',
};

/** Traduce un campo técnico; si no lo conoce devuelve una frase genérica, nunca la clave. */
export function etiquetaCampoEspacio(campo: string): string {
  return buscarEnDiccionario('campo de espacio', CAMPO_ESPACIO, campo, 'otros datos');
}

/** Regla del verificador posterior a la asignación automática. */
export const REGLA_VERIFICACION: Record<string, string> = {
  DOBLE_RESERVA: 'Sin doble reserva',
  CAPACIDAD_SUFICIENTE: 'Capacidad suficiente',
  TIPO_HOMOGENEO: 'Tipo de espacio correcto',
  BLOQUE_CONTIGUO: 'Bloque contiguo',
  SOFTWARE_COMPLETO: 'Software completo',
  ESCALADA_CON_MOTIVO: 'Secciones en revisión con motivo',
  UNA_VIGENTE_POR_SECCION: 'Una asignación vigente por sección',
  SIN_CHOQUES_POR_FECHA: 'Sin choques en las clases de un solo día',
};

export function etiquetaReglaVerificacion(regla: string | null | undefined): string {
  return buscarEnDiccionario(
    'regla de verificación',
    REGLA_VERIFICACION,
    regla,
    TEXTO_NO_DISPONIBLE,
  );
}

/** Tipo de incidencia que reporta un docente (Issue 7.5). */
export const TIPO_INCIDENCIA: Record<string, string> = {
  EQUIPO_NO_OPERATIVO: 'Equipo que no funciona',
  SOFTWARE_FALTANTE: 'Falta software',
  OTRO: 'Otro problema',
};

export function etiquetaTipoIncidencia(tipo: string | null | undefined): string {
  return buscarEnDiccionario('tipo de incidencia', TIPO_INCIDENCIA, tipo, TEXTO_NO_DISPONIBLE);
}

/**
 * C-06: el estado de un espacio tiene dos dimensiones, con las mismas palabras en Espacios,
 * Laboratorios y el Mapa: si está en servicio (operativo) y si está libre u ocupado ahora.
 */
export function estadoOperativoEspacio(habilitado: boolean): EntradaEstado {
  return habilitado
    ? { etiqueta: 'En servicio', tono: 'exito' }
    : { etiqueta: 'Fuera de servicio', tono: 'peligro' };
}

export const OCUPACION_ESPACIO = {
  DISPONIBLE: 'Libre',
  OCUPADO: 'Ocupado',
  ALERTA_ACTIVA: 'Con alerta',
  DESHABILITADO: 'Fuera de servicio',
} as const;

/** «Ocupado hasta 12:00», o solo «Ocupado» si no se sabe hasta cuándo. */
export function textoOcupacion(
  estado: keyof typeof OCUPACION_ESPACIO,
  hasta?: string | null,
): string {
  return estado === 'OCUPADO' && hasta ? `Ocupado hasta ${hasta}` : OCUPACION_ESPACIO[estado];
}

/** Prioridad de una incidencia. */
export const PRIORIDAD_INCIDENCIA: Record<string, EntradaEstado> = {
  ALTA: { etiqueta: 'Prioridad alta', tono: 'peligro' },
  MEDIA: { etiqueta: 'Prioridad media', tono: 'advertencia' },
  BAJA: { etiqueta: 'Prioridad baja', tono: 'neutro' },
};

export function describirPrioridadIncidencia(prioridad: string | null | undefined): EntradaEstado {
  return buscarEnDiccionario(
    'prioridad de incidencia',
    PRIORIDAD_INCIDENCIA,
    prioridad,
    DESCONOCIDO,
  );
}

/** Estado de una incidencia (Issue 7.6). */
export const ESTADO_INCIDENCIA: Record<string, EntradaEstado> = {
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'advertencia' },
  RESUELTA: { etiqueta: 'Resuelta', tono: 'exito' },
  DESCARTADA: { etiqueta: 'Descartada', tono: 'neutro' },
};

export function describirEstadoIncidencia(estado: string | null | undefined): EntradaEstado {
  return buscarEnDiccionario('estado de incidencia', ESTADO_INCIDENCIA, estado, DESCONOCIDO);
}
