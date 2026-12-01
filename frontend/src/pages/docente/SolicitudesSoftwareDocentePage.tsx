import React from 'react';
import { Navigate } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';

/**
 * DO-06 y DO-09: el pedido de software ya no tiene pantalla propia. Se hace desde “Mis
 * solicitudes”, con la sección y la búsqueda en el catálogo; esta ruta antigua lleva ahí.
 */
export const SolicitudesSoftwareDocentePage: React.FC = () => (
  <Navigate to={`${RUTAS.solicitudesDocente}?nueva=software`} replace />
);

export default SolicitudesSoftwareDocentePage;
