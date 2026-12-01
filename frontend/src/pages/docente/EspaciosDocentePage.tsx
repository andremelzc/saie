import React from 'react';
import { useSearchParams } from 'react-router-dom';
import PaginaDocente from '../../components/docente/PaginaDocente';
import { ExplorarMapaDocente, RutaDocente } from '../../components/docente/MapaDocente';
import { Icono } from '../../components/ui/Icono';
import { ICONOS } from '../../components/ui/iconos';

type Modo = 'explorar' | 'ruta';

/** Parámetro de la URL con el modo: así el enlace y “Atrás” del navegador lo conservan. */
const PARAM_MODO = 'modo';

const MODOS: { valor: Modo; titulo: string; descripcion: string; icono: string }[] = [
  {
    valor: 'explorar',
    titulo: 'Explorar espacios',
    descripcion: 'Qué aulas y laboratorios están libres, su aforo y su software.',
    icono: ICONOS.buscar,
  },
  {
    valor: 'ruta',
    titulo: 'Cómo llegar',
    descripcion: 'El recorrido hasta tu clase o cualquier lugar de la facultad.',
    icono: ICONOS.ruta,
  },
];

/**
 * El Mapa del docente (Issue 7.9): dos usos distintos del mismo plano. “Explorar espacios” muestra
 * la ocupación (ahora o en cualquier día y hora) y la ficha de cada espacio, sin ruta; “Cómo
 * llegar” es la pantalla de rutas del alumno. Se elige con dos tarjetas arriba, y el modo queda en
 * la URL (`?modo=ruta`).
 */
export const EspaciosDocentePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const modo: Modo = params.get(PARAM_MODO) === 'ruta' ? 'ruta' : 'explorar';

  // Cada modo empieza limpio: los parámetros del otro (piso, espacio, curso…) no aplican.
  const elegir = (m: Modo) => {
    if (m === modo) return;
    setParams(m === 'explorar' ? {} : { [PARAM_MODO]: m });
  };

  return (
    <PaginaDocente
      titulo="Mapa"
      descripcion="Mira qué está libre o arma tu recorrido por la facultad."
    >
      <div
        role="radiogroup"
        aria-label="¿Qué quieres hacer en el mapa?"
        className="grid grid-cols-2 gap-2 sm:gap-3 lg:max-w-3xl"
      >
        {MODOS.map((m) => {
          const activo = m.valor === modo;
          return (
            <button
              key={m.valor}
              type="button"
              role="radio"
              aria-checked={activo}
              onClick={() => elegir(m.valor)}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-colors sm:p-4 ${
                activo
                  ? 'border-saie-primary bg-saie-primary/5 ring-2 ring-saie-primary/20'
                  : 'border-saie-divider bg-white hover:border-saie-primary/60'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  activo ? 'bg-saie-primary text-white' : 'bg-saie-primary/10 text-saie-primary'
                }`}
              >
                <Icono trazo={m.icono} className="h-5 w-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-semibold text-saie-text">{m.titulo}</span>
                <span className="hidden text-xs text-saie-muted sm:block">{m.descripcion}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section aria-label={modo === 'ruta' ? 'Cómo llegar' : 'Explorar espacios'}>
        <div key={modo} className="saie-fundido flex flex-col gap-4">
          {modo === 'ruta' ? <RutaDocente /> : <ExplorarMapaDocente />}
        </div>
      </section>
    </PaginaDocente>
  );
};

export default EspaciosDocentePage;
