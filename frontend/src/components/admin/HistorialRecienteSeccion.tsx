import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { rutaHistorialSeccion } from '../../config/rutas';
import { useCarga } from '../../hooks/useCarga';
import { obtenerHistorial } from '../../services/admin';
import { formatearDiaMes } from '../../utils/fechas';
import { lineaTiempoDeSeccion } from '../../utils/lineaTiempo';
import type { PasoLineaTiempo } from '../../utils/lineaTiempo';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { AvisoError } from './LayoutAdmin';

const EVENTOS_A_LA_VISTA = 3;

/** «Pasó a revisión: falta software» o «Asignada a Lab 07 · Nuevo». */
function resumenDe(paso: PasoLineaTiempo): string {
  if (paso.estado !== 'ESCALADA' || !paso.detalle) return paso.titulo;
  return `${paso.titulo}: ${paso.detalle.split(':')[0].toLowerCase()}`;
}

/** Los últimos cambios de una sección dentro de su detalle, sin ir a buscarla al Historial (C-14). */
export const HistorialRecienteSeccion: React.FC<{ seccionId: string; nombre: string }> = ({
  seccionId,
  nombre,
}) => {
  // La misma consulta y clave que la línea de tiempo completa: comparten la caché.
  const cargar = useCallback(() => obtenerHistorial({ seccionId, limite: 200 }), [seccionId]);
  const { datos, cargando, error, recargar } = useCarga(cargar, {
    clave: `historial-seccion:${seccionId}`,
  });
  const pasos = lineaTiempoDeSeccion(datos?.items ?? [])
    .reverse()
    .slice(0, EVENTOS_A_LA_VISTA);

  return (
    <section aria-labelledby="titulo-historial-seccion" className="flex flex-col gap-2">
      <h3 id="titulo-historial-seccion" className="m-0 text-sm font-bold text-saie-text">
        Historial
      </h3>
      {error ? (
        <AvisoError mensaje={error} onReintentar={recargar} />
      ) : cargando && !datos ? (
        <EsqueletoCarga texto="Cargando el historial…" forma="filas" sinBorde />
      ) : pasos.length === 0 ? (
        <p className="m-0 text-sm text-saie-muted">Esta sección todavía no tiene cambios.</p>
      ) : (
        <>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-saie-text">
            {pasos.map((paso) => (
              <li key={paso.id}>
                <time dateTime={paso.fecha} className="text-saie-muted">
                  {formatearDiaMes(paso.fecha)}
                </time>{' '}
                · {resumenDe(paso)}
              </li>
            ))}
          </ul>
          <Link
            to={rutaHistorialSeccion(seccionId, nombre)}
            className="w-fit text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            Ver todo <span className="sr-only">el historial de {nombre}</span>
          </Link>
        </>
      )}
    </section>
  );
};

export default HistorialRecienteSeccion;
