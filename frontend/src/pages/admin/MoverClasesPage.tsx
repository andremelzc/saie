import React, { useState } from 'react';
import { SelectorFecha } from '../../components/ui/fechas/SelectorFecha';
import { ClasesDelDia } from '../../components/admin/ClasesDeSalon';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { Desplegable } from '../../components/ui/Desplegable';
import { useCarga } from '../../hooks/useCarga';
import { obtenerEspaciosParaMover } from '../../services/clasesEnFecha';
import { fechaIsoEnLima, textoDeFecha } from '../../utils/clasesEnFecha';
import { formatearEspacio } from '../../utils/etiquetas';
import { fechaActual } from '../../utils/horario';

/**
 * DO-12 — «Salón no disponible» (Coordinación y Jefatura): cuando un salón no se puede usar en
 * una fecha, sus clases se llevan a otros. El cambio es directo, sin pasar por Solicitudes.
 */
export const MoverClasesPage: React.FC = () => {
  const { datos: espacios, error, recargar } = useCarga(obtenerEspaciosParaMover);
  const [espacioId, setEspacioId] = useState('');
  const [fecha, setFecha] = useState(() => fechaIsoEnLima(fechaActual()));

  return (
    <LayoutAdmin
      titulo="Salón no disponible"
      subtitulo="Si un salón no se puede usar en una fecha, lleva sus clases a otros. El horario semanal no cambia."
    >
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <Desplegable
          etiqueta="Salón"
          className="min-w-0"
          valor={espacioId}
          onCambiar={setEspacioId}
          opciones={[
            { valor: '', etiqueta: 'Elige un salón' },
            ...(espacios ?? []).map((e) => ({
              valor: e.id,
              etiqueta: formatearEspacio(e, 'largo'),
            })),
          ]}
        />
        <SelectorFecha
          etiqueta="Fecha"
          ayuda={fecha ? `Se muestran las clases del ${textoDeFecha(fecha)}` : undefined}
          valor={fecha}
          min={fechaIsoEnLima(fechaActual())}
          onCambiar={setFecha}
          compacto
        />
      </div>
      {espacioId && fecha && (
        <ClasesDelDia key={`${espacioId}-${fecha}`} espacioId={espacioId} fecha={fecha} />
      )}
    </LayoutAdmin>
  );
};

export default MoverClasesPage;
