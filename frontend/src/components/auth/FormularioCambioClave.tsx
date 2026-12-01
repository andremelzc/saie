import React, { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { LONGITUD_MAXIMA_CLAVE, LONGITUD_MINIMA_CLAVE, cambiarClave } from '../../services/cuenta';
import { validarCambioClave, type ErroresCambioClave } from '../../utils/claves';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { BotonVerClave } from './BotonVerClave';
import { CLASE_AYUDA, CLASE_CAMPO, CLASE_ETIQUETA } from '../ui/campos';
import type { RolCuenta } from '../../types/auth';

export interface FormularioCambioClaveProps {
  /** Se llama tras guardar la clave nueva y renovar la sesión. */
  onCambiada?: () => void;
  className?: string;
}

/** Cómo llama el login al dato con que se entra: así la ayuda usa la misma palabra. */
function nombreDelCodigo(rol: RolCuenta | undefined): string {
  if (rol === 'ALUMNO') return 'tu código de alumno';
  if (rol === 'DOCENTE') return 'tu código de docente';
  return 'tu usuario';
}

interface CampoClaveProps {
  id: string;
  etiqueta: string;
  valor: string;
  onCambiar: (valor: string) => void;
  autoComplete: 'current-password' | 'new-password';
  error?: string;
  ayuda?: string;
}

/**
 * Un campo de clave con su ojo para ver lo escrito. La ayuda sigue a la vista cuando hay un
 * error: la regla hace falta justo entonces.
 */
const CampoClave: React.FC<CampoClaveProps> = ({
  id,
  etiqueta,
  valor,
  onCambiar,
  autoComplete,
  error,
  ayuda,
}) => {
  const [visible, setVisible] = useState(false);
  const descripcion = [error && `${id}-error`, ayuda && `${id}-ayuda`].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASE_ETIQUETA}>
        {etiqueta}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={valor}
          autoComplete={autoComplete}
          onChange={(ev) => onCambiar(ev.target.value)}
          aria-required="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={descripcion || undefined}
          className={`${CLASE_CAMPO} pr-12 ${error ? 'border-saie-danger' : ''}`}
        />
        <BotonVerClave visible={visible} onAlternar={() => setVisible(!visible)} />
      </div>
      {error && (
        <p id={`${id}-error`} className="m-0 text-sm font-medium text-saie-danger-strong">
          {error}
        </p>
      )}
      {ayuda && (
        <p id={`${id}-ayuda`} className={CLASE_AYUDA}>
          {ayuda}
        </p>
      )}
    </div>
  );
};

/**
 * Cambio de la propia clave (Issue 4.21), común a los cuatro roles: pide la clave actual y la
 * nueva dos veces. El servidor devuelve un token nuevo sin la marca de clave pendiente; se
 * guarda como sesión para que quien cambia la clave inicial siga dentro sin volver a ingresar.
 */
export const FormularioCambioClave: React.FC<FormularioCambioClaveProps> = ({
  onCambiada,
  className = '',
}) => {
  const { sesion, iniciarSesion } = useAuth();
  const accion = useAccion();
  const [claveActual, setClaveActual] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [intentado, setIntentado] = useState(false);

  // En el primer ingreso esa persona nunca eligió una clave: la que tiene es la inicial.
  const nombreActual = sesion?.debeCambiarClave ? 'inicial' : 'actual';
  const errores = validarCambioClave(claveActual, claveNueva, confirmacion, nombreActual);
  const mostrar = (campo: keyof ErroresCambioClave) => (intentado ? errores[campo] : undefined);
  /** Al escribir se borra el error del servidor: ya no corresponde a lo que hay en el campo. */
  const cambiar = (fijar: (valor: string) => void) => (valor: string) => {
    accion.limpiarError();
    fijar(valor);
  };

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIntentado(true);
    if (!sesion || Object.keys(errores).length > 0) return;

    const resultado = await accion.ejecutar(() => cambiarClave({ claveActual, claveNueva }), {
      exito: 'Tu clave se cambió correctamente.',
      avisarError: false,
    });
    if (!resultado?.ok) return;

    iniciarSesion({
      token: resultado.valor.token,
      rol: sesion.rol,
      debeCambiarClave: false,
      expiresIn: resultado.valor.expiresIn,
    });
    setClaveActual('');
    setClaveNueva('');
    setConfirmacion('');
    setIntentado(false);
    onCambiada?.();
  };

  return (
    <form
      onSubmit={(ev) => void enviar(ev)}
      noValidate
      className={`flex flex-col gap-4 ${className}`}
    >
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <CampoClave
        id="clave-actual"
        etiqueta={nombreActual === 'inicial' ? 'Clave inicial' : 'Clave actual'}
        valor={claveActual}
        onCambiar={cambiar(setClaveActual)}
        autoComplete="current-password"
        error={mostrar('claveActual')}
      />
      <CampoClave
        id="clave-nueva"
        etiqueta="Clave nueva"
        valor={claveNueva}
        onCambiar={cambiar(setClaveNueva)}
        autoComplete="new-password"
        error={mostrar('claveNueva')}
        ayuda={`Entre ${LONGITUD_MINIMA_CLAVE} y ${LONGITUD_MAXIMA_CLAVE} caracteres. Debe ser distinta de la ${nombreActual} y de ${nombreDelCodigo(sesion?.rol)}.`}
      />
      <CampoClave
        id="clave-confirmacion"
        etiqueta="Repite la clave nueva"
        valor={confirmacion}
        onCambiar={cambiar(setConfirmacion)}
        autoComplete="new-password"
        error={mostrar('confirmacion')}
      />
      <Boton
        type="submit"
        tamano="lg"
        cargando={accion.cargando}
        textoCargando="Guardando…"
        anchoCompleto
      >
        Cambiar clave
      </Boton>
    </form>
  );
};

export default FormularioCambioClave;
