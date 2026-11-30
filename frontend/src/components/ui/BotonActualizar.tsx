import React, { useEffect, useRef, useState } from 'react';
import { ICONOS } from './iconos';
import { clasesBoton } from './clasesBoton';
import { textoActualizado } from '../../utils/texto';

export interface BotonActualizarProps {
  /** Vuelve a pedir los datos de la pantalla. */
  onActualizar: () => void;
  /** Mientras se piden los datos: el ícono gira y el botón no se puede volver a pulsar. */
  cargando?: boolean;
  /**
   * Momento de los datos a la vista. Si no se pasa, el botón lo anota solo: al montarse y cada vez
   * que `cargando` pasa de verdadero a falso.
   */
  actualizadoEn?: Date | number | null;
  /** Nombre accesible del botón (por defecto «Actualizar datos»). */
  etiqueta?: string;
  className?: string;
}

const UN_MINUTO = 60_000;

/**
 * T-07 / J-31: recargar no es la acción principal de ninguna pantalla, pero tiene que verse como
 * botón: borde neutro, ícono ⟳ y «Actualizar», a la derecha del título, con «Actualizado hace N
 * min» delante (su nombre accesible sigue siendo «Actualizar datos»). En `LayoutAdmin` se pasa con la prop
 * `actualizar`.
 */
export const BotonActualizar: React.FC<BotonActualizarProps> = ({
  onActualizar,
  cargando = false,
  actualizadoEn,
  etiqueta = 'Actualizar datos',
  className = '',
}) => {
  const [propio, setPropio] = useState(() => Date.now());
  const [ahora, setAhora] = useState(() => Date.now());
  const antes = useRef(cargando);

  // Sin `actualizadoEn`, el momento es el del último fin de carga.
  useEffect(() => {
    if (antes.current && !cargando) {
      const momento = Date.now();
      setPropio(momento);
      setAhora(momento);
    }
    antes.current = cargando;
  }, [cargando]);

  // El texto relativo se refresca cada 30 s.
  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(Date.now()), UN_MINUTO / 2);
    return () => window.clearInterval(reloj);
  }, []);

  const desde =
    actualizadoEn == null
      ? propio
      : typeof actualizadoEn === 'number'
        ? actualizadoEn
        : actualizadoEn.getTime();

  return (
    <span className={`saie-no-imprimir inline-flex items-center gap-3 ${className}`}>
      <span className="text-pequeno text-saie-muted">
        {cargando ? 'Actualizando…' : textoActualizado(desde, ahora)}
      </span>
      <button
        type="button"
        onClick={onActualizar}
        disabled={cargando}
        aria-label={etiqueta}
        title={etiqueta}
        aria-busy={cargando || undefined}
        className={`${clasesBoton('cancelar')} shrink-0 px-3! disabled:cursor-wait! disabled:opacity-100!`}
      >
        <svg
          className={`h-4 w-4 ${cargando ? 'animate-spin motion-reduce:animate-none' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d={ICONOS.actualizar} />
        </svg>
        Actualizar
      </button>
    </span>
  );
};

export default BotonActualizar;
