import React, { useCallback } from 'react';
import { useCarga } from '../../hooks/useCarga';
import { obtenerCandidatosSeccion } from '../../services/admin';
import { RUTAS } from '../../config/rutas';
import { BotonEnlace } from '../ui/BotonEnlace';
import { formatearEspacio } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';
import type { LaboratorioCandidatoDTO } from '../../types/admin';
import { formatearSeccion } from '../../utils/etiquetas';
import { EsqueletoCarga } from '../ui/EstadosCarga';

/** Cuántos laboratorios libres se listan; el resto se resume. */
const MAX_LIBRES = 3;

/** J-02: «Instalar aquí» abre Cambio de laboratorio con el laboratorio y los programas marcados. */
function rutaInstalarAqui(lab: Pick<LaboratorioCandidatoDTO, 'id' | 'faltanIds'>): string {
  const params = new URLSearchParams({ lab: lab.id });
  if (lab.faltanIds.length > 0) params.set('marcar', lab.faltanIds.join(','));
  return `${RUTAS.cambioLaboratorio}?${params.toString()}`;
}

function textoFaltan(faltan: string[]): string {
  return faltan.length === 0 ? 'tiene todo el software' : `faltan ${faltan.length}`;
}

export interface CandidatosSeccionProps {
  seccionId: string;
  /** Jefatura instala; Coordinación solo ve dónde se podría. */
  conInstalar: boolean;
}

/**
 * J-01 / Coordinación §3.2: los laboratorios libres a la hora de la sección (aforo y lo que les
 * falta) y los que ya tienen el software pero están ocupados, con quién los ocupa.
 */
export const CandidatosSeccion: React.FC<CandidatosSeccionProps> = ({ seccionId, conInstalar }) => {
  const cargar = useCallback(() => obtenerCandidatosSeccion(seccionId), [seccionId]);
  const { datos, cargando, error } = useCarga(cargar, { clave: `candidatos:${seccionId}` });

  if (cargando && !datos) {
    return <EsqueletoCarga texto="Buscando laboratorios libres a esa hora…" forma="filas" />;
  }
  if (error || !datos) {
    return (
      <p className="m-0 text-sm text-saie-muted">
        No se pudo saber qué laboratorios están libres a esa hora.
      </p>
    );
  }

  const visibles = datos.libres.slice(0, MAX_LIBRES);
  // B-03: si ya hay un laboratorio libre que tiene todo y alcanza, vale la pena reintentar.
  const listoParaReintentar = datos.libres.some((l) => l.faltan.length === 0 && l.alcanza);
  const resto = datos.libres.length - visibles.length;

  return (
    <div className="flex flex-col gap-2 text-sm">
      {!conInstalar && listoParaReintentar && (
        <p className="m-0 font-semibold text-saie-success-strong">
          Ya hay un laboratorio libre con el software: reintenta.
        </p>
      )}
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-saie-text">Libres a esa hora</span>
        {datos.libres.length === 0 ? (
          <span className="text-saie-muted">
            Ningún laboratorio está libre en todas sus franjas.
          </span>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {visibles.map((lab) => (
              <li
                key={lab.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-saie-divider px-3 py-1"
              >
                <span>
                  <span className="font-semibold">{formatearEspacio(lab)}</span>
                  {` · piso ${lab.piso} · ${plural(lab.aforoReal, 'lugar', 'lugares')} · ${textoFaltan(lab.faltan)}`}
                  {!lab.alcanza && (
                    <span className="text-saie-danger-strong">
                      {` · no alcanza para ${datos.alumnosMatriculados}`}
                    </span>
                  )}
                </span>
                {conInstalar && lab.faltan.length > 0 && (
                  <BotonEnlace to={rutaInstalarAqui(lab)} variante="secundario" tamano="sm">
                    Instalar aquí
                  </BotonEnlace>
                )}
              </li>
            ))}
            {resto > 0 && (
              <li className="text-saie-muted">
                Y {plural(resto, 'laboratorio libre más', 'laboratorios libres más')}.
              </li>
            )}
          </ul>
        )}
      </div>
      {datos.ocupadosConSoftware.length > 0 && (
        <p className="m-0 text-saie-muted">
          <span className="font-semibold text-saie-text">Ya lo tienen, pero están ocupados: </span>
          {datos.ocupadosConSoftware
            .map(
              (lab) =>
                `${formatearEspacio(lab)} (${lab.ocupadoPor
                  .map((o) => formatearSeccion(o))
                  .join(', ')})`,
            )
            .join('; ')}
          .
        </p>
      )}
    </div>
  );
};

export default CandidatosSeccion;
