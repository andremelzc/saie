import React from 'react';
import { Link } from 'react-router-dom';
import type { EspacioAsignadoDTO } from '../../types/consulta';
import type { EstadoAsignacionDTO } from '../../types/horario';
import { estadoAMostrar } from '../../utils/horario';
import type { EstadoClase } from '../../utils/horario';
import { EstadoAsignacion } from '../ui/EstadoAsignacion';
import { Icono } from '../ui/Icono';
import { formatearEspacio, fraseBloque, piezasEspacio } from '../../utils/etiquetas';
import MarcaCambio from '../clases/MarcaCambio';
import type { CambioEnFechaDTO } from '../../types/clasesEnFecha';

// Se reexportan para no romper las importaciones del portal del alumno y del docente.
export { Icono } from '../ui/Icono';
export { EsqueletoCarga, EstadoVacio } from '../ui/EstadosCarga';
export type { EstadoVacioProps, FormaEsqueleto } from '../ui/EstadosCarga';

/** Trazos de íconos lineales (24 px, trazo de 2 px) usados en las vistas del alumno. */
const TRAZO_PIN =
  'M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z';

const CLASES_BADGE =
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium tracking-[0.2px]';

const ESTILOS_CLASE: Record<EstadoClase, { etiqueta: string; clases: string }> = {
  EN_CURSO: { etiqueta: 'En curso', clases: 'bg-saie-primary text-white' },
  PROXIMA: { etiqueta: 'Próxima', clases: 'bg-saie-primary/10 text-saie-primary' },
  FINALIZADA: { etiqueta: 'Finalizada', clases: 'bg-saie-canvas-dark text-saie-muted' },
};

/** Estado de una clase del día (en curso, próxima o finalizada). */
export const BadgeEstadoClase: React.FC<{ estado: EstadoClase }> = ({ estado }) => {
  const { etiqueta, clases } = ESTILOS_CLASE[estado];
  return <span className={`${CLASES_BADGE} ${clases}`}>{etiqueta}</span>;
};

export interface UbicacionEspaciosProps {
  espacios: EspacioAsignadoDTO[];
  estado: EstadoAsignacionDTO;
  /** ES-02: en el portal del alumno, un bloque se explica en una frase (“siéntate en cualquiera”). */
  explicarBloque?: boolean;
  /** DO-12: esa vez la clase es distinta. */
  cambio?: CambioEnFechaDTO;
  className?: string;
}

/** Lista de espacios asignados, o el badge de “Sin aula asignada”. */
export const UbicacionEspacios: React.FC<UbicacionEspaciosProps> = ({
  espacios,
  estado,
  explicarBloque = false,
  cambio,
  className = '',
}) => {
  const estadoBadge = estadoAMostrar(estado, espacios.length);

  return (
    <div className={`flex flex-col items-start gap-1.5 ${className}`}>
      {explicarBloque && espacios.length > 1 ? (
        <p className="m-0 flex items-start gap-1.5 text-sm text-saie-text">
          <Icono trazo={TRAZO_PIN} className="mt-0.5 h-4 w-4 shrink-0 text-saie-primary" />
          <span>{fraseBloque(espacios)}</span>
        </p>
      ) : (
        espacios.map((espacio) => (
          <p key={espacio.id} className="m-0 flex items-start gap-1.5 text-sm text-saie-text">
            <Icono trazo={TRAZO_PIN} className="mt-0.5 h-4 w-4 shrink-0 text-saie-primary" />
            <span>
              <strong className="font-semibold">{formatearEspacio(espacio, 'largo')}</strong>
            </span>
          </p>
        ))
      )}
      <MarcaCambio cambio={cambio} />
      {estadoBadge && <EstadoAsignacion estado={estadoBadge} audiencia="portal" />}
    </div>
  );
};

export interface UbicacionClaseProps {
  espacios: EspacioAsignadoDTO[];
  /** `guinda`: sobre la tarjeta guinda del Inicio (texto blanco). */
  tono?: 'claro' | 'guinda';
  /** ES-02: en el portal del alumno, un bloque dice “siéntate en cualquiera”. */
  notaBloque?: boolean;
  /** Cada espacio es un enlace (p. ej. a la ruta hasta él). */
  enlace?: (espacio: EspacioAsignadoDTO) => string;
  /** Cada espacio es un botón (p. ej. abre el mapa hasta él sin salir de la página). */
  alElegir?: (espacio: EspacioAsignadoDTO) => void;
  className?: string;
}

/**
 * Dónde es una clase, jerarquizado: cada espacio en una ficha (nombre grande, aula debajo) y, una
 * sola vez, el pabellón y el piso. Si es un bloque, una nota corta: “Siéntate en cualquiera”.
 */
export const UbicacionClase: React.FC<UbicacionClaseProps> = ({
  espacios,
  tono = 'claro',
  notaBloque = true,
  enlace,
  alElegir,
  className = '',
}) => {
  const guinda = tono === 'guinda';
  if (espacios.length === 0) {
    return (
      <p className={`m-0 text-sm ${guinda ? 'text-white/85' : 'text-saie-muted'} ${className}`}>
        Aula por asignar
      </p>
    );
  }
  const piezas = espacios.map((e) => ({ id: e.id, ...piezasEspacio(e) }));
  const lugares = new Set(piezas.map((p) => p.lugar));
  const mismoLugar = lugares.size === 1;
  const sonLabs = espacios.every((e) => e.tipo === 'LABORATORIO');
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {piezas.map((p, i) => {
          const contenido = (
            <>
              <span className="text-base font-bold leading-6">{p.nombre}</span>
              {(p.aula || !mismoLugar) && (
                <span className={`text-xs ${guinda ? 'text-white/80' : 'text-saie-muted'}`}>
                  {[p.aula, mismoLugar ? '' : p.lugar].filter(Boolean).join(' · ')}
                </span>
              )}
            </>
          );
          const caja = `flex min-w-0 flex-col rounded-lg px-3 py-1.5 ${
            guinda ? 'bg-white/15' : 'border border-saie-divider bg-white'
          }`;
          return (
            <li key={p.id} className="flex">
              {enlace ? (
                <Link
                  to={enlace(espacios[i])}
                  aria-label={`Cómo llegar a ${p.nombre}${p.aula ? ` (${p.aula})` : ''}`}
                  className={`${caja} no-underline transition-colors ${
                    guinda
                      ? 'text-white hover:bg-white/25 focus-visible:outline-white'
                      : 'text-saie-text hover:border-saie-primary'
                  }`}
                >
                  {contenido}
                </Link>
              ) : alElegir ? (
                <button
                  type="button"
                  onClick={() => alElegir(espacios[i])}
                  aria-label={`Cómo llegar a ${p.nombre}${p.aula ? ` (${p.aula})` : ''}`}
                  className={`${caja} cursor-pointer text-left text-saie-text transition-colors hover:border-saie-primary`}
                >
                  {contenido}
                </button>
              ) : (
                <span className={caja}>{contenido}</span>
              )}
            </li>
          );
        })}
      </ul>
      {((mismoLugar && piezas[0].lugar) || (notaBloque && espacios.length > 1)) && (
        <p
          className={`m-0 flex items-start gap-1.5 text-sm ${guinda ? 'text-white/90' : 'text-saie-text'}`}
        >
          <Icono
            trazo={TRAZO_PIN}
            className={`mt-0.5 h-4 w-4 shrink-0 ${guinda ? 'text-white/80' : 'text-saie-primary'}`}
          />
          <span>
            {mismoLugar && piezas[0].lugar}
            {notaBloque && espacios.length > 1 && (
              <span className={guinda ? 'text-white/80' : 'text-saie-muted'}>
                {`${mismoLugar && piezas[0].lugar ? ' · ' : ''}Siéntate en cualquiera de ${
                  sonLabs ? 'los' : 'las'
                } ${espacios.length}`}
              </span>
            )}
          </span>
        </p>
      )}
    </div>
  );
};

/** Barra con el avance de la clase en curso (0 a 1). */
export const BarraProgresoClase: React.FC<{ valor: number; className?: string }> = ({
  valor,
  className = '',
}) => {
  const porcentaje = Math.round(Math.min(1, Math.max(0, valor)) * 100);
  return (
    <span
      role="progressbar"
      aria-label="Avance de la clase"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={porcentaje}
      className={`block h-1.5 w-full overflow-hidden rounded-full bg-saie-primary/10 ${className}`}
    >
      <span
        className="saie-barra block h-full rounded-full bg-saie-primary"
        style={{ width: `${porcentaje}%` }}
      />
    </span>
  );
};

/** Punto guinda con un anillo que se expande: la clase está en curso ahora mismo. */
export const PuntoEnVivo: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-hidden="true"
    className={`saie-vivo inline-block h-2.5 w-2.5 rounded-full bg-saie-primary text-saie-primary ${className}`}
  />
);
