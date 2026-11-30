import React, { useEffect, useState } from 'react';
import DialogoRechazoSolicitud from '../DialogoRechazoSolicitud';
import { AntesDespues, EstructuraDetalle, LineaRoja } from './EstructuraDetalle';
import { Boton } from '../../ui/Boton';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { useAccion } from '../../../hooks/useAccion';
import { invalidarCacheCarga } from '../../../hooks/useCarga';
import { mensajeDeError } from '../../../services/errores';
import {
  resolverSolicitudLaboratorio,
  simularSolicitudLaboratorio,
} from '../../../services/fusionLaboratorio';
import type {
  DecisionLaboratorio,
  SimulacionLaboratorioDTO,
  SolicitudLaboratorioDTO,
} from '../../../types/fusionLaboratorio';
import { formatearEspacios, formatearNombre } from '../../../utils/etiquetas';
import { seccionesDeSolicitud, textoFranjas } from '../../../utils/fusionLaboratorio';

type Simulacion =
  | { estado: 'cargando' }
  | { estado: 'listo'; datos: SimulacionLaboratorioDTO }
  | { estado: 'error'; mensaje: string };

/** Una sección como está hoy: «Grupo 1 · Teoría: jue 08:00–09:00, en Aula 203 …». */
const LineaSeccion: React.FC<{
  nombre: string;
  seccion: ReturnType<typeof seccionesDeSolicitud>['origen'];
}> = ({ nombre, seccion }) => (
  <span className="block">
    <span className="font-semibold">{nombre}:</span> {textoFranjas(seccion.horarios)}
    {(seccion.espacios?.length ?? 0) > 0 &&
      `, en ${formatearEspacios(seccion.espacios ?? [], 'largo')}`}
  </span>
);

/**
 * DO-11 y DO-12 — un docente pide dictar todo su grupo en laboratorio o todo en teoría. Pendiente,
 * muestra el antes y el después: el después sale de una simulación (solo lee, no guarda), así que
 * al abrir la fila ya se sabe si hay lugar; si no lo hay, «Aprobar» queda deshabilitado.
 */
export const DetalleSolicitudLaboratorio: React.FC<{
  solicitud: SolicitudLaboratorioDTO;
  onCambio: () => void;
}> = ({ solicitud: s, onCambio }) => {
  const accion = useAccion();
  const [aprobando, setAprobando] = useState(false);
  const [rechazando, setRechazando] = useState(false);
  const pendiente = s.estado === 'PENDIENTE';
  const [simulacion, setSimulacion] = useState<Simulacion | null>(
    pendiente ? { estado: 'cargando' } : null,
  );
  const { origen, destino } = seccionesDeSolicitud(s);
  const aTeoria = s.sentido === 'A_TEORIA';
  const software = aTeoria ? (origen.software ?? []) : [];
  const titulo = `${formatearNombre(s.curso.nombre)} · Grupo ${s.grupo}`;
  const destinoTexto = aTeoria ? 'aula teórica' : 'laboratorio';
  // Con el tipo siempre explícito: el código de la teoría no lo dice («1» y no «1-LAB»).
  const nombreTeoria = `Grupo ${s.grupo} · Teoría`;
  const nombreLab = `Grupo ${s.grupo} · Laboratorio`;
  const nombreOrigen = aTeoria ? nombreLab : nombreTeoria;
  const nombreDestino = aTeoria ? nombreTeoria : nombreLab;
  const cabe = simulacion?.estado === 'listo' && simulacion.datos.cabe;

  // Al abrir una pendiente, se calcula dónde quedaría el grupo.
  useEffect(() => {
    if (!pendiente) return;
    let vigente = true;
    simularSolicitudLaboratorio(s.id)
      .then((datos) => vigente && setSimulacion({ estado: 'listo', datos }))
      .catch(
        (e: unknown) => vigente && setSimulacion({ estado: 'error', mensaje: mensajeDeError(e) }),
      );
    return () => {
      vigente = false;
    };
  }, [pendiente, s.id]);

  async function resolver(decision: DecisionLaboratorio) {
    const r = await accion.ejecutar(() => resolverSolicitudLaboratorio(s.id, decision), {
      exito: (dto) =>
        decision.decision === 'APROBAR'
          ? `Aprobada: ${titulo} queda todo en ${destinoTexto}. ${dto.resultado ?? 'La sección se reasignó'}.`
          : `Solicitud de ${titulo} rechazada.`,
    });
    if (!r?.ok) return;
    setAprobando(false);
    setRechazando(false);
    invalidarCacheCarga('solicitudes-laboratorio');
    onCambio();
  }

  const despues = (
    <>
      <span className="block">
        <span className="font-semibold">Todo en {destinoTexto}:</span>{' '}
        {textoFranjas([...destino.horarios, ...origen.horarios])}
      </span>
      <span className="block text-saie-muted">
        {simulacion?.estado === 'cargando' && 'Calculando dónde quedará…'}
        {simulacion?.estado === 'listo' &&
          simulacion.datos.cabe &&
          `${simulacion.datos.resultado}.`}
        {simulacion?.estado === 'error' && 'No se pudo calcular dónde quedará.'}
      </span>
      <span className="block text-saie-muted">{nombreOrigen} se retira.</span>
    </>
  );

  return (
    <EstructuraDetalle
      pendiente={pendiente}
      cita={{ quien: 'el docente', texto: s.justificacion }}
      resolucion={{ estado: s.estado, fecha: s.fechaResolucion }}
      acciones={
        <>
          <Boton variante="cancelar" tamano="sm" onClick={() => setRechazando(true)}>
            Rechazar
          </Boton>
          <Boton tamano="sm" disabled={!cabe} onClick={() => setAprobando(true)}>
            Aprobar
          </Boton>
        </>
      }
      dialogos={
        <>
          <DialogoConfirmacion
            abierto={aprobando}
            titulo={`¿Dictar todo en ${destinoTexto} para ${titulo}?`}
            descripcion={`${nombreOrigen} se retira y sus horas pasan a ${nombreDestino}. ${
              simulacion?.estado === 'listo' ? `${simulacion.datos.resultado}. ` : ''
            }Se avisará a los alumnos.`}
            confirmarDeshabilitado={!cabe}
            textoConfirmar="Sí, aprobar y reasignar"
            cargando={accion.cargando}
            textoCargando="Juntando y reasignando…"
            onConfirmar={() => resolver({ decision: 'APROBAR' })}
            onCancelar={() => setAprobando(false)}
          />
          {rechazando && (
            <DialogoRechazoSolicitud
              titulo={`¿Rechazar la solicitud de ${titulo}?`}
              idBase={`laboratorio-${s.id}`}
              destinatario="el docente"
              textoConfirmar="Rechazar la solicitud"
              cargando={accion.cargando}
              onConfirmar={(motivo) => resolver({ decision: 'RECHAZAR', motivo })}
              onCancelar={() => setRechazando(false)}
            />
          )}
        </>
      }
    >
      {pendiente && (
        <>
          <AntesDespues
            antes={
              <>
                <LineaSeccion nombre={nombreDestino} seccion={destino} />
                <LineaSeccion nombre={nombreOrigen} seccion={origen} />
              </>
            }
            despues={despues}
          />
          {simulacion?.estado === 'listo' && !simulacion.datos.cabe && (
            <LineaRoja etiqueta="No se puede aprobar:">
              {simulacion.datos.resultado}. Puedes rechazarla con ese motivo.
            </LineaRoja>
          )}
          {software.length > 0 && (
            <p className="m-0 text-sm text-saie-warning-strong">
              El curso pide {software.join(', ')}: en un aula teórica no habrá PCs.
            </p>
          )}
        </>
      )}
      {s.estado === 'APROBADA' && (
        <p className="m-0 text-sm text-saie-text">
          <span className="font-semibold">Todo en {destinoTexto}.</span>{' '}
          {s.resultado ? `${s.resultado}.` : ''}
        </p>
      )}
      {s.estado === 'RECHAZADA' && (
        <>
          {s.motivoRechazo && (
            <LineaRoja etiqueta="Motivo del rechazo:">{s.motivoRechazo}</LineaRoja>
          )}
          <p className="m-0 text-sm text-saie-text">El grupo sigue como estaba.</p>
        </>
      )}
    </EstructuraDetalle>
  );
};

export default DetalleSolicitudLaboratorio;
