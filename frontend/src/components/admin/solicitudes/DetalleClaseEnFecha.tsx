import React, { useState } from 'react';
import DialogoRechazoSolicitud from '../DialogoRechazoSolicitud';
import { AntesDespues, EstructuraDetalle, LineaMotivo } from './EstructuraDetalle';
import { BloqueProblema } from '../detalle/PiezasDetalle';
import { Boton } from '../../ui/Boton';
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

  // T-14: anular una clase ya aprobada no se deshace: botón en rojo, y pide el motivo.
  const menuAnular = (
    <Boton variante="peligro" tamano="sm" onClick={() => setAnulando(true)}>
      Anular la clase
    </Boton>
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
      tituloCambio={c.sinAula ? 'Qué pasa' : undefined}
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
          <BloqueProblema titulo={`Se quedó sin aula para el ${cuando.toLowerCase()}`}>
            <p className="m-0">
              Una asignación ocupó el espacio que tenía ({plural(c.alumnos, 'alumno', 'alumnos')}).
              Por eso no se puede aprobar así.
            </p>
          </BloqueProblema>
          <p className="m-0 text-sm text-saie-text">
            {c.estado === 'PENDIENTE'
              ? 'Recházala con el motivo: el docente podrá pedir otro espacio para ese día.'
              : 'Anúlala con el motivo: se avisará al docente y a los alumnos.'}
          </p>
        </>
      ) : pendiente ? (
        <>
          <AntesDespues
            etiquetaAntes="Su aula de siempre"
            etiquetaDespues={cuando}
            antes={habitual}
            despues={nuevo}
          />
        </>
      ) : c.estado === 'APROBADA' ? (
        <>
          <AntesDespues
            etiquetaAntes="Su aula de siempre"
            etiquetaDespues={cuando}
            antes={habitual}
            despues={nuevo}
          />
          <p className="m-0 text-sm text-saie-muted">Se avisó a los alumnos.</p>
        </>
      ) : (
        <>
          {c.motivoRechazo && <LineaMotivo>{c.motivoRechazo}</LineaMotivo>}
          <p className="m-0 text-sm text-saie-muted">
            {recuperacion ? 'No habrá clase de recuperación.' : `La clase sigue en ${habitual}.`}
          </p>
        </>
      )}
      {pendiente && ((c.holgado && !c.sinAula) || aprobadasDelDocente !== undefined) ? (
        <p className="m-0 text-sm text-saie-muted">
          {[
            c.holgado && !c.sinAula
              ? `El espacio es más del doble de grande que la clase (${plural(c.alumnos, 'alumno', 'alumnos')}).`
              : null,
            aprobadasDelDocente !== undefined
              ? `Ya le aprobaste ${plural(aprobadasDelDocente, 'clase de un día', 'clases de un día')} este periodo.`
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
