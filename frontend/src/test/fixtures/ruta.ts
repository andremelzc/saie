import type { Pabellon } from '../../components/mapa2d/plano';
import { PABELLON_TEXTO } from '../../components/mapa2d/etiquetas';
import type { RutaReferencia, TramoRuta } from '../../components/ruta/tipos';

/** Mismas constantes que `TIEMPO_CAMINATA_CONFIG` del backend (`rutaReferencia.service.ts`). */
export const TIEMPOS = {
  entrada: 45,
  porPisoEscalera: 60,
  porPisoAscensor: 50,
  transito: 30,
  pasadizo: 30,
} as const;

export interface AsignacionEjemplo {
  id: string;
  /** Texto del selector. */
  etiqueta: string;
  /** Ids de plano de los espacios (varios si es un bloque de salas contiguas); vacío = sin aula. */
  espacios: { id: string; nombre: string; laboratorio?: boolean }[];
  piso: number;
  pabellon: Pabellon;
}

export const ASIGNACIONES_EJEMPLO: AsignacionEjemplo[] = [
  {
    id: 'ej-nue-204',
    etiqueta: 'Aula 204 · Pabellón nuevo, piso 2',
    espacios: [{ id: 'NUE-204', nombre: 'Aula 204' }],
    piso: 2,
    pabellon: 'NUE',
  },
  {
    id: 'ej-ant-104',
    etiqueta: 'Laboratorio 08 (aula 104) · Pabellón antiguo, piso 1',
    espacios: [{ id: 'ANT-104', nombre: 'Aula 104 - Laboratorio 08', laboratorio: true }],
    piso: 1,
    pabellon: 'ANT',
  },
  {
    id: 'ej-ant-301-302',
    etiqueta: 'Aulas 301 y 302 (bloque) · Pabellón antiguo, piso 3',
    espacios: [
      { id: 'ANT-301', nombre: 'Aula 301' },
      { id: 'ANT-302', nombre: 'Aula 302' },
    ],
    piso: 3,
    pabellon: 'ANT',
  },
  {
    id: 'ej-sin-aula',
    etiqueta: 'Clase sin aula registrada',
    espacios: [],
    piso: 0,
    pabellon: 'NUE',
  },
];

/**
 * Respuesta de `GET /api/v1/estudiante/ruta/:asignacionId` para las pruebas, con la forma que arma
 * `calcularRutaReferencia` en el backend: entrada principal, pasadizo si es el pabellón nuevo,
 * cambio de piso (ascensor con movilidad reducida) y un solo destino (ES-02).
 */
export function rutaDeEjemplo(a: AsignacionEjemplo, movilidadReducida: boolean): RutaReferencia {
  if (a.espacios.length === 0) {
    return {
      asignacionId: a.id,
      estado: 'RUTA_NO_DISPONIBLE',
      mensaje: 'La asignación no cuenta con espacios registrados.',
      tiempoEstimadoTotalSegundos: 0,
      tramos: [],
      movilidadReducida,
    };
  }
  const pabellon = PABELLON_TEXTO[a.pabellon];
  const tramos: TramoRuta[] = [];
  let total = 0;
  let orden = 1;

  total += TIEMPOS.entrada;
  tramos.push({
    orden: orden++,
    tipo: 'ENTRADA_PABELLON',
    titulo: 'Entras por la entrada principal',
    descripcion: 'Es la única entrada a la facultad desde la calle y está en el pabellón antiguo.',
    tiempoEstimadoSegundos: TIEMPOS.entrada,
    esAccesible: true,
    pabellon: PABELLON_TEXTO.ANT,
    piso: 1,
  });

  if (a.pabellon === 'NUE') {
    total += TIEMPOS.pasadizo;
    tramos.push({
      orden: orden++,
      tipo: 'PUERTA',
      titulo: 'Pasa al pabellón nuevo por el pasadizo',
      descripcion: 'Sigue por el pasadizo interior que une los dos pabellones.',
      tiempoEstimadoSegundos: TIEMPOS.pasadizo,
      esAccesible: true,
      pabellon,
      piso: 1,
    });
  }

  if (a.piso > 1) {
    const pisos = a.piso - 1;
    const tiempo = pisos * (movilidadReducida ? TIEMPOS.porPisoAscensor : TIEMPOS.porPisoEscalera);
    total += tiempo;
    tramos.push({
      orden: orden++,
      tipo: 'CAMBIO_PISO',
      titulo: `Subida al piso ${a.piso} vía ${movilidadReducida ? 'ascensor accesible' : 'escaleras principales'}`,
      descripcion: movilidadReducida
        ? `Tomar el ascensor accesible ubicado en el hall principal hasta el piso ${a.piso}.`
        : `Subir por las escaleras principales del ${pabellon} hasta alcanzar el piso ${a.piso}.`,
      tiempoEstimadoSegundos: tiempo,
      esAccesible: movilidadReducida,
      pabellon,
      piso: a.piso,
    });
  }

  total += TIEMPOS.transito;
  const destinos = a.espacios.map((e) => ({
    espacioId: e.id,
    identificador: e.id.split('-').slice(1).join('-'),
    pabellon,
    titulo: `${e.laboratorio ? 'Laboratorio' : 'Aula'}: ${e.nombre}`,
    descripcion: `Desplazarse por el pasillo del Piso ${a.piso} hasta la entrada de ${e.nombre}.`,
  }));
  tramos.push({
    orden: orden++,
    tipo: 'ESPACIO_ASIGNADO',
    ...destinos[0],
    tiempoEstimadoSegundos: TIEMPOS.transito,
    esAccesible: true,
    tipoEspacio: a.espacios[0].laboratorio ? 'LABORATORIO' : 'AULA_TEORICA',
    piso: a.piso,
    ...(destinos.length > 1 && { alternativas: destinos }),
  });

  return {
    asignacionId: a.id,
    estado: 'DISPONIBLE',
    pabellon,
    pisoDestino: a.piso,
    tiempoEstimadoTotalSegundos: total,
    tramos,
    movilidadReducida,
  };
}
