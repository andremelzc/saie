import React from 'react';
import { NavLink } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';

const GRUPOS = {
  espacios: {
    rol: 'COORDINACION_ACADEMICA',
    vistas: [
      { to: RUTAS.espaciosAdmin, etiqueta: 'Lista' },
      { to: RUTAS.mapaAdmin, etiqueta: 'Plano' },
    ],
  },
  reportes: {
    rol: 'COORDINACION_ACADEMICA',
    vistas: [
      { to: RUTAS.reporteSalonesAdmin, etiqueta: 'Informe de salones' },
      { to: RUTAS.auditoriaAdmin, etiqueta: 'Asignaciones' },
      { to: RUTAS.actividadAdmin, etiqueta: 'Actividad' },
    ],
  },
  laboratorios: {
    rol: 'JEFATURA_LABORATORIOS',
    vistas: [
      { to: RUTAS.laboratoriosAdmin, etiqueta: 'Lista' },
      { to: RUTAS.mapaAdmin, etiqueta: 'Plano' },
    ],
  },
};

/**
 * Enlaces entre las pantallas que comparten una entrada del menú. Cada grupo es de un rol: el otro
 * tiene esas pantallas por separado.
 */
export const PestanasVista: React.FC<{ grupo: keyof typeof GRUPOS }> = ({ grupo }) => {
  const { sesion } = useAuth();
  if (sesion?.rol !== GRUPOS[grupo].rol) return null;
  return (
    <nav
      aria-label="Vistas de esta sección"
      className="saie-no-imprimir flex gap-5 border-b border-saie-divider"
    >
      {GRUPOS[grupo].vistas.map((v) => (
        <NavLink
          key={v.to}
          to={v.to}
          end
          className={({ isActive }) =>
            `-mb-px flex min-h-11 items-center border-b-2 px-1 text-sm no-underline ${
              isActive
                ? 'border-saie-primary font-bold text-saie-primary'
                : 'border-transparent font-medium text-saie-muted hover:text-saie-primary'
            }`
          }
        >
          {v.etiqueta}
        </NavLink>
      ))}
    </nav>
  );
};

export default PestanasVista;
