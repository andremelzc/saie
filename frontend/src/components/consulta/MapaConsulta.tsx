import React, { useMemo } from 'react';
import VentanaMapa from '../mapa2d/VentanaMapa';
import { PLANOS_SVG } from '../mapa2d/planos';
import VistaMapaRuta from '../ruta/VistaMapaRuta';
import { ORIGEN_ENTRADA } from '../ruta/trazado';
import { useTrazado } from '../ruta/useTrazado';
import { Aviso } from '../ui/Aviso';
import type { EspacioAsignadoDTO } from '../../types/consulta';
import { rutaAEspacios } from '../../utils/horarioConsulta';

export interface MapaConsultaProps {
  /** “Cómo llegar · Minería de datos”. */
  titulo: string;
  /** El espacio elegido o, si es un bloque, todos sus espacios (se va al más cercano). */
  espacios: EspacioAsignadoDTO[];
  onCerrar: () => void;
}

/**
 * El mapa de una clase en la consulta pública: una ventana casi a pantalla completa con el plano,
 * el recorrido desde la entrada principal y los pasos. Se abre sobre el resultado para no perderlo
 * (ni tener que volver a escribir el código y el DNI).
 */
export const MapaConsulta: React.FC<MapaConsultaProps> = ({ titulo, espacios, onCerrar }) => {
  const ruta = useMemo(() => rutaAEspacios(espacios), [espacios]);
  const disponible = ruta.estado === 'DISPONIBLE';
  const { trazado, calculando } = useTrazado(disponible ? ruta : null, PLANOS_SVG, ORIGEN_ENTRADA);

  return (
    <VentanaMapa titulo={titulo} onCerrar={onCerrar}>
      {!disponible ? (
        <Aviso tono="advertencia" role="alert">
          <strong className="block">Ruta no disponible</strong>
          {ruta.mensaje} Pregunta en la entrada principal.
        </Aviso>
      ) : trazado && !calculando ? (
        <VistaMapaRuta ruta={ruta} trazado={trazado} enVentana />
      ) : (
        <div
          role="status"
          aria-label="Calculando la ruta"
          className="grid h-full min-h-96 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"
        >
          <div className="flex min-h-0 flex-col gap-3">
            <div className="grid max-w-md grid-cols-2 gap-3">
              <div className="h-14 animate-pulse rounded-xl bg-saie-divider/60" />
              <div className="h-14 animate-pulse rounded-xl bg-saie-divider/60" />
            </div>
            <div className="min-h-80 flex-1 animate-pulse rounded-xl bg-saie-divider/60" />
          </div>
          <div className="flex flex-col gap-2">
            <div className="h-20 animate-pulse rounded-xl bg-saie-divider/60" />
            <div className="h-16 animate-pulse rounded-xl bg-saie-divider/60" />
            <div className="h-16 animate-pulse rounded-xl bg-saie-divider/60" />
          </div>
        </div>
      )}
    </VentanaMapa>
  );
};

export default MapaConsulta;
