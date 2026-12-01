import React from 'react';
import BloqueAccesibilidad from '../accesibilidad/BloqueAccesibilidad';
import {
  declararAccesibilidadDocente,
  obtenerAccesibilidadDocente,
} from '../../services/accesibilidad';
import { CLAVE_ACCESIBILIDAD_DOCENTE } from '../../services/solicitudesDocente';

/** Issue 3.61 (riesgo R15) y ES-07: el pedido de aulas en el piso 1 del docente. */
export const AccesibilidadDocente: React.FC<{ onEnviado?: () => void; sinMarco?: boolean }> = ({
  onEnviado,
  sinMarco,
}) => (
  <BloqueAccesibilidad
    sinMarco={sinMarco}
    clave={CLAVE_ACCESIBILIDAD_DOCENTE}
    obtener={obtenerAccesibilidadDocente}
    declarar={declararAccesibilidadDocente}
    onEnviado={onEnviado}
  />
);

export default AccesibilidadDocente;
