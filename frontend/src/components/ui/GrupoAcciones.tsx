import React from 'react';

/**
 * Acciones de una tarjeta (T-09): misma altura, ancho según el contenido (también en móvil) y
 * alineadas a la derecha. Solo la principal va en variante primaria, y se pone al final.
 */
export const GrupoAcciones: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`flex flex-wrap items-center justify-end gap-2 ${className}`}>{children}</div>
);

export default GrupoAcciones;
