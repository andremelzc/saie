import React, { useState } from 'react';
import { useAccion } from '../../../hooks/useAccion';
import { desactivarSeccion, reactivarSeccion } from '../../../services/datosAcademicos';
import type { SeccionAdminDTO } from '../../../types/admin';
import { formatearSeccion } from '../../../utils/etiquetas';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';

export interface ActivacionSeccionProps {
  seccion: SeccionAdminDTO;
  onCambio: () => void;
}

/**
 * DA-02 / §8.7: desactivar una sección (baja lógica: conserva su historial y matrículas y su aula
 * queda libre) o volver a activarla. Va al pie del detalle, separada de lo que se edita a diario.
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
    <section
      aria-labelledby="titulo-activacion-seccion"
      className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4"
    >
      <h3 id="titulo-activacion-seccion" className="m-0 text-h3 text-saie-text">
        {activa ? 'Desactivar la sección' : 'Sección desactivada'}
      </h3>
      <p className={CLASE_AYUDA}>
        {activa
          ? 'Si la sección se cerró, desactívala: deja de contar para la asignación y su aula queda libre. Se conservan su historial y sus alumnos.'
          : 'No cuenta para la asignación. Al reactivarla queda sin aula hasta la próxima asignación.'}
      </p>
      <div>
        <Boton
          variante={activa ? 'peligro' : 'secundario'}
          tamano="sm"
          onClick={() => setConfirmando(true)}
        >
          {activa ? 'Desactivar sección' : 'Reactivar sección'}
        </Boton>
      </div>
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
              <strong>{nombre}</strong> volverá a contar para la asignación, sin aula por ahora.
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
    </section>
  );
};

export default ActivacionSeccion;
