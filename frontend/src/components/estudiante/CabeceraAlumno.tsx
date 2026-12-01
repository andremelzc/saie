import React from 'react';
import { Link } from 'react-router-dom';
import logoBlanco from '../../assets/logo-blanco.svg';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { Contenedor } from '../ui/Contenedor';
import type { AnchoContenedor } from '../ui/Contenedor';
import { RolEnCabecera } from '../RolEnCabecera';
import { ICONOS } from '../ui/iconos';
import { MenuCuenta, type EnlaceCuenta } from '../ui/MenuCuenta';

/** ES-03: lo de una sola vez del alumno pasa al menú de la cuenta, fuera de la barra. */
const CUENTA_ALUMNO: EnlaceCuenta[] = [
  { to: RUTAS.telegramAlumno, etiqueta: 'Telegram', trazo: ICONOS.enviar },
  { to: RUTAS.configuracionAlumno, etiqueta: 'Configuración', trazo: ICONOS.ajustes },
  { to: RUTAS.ayudaAlumno, etiqueta: 'Ayuda', trazo: ICONOS.ayuda },
];

export interface CabeceraAlumnoProps {
  /** Ancho máximo: debe ser el mismo de la barra de pestañas y del contenido de la pantalla. */
  ancho?: AnchoContenedor;
  /** Destino del logo: la portada del área (el portal docente reutiliza esta cabecera). */
  inicio?: string;
}

/**
 * Cabecera única del área del estudiante (Issue 3.33).
 *
 * Todas las pantallas del alumno (el inicio y las internas) comparten este marco: logo, insignia
 * de rol con su etiqueta legible y el menú de la cuenta (ES-03 / F-19: Telegram, Configuración y
 * Ayuda para el alumno, y para todos “Cambiar mi clave” y “Cerrar sesión”), con el mismo alto (72 px),
 * de modo que la sesión se puede cerrar desde cualquier pantalla y la cabecera no cambia al
 * navegar entre pestañas. El título de cada pantalla va como encabezado de página dentro del
 * contenido, no en la cabecera.
 */
export const CabeceraAlumno: React.FC<CabeceraAlumnoProps> = ({
  ancho = 'normal',
  inicio = RUTAS.inicioAlumno,
}) => {
  const { sesion } = useAuth();

  return (
    <header className="bg-saie-primary text-white">
      <Contenedor
        ancho={ancho}
        className="flex min-h-18 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
      >
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          {/* ACC-18: foco blanco sobre fondo guinda (contraste 10,9:1) — Issue #403 */}
          <Link
            to={inicio}
            aria-label="SAIE, ir al inicio"
            className="flex min-h-11 shrink-0 items-center focus-visible:outline-white"
          >
            <img src={logoBlanco} alt="SAIE" className="h-9 w-auto" />
          </Link>
          <RolEnCabecera rol={sesion?.rol ?? 'ALUMNO'} />
        </div>
        <MenuCuenta enlaces={sesion?.rol === 'DOCENTE' ? [] : CUENTA_ALUMNO} />
      </Contenedor>
    </header>
  );
};

export default CabeceraAlumno;
