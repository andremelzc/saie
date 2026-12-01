import React, { useContext } from 'react';
import { Link } from 'react-router-dom';
import { ContextoIncrustado } from './contextoIncrustado';
import logoBlanco from '../../assets/logo-blanco.svg';
import { useAuth } from '../../context/useAuth';
import { useTituloPagina } from '../../hooks/useTituloPagina';
import { etiquetaRol, etiquetaRolCorta, pestanasDeRol } from '../../utils/admin';
import { RUTAS } from '../../config/rutas';

import { Contenedor } from '../ui/Contenedor';
import { BotonEnlace } from '../ui/BotonEnlace';
import { BotonActualizar, type BotonActualizarProps } from '../ui/BotonActualizar';
import { MenuCuenta } from '../ui/MenuCuenta';
import BarraPestanas from './BarraPestanas';
import { EnlaceSaltar, ID_CONTENIDO } from '../ui/EnlaceSaltar';
import { EstadoError } from '../ui/EstadoError';
import { AvisoSinPeriodo } from './AvisoSinPeriodo';

/**
 * Ancho del contenido (L-02): `fluido` ocupa el ancho común del panel, el mismo de la cabecera y
 * la barra de pestañas; `formulario` se limita a `max-w-4xl`, centrado (altas, claves y
 * formularios).
 */
export type AnchoPagina = 'fluido' | 'formulario';

const CLASE_ANCHO: Record<AnchoPagina, string> = {
  fluido: 'max-w-7xl',
  formulario: 'max-w-4xl',
};

/**
 * Marco común del panel administrativo.
 *
 * Navegación: cabecera guinda con el rol y el menú de la cuenta (“Cambiar mi clave” y “Cerrar
 * sesión”), y barra de pestañas abajo por debajo de `lg` y arriba desde `lg`. La barra mide el
 * ancho disponible y manda a “Más” solo lo que no cabe (ver `BarraPestanas`). Los destinos de
 * cada rol salen de `pestanasDeRol` (`utils/admin.ts`).
 *
 * L-03: la cabecera de la página (título, actualizar, acciones y `filtros`) queda fija arriba al
 * desplazarse, y `TablaDatos` fija su `thead`.
 */
export interface LayoutAdminProps {
  titulo: string;
  /** Qué se hace en la pantalla. No el rol: el rol ya está en la cabecera (J-29). */
  subtitulo?: string;
  /** Acciones de la pantalla (p. ej. “Nuevo espacio” o “Guía y plantillas”). */
  acciones?: React.ReactNode;
  /**
   * T-07: botón ⟳ junto al título con “Actualizado hace N min”. Reemplaza al botón de texto
   * “Actualizar datos”.
   */
  actualizar?: BotonActualizarProps;
  /** L-03: filtros de la pantalla; van dentro de la cabecera fija, bajo el título. */
  filtros?: React.ReactNode;
  /** L-02: `fluido` (por defecto) para tablas y tableros; `formulario` para formularios. */
  ancho?: AnchoPagina;
  /** Pantalla que no es pestaña: enlace para regresar a la que la abrió. */
  volverA?: { to: string; etiqueta: string };
  /**
   * Modo tablero: la pantalla ocupa exactamente el alto de la ventana y no hace scroll;
   * los paneles largos llevan su propio scroll interno. Es el modo de las pantallas que
   * muestran todo de una vez (Issue 4.20). Solo se activa en escritorio y con una ventana de
   * al menos 800 px de alto; por debajo, la página se desplaza con normalidad (Issue 4.36).
   */
  dashboard?: boolean;
  /** F-17: solo la pantalla de Periodos lo fija; las demás dejan que el aviso lo consulte. */
  sinPeriodoVigente?: boolean;
  children: React.ReactNode;
}

export const LayoutAdmin: React.FC<LayoutAdminProps> = ({
  titulo,
  subtitulo,
  acciones,
  actualizar,
  filtros,
  ancho = 'fluido',
  volverA,
  dashboard = false,
  sinPeriodoVigente,
  children,
}) => {
  const { sesion } = useAuth();
  const incrustado = useContext(ContextoIncrustado);
  const pestanas = pestanasDeRol(sesion?.rol);
  // Incrustada, el título y el foco son de la pantalla que la contiene.
  useTituloPagina(titulo, !incrustado);

  if (incrustado) {
    return (
      <div className="flex flex-col gap-4">
        {(acciones || actualizar) && (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {actualizar && <BotonActualizar {...actualizar} />}
            {acciones}
          </div>
        )}
        {filtros}
        {children}
      </div>
    );
  }

  return (
    <div
      className={`saie-panel flex min-h-screen flex-col bg-saie-canvas pb-[var(--saie-barra-inferior)] ${
        dashboard ? 'saie-tablero' : ''
      }`}
    >
      <EnlaceSaltar />
      <header className="saie-no-imprimir bg-saie-primary text-white">
        <Contenedor className="flex min-h-18 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Link
              to={RUTAS.inicioAdmin}
              aria-label="SAIE, ir al inicio"
              className="flex min-h-11 shrink-0 items-center focus-visible:outline-white"
            >
              <img src={logoBlanco} alt="SAIE" className="h-9 w-auto" />
            </Link>
            <span className="inline-flex min-w-0 items-center truncate rounded-full bg-white/15 px-2 py-1 text-xs font-medium sm:px-3 sm:text-sm">
              {/* En el teléfono el nombre completo del rol se cortaba (UI-06). */}
              <span className="sm:hidden">{etiquetaRolCorta(sesion?.rol)}</span>
              <span className="hidden sm:inline">{etiquetaRol(sesion?.rol)}</span>
            </span>
          </div>
          <MenuCuenta className="shrink-0" />
        </Contenedor>
      </header>

      <nav
        aria-label="Navegación del panel"
        data-barra-inferior
        className="saie-no-imprimir fixed inset-x-0 bottom-0 z-30 border-t border-saie-divider bg-white lg:static lg:border-b lg:border-t-0"
      >
        <BarraPestanas pestanas={pestanas} />
      </nav>

      <main
        id={ID_CONTENIDO}
        tabIndex={-1}
        className={`mx-auto flex w-full flex-1 flex-col gap-4 px-4 pb-4 focus:outline-none sm:px-6 lg:px-8 ${
          CLASE_ANCHO[ancho]
        } ${dashboard ? 'saie-tablero-main' : ''}`}
      >
        {/* L-03: desde `lg`, la cabecera de la página queda a la vista al desplazarse. */}
        <div className="saie-no-imprimir z-20 -mx-4 lg:sticky lg:top-0 flex flex-col gap-3 bg-saie-canvas px-4 pb-3 pt-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          {volverA && (
            <div className="-mb-1">
              <BotonEnlace to={volverA.to} variante="fantasma" tamano="sm">
                <span aria-hidden="true">←</span> {volverA.etiqueta}
              </BotonEnlace>
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* El título cede ancho (basis y flex-1) para que las acciones queden en su misma fila. */}
            <div className="min-w-0 flex-1 basis-48">
              <h1 className="m-0 text-2xl font-bold tracking-tight text-saie-text sm:text-3xl">
                {titulo}
              </h1>
              {subtitulo && <p className="m-0 mt-1 text-sm text-saie-muted">{subtitulo}</p>}
            </div>
            {/* “Actualizar” va a la derecha, con las acciones: junto al título competía con él. */}
            {(actualizar || acciones) && (
              <div className="flex flex-wrap items-center gap-3">
                {actualizar && <BotonActualizar {...actualizar} />}
                {acciones}
              </div>
            )}
          </div>
          {filtros}
        </div>
        <div className="saie-no-imprimir empty:hidden">
          <AvisoSinPeriodo sinVigente={sinPeriodoVigente} />
        </div>
        {children}
      </main>
    </div>
  );
};

/** Mensaje de error uniforme con botón de reintento (ver `EstadoError`). */
export const AvisoError: React.FC<{
  mensaje: string;
  onReintentar?: () => void | Promise<void>;
  etiquetaAccion?: string;
}> = ({ mensaje, onReintentar, etiquetaAccion }) => (
  <EstadoError mensaje={mensaje} onReintentar={onReintentar} etiquetaAccion={etiquetaAccion} />
);

export default LayoutAdmin;
