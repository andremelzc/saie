import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import { useCarga } from '../../hooks/useCarga';
import { obtenerUsoSoftware } from '../../services/catalogoSoftware';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { EstadoError } from '../ui/EstadoError';
import type { UsoSoftwareDTO } from '../../types/catalogoSoftware';
import {
  compararEspacios,
  formatearEspacio,
  formatearNombre,
  formatearSeccion,
} from '../../utils/etiquetas';

type Seccion = UsoSoftwareDTO['secciones'][number];

/** Cuántas secciones se nombran antes de resumir el resto en “y N más”. */
const MAXIMO_NOMBRADAS = 3;

/** Por qué no lo tiene: sin aula, o en qué laboratorio que no lo tiene. */
function porQueFalta(s: Seccion): string {
  if (s.espacios.length === 0) return 'sin aula';
  const sinEl = s.espacios.filter((e) => !e.tieneElPrograma);
  return `en ${sinEl.map((e) => formatearEspacio(e).split(' (')[0]).join(', ')}, que no lo tiene`;
}

/**
 * C-03: dónde está instalado un programa y, si a alguna sección que lo exige le falta, a cuáles.
 * Primero lo que pide acción (las secciones sin él, con el enlace a Pendientes); si no falta en
 * ninguna, no se dice y lo primero es dónde está instalado.
 */
export const UsoSoftware: React.FC<{ softwareId: string }> = ({ softwareId }) => {
  const cargar = useCallback(() => obtenerUsoSoftware(softwareId), [softwareId]);
  const { datos, error, recargar } = useCarga(cargar, { clave: `uso-software:${softwareId}` });

  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />;
  if (!datos) return <EsqueletoCarga texto="Buscando dónde se usa…" forma="detalle" filas={2} />;

  const labs = [...datos.laboratorios].sort(compararEspacios);
  const total = datos.secciones.length;
  const faltan = datos.secciones.filter((s) => s.estado !== 'CUBIERTA');
  const nombradas = faltan.slice(0, MAXIMO_NOMBRADAS);
  const resto = faltan.length - nombradas.length;
  const periodo = datos.periodo ? ` en ${datos.periodo}` : '';

  return (
    <div className="flex flex-col gap-3 text-sm text-saie-text">
      {/* 1. Lo que pide acción, solo si hay algo: a qué secciones les falta. */}
      {faltan.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="font-semibold text-saie-warning-strong">
              {faltan.length === total
                ? `A ${total === 1 ? 'la sección' : `las ${total} secciones`} que lo exigen${periodo} les falta`
                : `A ${faltan.length} de las ${total} secciones que lo exigen${periodo} les falta`}
            </span>
            <Link
              to={RUTAS.pendientesAdmin}
              className="font-semibold text-saie-primary underline-offset-2 hover:underline"
            >
              Resolver en Pendientes
            </Link>
          </p>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {nombradas.map((s) => (
              <li
                key={s.id}
                title={[s.codigoCurso, s.docenteNombre && formatearNombre(s.docenteNombre)]
                  .filter(Boolean)
                  .join(' · ')}
              >
                {formatearSeccion(s)} <span className="text-saie-muted">· {porQueFalta(s)}</span>
              </li>
            ))}
            {resto > 0 && <li className="text-saie-muted">y {resto} más</li>}
          </ul>
        </div>
      )}

      {/* 2. Dónde está instalado: en gris si hay algo más urgente arriba. */}
      <p className={`m-0 ${faltan.length > 0 ? 'text-saie-muted' : ''}`}>
        <span className="text-saie-muted">Instalado en </span>
        {labs.length === 0
          ? 'ningún laboratorio.'
          : labs
              .map((l) => `${formatearEspacio(l)}${l.habilitado ? '' : ' (fuera de servicio)'}`)
              .join(', ')}
      </p>
    </div>
  );
};

export default UsoSoftware;
