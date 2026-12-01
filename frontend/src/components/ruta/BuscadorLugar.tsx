import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icono } from '../ui/Icono';
import { ICONOS } from '../ui/iconos';
import { normalizar } from '../mapa2d/indice';

export interface OpcionLugar {
  valor: string;
  /** Lo que se reconoce: el curso o el nombre del lugar. */
  titulo: string;
  /** Segunda línea: cuándo y dónde, o el pabellón y el piso. */
  detalle?: string;
  /** Marca corta a la derecha (“Ahora”, “Hoy 18:00”). */
  nota?: string;
  /** La marca resalta: es la clase en curso. */
  notaDestacada?: boolean;
  grupo: string;
  /** Palabras extra con las que también se encuentra (código del curso, aula…). */
  pistas?: string;
}

export interface BuscadorLugarProps {
  etiqueta: string;
  opciones: OpcionLugar[];
  valor: string | null;
  onCambiar: (valor: string) => void;
  placeholder?: string;
  /** Ícono del campo (por defecto, una lupa). */
  icono?: string;
  className?: string;
}

const MAX_POR_GRUPO_SIN_TEXTO = 12;

/**
 * Buscador de un lugar o de una clase: muestra lo elegido y, al abrirlo, una lista agrupada que se
 * filtra al escribir. Es un combobox: flechas para moverse, Enter para elegir y Escape para cerrar.
 */
export const BuscadorLugar: React.FC<BuscadorLugarProps> = ({
  etiqueta,
  opciones,
  valor,
  onCambiar,
  placeholder = 'Escribe para buscar',
  icono = ICONOS.buscar,
  className = '',
}) => {
  const id = useId();
  const idLista = `${id}-lista`;
  const caja = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [activo, setActivo] = useState(0);
  const elegida = opciones.find((o) => o.valor === valor) ?? null;

  const visibles = useMemo(() => {
    const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
    if (palabras.length === 0) {
      // Sin texto: cada grupo con sus primeras opciones (las clases van por cuándo tocan).
      const porGrupo = new Map<string, number>();
      return opciones.filter((o) => {
        const n = (porGrupo.get(o.grupo) ?? 0) + 1;
        porGrupo.set(o.grupo, n);
        return n <= MAX_POR_GRUPO_SIN_TEXTO;
      });
    }
    return opciones.filter((o) => {
      const pistas = normalizar([o.titulo, o.detalle, o.nota, o.pistas].join(' '));
      return palabras.every((p) => pistas.includes(p));
    });
  }, [opciones, texto]);

  // Cerrar al pulsar fuera.
  useEffect(() => {
    if (!abierto) return undefined;
    const alPulsar = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('pointerdown', alPulsar);
    return () => document.removeEventListener('pointerdown', alPulsar);
  }, [abierto]);

  // La opción activa siempre a la vista.
  useEffect(() => {
    if (!abierto) return;
    lista.current
      ?.querySelector<HTMLElement>(`[data-indice="${activo}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activo, abierto]);

  const abrir = () => {
    setTexto('');
    setActivo(
      Math.max(
        0,
        visiblesSinTexto(opciones).findIndex((o) => o.valor === valor),
      ),
    );
    setAbierto(true);
  };

  const elegir = (o: OpcionLugar) => {
    onCambiar(o.valor);
    setAbierto(false);
    setTexto('');
    campo.current?.blur();
  };

  const alternarLista = () => {
    if (abierto) {
      setAbierto(false);
      setTexto('');
      campo.current?.blur();
    } else {
      campo.current?.focus();
      abrir();
    }
  };

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!abierto) abrir();
      else setActivo((a) => Math.min(a + 1, visibles.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (abierto && visibles[activo]) {
        e.preventDefault();
        elegir(visibles[activo]);
      }
    } else if (e.key === 'Escape') {
      if (abierto) {
        e.preventDefault();
        setAbierto(false);
        setTexto('');
      }
    }
  };

  return (
    <div ref={caja} className={`relative flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold text-saie-text">
        {etiqueta}
      </label>
      {/* Toda la caja abre la lista, no solo el texto: el clic lleva el foco al campo. */}
      <div
        // Toda la caja abre la lista y, si ya está abierta, la cierra.
        onClick={alternarLista}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            alternarLista();
          }
        }}
        className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border bg-white px-3.5 transition-colors ${
          abierto
            ? 'border-saie-primary ring-3 ring-saie-primary/20'
            : 'border-saie-border hover:border-saie-primary/60'
        }`}
      >
        <Icono trazo={icono} className="h-5 w-5 shrink-0 text-saie-primary" />
        <div className="flex min-w-0 flex-1 flex-col py-1.5">
          <input
            ref={campo}
            id={id}
            type="text"
            role="combobox"
            autoComplete="off"
            aria-expanded={abierto}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={abierto && visibles[activo] ? `${id}-op-${activo}` : undefined}
            value={abierto ? texto : (elegida?.titulo ?? '')}
            placeholder={abierto ? placeholder : elegida ? '' : placeholder}
            onChange={(e) => {
              setTexto(e.target.value);
              setActivo(0);
              if (!abierto) setAbierto(true);
            }}
            onKeyDown={alTeclear}
            className="w-full min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-base font-semibold text-saie-text placeholder:font-normal sm:text-sm placeholder:text-saie-muted focus:outline-none"
          />
          {!abierto && elegida?.detalle && (
            <span className="truncate text-xs text-saie-muted">{elegida.detalle}</span>
          )}
        </div>
        {!abierto && elegida?.nota && (
          <span
            className={`hidden shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold sm:inline ${
              elegida.notaDestacada
                ? 'bg-saie-primary text-white'
                : 'bg-saie-primary/10 text-saie-primary'
            }`}
          >
            {elegida.nota}
          </span>
        )}
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-5 w-5 shrink-0 text-saie-muted transition-transform ${abierto ? 'rotate-180' : ''}`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </div>

      {abierto && (
        <ul
          ref={lista}
          id={idLista}
          role="listbox"
          aria-label={etiqueta}
          className="absolute inset-x-0 top-full z-30 m-0 mt-1.5 max-h-96 list-none overflow-y-auto rounded-xl border border-saie-divider bg-white p-1.5 shadow-lg"
        >
          {visibles.length === 0 && (
            <li className="px-3 py-3 text-sm text-saie-muted">
              No encontramos “{texto}”. Prueba con otra palabra (ej.: biblioteca, 108, redes).
            </li>
          )}
          {visibles.map((o, i) => {
            const cabecera = o.grupo !== visibles[i - 1]?.grupo ? o.grupo : null;
            return (
              <React.Fragment key={o.valor}>
                {cabecera && (
                  <li
                    role="presentation"
                    className="px-3 pb-1 pt-3 text-xs font-bold uppercase tracking-wider text-saie-muted first:pt-1.5"
                  >
                    {cabecera}
                  </li>
                )}
                <li
                  id={`${id}-op-${i}`}
                  role="option"
                  data-indice={i}
                  aria-selected={o.valor === valor}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => elegir(o)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      elegir(o);
                    }
                  }}
                  onMouseMove={() => activo !== i && setActivo(i)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 ${
                    i === activo ? 'bg-saie-primary/8' : ''
                  }`}
                >
                  <span className="flex min-w-0 flex-col">
                    <span
                      className={`truncate text-sm text-saie-text ${
                        o.valor === valor ? 'font-bold' : 'font-semibold'
                      }`}
                    >
                      {o.titulo}
                    </span>
                    {o.detalle && (
                      <span className="truncate text-xs text-saie-muted">{o.detalle}</span>
                    )}
                  </span>
                  {o.nota && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        o.notaDestacada
                          ? 'bg-saie-primary text-white'
                          : 'bg-saie-canvas text-saie-muted'
                      }`}
                    >
                      {o.nota}
                    </span>
                  )}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      )}
    </div>
  );
};

/** Las opciones que se ven sin texto (para ubicar la elegida al abrir). */
function visiblesSinTexto(opciones: OpcionLugar[]): OpcionLugar[] {
  const porGrupo = new Map<string, number>();
  return opciones.filter((o) => {
    const n = (porGrupo.get(o.grupo) ?? 0) + 1;
    porGrupo.set(o.grupo, n);
    return n <= MAX_POR_GRUPO_SIN_TEXTO;
  });
}

export default BuscadorLugar;
