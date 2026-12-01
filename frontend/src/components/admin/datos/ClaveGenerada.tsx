import React, { useEffect, useRef, useState } from 'react';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import type { ClaveRestablecidaDTO } from '../../../types/admin';
import { ROL } from '../../../utils/diccionarios';
import { formatearNombre } from '../../../utils/etiquetas';

/**
 * Clave recién generada. Se muestra una sola vez (el servidor no vuelve a entregarla ni la
 * guarda en claro): Coordinación la copia y se la da al usuario, que deberá cambiarla al entrar.
 */
export const ClaveGenerada: React.FC<{ resultado: ClaveRestablecidaDTO; onListo: () => void }> = ({
  resultado,
  onListo,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [copiada, setCopiada] = useState<'si' | 'no' | null>(null);
  useEffect(() => ref.current?.focus(), []);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(resultado.claveInicial);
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
      className="flex flex-col gap-4 rounded-2xl border border-saie-success/30 bg-saie-success-soft p-5 text-saie-text outline-none focus-visible:ring-3 focus-visible:ring-saie-primary/30"
    >
      <h3 className="m-0 text-lg font-bold text-saie-success-strong">
        Se restableció la clave de {formatearNombre(resultado.nombre)}
      </h3>
      <dl className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1 text-sm">
        <dt className="font-semibold">Usuario</dt>
        <dd className="m-0 break-all saie-codigo">{resultado.codigo}</dd>
        <dt className="font-semibold">Rol</dt>
        <dd className="m-0">{ROL[resultado.rol]}</dd>
        <dt className="font-semibold">Clave inicial</dt>
        <dd className="m-0">
          <strong
            className="break-all rounded-lg bg-white px-3 py-1.5 saie-codigo text-lg tracking-wide"
            data-testid="clave-inicial"
          >
            {resultado.claveInicial}
          </strong>
        </dd>
      </dl>
      <Aviso tono="advertencia">
        <strong>Se muestra una sola vez.</strong> Cópiala y entrégasela a la persona: al cerrar este
        aviso no se podrá volver a ver. Deberá cambiarla en su próximo ingreso.
      </Aviso>
      <div className="flex flex-wrap items-center gap-3">
        <Boton variante="secundario" onClick={() => void copiar()}>
          Copiar clave
        </Boton>
        <Boton onClick={onListo}>Listo, ya la anoté</Boton>
      </div>
      <p role="status" className="m-0 min-h-5 text-sm text-saie-muted">
        {copiada === 'si' && 'Clave copiada al portapapeles.'}
        {copiada === 'no' && 'No se pudo copiar automáticamente: selecciónala y cópiala a mano.'}
      </p>
    </div>
  );
};

export default ClaveGenerada;
