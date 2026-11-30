import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../../config/rutas';
import DialogoRechazoSolicitud from '../DialogoRechazoSolicitud';
import { AntesDespues, EstructuraDetalle, LineaRoja } from './EstructuraDetalle';
import { Boton } from '../../ui/Boton';
import { MenuAcciones } from '../../ui/MenuAcciones';
import { useAccion } from '../../../hooks/useAccion';
import { invalidarCacheCarga } from '../../../hooks/useCarga';
import { anularClaseEnFecha, resolverClaseEnFecha } from '../../../services/clasesEnFecha';
import type { ClaseEnFechaDTO } from '../../../types/clasesEnFecha';
import { cuandoDeClase, lugarDe } from '../../../utils/clasesEnFecha';
import { plural } from '../../../utils/texto';

/**
 * DO-12 — una clase de un solo día (cambio de aula o recuperación). Pendiente, el antes y el
 * después de ese día; aprobada, dónde será, y solo se puede anular (desde ⋯, con motivo, porque no
 * se deshace).
 */
export const DetalleClaseEnFecha: React.FC<{
  clase: ClaseEnFechaDTO;
  /** Aprobadas en el periodo por este docente, si se sabe. */
  aprobadasDelDocente?: number;
  onCambio: () => void;
}> = ({ clase: c, aprobadasDelDocente, onCambio }) => {
  const accion = useAccion();
  const [rechazando, setRechazando] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const pendiente = c.estado === 'PENDIENTE' || c.sinAula;
  const recuperacion = c.tipo === 'RECUPERACION';
  const cuando = cuandoDeClase(c);
  const habitual = recuperacion ? 'Ese día no tiene clase' : lugarDe(c.espaciosHabituales);
  const nuevo = lugarDe(c.espacios);

  // T-14: anular una clase ya aprobada no se deshace: va en ⋯, en rojo, y pide el motivo.
  const menuAnular = (
    <MenuAcciones
      variante="boton"
      etiqueta={`Más acciones de la clase de ${c.curso.codigo}`}
      acciones={[
        { etiqueta: 'Anular la clase', peligro: true, onSeleccionar: () => setAnulando(true) },
      ]}
    />
  );

  async function ejecutar(fn: () => Promise<unknown>, exito: string) {
    const r = await accion.ejecutar(fn, { exito });
    setRechazando(false);
    setAnulando(false);
    // También al fallar: la lista pudo cambiar.
    if (r) {
      invalidarCacheCarga('clases-en-fecha-admin');
      onCambio();
    }
  }

  return (
    <EstructuraDetalle
      pendiente={pendiente}
      cita={{
        quien: c.pedidaPorDocente ? 'el docente' : 'la administración',
        texto: c.motivo,
      }}
      resolucion={{ estado: c.estado, fecha: null }}
      acciones={
        c.estado === 'PENDIENTE' ? (
          <>
            <Boton variante="cancelar" tamano="sm" onClick={() => setRechazando(true)}>
              Rechazar
            </Boton>
            <Boton
              tamano="sm"
              disabled={c.sinAula || accion.cargando}
              onClick={() =>
                ejecutar(
                  () => resolverClaseEnFecha(c.id, { decision: 'APROBAR' }),
                  `Aprobada: el ${cuando.toLowerCase()} la clase es en ${nuevo}. Se avisará a los alumnos.`,
                )
              }
            >
              Aprobar
            </Boton>
          </>
        ) : c.estado === 'APROBADA' ? (
          menuAnular
        ) : undefined
      }
      accionesResuelta={c.estado === 'APROBADA' ? menuAnular : undefined}
      dialogos={
        <>
          {rechazando && (
            <DialogoRechazoSolicitud
              titulo={`¿Rechazar la clase del ${cuando.toLowerCase()}?`}
              idBase={`clase-un-dia-${c.id}`}
              destinatario="el docente"
              textoConfirmar="Rechazar y liberar el espacio"
              cargando={accion.cargando}
              onConfirmar={(motivo) =>
                ejecutar(
                  () => resolverClaseEnFecha(c.id, { decision: 'RECHAZAR', motivo }),
                  'Pedido rechazado. Se avisará al docente.',
                )
              }
              onCancelar={() => setRechazando(false)}
            />
          )}
          {anulando && (
            <DialogoRechazoSolicitud
              titulo={`¿Anular la clase del ${cuando.toLowerCase()}?`}
              idBase={`anular-clase-un-dia-${c.id}`}
              destinatario="el docente"
              accion="anulación"
              textoConfirmar="Anular y avisar"
              cargando={accion.cargando}
              onConfirmar={(motivo) =>
                ejecutar(
                  () => anularClaseEnFecha(c.id, motivo),
                  'Clase anulada. Se avisará al docente y a los alumnos.',
                )
              }
              onCancelar={() => setAnulando(false)}
            />
          )}
        </>
      }
    >
      {c.sinAula ? (
        <>
          <LineaRoja etiqueta="Se quedó sin aula">
            tras una asignación: {cuando}, {plural(c.alumnos, 'alumno', 'alumnos')}.
          </LineaRoja>
          <p className="m-0 text-sm text-saie-text">
            Búscale lugar en{' '}
            <Link
              to={RUTAS.moverClasesAdmin}
              className="font-semibold text-saie-primary underline hover:decoration-2"
            >
              Salón no disponible
            </Link>
            {c.estado === 'PENDIENTE' ? ' o recházala.' : ' o anúlala.'}
          </p>
        </>
      ) : pendiente ? (
        <>
          <p className="m-0 text-sm font-semibold text-saie-text">{cuando}</p>
          <AntesDespues antes={habitual} despues={nuevo} />
        </>
      ) : c.estado === 'APROBADA' ? (
        <p className="m-0 text-sm text-saie-text">
          <span className="font-semibold">{cuando}:</span> la clase es en {nuevo}
          {recuperacion ? ' (recuperación)' : ` en vez de ${habitual}`}. Se avisó a los alumnos.
        </p>
      ) : (
        <>
          {c.motivoRechazo && (
            <LineaRoja
              etiqueta={c.estado === 'ANULADA' ? 'Motivo de la anulación:' : 'Motivo del rechazo:'}
            >
              {c.motivoRechazo}
            </LineaRoja>
          )}
          <p className="m-0 text-sm text-saie-text">
            {recuperacion ? 'No habrá clase de recuperación.' : `La clase sigue en ${habitual}.`}
          </p>
        </>
      )}
      {(c.holgado && !c.sinAula) || aprobadasDelDocente !== undefined ? (
        <p className="m-0 text-sm text-saie-muted">
          {[
            c.holgado && !c.sinAula
              ? `El espacio tiene más del doble de lugares que alumnos (${c.alumnos}).`
              : null,
            aprobadasDelDocente !== undefined
              ? `El docente lleva ${plural(aprobadasDelDocente, 'clase de un día aprobada', 'clases de un día aprobadas')} en el periodo.`
              : null,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      ) : null}
    </EstructuraDetalle>
  );
};

export default DetalleClaseEnFecha;
