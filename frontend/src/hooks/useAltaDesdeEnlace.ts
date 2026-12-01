import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PARAM_NUEVO } from '../config/rutas';

/**
 * ¿Se llegó con `?nuevo=1`? Responde igual mientras la pantalla siga abierta y quita el parámetro,
 * para que recargar o volver atrás no abra el formulario otra vez.
 */
export function useAltaDesdeEnlace(): boolean {
  const [params, setParams] = useSearchParams();
  const [pedida] = useState(() => params.get(PARAM_NUEVO) === '1');
  const presente = params.has(PARAM_NUEVO);
  useEffect(() => {
    if (!presente) return;
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        siguiente.delete(PARAM_NUEVO);
        return siguiente;
      },
      { replace: true },
    );
  }, [presente, setParams]);
  return pedida;
}
