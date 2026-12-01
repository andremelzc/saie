import React from 'react';
import { formatearFechaCorta } from '../../../utils/fechas';
import { SeccionDetalle } from '../detalle/PiezasDetalle';

export { AntesDespues } from '../detalle/PiezasDetalle';

/**
 * El esqueleto común del detalle de una solicitud, siempre en el mismo orden, como se cuenta:
 * 1. por qué lo pide (lo que escribió quien la pidió);
 * 2. pendiente, qué cambia si se aprueba; resuelta, la decisión (quién y cuándo) y su resultado;
 * 3. al pie, las acciones.
 */
export const EstructuraDetalle: React.FC<{
  pendiente: boolean;
  /** El título de la parte 2 si no es “Qué cambia si la apruebas” (p. ej. si algo falla). */
  tituloCambio?: string;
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
}> = ({
  pendiente,
  tituloCambio,
  children,
  cita,
  acciones,
  accionesResuelta,
  resolucion,
  dialogos,
}) => (
  <div className="flex flex-col gap-4 text-sm">
    {cita?.texto && (
      <SeccionDetalle
        titulo={`Por qué lo pide ${cita.quien.startsWith('el ') ? cita.quien : `${cita.quien}`}`}
      >
        <blockquote className="m-0 rounded-lg bg-saie-canvas px-3 py-2 text-saie-text">
          {cita.texto}
        </blockquote>
      </SeccionDetalle>
    )}

    <SeccionDetalle titulo={pendiente ? (tituloCambio ?? 'Qué cambia si la apruebas') : 'Decisión'}>
      <div className="flex flex-col gap-2">
        {!pendiente && resolucion && <PieResolucion {...resolucion} />}
        {children}
      </div>
    </SeccionDetalle>

    {pendiente && acciones && (
      <div className="flex flex-wrap justify-end gap-2 border-t border-saie-divider pt-3">
        {acciones}
      </div>
    )}
    {!pendiente && accionesResuelta && (
      <div className="flex flex-wrap justify-end gap-2 border-t border-saie-divider pt-3">
        {accionesResuelta}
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

/** “Aprobada por Coordinación el 29 nov.”: la decisión, primero en su bloque. */
const PieResolucion: React.FC<{
  estado: string;
  fecha: string | null | undefined;
  por?: string;
}> = ({ estado, fecha, por = 'Coordinación' }) => (
  <p className="m-0 text-sm font-semibold text-saie-text">
    {VERBO[estado] ?? estado}
    {estado === 'RETIRADA' ? ' por el docente' : ` por ${por}`}
    {fecha ? ` el ${formatearFechaCorta(fecha).replace(/\.$/, '')}` : ''}.
  </p>
);

/** El motivo de un rechazo o una anulación: un dato, no un error (sin rojo). */
export const LineaMotivo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="m-0 text-sm text-saie-text">
    <span className="text-saie-muted">Motivo: </span>
    {children}
  </p>
);

/** Una línea en rojo: lo que impide aprobar o un problema que sigue abierto. */
export const LineaRoja: React.FC<{ etiqueta?: string; children: React.ReactNode }> = ({
  etiqueta,
  children,
}) => (
  <p className="m-0 text-sm text-saie-danger-strong">
    {etiqueta && <span className="font-semibold">{etiqueta} </span>}
    {children}
  </p>
);
