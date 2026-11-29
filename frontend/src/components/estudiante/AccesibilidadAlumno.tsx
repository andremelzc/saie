import React from 'react';
import BloqueAccesibilidad from '../accesibilidad/BloqueAccesibilidad';
import {
  declararAccesibilidadAlumno,
  obtenerAccesibilidadAlumno,
} from '../../services/accesibilidad';

/** ES-07: el pedido de aulas en el piso 1 del alumno, en su perfil. */
export const AccesibilidadAlumno: React.FC = () => (
  <BloqueAccesibilidad
    clave="alumno:accesibilidad"
    obtener={obtenerAccesibilidadAlumno}
    declarar={declararAccesibilidadAlumno}
    notaRuta
  />
);

export default AccesibilidadAlumno;
