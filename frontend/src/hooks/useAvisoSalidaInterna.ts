import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Complemento de `useAdvertenciaSalida` para la navegación dentro de la aplicación (J-34):
 * mientras haya cambios sin guardar, un clic en un enlace interno no navega todavía, sino que
 * deja el destino pendiente de confirmación. `BrowserRouter` no permite bloquear rutas, así que
 * los botones “atrás” y “adelante” del navegador quedan fuera.
 */
export function useAvisoSalidaInterna(hayCambios: boolean) {
  const navegar = useNavigate();
  const [destino, setDestino] = useState<string | null>(null);

  useEffect(() => {
    if (!hayCambios) return;
    const alPulsar = (evento: MouseEvent) => {
      // Ctrl/⌘ + clic abre otra pestaña: aquí no se pierde nada.
      if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
      const enlace = (evento.target as Element | null)?.closest?.('a[href]');
      if (!(enlace instanceof HTMLAnchorElement) || enlace.target === '_blank') return;
      const url = new URL(enlace.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // El enlace a la propia pantalla (o a un ancla, como “saltar al contenido”) no sale de ella.
      if (url.pathname === window.location.pathname) return;
      evento.preventDefault();
      evento.stopPropagation();
      setDestino(`${url.pathname}${url.search}${url.hash}`);
    };
    document.addEventListener('click', alPulsar, true);
    return () => document.removeEventListener('click', alPulsar, true);
  }, [hayCambios]);

  const salir = useCallback(() => {
    if (destino !== null) void navegar(destino);
    setDestino(null);
  }, [destino, navegar]);
  const quedarse = useCallback(() => setDestino(null), []);

  return { destino, salir, quedarse };
}
