import React, { useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtraparFoco } from '../../hooks/useAtraparFoco';
import { CLASE_BOTON_ICONO_BORDE } from './clasesIcono';
import { DialogoConfirmacion } from './DialogoConfirmacion';

export interface ModalProps {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  /** Segunda línea del encabezado: el dato que da contexto. */
  subtitulo?: string;
  /** Con `true`, cerrar (×, Escape o clic en el fondo) pide confirmar que se descartan cambios. */
  hayCambios?: boolean;
  /**
   * `md` (por defecto), asistentes de alto fijo (no saltan al cambiar de paso); `lg`, asistentes con
   * tablas; `formulario`, un formulario de un solo paso, del alto de su contenido hasta llenar la
   * pantalla (solo se desplaza si no cabe); `corto`, de pocos campos, angosto.
   */
  tamano?: 'md' | 'lg' | 'formulario' | 'corto';
  /** Por encima de la ventana del mapa a pantalla completa (que ya está sobre la página). */
  sobreMapa?: boolean;
  /**
   * El contenido. Un pie con `CLASE_PIE_MODAL` queda fijo abajo mientras el formulario se
   * desplaza.
   */
  children: React.ReactNode;
}

/**
 * Pie fijo de un formulario dentro del modal: como `CLASE_PIE_DRAWER`, pero pegado al borde (el
 * `-bottom-5` compensa el relleno del cuerpo; sin él asoma el contenido por debajo).
 */
export const CLASE_PIE_MODAL =
  'sticky -bottom-5 z-10 -mx-5 -mb-5 mt-6 border-t border-saie-divider bg-white px-5 py-4';

/**
 * Pie fijo de un asistente por pasos: al fondo aunque el paso sea corto. Su contenedor debe ser
 * `flex grow flex-col`.
 */
export const CLASE_PIE_ASISTENTE =
  'sticky -bottom-5 z-10 -mx-5 -mb-5 mt-auto flex flex-wrap items-start justify-between gap-2 border-t border-saie-divider bg-white px-5 py-4';

const TAMANOS = {
  md: 'h-[min(45rem,100%)] max-w-2xl',
  lg: 'h-[min(45rem,100%)] max-w-4xl',
  formulario: 'max-h-full max-w-2xl',
  corto: 'max-h-full max-w-lg',
};

const SELECTOR_CAMPOS =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="combobox"]:not([disabled])';

/**
 * Ventana centrada para crear y editar, con el título arriba y el contenido desplazable. Su tamaño
 * es siempre el mismo (salvo en pantallas más bajas): no salta al mostrar u ocultar campos.
 * Consultar se hace en la fila de la tabla; escribir, aquí.
 */
export const Modal: React.FC<ModalProps> = ({
  abierto,
  onCerrar,
  titulo,
  subtitulo,
  hayCambios = false,
  tamano = 'md',
  sobreMapa = false,
  children,
}) => {
  const idTitulo = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cuerpoRef = useRef<HTMLDivElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  // Si se cierra desde fuera con la confirmación abierta, no debe reaparecer al reabrirlo.
  const [abiertoPrevio, setAbiertoPrevio] = useState(abierto);
  if (abierto !== abiertoPrevio) {
    setAbiertoPrevio(abierto);
    if (!abierto) setConfirmando(false);
  }

  const solicitarCierre = useCallback(() => {
    if (hayCambios) setConfirmando(true);
    else onCerrar();
  }, [hayCambios, onCerrar]);

  useAtraparFoco({
    activo: abierto,
    contenedorRef: panelRef,
    alEscape: solicitarCierre,
    focoInicial: () =>
      cuerpoRef.current?.querySelector<HTMLElement>(SELECTOR_CAMPOS) ?? panelRef.current,
    pausado: confirmando,
  });

  if (!abierto) return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${sobreMapa ? 'z-70' : 'z-40'} flex items-center justify-center p-2 sm:p-6`}
    >
      <div
        className="saie-velo absolute inset-0 bg-saie-text/40"
        onClick={solicitarCierre}
        aria-hidden="true"
      />
      {/* `div` con `role="dialog"` y no `<dialog>`, por lo mismo que en `Drawer`. */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        className={`saie-modal relative flex w-full flex-col overflow-hidden rounded-2xl bg-white shadow-lg focus:outline-none ${TAMANOS[tamano]}`}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-saie-divider px-5 py-4">
          <div className="min-w-0">
            <h2 id={idTitulo} className="m-0 text-lg font-bold text-saie-text">
              {titulo}
            </h2>
            {subtitulo && <p className="m-0 mt-0.5 text-sm text-saie-muted">{subtitulo}</p>}
          </div>
          <button
            type="button"
            onClick={solicitarCierre}
            aria-label="Cerrar"
            className={`${CLASE_BOTON_ICONO_BORDE} text-xl`}
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div
          ref={cuerpoRef}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5 [scrollbar-gutter:stable]"
        >
          {children}
        </div>
      </div>
      <DialogoConfirmacion
        abierto={confirmando}
        titulo="¿Descartar los cambios?"
        descripcion="Si cierras ahora, se perderán los cambios que no guardaste."
        textoConfirmar="Descartar cambios"
        textoCancelar="Seguir editando"
        variante="peligro"
        onConfirmar={() => {
          setConfirmando(false);
          onCerrar();
        }}
        onCancelar={() => setConfirmando(false)}
      />
    </div>,
    document.body,
  );
};

export default Modal;
