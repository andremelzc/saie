import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../config/rutas';
import type { UsuarioCreadoDTO } from '../../types/admin';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { clasesBoton } from '../ui/clasesBoton';
import { formatearNombre } from '../../utils/etiquetas';

export interface AltaCompletadaProps {
  usuario: UsuarioCreadoDTO;
  /** «alumno» o «docente», para el texto. */
  tipo: 'alumno' | 'docente';
  onOtro: () => void;
  /** E-03: dentro del panel de la lista, «Listo» lo cierra en lugar de volver al inicio. */
  onCerrar?: () => void;
}

/**
 * Resultado de un alta individual. F-04: la clave inicial es aleatoria, como en la importación y
 * en «Restablecer clave»; se muestra una sola vez y la cuenta debe cambiarla en su primer ingreso.
 * El foco pasa aquí para que el lector de pantalla lo anuncie.
 */
export const AltaCompletada: React.FC<AltaCompletadaProps> = ({
  usuario,
  tipo,
  onOtro,
  onCerrar,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [copiada, setCopiada] = useState<'si' | 'no' | null>(null);
  useEffect(() => ref.current?.focus(), []);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(usuario.claveInicial);
      setCopiada('si');
    } catch {
      // Sin permiso del portapapeles: la clave sigue visible para copiarla a mano.
      setCopiada('no');
    }
  };

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      className="flex flex-col gap-4 rounded-2xl border border-saie-success/30 bg-saie-success-soft p-5 text-saie-success-strong outline-none focus-visible:ring-3 focus-visible:ring-saie-primary/30"
    >
      <h2 className="m-0 text-lg font-bold">
        Se dio de alta {tipo === 'alumno' ? 'al alumno' : 'al docente'}{' '}
        {formatearNombre(usuario.nombre)}
      </h2>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-saie-text">
        <dt className="font-semibold">Usuario</dt>
        <dd className="m-0 break-all saie-codigo">{usuario.codigo}</dd>
        <dt className="font-semibold">Clave inicial</dt>
        <dd className="m-0">
          <strong
            className="break-all rounded-lg bg-white px-3 py-1.5 saie-codigo text-lg tracking-wide"
            data-testid="clave-inicial"
          >
            {usuario.claveInicial}
          </strong>
        </dd>
      </dl>
      <Aviso tono="advertencia">
        <strong>Se muestra una sola vez.</strong> Cópiala y entrégasela a la persona: al salir de
        esta pantalla no se podrá volver a ver. Deberá cambiarla en su primer ingreso.
      </Aviso>
      <div>
        <Boton variante="secundario" tamano="sm" onClick={() => void copiar()}>
          Copiar clave
        </Boton>
        <p role="status" className="m-0 mt-1 min-h-5 text-sm text-saie-muted">
          {copiada === 'si' && 'Clave copiada al portapapeles.'}
          {copiada === 'no' && 'No se pudo copiar automáticamente: selecciónala y cópiala a mano.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Boton onClick={onOtro}>Dar de alta a otro {tipo}</Boton>
        {onCerrar ? (
          <Boton variante="secundario" onClick={onCerrar}>
            Listo
          </Boton>
        ) : (
          <Link to={RUTAS.inicioAdmin} className={clasesBoton('secundario', 'md')}>
            Volver al inicio
          </Link>
        )}
      </div>
    </div>
  );
};

export default AltaCompletada;
