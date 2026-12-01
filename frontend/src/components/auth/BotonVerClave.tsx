import React from 'react';

/**
 * El ojo que muestra u oculta lo escrito en un campo de clave. Va dentro del campo, a la derecha;
 * lo usan el login y el cambio de clave.
 */
export const BotonVerClave: React.FC<{
  visible: boolean;
  onAlternar: () => void;
  deshabilitado?: boolean;
}> = ({ visible, onAlternar, deshabilitado = false }) => (
  <button
    type="button"
    onClick={onAlternar}
    disabled={deshabilitado}
    aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
    className="absolute right-1 top-1 bottom-1 w-11 h-10 flex items-center justify-center text-saie-muted hover:text-saie-primary hover:bg-saie-primary/5 rounded-md transition-colors cursor-pointer"
  >
    {visible ? (
      /* Ícono ojo tachado */
      <svg
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
        />
      </svg>
    ) : (
      /* Ícono ojo */
      <svg
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
        />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
        />
      </svg>
    )}
  </button>
);

export default BotonVerClave;
