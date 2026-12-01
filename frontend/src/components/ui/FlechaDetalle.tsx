import React from 'react';

/** La flecha de una fila desplegable: hacia abajo si está cerrada, hacia arriba si está abierta. */
export const FlechaDetalle: React.FC<{ abierta: boolean }> = ({ abierta }) => (
  <svg
    aria-hidden="true"
    className={`h-5 w-5 transition-transform ${abierta ? 'rotate-180' : ''}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    viewBox="0 0 24 24"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export default FlechaDetalle;
