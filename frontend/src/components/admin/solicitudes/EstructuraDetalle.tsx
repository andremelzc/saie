import React from 'react';
import { formatearFechaCorta } from '../../../utils/fechas';

/**
 * El esqueleto común del detalle de una solicitud, en tres partes y siempre en el mismo orden:
 * 1. lo que pasa: “Si la apruebas” (pendiente) o “Resultado” (resuelta), con lugares y horarios;
 * 2. lo que escribió quien la pidió, como cita;
 * 3. el pie: las acciones, o quién la resolvió y cuándo, en pequeño.
 */
export const EstructuraDetalle: React.FC<{
  pendiente: boolean;
  /** Parte 1. */
  children: React.ReactNode;
  cita?: { quien: string; texto: string | null | undefined };
  /** Parte 3 de una pendiente: los botones. */
  acciones?: React.ReactNode;
  /** Parte 3 de una resuelta: acción que aún se puede hacer (anular una clase aprobada). */
  accionesResuelta?: React.ReactNode;
  /** Parte 3 de una resuelta. */
  resolucion?: { estado: string; fecha: string | null | undefined; por?: string };
  /** Diálogos de aprobar y rechazar (no ocupan lugar). */
  dialogos?: React.ReactNode;
}> = ({ pendiente, children, cita, acciones, accionesResuelta, resolucion, dialogos }) => (
  // Todo del tamaño de la fila (14 px): lo que pasa primero, la cita en gris y las acciones al pie.
  <div className="flex flex-col gap-3 text-sm">
    <section className="flex flex-col gap-1">
      <h4 className="m-0 text-sm font-normal text-saie-muted">
        {pendiente ? 'Si la apruebas' : 'Resultado'}
      </h4>
      {children}
    </section>

    {cita?.texto && (
      <p className="m-0 text-saie-muted">
        Motivo {cita.quien.startsWith('el ') ? `del ${cita.quien.slice(3)}` : `de ${cita.quien}`}:{' '}
        <span className="text-saie-text">{cita.texto}</span>
      </p>
    )}

    {pendiente && acciones && <div className="flex flex-wrap justify-end gap-2">{acciones}</div>}
    {!pendiente && (resolucion || accionesResuelta) && (
      <div className="flex flex-wrap items-center justify-between gap-2">
        {resolucion && <PieResolucion {...resolucion} />}
        {accionesResuelta && <div className="ml-auto">{accionesResuelta}</div>}
      </div>
    )}
    {dialogos}
  </div>
);

const VERBO: Record<string, string> = {
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
  ANULADA: 'Anulada',
  RETIRADA: 'Retirada',
};

/** “Aprobada por Coordinación el 29 nov.”: dato de registro, en gris. */
const PieResolucion: React.FC<{
  estado: string;
  fecha: string | null | undefined;
  por?: string;
}> = ({ estado, fecha, por = 'Coordinación' }) => (
  <p className="m-0 text-sm text-saie-muted">
    {VERBO[estado] ?? estado}
    {estado === 'RETIRADA' ? ' por el docente' : ` por ${por}`}
    {fecha ? ` el ${formatearFechaCorta(fecha).replace(/\.$/, '')}` : ''}.
  </p>
);

/** Una línea en rojo: el motivo de un rechazo o lo que impide aprobar. */
export const LineaRoja: React.FC<{ etiqueta?: string; children: React.ReactNode }> = ({
  etiqueta,
  children,
}) => (
  <p className="m-0 text-sm text-saie-danger-strong">
    {etiqueta && <span className="font-semibold">{etiqueta} </span>}
    {children}
  </p>
);

/** Antes y después, una línea cada uno: el rótulo en gris y el lugar; el después, en negrita. */
export const AntesDespues: React.FC<{ antes: React.ReactNode; despues: React.ReactNode }> = ({
  antes,
  despues,
}) => (
  <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-sm">
    <dt className="text-saie-muted">Ahora</dt>
    <dd className="m-0 text-saie-text">{antes}</dd>
    <dt className="text-saie-muted">Después</dt>
    <dd className="m-0 font-semibold text-saie-text">{despues}</dd>
  </dl>
);
