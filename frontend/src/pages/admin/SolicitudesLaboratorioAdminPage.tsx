import React, { useRef, useState } from 'react';
import {
  obtenerSolicitudesLaboratorio,
  resolverSolicitudLaboratorio,
  simularSolicitudLaboratorio,
} from '../../services/fusionLaboratorio';
import { mensajeDeError } from '../../services/errores';
import { Aviso } from '../../components/ui/Aviso';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { useAccion } from '../../hooks/useAccion';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import DialogoRechazoSolicitud from '../../components/admin/DialogoRechazoSolicitud';
import BandejaClasesEnFecha from '../../components/admin/BandejaClasesEnFecha';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { ICONOS } from '../../components/ui/iconos';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import type { OpcionSegmentada } from '../../components/ui/SelectorSegmentado';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import type {
  DecisionLaboratorio,
  SimulacionLaboratorioDTO,
  SolicitudLaboratorioDTO,
} from '../../types/fusionLaboratorio';
import { formatearFechaCorta } from '../../utils/fechas';
import {
  PEDIDO_SENTIDO,
  seccionesDeSolicitud,
  textoFranjas,
  tituloSolicitudLaboratorio,
} from '../../utils/fusionLaboratorio';
import { formatearEspacios } from '../../utils/etiquetas';
import { ESTADO_SOLICITUD } from '../../utils/solicitudes';

type Vista = 'pendientes' | 'resueltas';

const CLAVE = 'solicitudes-laboratorio';

/** Cómo quedó una solicitud resuelta: el horario y resultado, o el motivo del rechazo. */
function resumenResuelta(s: SolicitudLaboratorioDTO): string {
  if (s.estado !== 'APROBADA') return `Motivo del rechazo: ${s.motivoRechazo ?? '—'}`;
  const { destino } = seccionesDeSolicitud(s);
  const franjas = textoFranjas(destino.horarios);
  const resultado = s.resultado ? ` Resultado: ${s.resultado}.` : '';
  return `${PEDIDO_SENTIDO[s.sentido]}. Sección ${destino.codigoSeccion}: ${franjas}.${resultado}`;
}

/** DO-11: qué se pide y qué pasa al aprobar: lo que se retira, lo que recibe y lo que se libera. */
const EfectoDeAprobar: React.FC<{ solicitud: SolicitudLaboratorioDTO }> = ({ solicitud: s }) => {
  const { origen, destino } = seccionesDeSolicitud(s);
  const nombre = (esLab: boolean) => (esLab ? 'Laboratorio' : 'Teoría');
  const aTeoria = s.sentido === 'A_TEORIA';
  const software = aTeoria ? (origen.software ?? []) : [];
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm">
        <span className="font-semibold">Pedido:</span> {PEDIDO_SENTIDO[s.sentido]}
      </p>
      <dl className="m-0 grid grid-cols-1 gap-2 rounded-lg bg-saie-canvas p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold text-saie-muted">
            {nombre(aTeoria)} (sección {origen.codigoSeccion}) — se retira
          </dt>
          <dd className="m-0">{textoFranjas(origen.horarios)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-saie-muted">
            {nombre(!aTeoria)} (sección {destino.codigoSeccion}) — recibe todo
          </dt>
          <dd className="m-0">{textoFranjas([...destino.horarios, ...origen.horarios])}</dd>
        </div>
      </dl>
      {(origen.espacios?.length ?? 0) > 0 && (
        <p className="m-0 text-sm">
          <span className="font-semibold">Libera:</span>{' '}
          {formatearEspacios(origen.espacios ?? [], 'largo')} ({textoFranjas(origen.horarios)}).
        </p>
      )}
      {software.length > 0 && (
        <Aviso tono="advertencia">
          El curso pide {software.join(', ')}; en un aula teórica no habrá PCs.
        </Aviso>
      )}
    </div>
  );
};

const TarjetaSolicitud: React.FC<{
  solicitud: SolicitudLaboratorioDTO;
  onAprobar?: (s: SolicitudLaboratorioDTO) => void;
  onRechazar?: (s: SolicitudLaboratorioDTO) => void;
}> = ({ solicitud: s, onAprobar, onRechazar }) => {
  const estado = ESTADO_SOLICITUD[s.estado];
  const pendiente = s.estado === 'PENDIENTE';
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="m-0 text-base font-bold text-saie-text">
            {tituloSolicitudLaboratorio(s)}
            <span className="font-normal text-saie-muted"> · {s.curso.nombre}</span>
          </h3>
          <p className="m-0 text-sm text-saie-muted">
            {s.docente.nombre} ({s.docente.codigoDocente}) · periodo {s.periodo} ·{' '}
            {pendiente
              ? `la envió el ${formatearFechaCorta(s.fechaSolicitud)}`
              : `resuelta el ${formatearFechaCorta(s.fechaResolucion ?? s.fechaSolicitud)}`}
          </p>
        </div>
        <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>
      </div>

      <p className="m-0 text-sm text-saie-text">{s.justificacion}</p>

      {pendiente ? (
        <EfectoDeAprobar solicitud={s} />
      ) : (
        <p className="m-0 text-sm text-saie-text">{resumenResuelta(s)}</p>
      )}

      {pendiente && onAprobar && onRechazar && (
        <footer className="flex flex-wrap justify-end gap-2 border-t border-saie-divider pt-3">
          <Boton variante="cancelar" tamano="sm" onClick={() => onRechazar(s)}>
            Rechazar
          </Boton>
          <Boton tamano="sm" onClick={() => onAprobar(s)}>
            Aprobar
          </Boton>
        </footer>
      )}
    </li>
  );
};

/**
 * «Solicitudes de aula» (Issue 7.17, DO-11 y DO-12): las clases de un solo día y los cambios de
 * tipo de aula. Los docentes piden juntar la teoría y el laboratorio
 * de un grupo en un solo tipo de aula. Al aprobarlo, las franjas de una sección pasan a la otra, la
 * primera se retira y libera su espacio, y la otra se reasigna con un mismo espacio en todas sus
 * franjas. Se avisa a los alumnos por Telegram.
 */
export const SolicitudesLaboratorioAdminPage: React.FC = () => {
  const { datos, cargando, error, recargar } = useCarga(obtenerSolicitudesLaboratorio, {
    clave: CLAVE,
  });
  const accion = useAccion();
  const [vista, setVista] = useState<Vista>('pendientes');
  // La solicitud sobre la que se está confirmando la aprobación o escribiendo el rechazo.
  const [aprobando, setAprobando] = useState<SolicitudLaboratorioDTO | null>(null);
  const [rechazando, setRechazando] = useState<SolicitudLaboratorioDTO | null>(null);
  // AC-01: antes de aprobar se simula dónde quedará el grupo; sin lugar, no se puede aprobar.
  const [simulacion, setSimulacion] = useState<
    | { estado: 'cargando' }
    | { estado: 'listo'; datos: SimulacionLaboratorioDTO }
    | { estado: 'error'; mensaje: string }
    | null
  >(null);

  const ultimaSimulacion = useRef<string | null>(null);

  /** Abre el diálogo de aprobación y calcula, sin guardar nada, dónde quedará el grupo. */
  function abrirAprobacion(s: SolicitudLaboratorioDTO) {
    setAprobando(s);
    setSimulacion({ estado: 'cargando' });
    ultimaSimulacion.current = s.id;
    simularSolicitudLaboratorio(s.id)
      .then((datos) => {
        if (ultimaSimulacion.current === s.id) setSimulacion({ estado: 'listo', datos });
      })
      .catch((e: unknown) => {
        if (ultimaSimulacion.current === s.id) {
          setSimulacion({ estado: 'error', mensaje: mensajeDeError(e) });
        }
      });
  }

  function cerrarAprobacion() {
    ultimaSimulacion.current = null;
    setAprobando(null);
    setSimulacion(null);
  }

  const puedeAprobar = simulacion?.estado === 'listo' && simulacion.datos.cabe;

  const pendientes = datos?.pendientes ?? [];
  const resueltas = datos?.resueltas ?? [];
  const lista = vista === 'pendientes' ? pendientes : resueltas;
  const opcionesVista: OpcionSegmentada<Vista>[] = [
    { valor: 'pendientes', etiqueta: `Pendientes (${pendientes.length})` },
    { valor: 'resueltas', etiqueta: `Resueltas (${resueltas.length})` },
  ];

  /** Aprueba o rechaza la solicitud abierta; al terminar cierra el diálogo y recarga la lista. */
  async function resolver(decision: DecisionLaboratorio) {
    const s = decision.decision === 'APROBAR' ? aprobando : rechazando;
    if (!s) return;
    const r = await accion.ejecutar(() => resolverSolicitudLaboratorio(s.id, decision), {
      exito: (dto) =>
        decision.decision === 'APROBAR'
          ? `Aprobada. ${dto.resultado ?? 'La sección se reasignó'}.`
          : `Solicitud de ${tituloSolicitudLaboratorio(s)} rechazada.`,
    });
    if (!r?.ok) return;
    cerrarAprobacion();
    setRechazando(null);
    invalidarCacheCarga(CLAVE);
    recargar();
  }

  const renderLista = (): React.ReactNode => {
    if (cargando && !datos) return <EsqueletoCarga texto="Cargando solicitudes…" />;
    if (!datos) return null;
    if (lista.length === 0) {
      return (
        <EstadoVacio
          titulo={
            vista === 'pendientes'
              ? 'No hay solicitudes pendientes'
              : 'Aún no hay solicitudes resueltas'
          }
          icono={ICONOS.monitor}
          descripcion={
            vista === 'pendientes'
              ? 'Cuando un docente pida cambiar el tipo de aula, aparecerá aquí.'
              : 'Las solicitudes que apruebes o rechaces aparecerán aquí.'
          }
        />
      );
    }
    return (
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {lista.map((s) => (
          <TarjetaSolicitud
            key={s.id}
            solicitud={s}
            onAprobar={abrirAprobacion}
            onRechazar={setRechazando}
          />
        ))}
      </ul>
    );
  };

  return (
    <LayoutAdmin
      titulo="Solicitudes de aula"
      subtitulo="Docentes que piden cambiar el aula de sus clases"
      acciones={
        <Boton
          onClick={recargar}
          variante="secundario"
          cargando={cargando}
          textoCargando="Actualizando…"
        >
          Actualizar datos
        </Boton>
      }
    >
      <BandejaClasesEnFecha />

      <h2 className="m-0 text-lg font-bold">Cambios de tipo de aula</h2>
      <SelectorSegmentado
        etiquetaGrupo="Estado de las solicitudes"
        className="self-start"
        opciones={opcionesVista}
        valor={vista}
        onCambiar={setVista}
      />

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null}>{renderLista()}</ZonaActualizable>

      <DialogoConfirmacion
        abierto={aprobando !== null}
        titulo={`¿Aprobar «${aprobando ? PEDIDO_SENTIDO[aprobando.sentido].toLowerCase() : ''}» para ${aprobando ? tituloSolicitudLaboratorio(aprobando) : ''}?`}
        descripcion={
          <div className="flex flex-col gap-3">
            <p className="m-0">
              {aprobando?.sentido === 'A_TEORIA'
                ? 'Las franjas del laboratorio pasarán a su teoría, el laboratorio se retirará y quedará libre, y la teoría se reasignará con una misma aula en todas sus franjas.'
                : 'Las franjas de la teoría pasarán a su laboratorio, la teoría se retirará y liberará su aula, y el laboratorio se reasignará con un mismo espacio en todas sus franjas.'}{' '}
              Se avisará a los alumnos.
            </p>
            {simulacion?.estado === 'cargando' && (
              <p className="m-0 text-saie-muted" role="status">
                Calculando dónde quedará el grupo…
              </p>
            )}
            {simulacion?.estado === 'listo' &&
              (simulacion.datos.cabe ? (
                <Aviso tono="info">{simulacion.datos.resultado}.</Aviso>
              ) : (
                <Aviso tono="advertencia">
                  <strong>No se puede aprobar todavía:</strong> {simulacion.datos.resultado}. El
                  grupo conservaría sus aulas actuales; puedes rechazar la solicitud con ese motivo.
                </Aviso>
              ))}
            {simulacion?.estado === 'error' && (
              <Aviso tono="error">
                No pudimos calcular dónde quedará el grupo. {simulacion.mensaje}
              </Aviso>
            )}
          </div>
        }
        confirmarDeshabilitado={!puedeAprobar}
        textoConfirmar="Sí, aprobar y reasignar"
        cargando={accion.cargando}
        textoCargando="Juntando y reasignando…"
        onConfirmar={() => resolver({ decision: 'APROBAR' })}
        onCancelar={cerrarAprobacion}
      />

      {rechazando && (
        <DialogoRechazoSolicitud
          titulo={`¿Rechazar la solicitud de ${tituloSolicitudLaboratorio(rechazando)}?`}
          idBase="laboratorio"
          destinatario="el docente"
          textoConfirmar="Rechazar la solicitud"
          cargando={accion.cargando}
          onConfirmar={(motivo) => resolver({ decision: 'RECHAZAR', motivo })}
          onCancelar={() => setRechazando(null)}
        />
      )}
    </LayoutAdmin>
  );
};

export default SolicitudesLaboratorioAdminPage;
