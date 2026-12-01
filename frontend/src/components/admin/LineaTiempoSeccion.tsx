import React, { useCallback, useState } from 'react';
import { useCarga } from '../../hooks/useCarga';
import { obtenerHistorial } from '../../services/admin';
import { plural } from '../../utils/texto';
import { formatearFechaAlerta } from '../../utils/fechas';
import { lineaTiempoDeSeccion } from '../../utils/lineaTiempo';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { AvisoError } from './LayoutAdmin';

/**
 * Hasta cuántos cambios se ven de entrada. Si hay más, se ven los más recientes y un enlace a los
 * demás (nunca para esconder uno o dos: se esconden al menos cinco).
 */
const VISIBLES = 8;

/**
 * Línea de tiempo de una sección (Issue 4.46): de lo más reciente a lo más antiguo, un cambio por
 * punto, con qué pasó (el aula o la revisión) y, debajo en gris, el motivo y la fecha. La
 * asignación que rige hoy va marcada “Ahora”. Los cambios más viejos, con un enlace.
 */
export const LineaTiempoSeccion: React.FC<{ seccionId: string }> = ({ seccionId }) => {
  const cargar = useCallback(() => obtenerHistorial({ seccionId, limite: 200 }), [seccionId]);
  const { datos, cargando, error, recargar } = useCarga(cargar, {
    clave: `historial-seccion:${seccionId}`,
  });
  const [todos, setTodos] = useState(false);

  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (cargando && !datos)
    return <EsqueletoCarga texto="Cargando la línea de tiempo…" forma="filas" sinBorde />;

  const pasos = lineaTiempoDeSeccion(datos?.items ?? []);
  if (pasos.length === 0) {
    return <p className="m-0 text-sm text-saie-muted">Esta sección todavía no tiene cambios.</p>;
  }
  // Lo más reciente arriba: lo primero que se lee es cómo está hoy.
  const recientes = [...pasos].reverse();
  const vistos =
    todos || recientes.length <= VISIBLES + 4 ? recientes : recientes.slice(0, VISIBLES);
  const ocultos = recientes.length - vistos.length;

  return (
    <div className="flex flex-col gap-2 text-sm">
      <ol aria-label="Línea de tiempo de la sección" className="m-0 flex list-none flex-col p-0">
        {vistos.map((paso, i) => (
          <li key={paso.id} className="relative flex gap-3 pb-3 last:pb-0">
            {/* El punto y el hilo que une un cambio con el anterior. */}
            <span aria-hidden="true" className="relative flex w-3 shrink-0 justify-center">
              <span
                className={`mt-1.5 h-2.5 w-2.5 rounded-full ${
                  paso.actual ? 'bg-saie-primary' : 'border-2 border-saie-divider bg-white'
                }`}
              />
              {i < vistos.length - 1 && (
                <span className="absolute top-4 bottom-[-0.25rem] w-px bg-saie-divider" />
              )}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="flex flex-wrap items-center gap-2">
                <span className={paso.actual ? 'font-semibold text-saie-text' : 'text-saie-text'}>
                  {paso.titulo}
                </span>
                {paso.actual && (
                  <span className="rounded-full bg-saie-primary/10 px-2 py-0.5 text-xs font-semibold text-saie-primary">
                    Ahora
                  </span>
                )}
              </span>
              <span className="text-saie-muted">
                {paso.detalle && <>{paso.detalle} · </>}
                <time dateTime={paso.fecha} className="tabular-nums">
                  {formatearFechaAlerta(paso.fecha)}
                </time>
              </span>
            </span>
          </li>
        ))}
      </ol>
      {ocultos > 0 && (
        <button
          type="button"
          onClick={() => setTodos(true)}
          className="cursor-pointer self-start border-0 bg-transparent p-0 font-semibold text-saie-primary underline-offset-2 hover:underline"
        >
          Ver {plural(ocultos, 'cambio anterior', 'cambios anteriores')}
        </button>
      )}
    </div>
  );
};

export default LineaTiempoSeccion;
