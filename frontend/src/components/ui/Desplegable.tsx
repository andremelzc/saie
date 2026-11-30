import React, { useEffect, useId, useRef, useState } from 'react';
import { CLASE_ETIQUETA } from './campos';

export interface OpcionDesplegable {
  valor: string;
  etiqueta: string;
  /** Dato secundario alineado a la derecha, en gris: la cifra de un filtro, por ejemplo. */
  detalle?: string | number;
}

export interface GrupoDesplegable {
  /** Título del grupo («Sin aula»), pequeño y en gris; no se puede elegir. */
  grupo: string;
  opciones: OpcionDesplegable[];
}

export type EntradaDesplegable = OpcionDesplegable | GrupoDesplegable;

export interface DesplegableProps {
  /** Nombre del control. Visible encima, como en `Campo`, salvo con `etiquetaVisible={false}`. */
  etiqueta: string;
  etiquetaVisible?: boolean;
  /**
   * El valor que no filtra nada («Todos los motivos»). Con otro elegido, el control se marca en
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
}

const esGrupo = (e: EntradaDesplegable): e is GrupoDesplegable => 'grupo' in e;

const textoOpcion = (o: OpcionDesplegable) =>
  o.detalle === undefined ? o.etiqueta : `${o.etiqueta} (${o.detalle})`;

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
  'flex h-10 pointer-coarse:h-11 w-full min-w-56 cursor-pointer items-center justify-between gap-2 rounded-xl border bg-white px-3 text-left text-base text-saie-text transition-colors hover:bg-saie-canvas focus:border-saie-primary focus:outline-none focus:ring-3 focus:ring-saie-primary/20 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm';

/**
 * Desplegable del sistema, en lugar del `<select>` nativo (que en el escritorio se abre con el
 * aspecto del sistema operativo). Abre una tarjeta blanca como «Más» y «Mi cuenta»; cada opción
 * puede llevar su cifra a la derecha (solo en la lista; cerrado muestra el nombre), la elegida lleva
 * ✓ y las opciones se pueden agrupar. Las que tienen la cifra en 0 se ven en gris.
 *
 * Accesibilidad: patrón «combobox de solo selección» de WAI-ARIA. El foco se queda en el botón y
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

  const planas = opciones.flatMap((e) => (esGrupo(e) ? e.opciones : [e]));
  const elegida = planas.find((o) => o.valor === valor) ?? planas[0];
  const indiceElegida = Math.max(0, planas.indexOf(elegida));

  const [abierta, setAbierta] = useState(false);
  const [activa, setActiva] = useState(indiceElegida);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const tecleado = useRef({ texto: '', hasta: 0 });

  // Un clic fuera la cierra.
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierta(false);
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierta]);

  // Al abrirse cerca del borde de una ventana, el contenido se desplaza para que se vea entera.
  useEffect(() => {
    if (abierta) lista.current?.scrollIntoView?.({ block: 'nearest' });
  }, [abierta]);

  // La opción activa siempre a la vista dentro de la lista.
  useEffect(() => {
    if (!abierta) return;
    document.getElementById(idOpcion(activa))?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, activa]);

  function abrir() {
    setActiva(indiceElegida);
    setAbierta(true);
  }

  function elegir(i: number) {
    const opcion = planas[i];
    setAbierta(false);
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
      case ' ':
        e.preventDefault();
        elegir(activa);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        setAbierta(false);
        return;
      case 'Tab':
        setAbierta(false);
        return;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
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
          className={`${CLASE_CONTROL} appearance-auto border-saie-border ${claseError}`}
        >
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
        className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm ${
          i === activa ? 'bg-saie-primary/10' : ''
        } ${seleccionada ? 'font-semibold text-saie-primary' : o.detalle === 0 ? 'text-saie-muted' : 'text-saie-text'}`}
      >
        <span aria-hidden="true" className="w-4 shrink-0 text-saie-primary">
          {seleccionada ? '✓' : ''}
        </span>
        <span className="min-w-0 flex-1 truncate">{o.etiqueta}</span>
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
        onClick={() => (abierta ? setAbierta(false) : abrir())}
        onKeyDown={alPulsarTecla}
        className={`${CLASE_CONTROL} ${abierta || filtrado ? 'border-saie-primary' : 'border-saie-border'} ${
          filtrado ? 'bg-saie-primary/5! font-semibold text-saie-primary!' : ''
        } ${claseError}`}
      >
        <span id={idValor} className="min-w-0 truncate">
          {elegida?.etiqueta ?? ''}
        </span>
        <Flecha abierta={abierta} />
      </button>
      {abierta && (
        <div
          ref={lista}
          id={idLista}
          role="listbox"
          aria-labelledby={idEtiqueta}
          tabIndex={-1}
          className="absolute left-0 top-full z-40 mt-1 flex scroll-mb-24 max-h-[min(18rem,50vh)] w-max min-w-full max-w-[min(24rem,90vw)] flex-col overflow-y-auto rounded-xl border border-saie-border bg-white p-1 shadow-lg"
        >
          {opciones.map((e, g) =>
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
        </div>
      )}
    </div>
  );
};

export default Desplegable;
