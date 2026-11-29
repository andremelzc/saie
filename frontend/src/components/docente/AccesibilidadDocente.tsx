import React from 'react';
import BloqueAccesibilidad from '../accesibilidad/BloqueAccesibilidad';
import {
  declararAccesibilidadDocente,
  obtenerAccesibilidadDocente,
} from '../../services/accesibilidad';

/** Issue 3.61 (riesgo R15) y ES-07: el pedido de aulas en el piso 1 del docente. */
export const AccesibilidadDocente: React.FC = () => (
  <BloqueAccesibilidad
    clave="docente:accesibilidad"
    obtener={obtenerAccesibilidadDocente}
    declarar={declararAccesibilidadDocente}
  />
);

export default AccesibilidadDocente;
