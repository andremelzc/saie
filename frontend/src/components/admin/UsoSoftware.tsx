import React, { useCallback, useState } from 'react';
import { useCarga } from '../../hooks/useCarga';
import { obtenerUsoSoftware } from '../../services/catalogoSoftware';
import { BadgeEstado } from '../ui/BadgeEstado';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { EstadoError } from '../ui/EstadoError';
import { SelectorSegmentado } from '../ui/SelectorSegmentado';
import type { UsoSoftwareDTO } from '../../types/catalogoSoftware';
import { compararEspacios, formatearEspacio, formatearNombre, formatearSeccion } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';

type Seccion = UsoSoftwareDTO['secciones'][number];
type Filtro = 'TODAS' | 'LE_FALTA';

const ESTADO: Record<Seccion['estado'], { texto: string; tono: 'exito' | 'peligro' | 'advertencia' }> = {
  CUBIERTA: { texto: 'Lo tiene', tono: 'exito' },
  LE_FALTA: { texto: 'Le falta', tono: 'peligro' },
  SIN_AULA: { texto: 'Sin aula', tono: 'advertencia' },
};

const VERSION: Record<Seccion['comparacionVersion'], string> = {
  CUALQUIERA: '',
  EXACTA: ' (esa versión exacta)',
  MINIMA: ' (esa versión o superior)',
};

/** Dónde está la sección y, si le falta, en cuál de sus espacios. */
function dondeEsta(s: Seccion): string {
  if (s.espacios.length === 0) return 'Sin aula asignada';
  return s.espacios
    .map((e) => `${formatearEspacio(e)}${e.tieneElPrograma ? '' : ' (no lo tiene)'}`)
    .join(', ');
}

/**
 * C-03: los laboratorios que tienen un programa y las secciones del periodo que lo exigen, con un
 * filtro «Le falta a…» para ver las que están en un laboratorio sin él (o sin aula).
 */
export const UsoSoftware: React.FC<{ softwareId: string }> = ({ softwareId }) => {
  const cargar = useCallback(() => obtenerUsoSoftware(softwareId), [softwareId]);
  const { datos, error, recargar } = useCarga(cargar, { clave: `uso-software:${softwareId}` });
  const [filtro, setFiltro] = useState<Filtro>('TODAS');

  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />;
  if (!datos) return <EsqueletoCarga texto="Buscando dónde se usa…" />;

  const labs = [...datos.laboratorios].sort(compararEspacios);
  const pendientes = datos.secciones.filter((s) => s.estado !== 'CUBIERTA');
  const secciones = filtro === 'TODAS' ? datos.secciones : pendientes;

  return (
    <div className="flex flex-col gap-6 text-sm">
      <section aria-labelledby="titulo-uso-labs" className="flex flex-col gap-2">
        <h3 id="titulo-uso-labs" className="m-0 text-base font-bold text-saie-text">
          Instalado en {plural(labs.length, 'laboratorio', 'laboratorios')}
        </h3>
        {labs.length === 0 ? (
          <p className="m-0 text-saie-muted">Ningún laboratorio lo tiene instalado.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {labs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{formatearEspacio(l)}</span>
                <span className="text-saie-muted">piso {l.piso}</span>
                {!l.habilitado && <BadgeEstado tono="neutro">Deshabilitado</BadgeEstado>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titulo-uso-secciones" className="flex flex-col gap-3">
        <h3 id="titulo-uso-secciones" className="m-0 text-base font-bold text-saie-text">
          Lo exigen {plural(datos.secciones.length, 'sección', 'secciones')}
          {datos.periodo && <span className="font-normal text-saie-muted"> · {datos.periodo}</span>}
        </h3>
        {datos.secciones.length > 0 && (
          <SelectorSegmentado
            etiquetaGrupo="Qué secciones mostrar"
            valor={filtro}
            onCambiar={setFiltro}
            opciones={[
              { valor: 'TODAS', etiqueta: `Todas (${datos.secciones.length})` },
              { valor: 'LE_FALTA', etiqueta: `Le falta a… (${pendientes.length})` },
            ]}
          />
        )}
        {secciones.length === 0 ? (
          <p className="m-0 text-saie-muted">
            {datos.secciones.length === 0
              ? 'Ninguna sección del periodo lo exige.'
              : 'Todas las secciones que lo exigen están en un laboratorio que lo tiene.'}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {secciones.map((s) => (
              <li key={s.id} className="flex flex-col gap-1 rounded-lg bg-saie-canvas px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-saie-text">{formatearSeccion(s)}</span>
                  <BadgeEstado tono={ESTADO[s.estado].tono}>{ESTADO[s.estado].texto}</BadgeEstado>
                </div>
                <span className="text-saie-muted">
                  {s.codigoCurso}
                  {s.docenteNombre && ` · ${formatearNombre(s.docenteNombre)}`}
                  {VERSION[s.comparacionVersion]}
                </span>
                <span>{dondeEsta(s)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default UsoSoftware;
