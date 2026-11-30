import React from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useCarga } from '../../hooks/useCarga';
import { obtenerPeriodos } from '../../services/admin';
import { Aviso } from '../ui/Aviso';

const cargarPeriodos = async () => obtenerPeriodos();

/**
 * F-17: sin periodo vigente, todas las pantallas del panel lo dicen. `sinVigente` lo fija la
 * pantalla de Periodos, que ya conoce el estado al día; las demás lo consultan.
 */
export const AvisoSinPeriodo: React.FC<{ sinVigente?: boolean }> = ({ sinVigente }) => {
  const { sesion } = useAuth();
  const { datos } = useCarga(cargarPeriodos, {
    clave: 'periodos',
    habilitado: sinVigente === undefined,
  });
  const falta = sinVigente ?? Boolean(datos && datos.vigente === null);
  if (!falta) return null;

  return (
    <Aviso tono="advertencia">
      No hay periodo vigente.{' '}
      {sesion?.rol === 'COORDINACION_ACADEMICA' ? (
        <>
          Activa uno en{' '}
          <Link
            to={RUTAS.periodosAdmin}
            className="font-semibold underline underline-offset-2 hover:decoration-2"
          >
            Periodos
          </Link>
          .
        </>
      ) : (
        'Coordinación Académica tiene que activar uno.'
      )}
    </Aviso>
  );
};

export default AvisoSinPeriodo;
