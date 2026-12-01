import React, { useCallback, useId, useState } from 'react';
import { useCarga } from '../../hooks/useCarga';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import { obtenerSecciones } from '../../services/admin';
import { CampoBusqueda } from '../ui/CampoBusqueda';
import { formatearSeccion } from '../../utils/etiquetas';
import { EsqueletoCarga } from '../ui/EstadosCarga';

/** Sección elegida en el buscador: su id (para filtrar) y un nombre legible (para el chip). */
export interface SeccionElegida {
  id: string;
  nombre: string;
}

export interface BuscadorSeccionProps {
  onElegir: (seccion: SeccionElegida) => void;
  /** Con una sección elegida, su nombre ocupa el lugar del buscador y se puede quitar. */
  elegida?: SeccionElegida | null;
  onQuitar?: () => void;
  className?: string;
}

const MINIMO = 2;

/**
 * Buscador de sección o curso (Issue 4.46): escribe un código o nombre y elige una sección de
 * la lista (`GET /admin/secciones?q=`). Los resultados son botones: se alcanzan con Tab y se
 * eligen con Enter, sin un combobox a medias.
 */
export const BuscadorSeccion: React.FC<BuscadorSeccionProps> = ({
  onElegir,
  elegida,
  onQuitar,
  className = '',
}) => {
  const [texto, setTexto] = useState('');
  const consulta = useValorDiferido(texto.trim());
  const idResultados = useId();
  const habilitado = consulta.length >= MINIMO;

  const cargar = useCallback(() => obtenerSecciones({ q: consulta, limite: 8 }), [consulta]);
  const { datos, cargando, error } = useCarga(cargar, {
    clave: `buscador-seccion:${consulta}`,
    habilitado,
  });
  const resultados = habilitado ? (datos?.items ?? []) : [];
  const mostrar = habilitado && texto.trim().length >= MINIMO;

  if (elegida) {
    return (
      <div
        className={`flex h-10 min-w-0 items-center gap-2 rounded-xl border border-saie-primary bg-saie-primary/5 pl-3 pr-1 text-sm font-semibold text-saie-primary ${className}`}
      >
        <span className="min-w-0 flex-1 truncate">{elegida.nombre}</span>
        <button
          type="button"
          onClick={onQuitar}
          aria-label={`Quitar filtro Sección: ${elegida.nombre}`}
          title="Quitar la sección"
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-base text-saie-primary hover:bg-saie-primary/10"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      <CampoBusqueda
        etiqueta="Sección o curso"
        placeholder="Buscar sección o curso"
        valor={texto}
        onCambiar={setTexto}
      />
      {mostrar && (
        <div
          id={idResultados}
          className="absolute left-0 top-full z-40 mt-1 max-h-[min(24rem,60vh)] w-full min-w-72 overflow-y-auto rounded-xl border border-saie-border bg-white p-1 shadow-lg"
        >
          <p className="sr-only" aria-live="polite">
            {cargando ? 'Buscando…' : `${resultados.length} resultados`}
          </p>
          {error ? (
            <p className="m-0 px-2 py-1.5 text-sm text-saie-danger-strong">{error}</p>
          ) : cargando && resultados.length === 0 ? (
            <div className="px-2">
              <EsqueletoCarga texto="Buscando…" forma="filas" sinBorde />
            </div>
          ) : resultados.length === 0 ? (
            <p className="m-0 px-2 py-1.5 text-sm text-saie-muted">
              Ninguna sección coincide con “{texto.trim()}”.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0" aria-label="Secciones encontradas">
              {resultados.map((s) => {
                const nombre = formatearSeccion(s);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onElegir({ id: s.id, nombre });
                        setTexto('');
                      }}
                      className="flex min-h-11 w-full flex-col items-start rounded-lg px-2 py-1.5 text-left text-sm hover:bg-saie-primary/10 focus-visible:bg-saie-primary/10"
                    >
                      <span className="font-semibold">{nombre}</span>
                      <span className="text-saie-muted">
                        <span className="saie-codigo">{s.codigoCurso}</span> · {s.periodo}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default BuscadorSeccion;
