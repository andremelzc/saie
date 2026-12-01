import React from 'react';
import AvisosCambioAula from '../docente/AvisosCambioAula';
import { useCarga } from '../../hooks/useCarga';
import { obtenerCambiosAula } from '../../services/cambiosAula';

/**
 * AC-07: el aviso “Cambio de aula” del alumno, el mismo del docente (Issue 7.18). Es un añadido:
 * si no se puede cargar, la pantalla sigue igual y el horario ya muestra el aula actual.
 */
export const AvisosAulaAlumno: React.FC<{ enlaceResumen?: string }> = ({ enlaceResumen }) => {
  const { datos } = useCarga(obtenerCambiosAula, { clave: 'alumno:cambios-aula' });
  return Array.isArray(datos) ? (
    <AvisosCambioAula cambios={datos} enlaceResumen={enlaceResumen} />
  ) : null;
};

export default AvisosAulaAlumno;
