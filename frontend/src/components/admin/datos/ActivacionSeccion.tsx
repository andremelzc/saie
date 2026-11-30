import React, { useState } from 'react';
import { useAccion } from '../../../hooks/useAccion';
import { desactivarSeccion, reactivarSeccion } from '../../../services/datosAcademicos';
import type { SeccionAdminDTO } from '../../../types/admin';
import { formatearSeccion } from '../../../utils/etiquetas';
import { Boton } from '../../ui/Boton';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';

export interface ActivacionSeccionProps {
  seccion: SeccionAdminDTO;
  onCambio: () => void;
}

/**
 * DA-02 / §8.7: desactivar una sección (baja lógica: conserva su historial y matrículas y su aula
 * queda libre) o volver a activarla. Es un botón al pie del detalle; la confirmación explica el
 * efecto.
 */
export const ActivacionSeccion: React.FC<ActivacionSeccionProps> = ({ seccion, onCambio }) => {
  const accion = useAccion();
  const [confirmando, setConfirmando] = useState(false);
  const activa = seccion.activa !== false;
  const nombre = formatearSeccion(seccion);

  const cambiar = async () => {
    const r = await accion.ejecutar(
      () => (activa ? desactivarSeccion(seccion.id) : reactivarSeccion(seccion.id)),
      {
        exito: activa
          ? `Se desactivó ${nombre}; su aula quedó libre.`
          : `${nombre} vuelve a estar activa. Asígnale aula cuando quieras.`,
      },
    );
    setConfirmando(false);
    if (r?.ok) onCambio();
  };

  return (
    <>
      <Boton
        variante={activa ? 'fantasma' : 'secundario'}
        tamano="sm"
        onClick={() => setConfirmando(true)}
      >
        {activa ? 'Desactivar sección' : 'Reactivar sección'}
      </Boton>
      <DialogoConfirmacion
        abierto={confirmando}
        titulo={activa ? '¿Desactivar la sección?' : '¿Reactivar la sección?'}
        descripcion={
          activa ? (
            <>
              <strong>{nombre}</strong> dejará de contar para la asignación y su aula quedará libre.
              Puedes reactivarla después.
            </>
          ) : (
            <>
              <strong>{nombre}</strong> volverá a contar para la asignación, sin aula hasta la
              próxima.
            </>
          )
        }
        textoConfirmar={activa ? 'Desactivar' : 'Reactivar'}
        variante={activa ? 'peligro' : 'primario'}
        cargando={accion.cargando}
        textoCargando={activa ? 'Desactivando…' : 'Reactivando…'}
        onConfirmar={() => void cambiar()}
        onCancelar={() => setConfirmando(false)}
      />
    </>
  );
};

export default ActivacionSeccion;
