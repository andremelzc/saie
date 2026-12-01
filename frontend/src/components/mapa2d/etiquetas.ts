import type { EspacioMapa, EstadoOcupacion, TipoEspacio } from '../mapa3d/tipos';
import type { Pabellon } from './plano';
import { OCUPACION_ESPACIO, textoOcupacion } from '../../utils/diccionarios';

/** C-06: las palabras de `diccionarios.ts` (“Libre”, “Ocupado”, “Con alerta”). */
export const ESTADO_TEXTO: Record<EstadoOcupacion, string> = {
  DISPONIBLE: OCUPACION_ESPACIO.DISPONIBLE,
  OCUPADO: OCUPACION_ESPACIO.OCUPADO,
  ALERTA_ACTIVA: OCUPACION_ESPACIO.ALERTA_ACTIVA,
};

/** C-06: el estado de un espacio del mapa, con la hora en que se libera si está ocupado. */
export function estadoDeEspacio(e: Pick<EspacioMapa2D, 'estado' | 'ocupadoHasta'>): string {
  return textoOcupacion(e.estado, e.ocupadoHasta);
}

/**
 * C-13: el rótulo de un aula o laboratorio en el plano: “Lab 08” si el plano lo nombra como
 * laboratorio, y si no el número del aula (“104”).
 */
export function rotuloDeFigura(id: string, clase: string, nombre: string): string[] {
  const numero = id.split('-').slice(1).join('-');
  if (clase !== 'laboratorio') return [numero];
  const lab = /laboratorio\s*(\d+)/i.exec(nombre);
  return lab ? [`Lab ${lab[1]}`, numero] : [numero, 'Lab'];
}

export const TIPO_TEXTO: Record<TipoEspacio, string> = {
  AULA_TEORICA: 'Aula teórica',
  LABORATORIO: 'Laboratorio',
};

export const PABELLON_TEXTO: Record<Pabellon, string> = {
  NUE: 'Pabellón nuevo',
  ANT: 'Pabellón antiguo',
};

/** Estado de un espacio del mapa con los datos que muestra el detalle. */
export interface EspacioMapa2D extends EspacioMapa {
  /** Id del espacio en la BD; `id` es el de la figura del plano. */
  espacioId?: string;
  /** Nombre visible (p. ej. “Aula 104 - Laboratorio 08”). */
  nombre?: string;
  piso?: number;
  aforo?: number;
  /** Texto libre de contexto (p. ej. la sección que lo ocupa). */
  detalle?: string;
  /** Los motivos de sus alertas pendientes, uno por alerta. */
  alertas?: string[];
  /** C-06: si está ocupado, la hora en que termina la clase (“12:00”). */
  ocupadoHasta?: string;
}
