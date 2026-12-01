import React from 'react';
import { Boton } from './Boton';

/**
 * “Quitar filtros” de una fila de filtros. Sin filtros puestos no se ve, pero sigue ocupando su
 * lugar: así, al filtrar, el buscador y los desplegables no se mueven.
 */
export const BotonQuitarFiltros: React.FC<{ visible: boolean; onQuitar: () => void }> = ({
  visible,
  onQuitar,
}) => (
  <Boton
    variante="fantasma"
    tamano="sm"
    onClick={onQuitar}
    aria-hidden={visible ? undefined : true}
    tabIndex={visible ? undefined : -1}
    className={visible ? '' : 'invisible'}
  >
    Quitar filtros
  </Boton>
);

export default BotonQuitarFiltros;
