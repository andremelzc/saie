import React, { useState } from 'react';
import DialogoRechazoSolicitud from '../DialogoRechazoSolicitud';
import { EstructuraDetalle, LineaRoja } from './EstructuraDetalle';
import { BadgeEstado, type TonoBadge } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { useAccion } from '../../../hooks/useAccion';
import { invalidarCacheCarga } from '../../../hooks/useCarga';
import { resolverAccesibilidad } from '../../../services/accesibilidad';
import type {
  SeccionAccesibilidadDTO,
  SolicitudAccesibilidadAdminDTO,
} from '../../../types/accesibilidad';
import { formatearFechaCivil } from '../../../utils/fechas';
import { formatearEspacios, formatearNombre, formatearSeccion } from '../../../utils/etiquetas';
import { plural } from '../../../utils/texto';

/** Cómo queda cada clase: lo que pasará (pendiente) o dónde quedó (aprobada). */
function estadoClase(
  x: SeccionAccesibilidadDTO,
  pendiente: boolean,
): { texto: string; tono: TonoBadge } {
  if (x.sinAula) return { texto: 'Sin aula', tono: 'advertencia' };
  if (x.fueraDePiso1) {
    return pendiente
      ? { texto: 'Se moverá al piso 1', tono: 'advertencia' }
      : { texto: 'Sigue fuera del piso 1', tono: 'peligro' };
  }
  return { texto: pendiente ? 'Ya está en el piso 1' : 'Piso 1', tono: 'exito' };
}

/** Sus clases, una por fila: cuál, dónde está y qué pasa con ella. */
const TablaClases: React.FC<{ secciones: SeccionAccesibilidadDTO[]; pendiente: boolean }> = ({
  secciones,
  pendiente,
}) => (
  <ul className="m-0 flex list-none flex-col p-0 text-sm">
    {secciones.map((x) => {
      const estado = estadoClase(x, pendiente);
      return (
        <li
          key={x.seccionId}
          className="grid grid-cols-1 gap-1 py-0.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_11rem] sm:items-center sm:gap-4"
        >
          <span className="font-semibold text-saie-text">{formatearSeccion(x)}</span>
          <span className="text-saie-muted">
            {x.sinAula ? 'Sin aula asignada' : formatearEspacios(x.espacios, 'largo')}
          </span>
          <span className="sm:justify-self-end">
            <BadgeEstado tono={estado.tono}>{estado.texto}</BadgeEstado>
          </span>
        </li>
      );
    })}
  </ul>
);

/**
 * Issue 3.60 — una declaración de no poder subir a pisos superiores. Muestra sus clases una por
 * una: pendiente, cuáles se moverán al piso 1; aprobada, dónde quedó cada una. Al aprobarla se
 * reasignan sus clases.
 */
export const DetalleDeclaracionAccesibilidad: React.FC<{
  solicitud: SolicitudAccesibilidadAdminDTO;
  onCambio: () => void;
}> = ({ solicitud: s, onCambio }) => {
  const accion = useAccion();
  const [aprobando, setAprobando] = useState(false);
  const [rechazando, setRechazando] = useState(false);
  const nombre = formatearNombre(s.alumno.nombre);
  const pendiente = s.estado === 'PENDIENTE';
  const fuera = s.secciones.filter((x) => x.fueraDePiso1 && !x.sinAula).length;
  const hasta = s.fechaFin ? (formatearFechaCivil(s.fechaFin) ?? s.fechaFin) : null;

  function terminar() {
    invalidarCacheCarga('accesibilidad');
    onCambio();
  }

  async function confirmarAprobacion() {
    const r = await accion.ejecutar(() => resolverAccesibilidad(s.id, { decision: 'APROBAR' }), {
      exito: (dto) => `Aprobada. ${dto.resultado ?? `Las clases de ${nombre} se reasignaron`}.`,
    });
    if (r?.ok) {
      setAprobando(false);
      terminar();
    }
  }

  async function confirmarRechazo(motivo: string) {
    const r = await accion.ejecutar(
      () => resolverAccesibilidad(s.id, { decision: 'RECHAZAR', motivo }),
      { exito: `Declaración de ${nombre} rechazada.` },
    );
    if (r?.ok) {
      setRechazando(false);
      terminar();
    }
  }

  // La frase que resume la tabla.
  const resumen =
    s.secciones.length === 0
      ? 'No tiene clases en el periodo vigente.'
      : pendiente
        ? fuera === 0
          ? 'Todas sus clases ya están en el piso 1; aprobarla las mantiene ahí en las próximas asignaciones.'
          : `${plural(fuera, 'clase se moverá', 'clases se moverán')} al piso 1.`
        : fuera === 0
          ? `${s.secciones.length === 1 ? 'Su clase quedó' : `Sus ${s.secciones.length} clases quedaron`} en el piso 1.`
          : `${plural(fuera, 'clase sigue', 'clases siguen')} fuera del piso 1: hay una alerta de accesibilidad.`;

  return (
    <EstructuraDetalle
      pendiente={pendiente}
      cita={{ quien: s.tipo === 'DOCENTE' ? 'el docente' : 'el alumno', texto: s.comentario }}
      resolucion={{ estado: s.estado, fecha: s.fechaResolucion }}
      acciones={
        <>
          <Boton variante="cancelar" tamano="sm" onClick={() => setRechazando(true)}>
            Rechazar
          </Boton>
          <Boton tamano="sm" onClick={() => setAprobando(true)}>
            Aprobar
          </Boton>
        </>
      }
      dialogos={
        <>
          <DialogoConfirmacion
            abierto={aprobando}
            titulo={`¿Aprobar la declaración de ${nombre}?`}
            descripcion="Sus clases tendrán prioridad en el piso 1 y se reasignan ahora. Si alguna no consigue el piso 1, quedará una alerta de accesibilidad."
            textoConfirmar="Sí, aprobar y reasignar"
            cargando={accion.cargando}
            textoCargando="Reasignando sus clases…"
            onConfirmar={confirmarAprobacion}
            onCancelar={() => setAprobando(false)}
          />
          {rechazando && (
            <DialogoRechazoSolicitud
              titulo={`¿Rechazar la declaración de ${nombre}?`}
              idBase={`accesibilidad-${s.id}`}
              destinatario="quien lo pidió"
              textoConfirmar="Rechazar la declaración"
              cargando={accion.cargando}
              onConfirmar={confirmarRechazo}
              onCancelar={() => setRechazando(false)}
            />
          )}
        </>
      }
    >
      {s.estado === 'RECHAZADA' ? (
        <>
          {s.motivoRechazo && (
            <LineaRoja etiqueta="Motivo del rechazo:">{s.motivoRechazo}</LineaRoja>
          )}
          <p className="m-0 text-sm text-saie-text">Sus clases siguen donde estaban.</p>
        </>
      ) : (
        <>
          <p
            className={`m-0 text-sm font-semibold ${
              !pendiente && fuera > 0 ? 'text-saie-danger-strong' : 'text-saie-text'
            }`}
          >
            {resumen}
          </p>
          {s.secciones.length > 0 && <TablaClases secciones={s.secciones} pendiente={pendiente} />}
          {hasta && (
            <p className="m-0 text-sm text-saie-muted">
              Es temporal: hasta el {hasta}. Ese día deja de tener prioridad y sus clases se
              reasignan.
            </p>
          )}
        </>
      )}
    </EstructuraDetalle>
  );
};

export default DetalleDeclaracionAccesibilidad;
