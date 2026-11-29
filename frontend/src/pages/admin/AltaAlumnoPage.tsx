import React from 'react';
import { Navigate } from 'react-router-dom';
import { rutaDatosAcademicos } from '../../config/rutas';

/**
 * E-03: el alta de alumnos ya no es una pantalla suelta; está en la lista de Alumnos de «Datos
 * académicos» (botón «Nuevo alumno»). Esta ruta se conserva para los enlaces guardados.
 */
export const AltaAlumnoPage: React.FC = () => (
  <Navigate to={rutaDatosAcademicos('alumnos', { nuevo: true })} replace />
);

export default AltaAlumnoPage;
