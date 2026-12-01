import React from 'react';
import { Desplegable } from '../Desplegable';

const PASO = 15;
const PRIMERA = 7 * 60;
const ULTIMA = 23 * 60;

const texto = (minutos: number) =>
  `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

/** Las horas lectivas cada cuarto de hora, de 07:00 a 23:00. */
const HORAS = Array.from({ length: (ULTIMA - PRIMERA) / PASO + 1 }, (_, i) =>
  texto(PRIMERA + i * PASO),
);

export interface SelectorHoraProps {
  etiqueta: string;
  etiquetaVisible?: boolean;
  /** `HH:MM`, o cadena vacía. */
  valor: string;
  onCambiar: (valor: string) => void;
  /** 40 px, como en filtros y modales; sin él, 44 px como en los formularios. */
  compacto?: boolean;
  id?: string;
  invalido?: boolean;
  descritoPor?: string;
  deshabilitado?: boolean;
  className?: string;
}

/** Campo de hora con el desplegable del sistema, en lugar del `<input type="time">`. */
export const SelectorHora: React.FC<SelectorHoraProps> = ({
  valor,
  compacto = false,
  className = '',
  ...resto
}) => {
  // Una hora guardada fuera de la rejilla (08:50) no se pierde: entra en su sitio.
  const horas =
    valor && !HORAS.includes(valor)
      ? [...HORAS, valor].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      : HORAS;
  return (
    <Desplegable
      {...resto}
      valor={valor}
      className={`min-w-0 tabular-nums [&_button]:min-w-0 ${compacto ? '' : '[&_button]:h-11'} ${className}`}
      opciones={[
        ...(valor ? [] : [{ valor: '', etiqueta: '--:--' }]),
        ...horas.map((h) => ({ valor: h, etiqueta: h })),
      ]}
    />
  );
};

export default SelectorHora;
