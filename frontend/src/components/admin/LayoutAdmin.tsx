import React, { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { ContextoIncrustado } from './contextoIncrustado';
import logoBlanco from '../../assets/logo-blanco.svg';
import { useAuth } from '../../context/useAuth';
import { useTituloPagina } from '../../hooks/useTituloPagina';
import { etiquetaRolCorta, gruposDeRol } from '../../utils/admin';
import { useCarga } from '../../hooks/useCarga';
import {
  CLAVE_RESUMEN_PENDIENTES,
  CLAVE_RESUMEN_SOLICITUDES,
  obtenerResumenPendientes,
  obtenerResumenSolicitudes,
} from '../../services/pendientes';
import { RUTAS } from '../../config/rutas';

import { BotonEnlace } from '../ui/BotonEnlace';
import { BotonActualizar, type BotonActualizarProps } from '../ui/BotonActualizar';
import { MenuCuenta } from '../ui/MenuCuenta';
import BarraPestanas from './BarraPestanas';
import BarraLateral from './BarraLateral';
import { EnlaceSaltar, ID_CONTENIDO } from '../ui/EnlaceSaltar';
import { EstadoError } from '../ui/EstadoError';
import { AvisoSinPeriodo } from './AvisoSinPeriodo';

/**
 * Ancho del contenido (L-02 / J-28): `fluido` ocupa todo lo que deja la barra lateral (tablas,
 * tableros, mapa); `formulario` se limita a `max-w-4xl`, centrado (altas, claves y formularios).
 */
export type AnchoPagina = 'fluido' | 'formulario';

const CLASE_ANCHO: Record<AnchoPagina, string> = {
  fluido: 'max-w-none',
  formulario: 'max-w-4xl',
};

const CLAVE_CONTRAIDA = 'saie-barra-lateral-contraida';

function leerContraida(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_CONTRAIDA) === '1';
  } catch {
    return false;
  }
}

function guardarContraida(valor: boolean): void {
  try {
    window.localStorage.setItem(CLAVE_CONTRAIDA, valor ? '1' : '0');
  } catch {
    // Sin almacenamiento (modo privado): la preferencia dura lo que la pestaña.
  }
}

/**
 * Marco común del panel administrativo.
 *
 * L-01 / J-29: desde `lg`, barra lateral guinda fija (`BarraLateral`, 240 px o 64 contraída) con
 * todos los destinos del rol agrupados, sus contadores y, al pie, el rol, «Cambiar mi clave» y
 * «Cerrar sesión». Por debajo de `lg`, cabecera guinda con el menú de la cuenta y la barra
 * inferior de siempre, que manda a «Más» lo que no cabe. Los destinos salen de `gruposDeRol`
 * (`utils/admin.ts`).
 *
 * L-03: la cabecera de la página (título, actualizar, acciones y `filtros`) queda fija arriba al
 * desplazarse, y `TablaDatos` fija su `thead`.
 */
export interface LayoutAdminProps {
  titulo: string;
  /** Qué se hace en la pantalla. No el rol: el rol ya está al pie de la barra lateral (J-29). */
  subtitulo?: string;
  /** Acciones de la pantalla (p. ej. «Nuevo espacio» o «Guía y plantillas»). */
  acciones?: React.ReactNode;
  /**
   * T-07: botón ⟳ junto al título con «Actualizado hace N min». Reemplaza al botón de texto
   * «Actualizar datos».
   */
  actualizar?: BotonActualizarProps;
  /** L-03: filtros de la pantalla; van dentro de la cabecera fija, bajo el título. */
  filtros?: React.ReactNode;
  /** L-02: `fluido` (por defecto) para tablas y tableros; `formulario` para formularios. */
  ancho?: AnchoPagina;
  /** Pantalla que no es destino de la barra: enlace para regresar a la que la abrió. */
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
  const [contraida, setContraida] = useState(leerContraida);
  // J-06: la cifra de «Pendientes» de Jefatura, en una sola petición (y en caché entre pantallas).
  const resumen = useCarga(obtenerResumenPendientes, {
    clave: CLAVE_RESUMEN_PENDIENTES,
    habilitado: sesion?.rol === 'JEFATURA_LABORATORIOS' && !incrustado,
  });
  // D-06: la cifra de «Solicitudes» de Coordinación.
  const solicitudes = useCarga(obtenerResumenSolicitudes, {
    clave: CLAVE_RESUMEN_SOLICITUDES,
    habilitado: sesion?.rol === 'COORDINACION_ACADEMICA' && !incrustado,
  });
  const grupos = gruposDeRol(
    sesion?.rol,
    sesion?.rol === 'JEFATURA_LABORATORIOS' ? resumen.datos?.total : solicitudes.datos?.total,
  );
  const pestanas = grupos.flatMap((g) => g.entradas);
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

  const alternar = () =>
    setContraida((c) => {
      guardarContraida(!c);
      return !c;
    });

  return (
    <div
      className={`saie-panel flex min-h-screen flex-col bg-saie-canvas pb-[var(--saie-barra-inferior)] ${
        contraida ? 'lg:pl-16' : 'lg:pl-60'
      } ${dashboard ? 'saie-tablero' : ''}`}
    >
      <EnlaceSaltar />
      <BarraLateral grupos={grupos} contraida={contraida} onAlternar={alternar} />

      {/* Teléfono y tableta: sin barra lateral, la cuenta va en la cabecera (UI-06, F-19). */}
      <header className="saie-no-imprimir bg-saie-primary text-white lg:hidden">
        <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <Link
            to={RUTAS.inicioAdmin}
            aria-label="SAIE, ir al inicio"
            className="flex min-h-11 shrink-0 items-center focus-visible:outline-white"
          >
            <img src={logoBlanco} alt="SAIE" className="h-8 w-auto" />
          </Link>
          <MenuCuenta etiqueta={etiquetaRolCorta(sesion?.rol)} />
        </div>
      </header>

      <nav
        aria-label="Navegación del panel"
        data-barra-inferior
        className="saie-no-imprimir fixed inset-x-0 bottom-0 z-30 border-t border-saie-divider bg-white lg:hidden"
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
        <div className="saie-no-imprimir z-20 -mx-4 lg:sticky lg:top-0 flex flex-col gap-3 border-b border-saie-divider bg-saie-canvas px-4 pb-3 pt-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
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
              <div className="flex flex-wrap items-center gap-x-2">
                <h1 className="m-0 text-h1 text-saie-text">{titulo}</h1>
                {actualizar && <BotonActualizar {...actualizar} />}
              </div>
              {subtitulo && <p className="m-0 mt-1 text-sm text-saie-muted">{subtitulo}</p>}
            </div>
            {acciones}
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
