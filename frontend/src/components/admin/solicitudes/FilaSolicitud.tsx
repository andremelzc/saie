import React, { useId } from 'react';
import { BadgeEstado, type TonoBadge } from '../../ui/BadgeEstado';
import { FlechaDetalle } from '../../ui/FlechaDetalle';

/**
 * La tabla de «Solicitudes»: qué se pide, quién, de qué tipo, en qué estado y cuándo llegó. Por
 * debajo de `lg` cada fila se apila como tarjeta, igual que en «Alertas».
 */
const REJILLA =
  'grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_10rem_8rem_5rem_5rem]';
const CELDA = 'col-start-1 block lg:col-start-auto';
const ACCION =
  'col-start-2 row-span-5 row-start-1 justify-self-end lg:col-start-auto lg:row-span-1 lg:row-start-auto';

export const CabeceraSolicitudes: React.FC = () => (
  <div
    aria-hidden="true"
    className={`${REJILLA} hidden border-b border-saie-divider bg-saie-canvas px-4 py-2.5 text-xs font-semibold text-saie-muted lg:grid`}
  >
    <span>Solicitud</span>
    <span>Quién</span>
    <span>Tipo</span>
    <span>Estado</span>
    <span>Enviada</span>
    <span />
  </div>
);

export interface DatosFilaSolicitud {
  titulo: string;
  /** Una línea en gris bajo el título: la sección, el día o el pedido. */
  subtitulo?: string;
  quien: string;
  tipo: string;
  estado: { etiqueta: string; tono: TonoBadge };
  enviada: string;
}

export const FilaSolicitud: React.FC<
  DatosFilaSolicitud & { abierta: boolean; onAlternar: () => void; children: React.ReactNode }
> = ({ titulo, subtitulo, quien, tipo, estado, enviada, abierta, onAlternar, children }) => {
  const idDetalle = useId();
  return (
    <li
      className={`border-b border-saie-divider last:border-b-0 ${abierta ? 'bg-saie-canvas' : ''}`}
    >
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={abierta ? idDetalle : undefined}
        onClick={onAlternar}
        className={`${REJILLA} w-full cursor-pointer border-0 px-4 py-3 text-left transition-colors hover:bg-saie-canvas ${
          abierta ? 'bg-saie-canvas' : 'bg-transparent'
        }`}
      >
        <span className={`${CELDA} min-w-0`}>
          <span className="block text-sm font-semibold text-saie-text">{titulo}</span>
          {subtitulo && <span className="block text-sm text-saie-muted">{subtitulo}</span>}
        </span>
        <span className={`${CELDA} text-sm text-saie-text`}>{quien}</span>
        <span className={`${CELDA} text-sm text-saie-muted`}>{tipo}</span>
        <span className={CELDA}>
          <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>
        </span>
        <span className={`${CELDA} text-sm text-saie-muted`}>
          <span className="lg:hidden">Enviada el </span>
          {enviada}
        </span>
        <span
          className={`${ACCION} inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-saie-primary`}
        >
          <span className="sr-only">{abierta ? 'Cerrar detalle' : 'Ver detalle'}</span>
          <FlechaDetalle abierta={abierta} />
        </span>
      </button>
      {abierta && (
        <div
          id={idDetalle}
          // El detalle, en una tarjeta blanca dentro de la fila abierta: se ve que es de esa fila.
          className="mx-4 mb-4 flex flex-col gap-3 rounded-lg border border-saie-divider bg-white p-4"
        >
          {children}
        </div>
      )}
    </li>
  );
};

export default FilaSolicitud;
