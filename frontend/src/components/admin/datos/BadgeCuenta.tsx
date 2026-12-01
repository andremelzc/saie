import React from 'react';
import type { EstadoCuenta } from '../../../types/datosAcademicos';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { ETIQUETA_ESTADO_CUENTA, TONO_ESTADO_CUENTA } from './estadoCuenta';

/** E-01: el estado de la cuenta de una persona, con color, ícono y texto. */
export const BadgeCuenta: React.FC<{ estado: EstadoCuenta; tamano?: 'sm' | 'md' }> = ({
  estado,
  tamano = 'sm',
}) => (
  <BadgeEstado tono={TONO_ESTADO_CUENTA[estado]} tamano={tamano}>
    {ETIQUETA_ESTADO_CUENTA[estado]}
  </BadgeEstado>
);
