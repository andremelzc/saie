import React from 'react';
import BotonCerrarSesion from '../auth/BotonCerrarSesion';
import logoBlanco from '../../assets/logo-blanco.svg';
import { useAuth } from '../../context/useAuth';
import { useTituloPagina } from '../../hooks/useTituloPagina';
import { etiquetaRol, pestanasDeRol } from '../../utils/admin';

import { Contenedor } from '../ui/Contenedor';
import { BotonEnlace } from '../ui/BotonEnlace';
import BarraPestanas from './BarraPestanas';
import { EnlaceSaltar, ID_CONTENIDO } from '../ui/EnlaceSaltar';
import { EstadoError } from '../ui/EstadoError';
import { AvisoSinPeriodo } from './AvisoSinPeriodo';

/**
 * Marco común del panel administrativo.
 *
 * Decisión de navegación (Issue 4.20): el inicio de Coordinación SÍ lleva la misma barra de
 * pestañas que el resto del panel, por consistencia. La barra va abajo en móvil y arriba,
 * bajo la cabecera, en escritorio. Jefatura ve solo sus pestañas (Inicio, Alertas, Incidencias, Laboratorios).
 *
 * Barra de pestañas (Issue 4.35): abajo por debajo de `lg` y arriba desde `lg`; en ambos casos
 * mide el ancho disponible y manda a «Más» solo lo que no cabe (ver `BarraPestanas`). Las
 * pestañas se definen en `utils/admin.ts`.
 */

export interface LayoutAdminProps {
  titulo: string;
  subtitulo?: string;
  /** Acciones de la pantalla (p. ej. «Actualizar» o «Guía y plantillas»). */
  acciones?: React.ReactNode;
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
  volverA,
  dashboard = false,
  sinPeriodoVigente,
  children,
}) => {
  const { sesion } = useAuth();
  const pestanas = pestanasDeRol(sesion?.rol);
  useTituloPagina(titulo);

  return (
    <div
      className={`saie-panel flex min-h-screen flex-col bg-saie-canvas pb-[var(--saie-barra-inferior)] ${
        dashboard ? 'saie-tablero' : ''
      }`}
    >
      <EnlaceSaltar />
      <header className="bg-saie-primary text-white saie-no-imprimir">
        <Contenedor className="flex min-h-18 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <img src={logoBlanco} alt="SAIE" className="h-9 w-auto shrink-0" />
            <span className="inline-flex min-w-0 items-center truncate rounded-full bg-white/15 px-3 py-1 text-sm font-medium">
              {etiquetaRol(sesion?.rol)}
            </span>
          </div>
          <BotonCerrarSesion
            compacto
            className="shrink-0 border-white/30! bg-white/10! text-white! hover:bg-white/20!"
          />
        </Contenedor>
      </header>

      <nav
        aria-label="Navegación del panel"
        data-barra-inferior
        className="saie-no-imprimir fixed inset-x-0 bottom-0 z-30 border-t border-saie-divider bg-white lg:static lg:border-b lg:border-t-0"
      >
        <BarraPestanas pestanas={pestanas} />
      </nav>

      <Contenedor
        como="main"
        id={ID_CONTENIDO}
        tabIndex={-1}
        className={`flex flex-1 flex-col gap-4 py-4 focus:outline-none ${
          dashboard ? 'saie-tablero-main' : ''
        }`}
      >
        {volverA && (
          <div className="saie-no-imprimir -mb-2">
            <BotonEnlace to={volverA.to} variante="fantasma" tamano="sm">
              <span aria-hidden="true">←</span> {volverA.etiqueta}
            </BotonEnlace>
          </div>
        )}
        <div className="saie-no-imprimir flex flex-wrap items-start justify-between gap-3">
          {/* El título cede ancho (basis y flex-1) para que las acciones queden en su misma fila. */}
          <div className="min-w-0 flex-1 basis-48">
            <h1 className="m-0 font-bold text-saie-text tracking-tight">{titulo}</h1>
            {subtitulo && <p className="m-0 mt-1 text-sm text-saie-muted">{subtitulo}</p>}
          </div>
          {acciones}
        </div>
        <div className="saie-no-imprimir empty:hidden">
          <AvisoSinPeriodo sinVigente={sinPeriodoVigente} />
        </div>
        {children}
      </Contenedor>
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
