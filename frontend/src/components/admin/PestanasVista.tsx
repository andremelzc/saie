import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';

interface Vista {
  to: string;
  etiqueta: string;
  /** Qué se ve en esta vista, en una línea bajo las pestañas. */
  descripcion?: string;
}

const GRUPOS: Record<string, { rol: string; vistas: Vista[] }> = {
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
      {
        to: RUTAS.reporteSalonesAdmin,
        etiqueta: 'Cuadro de aulas',
        descripcion:
          'Qué aula tiene cada sección del periodo. Es el documento que se descarga en PDF o Excel para presentar.',
      },
      {
        to: RUTAS.auditoriaAdmin,
        etiqueta: 'Historial de asignaciones',
        descripcion:
          'Cada cambio de aula de cada sección: cuándo pasó, a qué aula fue y por qué (la asignación automática o un cambio a mano).',
      },
      {
        to: RUTAS.actividadAdmin,
        etiqueta: 'Actividad de usuarios',
        descripcion:
          'Lo que hizo cada persona en el sistema (importaciones, cambios de espacios, solicitudes y accesos), con la fecha.',
      },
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
export const PestanasVista: React.FC<{
  grupo: 'espacios' | 'reportes' | 'laboratorios';
}> = ({ grupo }) => {
  const { sesion } = useAuth();
  const { pathname } = useLocation();
  if (sesion?.rol !== GRUPOS[grupo].rol) return null;
  const activa = GRUPOS[grupo].vistas.find((v) => v.to === pathname);
  return (
    <div className="saie-no-imprimir flex flex-col gap-2">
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
      {activa?.descripcion && <p className="m-0 text-sm text-saie-muted">{activa.descripcion}</p>}
    </div>
  );
};

export default PestanasVista;
