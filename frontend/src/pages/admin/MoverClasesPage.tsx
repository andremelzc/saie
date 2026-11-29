import React, { useCallback, useState } from 'react';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import ElegirEspacio from '../../components/clases/ElegirEspacio';
import { Boton } from '../../components/ui/Boton';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO } from '../../components/ui/campos';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { ICONOS } from '../../components/ui/iconos';
import { useCarga } from '../../hooks/useCarga';
import { obtenerClasesDeEspacio, obtenerEspaciosParaMover } from '../../services/clasesEnFecha';
import type { ClasesDeEspacioDTO } from '../../types/clasesEnFecha';
import { fechaIsoEnLima, textoDeFecha } from '../../utils/clasesEnFecha';
import { formatearEspacio, formatearNombre } from '../../utils/etiquetas';
import { fechaActual } from '../../utils/horario';
import { plural } from '../../utils/texto';

type Clase = ClasesDeEspacioDTO['clases'][number];

const ETIQUETA_ESTADO: Record<Clase['estado'], string> = {
  SEMANAL: 'Clase semanal',
  PENDIENTE: 'Pedido pendiente (reserva)',
  APROBADA: 'Clase de un solo día',
};

/** Las clases de un espacio en una fecha, cada una con su paso para llevarla a otro. */
const ClasesDelDia: React.FC<{ espacioId: string; fecha: string }> = ({ espacioId, fecha }) => {
  const cargar = useCallback(() => obtenerClasesDeEspacio(espacioId, fecha), [espacioId, fecha]);
  const { datos, error, recargar } = useCarga(cargar);
  const [moviendo, setMoviendo] = useState<string | null>(null);

  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (!datos || datos.fecha !== fecha || datos.espacio.id !== espacioId) {
    return <EsqueletoCarga texto="Cargando las clases de ese día…" />;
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
                <h2 className="m-0 text-base font-bold">
                  {c.horaInicio}–{c.horaFin} · {formatearNombre(c.nombre)}
                </h2>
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
                Es una recuperación: para cambiarla, Coordinación la anula en «Solicitudes de aula»
                y se crea de nuevo.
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

/**
 * DO-12 — «Mover clases de este día» (Coordinación y Jefatura): por ejemplo, cuando un aula queda
 * fuera de servicio un día. El cambio es directo, sin pasar por la bandeja.
 */
export const MoverClasesPage: React.FC = () => {
  const { datos: espacios, error, recargar } = useCarga(obtenerEspaciosParaMover);
  const [espacioId, setEspacioId] = useState('');
  const [fecha, setFecha] = useState(() => fechaIsoEnLima(fechaActual()));

  return (
    <LayoutAdmin
      titulo="Mover clases de este día"
      subtitulo="Lleva las clases de un espacio a otro solo en una fecha"
    >
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Espacio">
          <select
            value={espacioId}
            onChange={(e) => setEspacioId(e.target.value)}
            className={CLASE_CAMPO}
          >
            <option value="">Elige un espacio…</option>
            {(espacios ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {formatearEspacio(e, 'largo')}
              </option>
            ))}
          </select>
        </Campo>
        <Campo
          etiqueta="Fecha"
          ayuda={fecha ? `Se muestran las clases del ${textoDeFecha(fecha)}` : undefined}
        >
          <input
            type="date"
            value={fecha}
            min={fechaIsoEnLima(fechaActual())}
            onChange={(e) => setFecha(e.target.value)}
            className={CLASE_CAMPO}
          />
        </Campo>
      </div>
      {espacioId && fecha && (
        <ClasesDelDia key={`${espacioId}-${fecha}`} espacioId={espacioId} fecha={fecha} />
      )}
    </LayoutAdmin>
  );
};

export default MoverClasesPage;
