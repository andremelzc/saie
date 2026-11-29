import React from 'react';
import { Aviso } from '../ui/Aviso';
import type { SesionDTO } from '../../types/horario';
import { fechaIsoEnLima, lugarDe } from '../../utils/clasesEnFecha';
import { estadoDeClase, minutosDeFecha } from '../../utils/horario';
import { formatearNombre } from '../../utils/etiquetas';

/** DO-12: arriba del Inicio, las clases de hoy que son en otra aula o son una recuperación. */
export const AvisoCambiosDeHoy: React.FC<{ sesiones: SesionDTO[]; ahora: Date }> = ({
  sesiones,
  ahora,
}) => {
  const hoy = fechaIsoEnLima(ahora);
  const minutos = minutosDeFecha(ahora);
  const deHoy = sesiones.filter(
    (s) => s.cambioEnFecha?.fecha === hoy && estadoDeClase(s, minutos) !== 'FINALIZADA',
  );
  return (
    <>
      {deHoy.map((s) => (
        <Aviso key={`${s.seccionId}-${s.horaInicio}`} tono="advertencia">
          <strong>
            {s.cambioEnFecha!.tipo === 'RECUPERACION' ? 'Recuperación hoy' : 'Hoy cambia de aula'} (
            {s.horaInicio}):
          </strong>{' '}
          {formatearNombre(s.nombreCurso)}{' '}
          {s.cambioEnFecha!.sinAula
            ? 'se quedó sin aula; Coordinación la está buscando.'
            : `es en ${lugarDe(s.espacios)}.`}
        </Aviso>
      ))}
    </>
  );
};

export default AvisoCambiosDeHoy;
