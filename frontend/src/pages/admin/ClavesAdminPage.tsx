import React from 'react';
import { Navigate } from 'react-router-dom';
import { RUTAS, rutaDatosAcademicos } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';

/**
 * E-02: «Claves y contraseñas» mezclaba mi cuenta con la de otros. «Cambiar mi clave» está en el
 * menú de la cuenta (cabecera del panel) y «Restablecer clave», en el detalle de cada docente o alumno
 * de «Datos académicos». Esta ruta se conserva para los enlaces guardados.
 */
export const ClavesAdminPage: React.FC = () => {
  const { sesion } = useAuth();
  return (
    <Navigate
      to={
        sesion?.rol === 'COORDINACION_ACADEMICA'
          ? rutaDatosAcademicos('docentes')
          : RUTAS.cambiarClave
      }
      replace
    />
  );
};

export default ClavesAdminPage;
