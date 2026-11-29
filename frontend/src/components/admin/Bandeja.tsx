import React from 'react';
import { SelectorSegmentado } from '../ui/SelectorSegmentado';
import { formatearFechaCorta } from '../../utils/fechas';
import type { EstadoBandeja } from './bandejaEstado';

/**
 * D-02: las bandejas de solicitudes (accesibilidad, tipo de aula, software y clases de un día)
 * comparten las mismas pestañas de estado, la misma forma de mostrar el motivo de quien pide y la
 * misma línea de resolución. Cada bandeja conserva lo propio de su tipo.
 */

/** Pendientes · Resueltas · Todas, cada una con su cifra (D-04: la cifra va solo aquí). */
export const PestanasBandeja: React.FC<{
  valor: EstadoBandeja;
  onCambiar: (v: EstadoBandeja) => void;
  pendientes: number;
  resueltas: number;
  /** Etiqueta accesible del grupo: «Estado de las solicitudes de software». */
  etiqueta: string;
}> = ({ valor, onCambiar, pendientes, resueltas, etiqueta }) => (
  <SelectorSegmentado
    opciones={[
      { valor: 'PENDIENTES', etiqueta: `Pendientes (${pendientes})` },
      { valor: 'RESUELTAS', etiqueta: `Resueltas (${resueltas})` },
      { valor: 'TODAS', etiqueta: `Todas (${pendientes + resueltas})` },
    ]}
    valor={valor}
    onCambiar={onCambiar}
    etiquetaGrupo={etiqueta}
    className="self-start"
  />
);

/** D-05: lo que escribió quien pide, con su etiqueta, separado de lo que dice el sistema. */
export const MotivoSolicitante: React.FC<{
  quien: 'docente' | 'alumno';
  texto: string | null | undefined;
}> = ({ quien, texto }) =>
  texto ? (
    <p className="m-0 text-sm text-saie-text">
      <span className="font-semibold">Motivo del {quien}: </span>«{texto}»
    </p>
  ) : null;

/** D-05: «Aprobada por Coordinación · 25 nov.», con el motivo del rechazo si lo hay. */
export const LineaResolucion: React.FC<{
  estado: 'APROBADA' | 'RECHAZADA' | 'ANULADA' | string;
  fecha: string | null | undefined;
  motivo?: string | null;
  por?: string;
}> = ({ estado, fecha, motivo, por = 'Coordinación' }) => {
  const verbo =
    estado === 'APROBADA' ? 'Aprobada' : estado === 'RECHAZADA' ? 'Rechazada' : 'Anulada';
  return (
    <p className="m-0 text-sm text-saie-muted">
      <span className="font-semibold text-saie-text">
        {verbo} por {por}
        {fecha ? ` · ${formatearFechaCorta(fecha)}` : ''}
      </span>
      {motivo && <> · motivo: «{motivo}»</>}
    </p>
  );
};
