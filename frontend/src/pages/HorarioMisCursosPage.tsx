import React from 'react';
import { useCarga } from '../hooks/useCarga';
import { obtenerHorario } from '../services/estudiante';
import HorarioMisCursos from './HorarioMisCursos';
import AvisosAulaAlumno from '../components/estudiante/AvisosAulaAlumno';
import { RUTAS } from '../config/rutas';

/**
 * Ruta “Mi horario”: trae el horario (3.10) del alumno autenticado desde la base de datos y se lo
 * pasa a la pantalla. Sin datos inventados.
 */
export const HorarioMisCursosPage: React.FC = () => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorario, {
    clave: 'horario-alumno',
  });

  return (
    <HorarioMisCursos
      horario={datos ?? undefined}
      cargando={cargando}
      error={error}
      onReintentar={recargar}
      avisos={<AvisosAulaAlumno enlaceResumen={RUTAS.inicioAlumno} />}
    />
  );
};

export default HorarioMisCursosPage;
