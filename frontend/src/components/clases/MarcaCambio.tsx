import React from 'react';
import type { CambioEnFechaDTO } from '../../types/clasesEnFecha';
import { textoDeCambio } from '../../utils/clasesEnFecha';

/** DO-12: dice que esa vez la clase es distinta, y cuál es el aula de las demás semanas. */
export const MarcaCambio: React.FC<{ cambio?: CambioEnFechaDTO; className?: string }> = ({
  cambio,
  className = '',
}) =>
  cambio ? (
    <span
      className={`block rounded-lg bg-saie-primary/10 px-2.5 py-1 text-sm font-medium text-saie-primary ${className}`}
    >
      {textoDeCambio(cambio)}
    </span>
  ) : null;

export default MarcaCambio;
