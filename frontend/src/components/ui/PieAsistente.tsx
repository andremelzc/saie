import React from 'react';
import { Boton } from './Boton';
import { CLASE_PIE_ASISTENTE } from './Modal';

export interface PieAsistenteProps {
  /** “← Atrás”: vuelve al paso anterior sin cerrar la ventana. Sin él, solo va la acción. */
  onVolver?: () => void;
  textoVolver?: string;
  /** La acción del paso, a la derecha (p. ej. “Continuar” o “Enviar solicitud”). */
  children?: React.ReactNode;
}

/**
 * Pie fijo de un asistente por pasos dentro de un `Modal`: “Atrás” a la izquierda y la acción del
 * paso a la derecha, siempre al fondo de la ventana aunque el paso sea corto. Su contenedor debe
 * ser `flex grow flex-col`.
 */
export const PieAsistente: React.FC<PieAsistenteProps> = ({
  onVolver,
  textoVolver = 'Atrás',
  children,
}) => (
  <div className={`${CLASE_PIE_ASISTENTE} items-center!`}>
    {onVolver ? (
      <Boton variante="secundario" onClick={onVolver}>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true">&larr;</span>
          {textoVolver}
        </span>
      </Boton>
    ) : (
      <span />
    )}
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

export default PieAsistente;
