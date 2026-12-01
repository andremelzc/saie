import { lazy, Suspense } from 'react';
import type { Mapa3DProps } from './tipos';

const Mapa3D = lazy(() => import('./Mapa3D'));

/** Carga diferida de la maqueta 3D: three.js solo se descarga cuando se muestra el mapa. */
export default function Mapa3DLazy(props: Mapa3DProps) {
  return (
    <Suspense
      fallback={
        <div role="status" aria-busy="true" className="h-full min-h-80 p-3">
          <span className="sr-only">Cargando el mapa 3D…</span>
          <span aria-hidden="true" className="saie-esqueleto block h-full min-h-80 rounded-lg" />
        </div>
      }
    >
      <Mapa3D {...props} />
    </Suspense>
  );
}
