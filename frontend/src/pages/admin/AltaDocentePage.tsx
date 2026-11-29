import React from 'react';
import { Navigate } from 'react-router-dom';
import { rutaDatosAcademicos } from '../../config/rutas';

/**
 * E-03: el alta de docentes ya no es una pantalla suelta; está en la lista de Docentes de «Datos
 * académicos» (botón «Nuevo docente»). Esta ruta se conserva para los enlaces guardados.
 */
export const AltaDocentePage: React.FC = () => (
  <Navigate to={rutaDatosAcademicos('docentes', { nuevo: true })} replace />
);

export default AltaDocentePage;
