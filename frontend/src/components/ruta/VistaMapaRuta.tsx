import React, { useMemo, useState } from 'react';
import Mapa2D from '../mapa2d/Mapa2D';
import { PLANOS_SVG, PLANOS_URL } from '../mapa2d/planos';
import Mapa3DLazy from '../mapa3d/Mapa3DLazy';
import { Desplegable } from '../ui/Desplegable';
import { Boton } from '../ui/Boton';
import { Icono } from '../ui/Icono';
import VentanaMapa from '../mapa2d/VentanaMapa';
import { Aviso } from '../ui/Aviso';
import { BadgeEstado } from '../ui/BadgeEstado';
import type { RutaReferencia } from './tipos';
import type { EspacioMapa2D } from '../mapa2d/etiquetas';
import {
  calcularTrazado,
  formatearDuracion,
  ORIGEN_ENTRADA,
  type OrigenRuta,
  type Trazado,
} from './trazado';

export interface VistaMapaRutaProps {
  ruta: RutaReferencia;
  /** De dónde sale la persona; por defecto, la entrada principal de la facultad. */
  origen?: OrigenRuta;
  /** Trazado ya calculado (la pantalla lo calcula aparte para mostrar la carga); si no, se calcula aquí. */
  trazado?: Trazado;
  /** Planos por piso. Por defecto, los de `assets/planos/`. */
  planos?: Record<number, string>;
  /** Ya está dentro de una ventana: se muestra el diseño de pantalla completa, sin botón para ampliar. */
  enVentana?: boolean;
  /** Docente: los espacios con su ocupación (libre u ocupado) se pintan sobre el plano. */
  espacios?: EspacioMapa2D[];
  /** Al tocar un espacio del plano (p. ej. para ver su ficha). */
  onElegirEspacio?: (id: string) => void;
  className?: string;
}

type Vista = '2d' | '3d';

const SIN_ESPACIOS: EspacioMapa2D[] = [];
/**
 * Alto del plano en la ventana: la pantalla menos el marco de la ventana, su título y la barra de
 * piso y vista. Así el plano cabe entero y no hay scroll en escritorio.
 */
const ALTO_EN_VENTANA = 'max-h-[calc(100vh-14rem)]';

const TRAZO_AMPLIAR = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';

/** Id de las pestañas de piso del plano: el select de piso las sustituye. */
const ID_PISOS = 'ruta-pisos';
const VISTAS: { valor: Vista; etiqueta: string }[] = [
  { valor: '2d', etiqueta: 'Plano 2D' },
  { valor: '3d', etiqueta: 'Maqueta 3D' },
];

const NOTA_REFERENCIA =
  'El recorrido es de referencia: une los puntos principales, no cada pasillo.';

const LeyendaRuta: React.FC<{ vertical?: boolean; ocupacion?: boolean }> = ({
  vertical = false,
  ocupacion = false,
}) => (
  <ul
    aria-label="Leyenda de la ruta"
    className={`m-0 flex list-none gap-x-5 gap-y-2 p-0 text-sm text-saie-text ${
      vertical ? 'flex-col' : 'flex-wrap'
    }`}
  >
    <li className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="inline-block h-0 w-7 border-t-4 border-dashed border-saie-primary"
      />
      Recorrido
    </li>
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full bg-saie-primary" />
      Punto del recorrido (número del paso)
    </li>
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full bg-saie-text" />
      Tu aula o laboratorio
    </li>
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full bg-saie-info" />
      Entrada principal o puerta al patio
    </li>
    {ocupacion && (
      <>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-4 w-4 rounded border border-saie-success bg-saie-success-soft"
          />
          Libre
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-4 w-4 rounded border border-saie-danger bg-saie-danger-soft"
          />
          Ocupado
        </li>
      </>
    )}
  </ul>
);

/**
 * Ruta de referencia hacia el espacio asignado (Issue 3.19): el plano del piso con el recorrido
 * encima, la entrada del pabellón como punto de partida, el destino, el tiempo estimado y los
 * pasos escritos (el dibujo solo no basta). Si la ruta no está disponible, dice por qué en vez de
 * mostrar un plano vacío. El recorrido es esquemático: une puntos de referencia, no pasillos.
 */
export const VistaMapaRuta: React.FC<VistaMapaRutaProps> = ({
  ruta,
  origen = ORIGEN_ENTRADA,
  trazado: trazadoDado,
  planos = PLANOS_SVG,
  enVentana: enVentanaFija = false,
  espacios = SIN_ESPACIOS,
  onElegirEspacio,
  className = '',
}) => {
  const calculado = useMemo(
    () => (trazadoDado ? null : calcularTrazado(ruta, planos, origen)),
    [trazadoDado, ruta, planos, origen],
  );
  const trazado = (trazadoDado ?? calculado) as Trazado;
  const pisoInicial = trazado.pasos[0]?.piso ?? 1;
  const [piso, setPiso] = useState<number | 'todos' | null>(null);
  const [pasoActivo, setPasoActivo] = useState<number | null>(null);
  const [vista, setVista] = useState<Vista>('2d');
  /** Mapa y pasos en una ventana que ocupa casi toda la pantalla. */
  const [ampliado, setAmpliado] = useState(false);
  // “Todo el edificio” solo existe en la maqueta; en el plano se vuelve al piso de partida.
  const pisoMostrado = piso === null || (piso === 'todos' && vista === '2d') ? pisoInicial : piso;
  const plano2DPiso = pisoMostrado === 'todos' ? pisoInicial : pisoMostrado;
  const pisosEnRuta = new Set(Object.keys(trazado.capa).map(Number));
  const opcionesPiso = [
    ...(vista === '3d' ? [{ valor: 'todos', etiqueta: 'Todo el edificio' }] : []),
    ...Object.keys(planos)
      .map(Number)
      .sort((a, b) => a - b)
      .map((p) => ({
        valor: String(p),
        etiqueta: `Piso ${p}`,
        detalle: pisosEnRuta.has(p) ? 'en tu ruta' : undefined,
      })),
  ];

  if (ruta.estado !== 'DISPONIBLE' || trazado.pasos.length === 0) {
    return (
      <Aviso tono="advertencia" role="alert" className={className}>
        <strong className="block">Ruta no disponible</strong>
        {ruta.mensaje ?? 'No pudimos calcular la ruta hacia este espacio.'} Consulta tu horario o
        pregunta en la entrada principal.
      </Aviso>
    );
  }

  const irAlPaso = (i: number) => {
    // El plano del piso entero se queda como está: lo que cambia es el piso y el punto resaltado.
    setPasoActivo(i);
    setPiso(trazado.pasos[i].piso);
  };
  const pasoElegido = pasoActivo === null ? null : trazado.pasos[pasoActivo];
  const resaltados = pasoElegido?.focoId
    ? [...trazado.destinos, pasoElegido.focoId]
    : trazado.destinos;
  const plano2D = (
    <Mapa2D
      espacios={espacios}
      onSeleccionar={onElegirEspacio ? (id) => id && onElegirEspacio(id) : undefined}
      resaltados={resaltados}
      marcaActiva={pasoElegido?.tramo.orden ?? null}
      piso={plano2DPiso}
      onPisoCambiado={setPiso}
      planos={planos}
      capaRuta={trazado.capa}
      leyenda={false}
      selectorDePisoExterno={{ idBase: ID_PISOS }}
      altoMaximo={ampliado || enVentanaFija ? ALTO_EN_VENTANA : undefined}
    />
  );

  // Con la ventana abierta, la vista de la página se queda en el plano: una sola maqueta 3D a la vez.
  const contenido = (enVentana: boolean) => {
    const vistaAqui: Vista = enVentana || !ampliado ? vista : '2d';
    return (
      <div
        className={`grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] ${
          enVentana ? 'h-full min-h-0' : className
        }`}
      >
        <div className={`flex min-w-0 flex-col gap-3 ${enVentana ? 'min-h-0' : ''}`}>
          {/*
          Piso y vista: dos selects con su etiqueta, en una sola barra sobre el mapa. Van a la
          altura del contenido de las tarjetas de arriba (su borde y relleno).
        */}
          <div
            className={`flex flex-wrap items-end justify-between gap-3 ${enVentana ? '' : 'sm:pl-[17px]'}`}
          >
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 sm:max-w-md">
              <Desplegable
                etiqueta="Piso"
                valor={String(pisoMostrado)}
                onCambiar={(v) => setPiso(v === 'todos' ? 'todos' : Number(v))}
                opciones={opcionesPiso}
              />
              <Desplegable
                etiqueta="Vista"
                valor={vista}
                onCambiar={(v) => setVista(v as Vista)}
                opciones={VISTAS}
              />
            </div>
            {!enVentana && (
              <Boton variante="secundario" tamano="sm" onClick={() => setAmpliado(true)}>
                <span className="inline-flex items-center gap-2">
                  <Icono trazo={TRAZO_AMPLIAR} className="h-4 w-4" />
                  Pantalla completa
                </span>
              </Boton>
            )}
          </div>
          {vistaAqui === '2d' ? (
            plano2D
          ) : (
            <div
              className={`overflow-hidden rounded-xl border border-saie-divider bg-white ${
                enVentana ? 'min-h-96 flex-1' : 'h-[70vh] min-h-96'
              }`}
            >
              {/* El mismo recorrido sobre la maqueta; sin WebGL se ve el plano 2D. */}
              <Mapa3DLazy
                planos={PLANOS_URL}
                espacios={espacios}
                onSeleccionar={onElegirEspacio ? (id) => id && onElegirEspacio(id) : undefined}
                resaltados={resaltados}
                pisoInicial={pisoMostrado}
                selectorDePisoExterno
                onPisoCambiado={setPiso}
                capaRuta={trazado.capa}
                ordenCamara={
                  pasoElegido?.focoId
                    ? { tipo: 'enfocar', id: pasoElegido.focoId, n: pasoActivo ?? 0 }
                    : null
                }
                fallback={plano2D}
              />
            </div>
          )}
          {!enVentana && (
            <>
              <LeyendaRuta ocupacion={espacios.length > 0} />
              <p className="m-0 text-xs text-saie-muted">{NOTA_REFERENCIA}</p>
            </>
          )}
        </div>

        <section
          aria-label="Pasos de la ruta"
          className={`flex flex-col gap-3 ${enVentana ? 'min-h-0 overflow-y-auto' : ''}`}
        >
          <div className="rounded-xl border border-saie-divider bg-white p-4">
            {trazado.tiempoDelServidor ? (
              <>
                <p className="m-0 text-sm text-saie-muted">Tiempo estimado de caminata</p>
                <p className="m-0 text-base font-bold text-saie-text" aria-live="polite">
                  {formatearDuracion(ruta.tiempoEstimadoTotalSegundos)}
                </p>
              </>
            ) : (
              <p className="m-0 text-sm font-semibold text-saie-text">
                {trazado.pasos.length === 1 ? '1 paso' : `${trazado.pasos.length} pasos`}
              </p>
            )}
            <p className="m-0 mt-1 text-sm text-saie-muted">
              Destino: {ruta.pabellon}
              {ruta.pisoDestino ? `, piso ${ruta.pisoDestino}` : ''}
              {ruta.movilidadReducida ? ' · ruta accesible por ascensor' : ''}
            </p>
          </div>

          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {trazado.pasos.map(({ tramo }, i) => (
              <li key={tramo.orden}>
                {/* Un solo control por paso: pulsarlo muestra su piso y lo resalta en el plano. */}
                <button
                  type="button"
                  aria-pressed={pasoActivo === i}
                  onClick={() => irAlPaso(i)}
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-saie-primary/5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-saie-text ${
                    pasoActivo === i
                      ? 'border-saie-primary bg-saie-primary/5'
                      : 'border-saie-divider bg-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-saie-primary text-sm font-bold text-white"
                  >
                    {tramo.orden}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-sm font-semibold text-saie-text">
                      <span className="sr-only">Paso {tramo.orden}: </span>
                      {tramo.titulo}
                    </span>
                    <span className="text-sm text-saie-muted">{tramo.descripcion}</span>
                    {tramo.tipo === 'CAMBIO_PISO' && tramo.esAccesible && (
                      <span className="mt-1 self-start">
                        <BadgeEstado tono="exito">Accesible</BadgeEstado>
                      </span>
                    )}
                    <span className="sr-only">Ver el paso {tramo.orden} en el plano</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {/* En pantalla completa la leyenda va aquí, en columna: el plano ocupa todo el alto. */}
          {enVentana && (
            <div className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4">
              <LeyendaRuta vertical ocupacion={espacios.length > 0} />
              <p className="m-0 text-xs text-saie-muted">{NOTA_REFERENCIA}</p>
            </div>
          )}
        </section>
      </div>
    );
  };

  if (enVentanaFija) return contenido(true);

  return (
    <>
      {contenido(false)}
      {ampliado && (
        <VentanaMapa
          titulo={`Cómo llegar · ${ruta.pabellon ?? 'Destino'}${
            ruta.pisoDestino ? `, piso ${ruta.pisoDestino}` : ''
          }`}
          onCerrar={() => setAmpliado(false)}
        >
          {contenido(true)}
        </VentanaMapa>
      )}
    </>
  );
};

export default VistaMapaRuta;
