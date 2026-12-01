import React, { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtraparFoco } from '../../hooks/useAtraparFoco';
import { Boton } from './Boton';
import { CLASE_CAMPO, CLASE_ETIQUETA } from './campos';

export interface DialogoConfirmacionProps {
  abierto: boolean;
  titulo: string;
  /** Qué va a pasar al confirmar, en una o dos frases. */
  descripcion: React.ReactNode;
  textoConfirmar: string;
  textoCancelar?: string;
  /** `peligro` para acciones destructivas o difíciles de revertir. */
  variante?: 'primario' | 'peligro';
  cargando?: boolean;
  textoCargando?: string;
  /** Deshabilita “Confirmar” (por ejemplo, hasta escribir el código pedido). La descripción dice por qué. */
  confirmarDeshabilitado?: boolean;
  /**
   * T-14: para lo que no se puede deshacer, “Confirmar” se habilita solo al escribir este nombre
   * (el de lo que se borra o anula). Sin mayúsculas ni espacios de más.
   */
  nombreAEscribir?: string;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/**
 * Confirmación modal única del sistema (acciones destructivas o que cambian muchos datos).
 * Sustituye a las confirmaciones en línea que cada pantalla armaba a su manera. El foco entra en
 * “Cancelar” cuando la acción es peligrosa, Escape cancela y el foco vuelve a quien la abrió.
 */
export const DialogoConfirmacion: React.FC<DialogoConfirmacionProps> = ({
  abierto,
  titulo,
  descripcion,
  textoConfirmar,
  textoCancelar = 'Cancelar',
  variante = 'primario',
  cargando = false,
  textoCargando,
  confirmarDeshabilitado = false,
  nombreAEscribir,
  onConfirmar,
  onCancelar,
}) => {
  const idTitulo = useId();
  const idEscrito = useId();
  const [escrito, setEscrito] = useState('');
  // Cada vez que se abre, el nombre se escribe de nuevo.
  const [abiertoPrevio, setAbiertoPrevio] = useState(abierto);
  if (abierto !== abiertoPrevio) {
    setAbiertoPrevio(abierto);
    if (abierto) setEscrito('');
  }
  const normalizar = (t: string) => t.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
  const nombreEscrito = !nombreAEscribir || normalizar(escrito) === normalizar(nombreAEscribir);
  const idDescripcion = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const confirmarRef = useRef<HTMLButtonElement>(null);

  useAtraparFoco({
    activo: abierto,
    contenedorRef: panelRef,
    alEscape: () => {
      if (!cargando) onCancelar();
    },
    focoInicial: () => (variante === 'peligro' ? cancelarRef.current : confirmarRef.current),
  });

  if (!abierto) return null;

  return createPortal(
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
      <div className="saie-velo absolute inset-0 bg-saie-text/50" aria-hidden="true" />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={idDescripcion}
        className="saie-deslizar relative flex w-full max-w-md flex-col gap-4 rounded-2xl bg-white p-6 shadow-lg"
      >
        <h2 id={idTitulo} className="m-0 text-lg font-bold text-saie-text">
          {titulo}
        </h2>
        <div id={idDescripcion} className="text-sm text-saie-text">
          {descripcion}
        </div>
        {nombreAEscribir && (
          <label htmlFor={idEscrito} className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>
              Escribe “{nombreAEscribir}” para confirmar. No se puede deshacer.
            </span>
            <input
              id={idEscrito}
              type="text"
              autoComplete="off"
              value={escrito}
              onChange={(e) => setEscrito(e.target.value)}
              className={CLASE_CAMPO}
            />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Boton
            ref={cancelarRef}
            variante="cancelar"
            tamano="sm"
            onClick={onCancelar}
            disabled={cargando}
          >
            {textoCancelar}
          </Boton>
          <Boton
            ref={confirmarRef}
            variante={variante}
            tamano="sm"
            onClick={onConfirmar}
            disabled={confirmarDeshabilitado || !nombreEscrito}
            cargando={cargando}
            textoCargando={textoCargando}
          >
            {textoConfirmar}
          </Boton>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default DialogoConfirmacion;
