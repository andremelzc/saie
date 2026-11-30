import React, { useCallback, useState } from 'react';
import { useCarga } from '../../hooks/useCarga';
import { obtenerHistorial } from '../../services/admin';
import { plural } from '../../utils/texto';
import { formatearFechaAlerta } from '../../utils/fechas';
import { lineaTiempoDeSeccion } from '../../utils/lineaTiempo';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { AvisoError } from './LayoutAdmin';

/** Cuántos cambios se ven de entrada; los anteriores, a pedido. */
const VISIBLES = 4;

/**
 * Línea de tiempo de una sección (Issue 4.46), del tamaño de la fila: un cambio por línea, con la
 * fecha en gris a la izquierda y el aula (o el motivo de la revisión) a la derecha. La asignación
 * que rige hoy va en negrita. Se ven los últimos cambios; los anteriores, con un enlace.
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
  const ocultos = todos ? 0 : Math.max(0, pasos.length - VISIBLES);
  const vistos = pasos.slice(ocultos);

  return (
    <div className="flex flex-col gap-1 text-sm">
      {ocultos > 0 && (
        <button
          type="button"
          onClick={() => setTodos(true)}
          className="cursor-pointer self-start border-0 bg-transparent p-0 font-semibold text-saie-primary underline-offset-2 hover:underline"
        >
          Ver {plural(ocultos, 'cambio anterior', 'cambios anteriores')}
        </button>
      )}
      <ol
        aria-label="Línea de tiempo de la sección"
        className="m-0 grid list-none grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 p-0"
      >
        {vistos.map((paso) => (
          <li key={paso.id} className="contents">
            <time dateTime={paso.fecha} className="whitespace-nowrap text-saie-muted tabular-nums">
              {formatearFechaAlerta(paso.fecha)}
            </time>
            <span className={paso.actual ? 'font-semibold text-saie-text' : 'text-saie-text'}>
              {paso.titulo}
              {paso.detalle && (
                <span className="font-normal text-saie-muted"> · {paso.detalle}</span>
              )}
              {paso.actual && <span className="font-normal text-saie-muted"> · rige hoy</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

export default LineaTiempoSeccion;
