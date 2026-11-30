import React from 'react';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { CLASE_AYUDA, CLASE_CAMPO, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../ui/campos';

export interface CampoFormularioProps {
  id: string;
  etiqueta: string;
  valor: string;
  onCambio: (valor: string) => void;
  type?: 'text' | 'email' | 'tel' | 'date' | 'password';
  obligatorio?: boolean;
  maxLength?: number;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  /** Fecha máxima admitida (solo `type="date"`), en formato `AAAA-MM-DD`. */
  max?: string;
  ayuda?: string;
  /** Mensaje de error del campo; sustituye a la ayuda mientras exista. */
  error?: string;
  disabled?: boolean;
  className?: string;
  /** Dentro de un modal: la altura y la letra compactas. */
  compacto?: boolean;
}

/**
 * Campo de texto de los formularios del panel: etiqueta siempre visible, «(opcional)» en los
 * campos que se pueden dejar vacíos (E-05: sin asteriscos; el obligatorio lleva `aria-required`),
 * y el error o la ayuda enlazados con `aria-describedby`.
 */
export const CampoFormulario: React.FC<CampoFormularioProps> = ({
  id,
  etiqueta,
  valor,
  onCambio,
  type = 'text',
  obligatorio = false,
  maxLength,
  autoComplete,
  inputMode,
  max,
  ayuda,
  error,
  disabled,
  className = '',
  compacto = false,
}) => {
  const idError = `${id}-error`;
  const idAyuda = `${id}-ayuda`;
  const rotulo = (
    <>
      {etiqueta}
      {/* E-05: se marcan los opcionales; los obligatorios no llevan asterisco. */}
      {!obligatorio && <span className="ml-1 font-normal text-saie-muted">(opcional)</span>}
    </>
  );

  // Las fechas se eligen en el calendario del sistema (aquí, de nacimiento: con mes y año).
  if (type === 'date') {
    return (
      <SelectorFecha
        id={id}
        etiqueta={rotulo}
        valor={valor}
        onCambiar={onCambio}
        max={max}
        conAnios
        compacto={compacto}
        obligatorio={obligatorio}
        deshabilitado={disabled}
        autoComplete={autoComplete}
        ayuda={ayuda}
        error={error}
        className={className}
      />
    );
  }

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={id} className={CLASE_ETIQUETA}>
        {rotulo}
      </label>
      <input
        id={id}
        type={type}
        value={valor}
        maxLength={maxLength}
        max={max}
        autoComplete={autoComplete ?? 'off'}
        inputMode={inputMode}
        disabled={disabled}
        aria-required={obligatorio ? true : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? idError : ayuda ? idAyuda : undefined}
        onChange={(e) => onCambio(e.target.value)}
        className={`${compacto ? CLASE_CAMPO_FILTRO : CLASE_CAMPO} ${error ? 'border-saie-danger' : ''}`}
      />
      {error ? (
        <p id={idError} className="m-0 text-sm font-medium text-saie-danger-strong">
          {error}
        </p>
      ) : (
        ayuda && (
          <p id={idAyuda} className={CLASE_AYUDA}>
            {ayuda}
          </p>
        )
      )}
    </div>
  );
};

export default CampoFormulario;
