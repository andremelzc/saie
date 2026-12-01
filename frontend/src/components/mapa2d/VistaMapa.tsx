import React, { useMemo, useState } from 'react';
import { BotonQuitarFiltros } from '../ui/BotonQuitarFiltros';
import { Desplegable } from '../ui/Desplegable';
import Mapa3DLazy from '../mapa3d/Mapa3DLazy';
import type { EstadoOcupacion, TipoEspacio } from '../mapa3d/tipos';
import BuscadorEspacios from './BuscadorEspacios';
import FranjaMapa from './FranjaMapa';
import ListaEspacios from './ListaEspacios';
import Mapa2D, { LeyendaMapa } from './Mapa2D';
import VentanaMapa from './VentanaMapa';
import type { EspacioMapa2D } from './etiquetas';
import {
  alternar,
  FILTRO_TODO,
  hayFiltro,
  pasaFiltro,
  TODOS_LOS_ESTADOS,
  TODOS_LOS_TIPOS,
  type FiltroMapa,
} from './filtros';
import type { Franja } from './franja';
import { indiceFiguras } from './indice';
import { PLANOS_SVG, PLANOS_URL } from './planos';

export type VistaDelMapa = '2d' | '3d';
type Vista = VistaDelMapa;
type Piso = number | 'todos';

const VISTAS: { valor: Vista; etiqueta: string }[] = [
  { valor: '2d', etiqueta: '2D' },
  { valor: '3d', etiqueta: '3D' },
];

/** Flechas hacia fuera: “ampliar”, distinto de las esquinas de “Ver todo el piso”. */
const TRAZO_AMPLIAR = 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7';

const ANCHO_FILTRO = '[&_button]:min-w-40!';

/** Tipo de espacio en un solo valor para el desplegable. */
type FiltroTipo = 'TODOS' | TipoEspacio;

function tipoDeFiltro(tipos: TipoEspacio[]): FiltroTipo {
  return tipos.length === 1 ? tipos[0] : 'TODOS';
}

/** 2D o 3D: un selector pequeño y gris, al final de la fila; no compite con los filtros. */
const SelectorVista: React.FC<{ vista: Vista; onCambiar: (v: Vista) => void }> = ({
  vista,
  onCambiar,
}) => (
  <div
    role="group"
    aria-label="Vista del mapa"
    className="flex h-10 shrink-0 items-center gap-0.5 rounded-xl border border-saie-border bg-white p-0.5"
  >
    {VISTAS.map((v) => (
      <button
        key={v.valor}
        type="button"
        aria-pressed={vista === v.valor}
        onClick={() => onCambiar(v.valor)}
        title={v.valor === '2d' ? 'Plano 2D' : 'Maqueta 3D'}
        className={`h-full min-w-11 cursor-pointer rounded-lg border-0 px-3 text-sm ${
          vista === v.valor
            ? 'bg-saie-canvas font-semibold text-saie-text'
            : 'bg-transparent font-medium text-saie-muted hover:text-saie-text'
        }`}
      >
        {v.etiqueta}
      </button>
    ))}
  </div>
);

export interface VistaMapaProps {
  espacios: EspacioMapa2D[];
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
  resaltados?: string[];
  /** Estados que muestra la leyenda (el alumno solo ve disponible y ocupado). */
  estadosLeyenda?: EstadoOcupacion[];
  /** Vista elegida (modo controlado, p. ej. desde la URL). */
  vista?: Vista;
  onVistaCambiada?: (v: Vista) => void;
  /** Piso mostrado (modo controlado). `todos` es el edificio cerrado de la maqueta. */
  piso?: Piso;
  onPisoCambiado?: (p: Piso) => void;
  /** Si se da `onFranjaCambiada`, aparece “Cuándo”. `null` es “ahora”. */
  franja?: Franja | null;
  onFranjaCambiada?: (f: Franja | null) => void;
  /** Filtro con el que abre (J-25: Jefatura ve sus laboratorios y el resto atenuado). */
  filtroInicial?: FiltroMapa;
  /** Espacios fuera de servicio: van en la leyenda, con sus nombres al pasar el puntero. */
  fueraDeServicio?: string[];
  /** El detalle del espacio elegido: se pone encima del mapa, en su esquina superior izquierda. */
  detalle?: React.ReactNode;
}

/**
 * Mapa de ocupación con dos vistas sobre los mismos planos: el plano 2D (por defecto) y la
 * maqueta 3D opcional, que se descarga solo al elegirla y, sin WebGL, muestra el plano 2D.
 *
 * Arriba, una sola fila de controles como en el resto del panel: el buscador, el piso, “Cuándo”,
 * el tipo y, al final, 2D/3D y “Ampliar”. Abajo, la leyenda, que también filtra por estado. El
 * detalle del espacio elegido flota sobre el mapa, que no cambia de tamaño.
 */
export const VistaMapa: React.FC<VistaMapaProps> = ({
  espacios,
  seleccionado,
  onSeleccionar,
  resaltados,
  estadosLeyenda = TODOS_LOS_ESTADOS,
  vista: vistaControlada,
  onVistaCambiada,
  piso: pisoControlado,
  onPisoCambiado,
  franja = null,
  onFranjaCambiada,
  filtroInicial = FILTRO_TODO,
  fueraDeServicio = [],
  detalle,
}) => {
  const [vistaInterna, setVistaInterna] = useState<Vista>('2d');
  const [pisoInterno, setPisoInterno] = useState<Piso | undefined>(undefined);
  const [ampliado, setAmpliado] = useState(false);
  const [filtro, setFiltro] = useState<FiltroMapa>(filtroInicial);
  const [enfoque, setEnfoque] = useState<{ id: string; n: number } | null>(null);
  const vista = vistaControlada ?? vistaInterna;
  const piso = pisoControlado ?? pisoInterno;
  const setVista = (v: Vista) => {
    setVistaInterna(v);
    onVistaCambiada?.(v);
  };
  const setPiso = (p: Piso) => {
    setPisoInterno(p);
    onPisoCambiado?.(p);
  };

  const figuras = useMemo(() => indiceFiguras(PLANOS_SVG), []);
  const pisos = useMemo(
    () =>
      Object.keys(PLANOS_SVG)
        .map(Number)
        .sort((a, b) => a - b),
    [],
  );
  const pisoMostrado = typeof piso === 'number' && pisos.includes(piso) ? piso : pisos[0];
  // En 2D siempre hay un piso; en 3D, sin piso elegido se ve el edificio entero.
  const valorPiso =
    vista === '2d' ? String(pisoMostrado) : typeof piso === 'number' ? String(piso) : 'todos';
  const visibles = useMemo(() => espacios.filter((e) => pasaFiltro(e, filtro)), [espacios, filtro]);

  // Cuántos hay de cada estado en lo que se ve (el piso y el tipo elegidos), para la leyenda.
  const conteos = useMemo(() => {
    const pisoContado = valorPiso === 'todos' ? null : Number(valorPiso);
    const cuenta: Partial<Record<EstadoOcupacion, number>> = Object.fromEntries(
      estadosLeyenda.map((e) => [e, 0]),
    );
    for (const e of espacios) {
      if (!filtro.tipos.includes(e.tipo)) continue;
      if (pisoContado !== null && figuras.get(e.id)?.piso !== pisoContado) continue;
      cuenta[e.estado] = (cuenta[e.estado] ?? 0) + 1;
    }
    return cuenta;
  }, [espacios, filtro.tipos, figuras, valorPiso, estadosLeyenda]);

  // Elegir en el buscador lleva al piso del espacio, lo selecciona y acerca la vista (2D o 3D).
  const irAEspacio = (id: string) => {
    const destino = figuras.get(id)?.piso;
    if (destino !== undefined) setPiso(destino);
    onSeleccionar(id);
    setEnfoque({ id, n: Date.now() });
  };

  const filtrando = franja !== null || hayFiltro(filtro, estadosLeyenda);
  const quitarFiltros = () => {
    setFiltro(FILTRO_TODO);
    onFranjaCambiada?.(null);
  };

  /** La fila de controles: lo mismo dentro y fuera de la ventana ampliada. */
  const controles = (enVentana: boolean) => (
    <div className="flex flex-wrap items-center gap-2">
      <BuscadorEspacios
        espacios={espacios}
        pisoDe={(id) => figuras.get(id)?.piso}
        onElegir={irAEspacio}
        className="w-full sm:w-auto sm:min-w-56 sm:flex-1"
      />
      <Desplegable
        etiqueta="Piso"
        etiquetaVisible={false}
        valor={valorPiso}
        onCambiar={(v) => setPiso(v === 'todos' ? 'todos' : Number(v))}
        className="[&_button]:min-w-36!"
        opciones={[
          ...pisos.map((p) => ({ valor: String(p), etiqueta: `Piso ${p}` })),
          ...(vista === '3d' && pisos.length > 1
            ? [{ valor: 'todos', etiqueta: 'Todo el edificio' }]
            : []),
        ]}
      />
      {onFranjaCambiada && <FranjaMapa franja={franja} onCambiar={onFranjaCambiada} />}
      <Desplegable
        etiqueta="Tipo de espacio"
        etiquetaVisible={false}
        valorNeutro="TODOS"
        valor={tipoDeFiltro(filtro.tipos)}
        onCambiar={(v) =>
          setFiltro({
            ...filtro,
            tipos: v === 'TODOS' ? TODOS_LOS_TIPOS : [v as TipoEspacio],
          })
        }
        className={ANCHO_FILTRO}
        opciones={[
          { valor: 'TODOS', etiqueta: 'Aulas y laboratorios' },
          { valor: 'AULA_TEORICA', etiqueta: 'Solo aulas teóricas' },
          { valor: 'LABORATORIO', etiqueta: 'Solo laboratorios' },
        ]}
      />
      <BotonQuitarFiltros visible={filtrando} onQuitar={quitarFiltros} />
      <span className="ml-auto flex items-center gap-2">
        <SelectorVista vista={vista} onCambiar={setVista} />
        {/* En el celular el mapa ya ocupa la pantalla: ampliarlo no aporta y sí estorba. */}
        {!enVentana && (
          <button
            type="button"
            onClick={() => setAmpliado(true)}
            aria-label="Ampliar mapa"
            title="Ampliar mapa"
            className="hidden h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-saie-border bg-white text-saie-text hover:bg-saie-canvas lg:inline-flex"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={TRAZO_AMPLIAR} />
            </svg>
          </button>
        )}
      </span>
    </div>
  );

  const leyenda = (
    <LeyendaMapa
      estados={estadosLeyenda}
      entradas={vista === '2d'}
      activos={filtro.estados}
      onAlternar={(e) => setFiltro({ ...filtro, estados: alternar(filtro.estados, e) })}
      conteos={conteos}
      extra={
        fueraDeServicio.length > 0 ? (
          <span
            title={fueraDeServicio.join(' · ')}
            className="flex cursor-help items-center gap-2 text-saie-text"
          >
            <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
              <rect
                x="1"
                y="1"
                width="20"
                height="12"
                rx="2"
                fill="#ffffff"
                stroke="#9ca3af"
                strokeDasharray="3 2"
              />
            </svg>
            Fuera de servicio
            <span className="tabular-nums text-saie-muted">{fueraDeServicio.length}</span>
            <span className="sr-only">: {fueraDeServicio.join(', ')}</span>
          </span>
        ) : undefined
      }
    />
  );

  /**
   * La lista de espacios es la alternativa para quien no puede apuntar a la maqueta (teclado y
   * lectores de pantalla). Va plegada: no compite con el mapa ni con el buscador.
   */
  const lista = (
    <details className="rounded-xl border border-saie-divider bg-white">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-medium text-saie-text">
        Lista de espacios
        <span className="font-normal text-saie-muted">(para teclado y lectores de pantalla)</span>
      </summary>
      <div className="p-3 pt-0">
        <ListaEspacios
          espacios={visibles}
          pisoDe={(id) => figuras.get(id)?.piso}
          piso={piso}
          seleccionado={seleccionado}
          onElegir={irAEspacio}
        />
      </div>
    </details>
  );

  const plano2D = (
    <Mapa2D
      planos={PLANOS_SVG}
      espacios={espacios}
      seleccionado={seleccionado}
      resaltados={resaltados}
      onSeleccionar={onSeleccionar}
      estadosLeyenda={estadosLeyenda}
      pisoInicial={typeof piso === 'number' ? piso : undefined}
      piso={typeof piso === 'number' ? piso : undefined}
      onPisoCambiado={setPiso}
      selectorDePisoExterno={{ idBase: 'mapa-piso' }}
      filtro={filtro}
      enfocar={enfoque}
      leyenda={false}
    />
  );

  /** El mapa con el detalle encima, la leyenda y, fuera de la ventana, la lista. */
  const areaMapa = (enVentana: boolean) => (
    <div className="flex flex-col gap-3">
      <div className="relative">
        {vista === '2d' ? (
          plano2D
        ) : (
          <div
            className={`overflow-hidden rounded-xl border border-saie-divider bg-white ${
              enVentana ? 'h-[calc(100vh-12rem)] min-h-96' : 'h-[70vh] min-h-96'
            }`}
          >
            <Mapa3DLazy
              planos={PLANOS_URL}
              espacios={visibles}
              seleccionado={seleccionado}
              resaltados={resaltados}
              onSeleccionar={onSeleccionar}
              pisoInicial={piso ?? 'todos'}
              selectorDePisoExterno
              onPisoCambiado={setPiso}
              ordenCamara={enfoque ? { tipo: 'enfocar', id: enfoque.id, n: enfoque.n } : null}
              fallback={plano2D}
            />
          </div>
        )}
        {detalle}
      </div>
      {leyenda}
      {!enVentana && lista}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {!ampliado && controles(false)}
      {ampliado ? (
        <>
          <p className="m-0 rounded-xl border border-dashed border-saie-divider p-6 text-center text-sm text-saie-muted">
            El mapa está ampliado.
          </p>
          <VentanaMapa titulo="Mapa de ocupación" onCerrar={() => setAmpliado(false)}>
            <div className="flex flex-col gap-3">
              {controles(true)}
              {areaMapa(true)}
            </div>
          </VentanaMapa>
        </>
      ) : (
        areaMapa(false)
      )}
    </div>
  );
};

export default VistaMapa;
