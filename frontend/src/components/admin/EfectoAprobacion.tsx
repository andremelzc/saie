import React, { useCallback } from 'react';
import { useCarga } from '../../hooks/useCarga';
import {
  obtenerEfectoAprobacion,
  type ComparacionVersionSolicitud,
} from '../../services/solicitudesSoftware';

/**
 * F-08: el efecto de aprobar un software para la sección, antes de confirmar: qué laboratorios lo
 * tienen y si la sección se quedará sin laboratorio posible hasta que Jefatura lo instale.
 */
export const EfectoAprobacion: React.FC<{
  solicitudId: string;
  comparacion: ComparacionVersionSolicitud;
}> = ({ solicitudId, comparacion }) => {
  const cargar = useCallback(
    () => obtenerEfectoAprobacion(solicitudId, comparacion),
    [solicitudId, comparacion],
  );
  const { datos, cargando, error } = useCarga(cargar);

  if (cargando && !datos) {
    return <span className="text-sm text-saie-muted">Revisando qué laboratorios lo tienen…</span>;
  }
  if (error || !datos) {
    return (
      <span className="text-sm text-saie-muted">
        No se pudo saber qué laboratorios lo tienen. Puedes aprobar igual.
      </span>
    );
  }
  const sinLaboratorio = datos.laboratoriosConSoftware.length === 0;
  return (
    <span
      role="status"
      className={`text-sm ${
        sinLaboratorio || datos.aulaActual?.loTiene === false
          ? 'text-saie-warning-strong'
          : 'text-saie-text'
      }`}
    >
      {sinLaboratorio
        ? 'Ningún laboratorio lo tiene: la sección se quedará sin laboratorio hasta que Jefatura lo instale.'
        : datos.aviso}
    </span>
  );
};

export default EfectoAprobacion;
