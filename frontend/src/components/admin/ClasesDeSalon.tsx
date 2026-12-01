import React, { useCallback, useState } from 'react';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { AvisoError } from './LayoutAdmin';
import ElegirEspacio from '../clases/ElegirEspacio';
import { Boton } from '../ui/Boton';
import { CLASE_AYUDA } from '../ui/campos';
import { EsqueletoCarga, EstadoVacio } from '../ui/EstadosCarga';
import { ICONOS } from '../ui/iconos';
import { useCarga } from '../../hooks/useCarga';
import { obtenerClasesDeEspacio } from '../../services/clasesEnFecha';
import type { ClasesDeEspacioDTO } from '../../types/clasesEnFecha';
import { fechaIsoEnLima, textoDeFecha } from '../../utils/clasesEnFecha';
import { formatearNombre } from '../../utils/etiquetas';
import { fechaActual } from '../../utils/horario';
import { plural } from '../../utils/texto';

type Clase = ClasesDeEspacioDTO['clases'][number];

const ETIQUETA_ESTADO: Record<Clase['estado'], string> = {
  SEMANAL: 'Clase semanal',
  PENDIENTE: 'Pedido pendiente (reserva)',
  APROBADA: 'Clase de un solo día',
};

/** Las clases de un espacio en una fecha, cada una con su paso para llevarla a otro. */
export const ClasesDelDia: React.FC<{ espacioId: string; fecha: string }> = ({
  espacioId,
  fecha,
}) => {
  const cargar = useCallback(() => obtenerClasesDeEspacio(espacioId, fecha), [espacioId, fecha]);
  const { datos, error, recargar } = useCarga(cargar);
  const [moviendo, setMoviendo] = useState<string | null>(null);

  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (!datos || datos.fecha !== fecha || datos.espacio.id !== espacioId) {
    return <EsqueletoCarga texto="Cargando las clases de ese día…" forma="filas" />;
  }
  if (datos.clases.length === 0) {
    return (
      <EstadoVacio
        titulo="Ese día no hay clases en este espacio"
        icono={ICONOS.calendario}
        descripcion="Elige otra fecha u otro espacio."
      />
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {datos.clases.map((c) => {
        const clave = `${c.seccionId}-${c.horaInicio}`;
        return (
          <li
            key={clave}
            className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="m-0 text-sm font-semibold text-saie-text">
                  {c.horaInicio}–{c.horaFin} · {formatearNombre(c.nombre)}
                </h3>
                <p className="m-0 text-sm text-saie-muted">
                  {plural(c.alumnos, 'alumno', 'alumnos')} · {ETIQUETA_ESTADO[c.estado]}
                  {c.finalizada ? ' · ya terminó' : ''}
                </p>
              </div>
              {!c.finalizada && c.horarioId && (
                <Boton
                  variante="secundario"
                  tamano="sm"
                  aria-expanded={moviendo === clave}
                  onClick={() => setMoviendo(moviendo === clave ? null : clave)}
                >
                  {moviendo === clave ? 'Cerrar' : 'Mover'}
                </Boton>
              )}
            </div>
            {!c.horarioId && (
              <p className="m-0 text-sm text-saie-muted">
                Es una recuperación: para cambiarla, Coordinación la anula en “Solicitudes” y se
                crea de nuevo.
              </p>
            )}
            {moviendo === clave && c.horarioId && (
              <ElegirEspacio
                ambito="admin"
                franja={{ seccionId: c.seccionId, horarioId: c.horarioId, fecha }}
                tipoInicial={datos.espacio.tipo}
                onCreada={() => {
                  setMoviendo(null);
                  recargar();
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** Un salón ya elegido: se pide la fecha y se mueven sus clases de ese día (modal de Espacios). */
export const SalonNoDisponible: React.FC<{ espacioId: string }> = ({ espacioId }) => {
  const [fecha, setFecha] = useState(() => fechaIsoEnLima(fechaActual()));
  return (
    <div className="flex flex-col gap-4">
      <p className={CLASE_AYUDA}>
        Elige la fecha y lleva cada clase de ese día a otro salón. El horario semanal no cambia.
      </p>
      <div className="sm:max-w-60">
        <SelectorFecha
          etiqueta="Fecha"
          ayuda={fecha ? textoDeFecha(fecha) : undefined}
          valor={fecha}
          min={fechaIsoEnLima(fechaActual())}
          onCambiar={setFecha}
          compacto
        />
      </div>
      {fecha && <ClasesDelDia key={fecha} espacioId={espacioId} fecha={fecha} />}
    </div>
  );
};
