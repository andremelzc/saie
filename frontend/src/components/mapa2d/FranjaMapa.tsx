import React from 'react';
import { Desplegable } from '../ui/Desplegable';
import { DIAS, esFranjaValida, franjaPorDefecto, HORAS, type Franja } from './franja';

export interface FranjaMapaProps {
  /** `null` = ahora. */
  franja: Franja | null;
  onCambiar: (f: Franja | null) => void;
}

const ANCHO = '[&_button]:min-w-28!';

/**
 * «Cuándo» del mapa de ocupación, dentro de la fila de controles: «Ahora» u «Otro día y hora»; con
 * el segundo aparecen al lado el día y la franja, como desplegables del resto del panel.
 */
export const FranjaMapa: React.FC<FranjaMapaProps> = ({ franja, onCambiar }) => {
  const cambiar = (parcial: Partial<Franja>) =>
    onCambiar({ ...(franja ?? franjaPorDefecto()), ...parcial });
  const invalida = franja !== null && !esFranjaValida(franja);

  return (
    <>
      <Desplegable
        etiqueta="Cuándo"
        etiquetaVisible={false}
        valorNeutro="AHORA"
        valor={franja ? 'OTRO' : 'AHORA'}
        onCambiar={(v) => onCambiar(v === 'AHORA' ? null : (franja ?? franjaPorDefecto()))}
        className="[&_button]:min-w-40!"
        opciones={[
          { valor: 'AHORA', etiqueta: 'Ahora' },
          { valor: 'OTRO', etiqueta: 'Otro día y hora' },
        ]}
      />
      {franja && (
        <span className="flex flex-wrap items-center gap-2">
          <Desplegable
            etiqueta="Día"
            etiquetaVisible={false}
            valor={franja.dia}
            onCambiar={(v) => cambiar({ dia: v as Franja['dia'] })}
            className={ANCHO}
            opciones={DIAS.map((d) => ({ valor: d.valor, etiqueta: d.etiqueta }))}
          />
          <Desplegable
            etiqueta="Desde"
            etiquetaVisible={false}
            valor={franja.horaInicio}
            onCambiar={(v) => cambiar({ horaInicio: v })}
            invalido={invalida}
            className={ANCHO}
            opciones={HORAS.map((h) => ({ valor: h, etiqueta: h }))}
          />
          <span aria-hidden="true" className="text-saie-muted">
            –
          </span>
          <Desplegable
            etiqueta="Hasta"
            etiquetaVisible={false}
            valor={franja.horaFin}
            onCambiar={(v) => cambiar({ horaFin: v })}
            invalido={invalida}
            className={ANCHO}
            opciones={HORAS.map((h) => ({ valor: h, etiqueta: h }))}
          />
        </span>
      )}
      {invalida && (
        <p role="alert" className="m-0 basis-full text-sm text-saie-danger-strong">
          La hora de inicio debe ser anterior a la de fin.
        </p>
      )}
    </>
  );
};

export default FranjaMapa;
