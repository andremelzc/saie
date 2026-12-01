import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import { useCarga } from '../../hooks/useCarga';
import { obtenerUsoSoftware } from '../../services/catalogoSoftware';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { BloqueProblema, SeccionDetalle } from './detalle/PiezasDetalle';
import { plural } from '../../utils/texto';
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
  // Una sección sin aula “falta” por este programa solo si ningún laboratorio en servicio lo
  // tiene; si no, está sin aula por otra causa (otro programa, o no hay lugar a su hora).
  const enServicio = labs.some((l) => l.habilitado);
  const faltan = datos.secciones.filter(
    (s) => s.estado === 'LE_FALTA' || (s.estado === 'SIN_AULA' && !enServicio),
  );
  const sinAulaPorOtra = datos.secciones.filter((s) => s.estado === 'SIN_AULA' && enServicio);
  const porPabellon = [...new Set(labs.map((l) => l.pabellon))].map((p) => ({
    pabellon: p,
    labs: labs.filter((l) => l.pabellon === p),
  }));
  const nombradas = faltan.slice(0, MAXIMO_NOMBRADAS);
  const resto = faltan.length - nombradas.length;
  const periodo = datos.periodo ? ` en ${datos.periodo}` : '';

  return (
    <div className="flex flex-col gap-5 text-sm text-saie-text">
      {/* 1. Lo que pide acción, solo si hay algo: a qué secciones les falta. */}
      {faltan.length > 0 && (
        <BloqueProblema
          tono="advertencia"
          titulo={
            faltan.length === total
              ? `Les falta a ${total === 1 ? 'la sección' : `las ${total} secciones`} que lo exigen${periodo}`
              : `Les falta a ${faltan.length} de las ${total} secciones que lo exigen${periodo}`
          }
        >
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
          <Link
            to={RUTAS.pendientesAdmin}
            className="mt-1 inline-block font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            Resolver en Pendientes
          </Link>
        </BloqueProblema>
      )}

      {/* 2. Dónde está instalado. */}
      <SeccionDetalle
        titulo={
          labs.length === 0
            ? 'Dónde está instalado'
            : `Instalado en ${plural(labs.length, 'laboratorio', 'laboratorios')}`
        }
      >
        {labs.length === 0 ? (
          <p className="m-0 text-saie-muted">Todavía no está en ningún laboratorio.</p>
        ) : (
          // Un renglón por pabellón: el nombre a la izquierda, sus laboratorios a la derecha.
          <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[9rem_minmax(0,1fr)]">
            {porPabellon.map((g) => (
              <React.Fragment key={g.pabellon}>
                <dt className="text-saie-muted">{g.pabellon}</dt>
                <dd className="m-0">
                  <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                    {g.labs.map((l) => (
                      <li
                        key={l.id}
                        className="rounded-md border border-saie-divider bg-white px-2 py-0.5"
                      >
                        {formatearEspacio(l).split(' · ')[0].split(' (')[0]}
                        {!l.habilitado && (
                          <span className="text-saie-muted"> · fuera de servicio</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </dd>
              </React.Fragment>
            ))}
          </dl>
        )}
      </SeccionDetalle>

      {/* 3. Si nada falta por este programa, cuántas secciones lo exigen. */}
      {faltan.length === 0 && total > 0 && (
        <p className="m-0 text-saie-muted">
          Lo {total === 1 ? 'exige 1 sección' : `exigen ${total} secciones`}
          {periodo}
          {sinAulaPorOtra.length === 0
            ? `, y ${total === 1 ? 'la tiene' : 'todas lo tienen'}.`
            : `; ${plural(sinAulaPorOtra.length, 'está', 'están')} sin aula por otra causa: ${sinAulaPorOtra
                .map((x) => formatearSeccion(x))
                .join(', ')}.`}
        </p>
      )}
    </div>
  );
};

export default UsoSoftware;
