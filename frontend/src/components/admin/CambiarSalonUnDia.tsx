import React, { useCallback, useState } from 'react';
import ElegirEspacio from '../clases/ElegirEspacio';
import { AvisoError } from './LayoutAdmin';
import { CLASE_AYUDA } from '../ui/campos';
import { Desplegable } from '../ui/Desplegable';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { useCarga } from '../../hooks/useCarga';
import { obtenerSeccionesParaClase } from '../../services/clasesEnFecha';
import { textoDeFecha } from '../../utils/clasesEnFecha';
import { formatearBloqueHorario } from '../../utils/etiquetas';

/**
 * Cambia de salón una clase de la sección, solo en una fecha: se elige la clase y el día, y después
 * uno de los salones libres. El horario semanal no cambia.
 */
export const CambiarSalonUnDia: React.FC<{ seccionId: string; onCambiado: () => void }> = ({
  seccionId,
  onCambiado,
}) => {
  const cargar = useCallback(() => obtenerSeccionesParaClase('admin'), []);
  const { datos, error, recargar } = useCarga(cargar);
  const [horarioElegido, setHorarioElegido] = useState('');
  const [fecha, setFecha] = useState('');

  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (!datos)
    return (
      <EsqueletoCarga texto="Cargando las clases de la sección…" forma="formulario" filas={2} />
    );

  const seccion = datos.find((s) => s.seccionId === seccionId);
  if (!seccion || seccion.franjas.length === 0) {
    return (
      <p className={CLASE_AYUDA}>
        Esta sección no tiene próximas clases que se puedan cambiar de salón.
      </p>
    );
  }

  // Con una sola clase a la semana no hay nada que elegir.
  const horarioId = seccion.franjas.length === 1 ? seccion.franjas[0].horarioId : horarioElegido;
  const franja = seccion.franjas.find((f) => f.horarioId === horarioId);

  return (
    <div className="flex flex-col gap-4">
      <p className={CLASE_AYUDA}>
        El cambio vale solo para la fecha elegida: el horario semanal queda igual.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Desplegable
          etiqueta="Clase"
          className="min-w-0 [&_button]:min-w-0"
          valor={horarioId}
          onCambiar={(v) => {
            setHorarioElegido(v);
            setFecha('');
          }}
          opciones={[
            ...(seccion.franjas.length > 1 ? [{ valor: '', etiqueta: 'Elige la clase' }] : []),
            ...seccion.franjas.map((f) => ({
              valor: f.horarioId,
              etiqueta: formatearBloqueHorario(f.diaSemana, f.horaInicio, f.horaFin),
            })),
          ]}
        />
        <Desplegable
          etiqueta="Fecha"
          className="min-w-0 [&_button]:min-w-0"
          deshabilitado={!franja}
          valor={fecha}
          onCambiar={setFecha}
          opciones={[
            { valor: '', etiqueta: 'Elige la fecha' },
            ...(franja?.fechas ?? []).map((f) => ({ valor: f, etiqueta: textoDeFecha(f) })),
          ]}
        />
      </div>
      {franja && fecha && (
        <ElegirEspacio
          key={`${horarioId}|${fecha}`}
          ambito="admin"
          franja={{ seccionId, horarioId, fecha }}
          tipoInicial={seccion.tipoEspacioRequerido}
          onCreada={onCambiado}
        />
      )}
    </div>
  );
};

export default CambiarSalonUnDia;
