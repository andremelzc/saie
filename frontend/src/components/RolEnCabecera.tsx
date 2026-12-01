import React from 'react';
import type { RolCuenta } from '../types/auth';
import { etiquetaRol, etiquetaRolCorta } from '../utils/admin';

/** El rol de la sesión en la cabecera: abreviado en el teléfono y entero desde `sm` (UI-06). */
export const RolEnCabecera: React.FC<{ rol?: RolCuenta }> = ({ rol }) => {
  const largo = etiquetaRol(rol);
  const corto = etiquetaRolCorta(rol);
  return (
    <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-sm font-medium">
      {corto === largo ? (
        largo
      ) : (
        <>
          <span className="sm:hidden">{corto}</span>
          <span className="hidden sm:inline">{largo}</span>
        </>
      )}
    </span>
  );
};

export default RolEnCabecera;
