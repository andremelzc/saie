import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useAtraparFoco } from '../../hooks/useAtraparFoco';
import { CONSULTA_MAESTRO_DETALLE, useMediaQuery } from '../../hooks/useMediaQuery';
import { DialogoConfirmacion } from './DialogoConfirmacion';

export type TamanoDrawer = 'sm' | 'md' | 'lg';

/** Ancho según el contenido: detalle corto, formulario, o lectura larga con tablas. */
const ANCHOS: Record<TamanoDrawer, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
};

/**
 * Pie fijo para las acciones de un formulario dentro del drawer: se queda pegado al borde
 * inferior mientras el contenido se desplaza, así «Guardar» y el estado de los cambios no
 * quedan escondidos al final de un formulario largo.
 */
export const CLASE_PIE_DRAWER =
  'sticky bottom-0 z-10 -mx-5 -mb-5 mt-6 border-t border-saie-divider bg-white px-5 py-4';

/** Clase que lleva `body` mientras el detalle ocupa la franja derecha (ver `index.css`). */
const CLASE_BODY_CON_DETALLE = 'saie-con-detalle';

/** L-04: pasar a la fila anterior o siguiente sin cerrar el detalle. */
export interface NavegacionDetalle {
  /** Sin función, el botón queda deshabilitado (primera fila). */
  onAnterior?: () => void;
  /** Sin función, el botón queda deshabilitado (última fila). */
  onSiguiente?: () => void;
  /** «3 de 25». */
  posicion?: string;
}

export interface DrawerProps {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  /** Segunda línea del encabezado: tipo, ubicación u otro dato que da contexto. */
  subtitulo?: string;
  /** Insignia de estado bajo el título (p. ej. «En servicio»). */
  insignia?: React.ReactNode;
  tamano?: TamanoDrawer;
  /** Con `true`, cerrar (×, Escape o clic en el fondo) pide confirmar que se descartan cambios. */
  hayCambios?: boolean;
  /**
   * Identifica la vista actual (detalle, edición…). Cuando cambia, el foco vuelve al primer
   * campo del formulario o, si no hay, al título; así no se pierde al cambiar el contenido.
   */
  vista?: string;
  /**
   * L-04: en pantallas de 1440 px o más, el detalle no es un diálogo que tapa la lista sino un
   * panel fijo a la derecha (maestro y detalle): la lista se estrecha y sigue a la vista, y con
   * ↑ / ↓ se pasa de una fila a otra. En pantallas angostas sigue siendo el cajón modal.
   */
  fijoEnPantallaAncha?: boolean;
  /** L-04: botones ↑ / ↓ del encabezado (y las flechas del teclado en el modo fijo). */
  navegacion?: NavegacionDetalle;
  children: React.ReactNode;
}

const SELECTOR_CAMPOS =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

/** Donde las flechas o Escape ya significan algo (escribir, elegir una opción, un menú abierto). */
const SELECTOR_EDITABLES =
  'input, textarea, select, [contenteditable="true"], [role="listbox"], [role="menu"], [role="tablist"], [role="dialog"], [role="alertdialog"]';

const TRAZO_ARRIBA = 'M5 15l7-7 7 7';
const TRAZO_ABAJO = 'M19 9l-7 7-7-7';

const BotonFlecha: React.FC<{ trazo: string; etiqueta: string; onClick?: () => void }> = ({
  trazo,
  etiqueta,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    aria-label={etiqueta}
    title={etiqueta}
    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-saie-border bg-white text-saie-text hover:bg-saie-canvas disabled:cursor-not-allowed disabled:opacity-40"
  >
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={trazo} />
    </svg>
  </button>
);

/**
 * Panel lateral accesible: diálogo modal que entra desde la derecha, con encabezado de contexto,
 * cierre con Escape, con el fondo o con «×» (pidiendo confirmación si hay cambios sin guardar),
 * foco atrapado y devuelto a quien lo abrió. Con `fijoEnPantallaAncha`, en pantallas anchas es un
 * panel no modal junto a la lista (L-04).
 */
export const Drawer: React.FC<DrawerProps> = ({
  abierto,
  onCerrar,
  titulo,
  subtitulo,
  insignia,
  tamano = 'md',
  hayCambios = false,
  vista,
  fijoEnPantallaAncha = false,
  navegacion,
  children,
}) => {
  const idTitulo = useId();
  const idSubtitulo = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const cuerpoRef = useRef<HTMLDivElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  const ancha = useMediaQuery(CONSULTA_MAESTRO_DETALLE);
  const fijo = fijoEnPantallaAncha && ancha;
  // Si el drawer se cierra desde fuera con la confirmación abierta, no debe reaparecer al reabrirlo.
  const [abiertoPrevio, setAbiertoPrevio] = useState(abierto);
  if (abierto !== abiertoPrevio) {
    setAbiertoPrevio(abierto);
    if (!abierto) setConfirmando(false);
  }

  const solicitarCierre = useCallback(() => {
    if (hayCambios) setConfirmando(true);
    else onCerrar();
  }, [hayCambios, onCerrar]);

  /** Primer campo del contenido (formulario) o, si no hay, el título del drawer. */
  const focoUtil = useCallback(
    () => cuerpoRef.current?.querySelector<HTMLElement>(SELECTOR_CAMPOS) ?? tituloRef.current,
    [],
  );

  // En el modo fijo el panel no es modal: no atrapa el foco ni bloquea el scroll de la lista.
  useAtraparFoco({
    activo: abierto && !fijo,
    contenedorRef: panelRef,
    alEscape: solicitarCierre,
    focoInicial: focoUtil,
    pausado: confirmando,
  });

  // Al cambiar de vista (de detalle a edición y al revés) el foco no se queda en un botón que
  // desaparece: pasa al primer campo o al título.
  const vistaAnterior = useRef(vista);
  useEffect(() => {
    if (!abierto || vistaAnterior.current === vista) return;
    vistaAnterior.current = vista;
    focoUtil()?.focus();
  }, [abierto, vista, focoUtil]);

  // Modo fijo: la página deja libre la franja del panel para que la tabla no quede tapada.
  useEffect(() => {
    if (!abierto || !fijo) return;
    document.body.classList.add(CLASE_BODY_CON_DETALLE);
    return () => document.body.classList.remove(CLASE_BODY_CON_DETALLE);
  }, [abierto, fijo]);

  // Modo fijo: ↑ / ↓ recorren las filas y Escape cierra, salvo mientras se escribe o dentro del
  // panel (ahí las flechas desplazan el detalle). Con cambios sin guardar no se cambia de fila.
  const navegacionRef = useRef(navegacion);
  const cierreRef = useRef(solicitarCierre);
  useEffect(() => {
    navegacionRef.current = navegacion;
    cierreRef.current = solicitarCierre;
  });
  useEffect(() => {
    if (!abierto || !fijo || confirmando) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const objetivo = e.target instanceof Element ? e.target : null;
      if (objetivo?.closest(SELECTOR_EDITABLES)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        cierreRef.current();
        return;
      }
      if (objetivo && panelRef.current?.contains(objetivo)) return;
      if (hayCambios) return;
      const ir =
        e.key === 'ArrowDown'
          ? navegacionRef.current?.onSiguiente
          : e.key === 'ArrowUp'
            ? navegacionRef.current?.onAnterior
            : undefined;
      if (!ir) return;
      e.preventDefault();
      ir();
    };
    document.addEventListener('keydown', alPulsar);
    return () => document.removeEventListener('keydown', alPulsar);
  }, [abierto, fijo, confirmando, hayCambios]);

  if (!abierto) return null;

  const encabezado = (
    <header className="flex shrink-0 items-start justify-between gap-3 border-b border-saie-divider bg-white px-5 py-4">
      <div className="min-w-0">
        <h2
          id={idTitulo}
          ref={tituloRef}
          tabIndex={-1}
          className="m-0 text-lg font-bold text-saie-text focus:outline-none"
        >
          {titulo}
        </h2>
        {subtitulo && (
          <p id={idSubtitulo} className="m-0 mt-0.5 text-sm text-saie-muted">
            {subtitulo}
          </p>
        )}
        {insignia && <div className="mt-2">{insignia}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {navegacion && (
          <>
            {navegacion.posicion && (
              <span className="hidden text-sm text-saie-muted tabular-nums sm:inline">
                {navegacion.posicion}
              </span>
            )}
            <BotonFlecha
              trazo={TRAZO_ARRIBA}
              etiqueta="Anterior"
              onClick={hayCambios ? undefined : navegacion.onAnterior}
            />
            <BotonFlecha
              trazo={TRAZO_ABAJO}
              etiqueta="Siguiente"
              onClick={hayCambios ? undefined : navegacion.onSiguiente}
            />
          </>
        )}
        <button
          type="button"
          onClick={solicitarCierre}
          aria-label="Cerrar"
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-saie-border bg-white text-xl text-saie-text hover:bg-saie-canvas"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </header>
  );

  const confirmacion = (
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
  );

  if (fijo) {
    return (
      <>
        <aside
          ref={panelRef}
          aria-labelledby={subtitulo ? `${idTitulo} ${idSubtitulo}` : idTitulo}
          className="saie-no-imprimir fixed inset-y-0 right-0 z-30 flex w-[30rem] flex-col border-l border-saie-divider bg-saie-canvas shadow-lg"
        >
          {/* Al pasar de una fila a otra con ↑ / ↓ el foco sigue en la lista: se anuncia el cambio. */}
          <p className="sr-only" aria-live="polite">
            {titulo}
          </p>
          {encabezado}
          <div ref={cuerpoRef} className="min-h-0 flex-1 overflow-y-auto p-5">
            {children}
          </div>
        </aside>
        {confirmacion}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="saie-velo absolute inset-0 bg-saie-text/40"
        onClick={solicitarCierre}
        aria-hidden="true"
      />
      {/*
        Se usa `role="dialog"` en un div y no el elemento `<dialog>`: el nativo exige
        `showModal()` (que jsdom no implementa) y reimplementa el foco, lo que rompería el
        cierre con Escape y la devolución del foco al elemento que lo abrió. La excepción
        está documentada en `sonar-project.properties` (regla typescript:S6819).
      */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={subtitulo ? `${idTitulo} ${idSubtitulo}` : idTitulo}
        className={`saie-deslizar relative flex h-full w-full ${ANCHOS[tamano]} flex-col bg-saie-canvas shadow-lg`}
      >
        {encabezado}
        <div ref={cuerpoRef} className="min-h-0 flex-1 overflow-y-auto p-5">
          {children}
        </div>
      </div>
      {confirmacion}
    </div>
  );
};

export default Drawer;
