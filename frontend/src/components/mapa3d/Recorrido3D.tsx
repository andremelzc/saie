import { useEffect, useMemo } from 'react';
import { CurvePath, LineCurve3, TubeGeometry, Vector3 } from 'three';
import type { TrazoPiso } from '../mapa2d/capaRuta';
import { EDIFICIO } from './config';

/** Colores de la ruta, los mismos del plano 2D: línea en guinda, destino en tinta. */
const COLOR_RUTA = '#7b1113';
const COLOR_DESTINO = '#222222';
const RADIO_TUBO = 0.9;
const RADIO_MARCA = 2.6;

/** Altura del recorrido sobre el suelo de un piso: por encima de las baldosas. */
const alturaDe = (nivel: number) =>
  nivel * EDIFICIO.alturaPiso + EDIFICIO.losa + EDIFICIO.baldosa + EDIFICIO.resalte + 0.6;

function TramoPiso({ trazo, nivel }: { trazo: TrazoPiso; nivel: number }) {
  const y = alturaDe(nivel);
  const geometria = useMemo(() => {
    // El plano usa (x, y); la escena, (x, altura, y): las mismas cuentas que `puntoDe`.
    const puntos = trazo.puntos.map((p) => new Vector3(p.x, y, p.y));
    if (puntos.length < 2) return null;
    const camino = new CurvePath<Vector3>();
    for (let i = 0; i < puntos.length - 1; i++) {
      if (puntos[i].distanceTo(puntos[i + 1]) > 0.01) {
        camino.add(new LineCurve3(puntos[i], puntos[i + 1]));
      }
    }
    if (camino.curves.length === 0) return null;
    return new TubeGeometry(camino, Math.max(8, camino.curves.length * 4), RADIO_TUBO, 8, false);
  }, [trazo, y]);
  useEffect(() => () => geometria?.dispose(), [geometria]);

  return (
    <group raycast={() => null}>
      {geometria && (
        <mesh geometry={geometria} raycast={() => null}>
          <meshStandardMaterial color={COLOR_RUTA} emissive={COLOR_RUTA} emissiveIntensity={0.35} />
        </mesh>
      )}
      {trazo.marcas.map((m, i) => (
        <mesh key={i} position={[m.punto.x, y + 1, m.punto.y]} raycast={() => null}>
          <sphereGeometry args={[m.tipo === 'destino' ? RADIO_MARCA * 1.3 : RADIO_MARCA, 20, 14]} />
          <meshStandardMaterial
            color={m.tipo === 'destino' ? COLOR_DESTINO : COLOR_RUTA}
            emissive={m.tipo === 'destino' ? COLOR_DESTINO : COLOR_RUTA}
            emissiveIntensity={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * El recorrido de una ruta sobre la maqueta 3D: un tubo guinda sobre el suelo de cada piso y una
 * esfera en cada punto (el destino, en tinta). Solo se dibuja en los pisos visibles.
 */
export default function Recorrido3D({
  capa,
  pisos,
}: {
  capa: Record<number, TrazoPiso>;
  /** Pisos dibujados, de abajo arriba (su posición da la altura). */
  pisos: number[];
}) {
  return (
    <>
      {pisos.map((piso, nivel) =>
        capa[piso] ? <TramoPiso key={piso} trazo={capa[piso]} nivel={nivel} /> : null,
      )}
    </>
  );
}
