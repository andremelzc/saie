import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLASE_ETIQUETA } from './campos';

export interface OpcionDesplegable {
  valor: string;
  etiqueta: string;
  /** Dato secundario alineado a la derecha, en gris: la cifra de un filtro, por ejemplo. */
  detalle?: string | number;
  /** Segunda línea, en gris y más pequeña: lo que ayuda a elegir (días, horas, alumnos…). */
  descripcion?: string;
}

export interface GrupoDesplegable {
  /** Título del grupo (“Sin aula”), pequeño y en gris; no se puede elegir. */
  grupo: string;
  opciones: OpcionDesplegable[];
}

export type EntradaDesplegable = OpcionDesplegable | GrupoDesplegable;

export interface DesplegableProps {
  /** Nombre del control. Visible encima, como en `Campo`, salvo con `etiquetaVisible={false}`. */
  etiqueta: string;
  etiquetaVisible?: boolean;
  /**
   * El valor que no filtra nada (“Todos los motivos”). Con otro elegido, el control se marca en
   * guinda para que se note que la lista está filtrada.
   */
  valorNeutro?: string;
  valor: string;
  onCambiar: (valor: string) => void;
  opciones: EntradaDesplegable[];
  deshabilitado?: boolean;
  className?: string;
  /** Id del control, para enlazarlo desde fuera (validación al salir del campo). */
  id?: string;
  obligatorio?: boolean;
  invalido?: boolean;
  /** Id del texto de error o de ayuda del campo. */
  descritoPor?: string;
  /**
   * Al abrirse muestra un campo para escribir y filtrar las opciones. Por defecto, solo cuando hay
   * más de 6 opciones (con pocas, buscar estorba).
   */
  filtrable?: boolean;
  /** Texto de ejemplo del campo de filtro. */
  placeholderFiltro?: string;
  /**
   * Sin el ancho mínimo de los filtros: para formularios en columnas estrechas (dentro de un
   * modal), donde el control ocupa lo que le da su columna.
   */
  anchoLibre?: boolean;
  /** Texto en gris mientras no se elige nada (el valor no es ninguna opción): “Elige una sección…”. */
  placeholder?: string;
}

/** Sin tildes ni mayúsculas: “quimica” encuentra “Química”. */
const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es');

const esGrupo = (e: EntradaDesplegable): e is GrupoDesplegable => 'grupo' in e;

const textoOpcion = (o: OpcionDesplegable) => {
  const base = o.detalle === undefined ? o.etiqueta : `${o.etiqueta} (${o.detalle})`;
  return o.descripcion ? `${base} · ${o.descripcion}` : base;
};

/** En pantallas táctiles el selector del sistema es más cómodo que una lista pequeña. */
function usePunteroTactil(): boolean {
  const consulta = '(pointer: coarse)';
  const [tactil, setTactil] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.(consulta).matches === true,
  );
  useEffect(() => {
    const mq = window.matchMedia?.(consulta);
    if (!mq) return;
    const cambiar = () => setTactil(mq.matches);
    mq.addEventListener('change', cambiar);
    return () => mq.removeEventListener('change', cambiar);
  }, []);
  return tactil;
}

const Flecha: React.FC<{ abierta?: boolean }> = ({ abierta = false }) => (
  <svg
    aria-hidden="true"
    className={`h-4 w-4 shrink-0 text-saie-muted transition-transform ${abierta ? 'rotate-180' : ''}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    viewBox="0 0 24 24"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const CLASE_CONTROL =
  'flex h-10 pointer-coarse:h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border bg-white px-3 text-left text-base text-saie-text transition-colors hover:bg-saie-canvas focus:border-saie-primary focus:outline-none focus:ring-3 focus:ring-saie-primary/20 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm';

/**
 * Desplegable del sistema, en lugar del `<select>` nativo (que en el escritorio se abre con el
 * aspecto del sistema operativo). Abre una tarjeta blanca como “Más” y “Mi cuenta”; cada opción
 * puede llevar su cifra a la derecha (solo en la lista; cerrado muestra el nombre), la elegida lleva
 * ✓ y las opciones se pueden agrupar. Las que tienen la cifra en 0 se ven en gris.
 *
 * Accesibilidad: patrón “combobox de solo selección” de WAI-ARIA. El foco se queda en el botón y
 * `aria-activedescendant` marca la opción activa. Flechas, Inicio y Fin recorren; Enter o
 * Espacio eligen; Escape cierra; escribir salta a la opción que empieza por esas letras.
 * Con puntero táctil se usa el `<select>` nativo, con las mismas opciones.
 */
export const Desplegable: React.FC<DesplegableProps> = ({
  etiqueta,
  valor,
  onCambiar,
  opciones,
  deshabilitado = false,
  etiquetaVisible = true,
  valorNeutro,
  className = '',
  id: idControl,
  obligatorio,
  invalido,
  descritoPor,
  filtrable: filtrableDado,
  placeholderFiltro = 'Escribe para filtrar…',
  placeholder,
  anchoLibre = false,
}) => {
  const id = useId();
  const claseEtiqueta = etiquetaVisible ? CLASE_ETIQUETA : 'sr-only';
  const filtrado = valorNeutro !== undefined && valor !== valorNeutro;
  const claseError = invalido ? 'border-2 border-saie-danger!' : '';
  const idEtiqueta = `${id}-etiqueta`;
  const idValor = `${id}-valor`;
  const idLista = `${id}-lista`;
  const idOpcion = (i: number) => `${id}-opcion-${i}`;
  const tactil = usePunteroTactil();

  const todas = opciones.flatMap((e) => (esGrupo(e) ? e.opciones : [e]));
  const elegida: OpcionDesplegable | undefined =
    todas.find((o) => o.valor === valor) ?? (placeholder === undefined ? todas[0] : undefined);
  const filtrable = filtrableDado ?? todas.length > 6;

  const [abierta, setAbierta] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  // Las opciones que coinciden con lo escrito (todas las palabras), y sus grupos si les queda alguna.
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean);
  const coincide = (o: OpcionDesplegable) =>
    palabras.every((pal) =>
      normalizar(`${o.etiqueta} ${o.descripcion ?? ''} ${o.valor}`).includes(pal),
    );
  const visibles: EntradaDesplegable[] =
    palabras.length === 0
      ? opciones
      : opciones.flatMap((e): EntradaDesplegable[] => {
          if (!esGrupo(e)) return coincide(e) ? [e] : [];
          const quedan = e.opciones.filter(coincide);
          return quedan.length > 0 ? [{ ...e, opciones: quedan }] : [];
        });
  const planas = visibles.flatMap((e) => (esGrupo(e) ? e.opciones : [e]));
  const indiceElegida = elegida ? Math.max(0, todas.indexOf(elegida)) : 0;
  const [activa, setActiva] = useState(indiceElegida);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const tecleado = useRef({ texto: '', hasta: 0 });
  const botonRef = useRef<HTMLButtonElement>(null);
  /**
   * La lista flota sobre todo (portal en `body`, posición fija): dentro de un modal no lo estira
   * ni lo obliga a desplazarse, y puede salir por debajo de su borde. Si abajo no cabe, se abre
   * hacia arriba.
   */
  const [posicion, setPosicion] = useState<React.CSSProperties | null>(null);

  // Un clic fuera (del control y de la lista flotante) la cierra.
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: MouseEvent) => {
      const objetivo = e.target as Node;
      if (!raiz.current?.contains(objetivo) && !lista.current?.contains(objetivo)) cerrar();
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierta]);

  // Coloca la lista junto al control, y la sigue si la página o el modal se desplazan.
  useLayoutEffect(() => {
    if (!abierta) return undefined;
    const colocar = () => {
      const caja = botonRef.current?.getBoundingClientRect();
      if (!caja) return;
      const margen = 8;
      const abajo = window.innerHeight - caja.bottom - margen;
      const arriba = caja.top - margen;
      const haciaArriba = abajo < 220 && arriba > abajo;
      const alto = Math.min(288, Math.max(120, haciaArriba ? arriba : abajo) - 4);
      const ancho = Math.min(Math.max(caja.width, 224), window.innerWidth - 2 * margen);
      const izquierda = Math.min(caja.left, window.innerWidth - ancho - margen);
      setPosicion({
        position: 'fixed',
        left: Math.max(margen, izquierda),
        minWidth: caja.width,
        maxWidth: Math.max(ancho, Math.min(384, window.innerWidth - 2 * margen)),
        maxHeight: alto,
        ...(haciaArriba ? { bottom: window.innerHeight - caja.top + 4 } : { top: caja.bottom + 4 }),
      });
    };
    colocar();
    window.addEventListener('resize', colocar);
    // En captura: también cuando se desplaza el cuerpo de un modal, no solo la página.
    window.addEventListener('scroll', colocar, true);
    return () => {
      window.removeEventListener('resize', colocar);
      window.removeEventListener('scroll', colocar, true);
    };
  }, [abierta]);

  // La opción activa siempre a la vista dentro de la lista.
  useEffect(() => {
    if (!abierta) return;
    document.getElementById(idOpcion(activa))?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, activa]);

  function abrir() {
    setBusqueda('');
    setActiva(indiceElegida);
    setAbierta(true);
  }

  function cerrar() {
    setAbierta(false);
    setBusqueda('');
  }

  function elegir(i: number) {
    const opcion = planas[i];
    if (!opcion) return;
    cerrar();
    botonRef.current?.focus();
    if (opcion && opcion.valor !== valor) onCambiar(opcion.valor);
  }

  /** `ahora` es el instante de la tecla (`event.timeStamp`): las letras seguidas se juntan. */
  function saltarPorTexto(letra: string, ahora: number) {
    const t = tecleado.current;
    t.texto = ahora < t.hasta ? t.texto + letra : letra;
    t.hasta = ahora + 600;
    const buscado = t.texto.toLocaleLowerCase('es');
    const i = planas.findIndex((o) => o.etiqueta.toLocaleLowerCase('es').startsWith(buscado));
    if (i >= 0) setActiva(i);
    return i >= 0;
  }

  function alPulsarTecla(e: React.KeyboardEvent) {
    const ultimo = planas.length - 1;
    if (!abierta) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        abrir();
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiva((i) => Math.min(ultimo, i + 1));
        return;
      case 'ArrowUp':
        e.preventDefault();
        setActiva((i) => Math.max(0, i - 1));
        return;
      case 'Home':
        e.preventDefault();
        setActiva(0);
        return;
      case 'End':
        e.preventDefault();
        setActiva(ultimo);
        return;
      case 'Enter':
        e.preventDefault();
        elegir(activa);
        return;
      case ' ':
        // En el campo de filtro, el espacio se escribe.
        if (filtrable) return;
        e.preventDefault();
        elegir(activa);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        cerrar();
        botonRef.current?.focus();
        return;
      case 'Tab':
        // Desde el campo de filtro (que flota fuera del formulario), el foco vuelve al control.
        if (e.target !== botonRef.current) {
          e.preventDefault();
          botonRef.current?.focus();
        }
        cerrar();
        return;
      default:
        if (!filtrable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (saltarPorTexto(e.key, e.timeStamp)) e.preventDefault();
        }
    }
  }

  if (tactil) {
    return (
      <label className={`flex flex-col gap-1 ${className}`}>
        <span className={claseEtiqueta}>{etiqueta}</span>
        <select
          id={idControl}
          aria-required={obligatorio || undefined}
          aria-invalid={invalido || undefined}
          aria-describedby={descritoPor}
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          disabled={deshabilitado}
          className={`${CLASE_CONTROL} ${anchoLibre ? 'min-w-0' : 'min-w-56'} appearance-auto border-saie-border ${claseError}`}
        >
          {!elegida && placeholder !== undefined && (
            <option value={valor} disabled>
              {placeholder}
            </option>
          )}
          {opciones.map((e) =>
            esGrupo(e) ? (
              <optgroup key={e.grupo} label={e.grupo}>
                {e.opciones.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {textoOpcion(o)}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={e.valor} value={e.valor}>
                {textoOpcion(e)}
              </option>
            ),
          )}
        </select>
      </label>
    );
  }

  const pintarOpcion = (o: OpcionDesplegable) => {
    const i = planas.indexOf(o);
    const seleccionada = o.valor === valor;
    return (
      <div
        key={o.valor}
        id={idOpcion(i)}
        role="option"
        aria-selected={seleccionada}
        onMouseDown={(e) => e.preventDefault()}
        onMouseEnter={() => setActiva(i)}
        onClick={() => elegir(i)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            elegir(i);
          }
        }}
        className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm ${
          i === activa ? 'bg-saie-primary/10' : ''
        } ${seleccionada ? 'font-semibold text-saie-primary' : o.detalle === 0 ? 'text-saie-muted' : 'text-saie-text'}`}
      >
        <span aria-hidden="true" className="w-4 shrink-0 text-saie-primary">
          {seleccionada ? '✓' : ''}
        </span>
        {o.descripcion ? (
          <span className="flex min-w-0 flex-1 flex-col py-1.5">
            <span className="truncate">{o.etiqueta}</span>
            <span className="truncate text-xs font-normal text-saie-muted">{o.descripcion}</span>
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate">{o.etiqueta}</span>
        )}
        {o.detalle !== undefined && (
          <span className="ml-4 shrink-0 font-normal tabular-nums text-saie-muted">
            {o.detalle}
          </span>
        )}
      </div>
    );
  };

  return (
    <div ref={raiz} className={`relative flex flex-col gap-1 ${className}`}>
      <span id={idEtiqueta} className={claseEtiqueta}>
        {etiqueta}
      </span>
      <button
        ref={botonRef}
        id={idControl}
        type="button"
        role="combobox"
        aria-required={obligatorio || undefined}
        aria-invalid={invalido || undefined}
        aria-describedby={descritoPor}
        aria-haspopup="listbox"
        aria-expanded={abierta}
        aria-controls={abierta ? idLista : undefined}
        aria-labelledby={`${idEtiqueta} ${idValor}`}
        aria-activedescendant={abierta ? idOpcion(activa) : undefined}
        disabled={deshabilitado}
        onClick={() => (abierta ? cerrar() : abrir())}
        onKeyDown={alPulsarTecla}
        className={`${CLASE_CONTROL} ${anchoLibre ? 'min-w-0' : 'min-w-56'} ${abierta || filtrado ? 'border-saie-primary' : 'border-saie-border'} ${
          filtrado ? 'bg-saie-primary/5! font-semibold text-saie-primary!' : ''
        } ${claseError}`}
      >
        <span id={idValor} className="min-w-0 truncate">
          {elegida ? (
            elegida.etiqueta
          ) : (
            <span className="font-normal text-saie-muted">{placeholder}</span>
          )}
        </span>
        <Flecha abierta={abierta} />
      </button>
      {abierta &&
        posicion &&
        createPortal(
          <div
            ref={lista}
            id={idLista}
            role="listbox"
            aria-labelledby={idEtiqueta}
            tabIndex={-1}
            style={posicion}
            className="z-80 flex w-max flex-col overflow-y-auto rounded-xl border border-saie-border bg-white p-1 shadow-lg"
          >
            {filtrable && (
              <div className="sticky top-0 z-10 bg-white p-1 pb-1.5">
                <input
                  type="text"
                  autoFocus
                  value={busqueda}
                  onChange={(e) => {
                    setBusqueda(e.target.value);
                    setActiva(0);
                  }}
                  onKeyDown={alPulsarTecla}
                  placeholder={placeholderFiltro}
                  aria-label={`Filtrar: ${etiqueta}`}
                  aria-controls={idLista}
                  aria-activedescendant={planas.length > 0 ? idOpcion(activa) : undefined}
                  autoComplete="off"
                  className="h-9 w-full rounded-lg border border-saie-border px-2.5 text-base text-saie-text outline-hidden placeholder:text-saie-muted focus:border-saie-primary focus:ring-3 focus:ring-saie-primary/20 sm:text-sm"
                />
              </div>
            )}
            {planas.length === 0 && (
              <p className="m-0 px-3 py-2 text-sm text-saie-muted">Sin coincidencias.</p>
            )}
            {visibles.map((e, g) =>
              esGrupo(e) ? (
                <div key={e.grupo} role="group" aria-labelledby={`${id}-grupo-${g}`}>
                  <div
                    id={`${id}-grupo-${g}`}
                    className="px-3 pb-1 pt-2 text-xs font-semibold text-saie-muted"
                  >
                    {e.grupo}
                  </div>
                  {e.opciones.map(pintarOpcion)}
                </div>
              ) : (
                pintarOpcion(e)
              ),
            )}
          </div>,
          document.body,
        )}
    </div>
  );
};

export default Desplegable;
