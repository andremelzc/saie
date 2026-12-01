import { TipoEspacio } from '@prisma/client';

export type TipoTramoRuta = 'ENTRADA_PABELLON' | 'PUERTA' | 'CAMBIO_PISO' | 'ESPACIO_ASIGNADO';

/** ES-02: un espacio del bloque como destino posible, con los textos del paso de llegada. */
export interface DestinoBloqueDTO {
  espacioId: string;
  identificador?: string;
  pabellon?: string;
  titulo: string;
  descripcion: string;
}

export interface TramoRutaDTO {
  orden: number;
  tipo: TipoTramoRuta;
  titulo: string;
  descripcion: string;
  tiempoEstimadoSegundos: number;
  esAccesible: boolean;
  espacioId?: string;
  identificador?: string;
  tipoEspacio?: TipoEspacio;
  pabellon?: string;
  piso?: number;
  /** ES-02: en un bloque, todos sus espacios (incluido el elegido): el alumno entra a cualquiera. */
  alternativas?: DestinoBloqueDTO[];
}

export type EstadoRutaDTO = 'DISPONIBLE' | 'RUTA_NO_DISPONIBLE';

export interface RutaReferenciaDTO {
  asignacionId?: string;
  estado: EstadoRutaDTO;
  mensaje?: string;
  pabellon?: string;
  pisoDestino?: number;
  tiempoEstimadoTotalSegundos: number;
  tramos: TramoRutaDTO[];
  movilidadReducida: boolean;
}
