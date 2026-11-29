import React, { useCallback, useState } from 'react';
import { RUTAS } from '../../config/rutas';
import {
  LineaResolucion,
  MotivoSolicitante,
  PestanasBandeja,
} from '../../components/admin/Bandeja';
import { listaDeBandeja, type EstadoBandeja } from '../../components/admin/bandejaEstado';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { CLASE_CAMPO, CLASE_ETIQUETA } from '../../components/ui/campos';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { ICONOS } from '../../components/ui/iconos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import {
  aprobarSolicitud,
  obtenerSolicitudes,
  rechazarSolicitud,
} from '../../services/solicitudesSoftware';
import type { SolicitudSoftwareDTO } from '../../types/solicitudesSoftware';
import { EfectoAprobacion } from '../../components/admin/EfectoAprobacion';
import type { ComparacionVersionSolicitud } from '../../services/solicitudesSoftware';
import { formatearFechaCorta } from '../../utils/fechas';
import { ESTADO_SOLICITUD, etiquetaCategoria, nombreConVersion } from '../../utils/solicitudes';

const MAX_MOTIVO = 500;

/** Una solicitud: qué se pide, quién y por qué, y cómo se resolvió. */
const TarjetaSolicitud: React.FC<{
  solicitud: SolicitudSoftwareDTO;
  onAprobar: (s: SolicitudSoftwareDTO) => void;
  onRechazar: (s: SolicitudSoftwareDTO) => void;
}> = ({ solicitud: s, onAprobar, onRechazar }) => {
  const estado = ESTADO_SOLICITUD[s.estado];
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="m-0 text-base font-bold text-saie-text">{nombreConVersion(s)}</h3>
          <p className="m-0 text-sm text-saie-muted">
            {etiquetaCategoria(s.categoria)} · pedido el {formatearFechaCorta(s.fechaSolicitud)}
          </p>
        </div>
        <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>
      </div>

      <dl className="m-0 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-sm text-saie-muted">Docente</dt>
          <dd className="m-0">
            {s.docente.nombre}{' '}
            <span className="text-sm text-saie-muted">({s.docente.codigoDocente})</span>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-saie-muted">Sección</dt>
          <dd className="m-0">
            {s.seccion
              ? `${s.seccion.codigoCurso} · ${s.seccion.codigoSeccion} — ${s.seccion.nombreCurso}`
              : 'No indica una sección'}
            {s.seccion && (
              <span className="block text-sm text-saie-muted">
                {textoDocenteSeccion(s.seccion.docenteSeccion, s.docente.id)}
              </span>
            )}
          </dd>
        </div>
      </dl>

      <MotivoSolicitante quien="docente" texto={s.justificacion} />

      {s.estado === 'PENDIENTE' && s.software && (
        <p className="m-0 text-sm text-saie-text">
          Ya está en el catálogo: pide agregarlo como requisito de la sección.
        </p>
      )}
      {s.estado === 'PENDIENTE' && !s.software && otrasVersiones(s).length > 0 && (
        <p className="m-0 rounded-lg bg-saie-warning-soft px-3 py-2 text-sm text-saie-warning-strong">
          <span className="font-semibold">En el catálogo ya hay </span>
          {otrasVersiones(s)
            .map(
              (o) =>
                `${nombreConVersion(o)} (${
                  o.laboratorios ? `en ${o.laboratorios} lab.` : 'sin instalar'
                })`,
            )
            .join(', ')}
          . Al aprobar puedes usar esa entrada en vez de crear otra.
        </p>
      )}

      {s.estado !== 'PENDIENTE' && (
        <LineaResolucion estado={s.estado} fecha={s.fechaResolucion} motivo={s.motivoRechazo} />
      )}
      {s.estado === 'APROBADA' && (
        <p className="m-0 text-sm text-saie-muted">
          Ya está en el catálogo. Instalarlo en un laboratorio es un paso aparte.
        </p>
      )}

      {s.estado === 'PENDIENTE' && (
        <div className="flex flex-wrap gap-2">
          <Boton tamano="sm" onClick={() => onAprobar(s)}>
            Aprobar
          </Boton>
          <Boton variante="cancelar" tamano="sm" onClick={() => onRechazar(s)}>
            Rechazar
          </Boton>
        </div>
      )}
    </li>
  );
};

/** DO-09: las entradas del catálogo con el mismo nombre que la pedida. */
function otrasVersiones(s: SolicitudSoftwareDTO) {
  return (s.mismoNombre ?? []).filter((o) => o.id !== s.software?.id);
}

/** F-03: de quién es la sección pedida (desde F-03 es siempre la del propio docente). */
function textoDocenteSeccion(
  docenteSeccion: { id: string; nombre: string } | null | undefined,
  solicitanteId: string,
): string {
  if (!docenteSeccion) return 'Sección sin docente asignado';
  if (docenteSeccion.id === solicitanteId) return 'Sección del mismo docente';
  return `Sección de otro docente: ${docenteSeccion.nombre}`;
}

/**
 * Solicitudes de software de los docentes (Issue 4.29). Coordinación aprueba —se crea la fila en el
 * catálogo, sin instalarla en ningún laboratorio— o rechaza con un motivo obligatorio.
 */
export const SolicitudesSoftwareAdminPage: React.FC = () => {
  const [vista, setVista] = useState<EstadoBandeja>('PENDIENTES');
  const [aprobando, setAprobando] = useState<SolicitudSoftwareDTO | null>(null);
  const [agregarASeccion, setAgregarASeccion] = useState(false);
  const [comparacion, setComparacion] = useState<ComparacionVersionSolicitud>('CUALQUIERA');
  // DO-09: '' = crear la entrada pedida; un id = usar esa entrada del catálogo.
  const [usarExistente, setUsarExistente] = useState('');
  const [rechazando, setRechazando] = useState<SolicitudSoftwareDTO | null>(null);
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const accion = useAccion();

  // D-02: se cargan todas una vez y se reparten en Pendientes · Resueltas · Todas.
  const cargar = useCallback(() => obtenerSolicitudes(), []);
  const { datos, cargando, error, recargar, deOtraConsulta } = useCarga(cargar, {
    clave: 'solicitudes:TODAS',
  });
  const todas = datos?.items ?? [];
  const pendientes = todas.filter((s) => s.estado === 'PENDIENTE');
  const resueltas = todas.filter((s) => s.estado !== 'PENDIENTE');
  const solicitudes = listaDeBandeja(vista, pendientes, resueltas);

  function abrirAprobacion(s: SolicitudSoftwareDTO) {
    setAprobando(s);
    // Si pidió un programa del catálogo, lo que quiere es tenerlo como requisito de su sección.
    setAgregarASeccion(Boolean(s.software && s.seccion));
    setComparacion('CUALQUIERA');
    setUsarExistente('');
  }

  function abrirRechazo(s: SolicitudSoftwareDTO) {
    setRechazando(s);
    setMotivo('');
    setErrorMotivo(null);
  }

  async function confirmarAprobacion() {
    if (!aprobando) return;
    const resultado = await accion.ejecutar(
      () =>
        aprobarSolicitud(aprobando.id, {
          agregarASeccion,
          comparacionVersion: comparacion,
          ...(usarExistente && { softwareExistenteId: usarExistente }),
        }),
      {
        exito: (r) =>
          r.agregadaASeccion
            ? `«${nombreConVersion(aprobando)}» está en el catálogo y quedó como requerimiento de la sección. Si ningún laboratorio lo tiene, Jefatura lo verá en «Por instalar».`
            : `«${nombreConVersion(aprobando)}» está en el catálogo. Falta instalarlo en un laboratorio.`,
      },
    );
    if (resultado?.ok) {
      setAprobando(null);
      invalidarCacheCarga('solicitudes');
      recargar();
    }
  }

  async function confirmarRechazo() {
    if (!rechazando) return;
    const texto = motivo.trim();
    if (!texto) {
      setErrorMotivo('Escribe el motivo del rechazo: el docente lo verá.');
      return;
    }
    const resultado = await accion.ejecutar(() => rechazarSolicitud(rechazando.id, texto), {
      exito: `Solicitud de «${nombreConVersion(rechazando)}» rechazada.`,
    });
    if (resultado?.ok) {
      setRechazando(null);
      invalidarCacheCarga('solicitudes');
      recargar();
    }
  }

  return (
    <LayoutAdmin
      volverA={{ to: RUTAS.softwareAdmin, etiqueta: 'Volver al catálogo' }}
      titulo="Solicitudes de software"
      subtitulo="Qué software piden los docentes y qué se resolvió"
      acciones={
        <Boton
          variante="secundario"
          onClick={recargar}
          cargando={cargando}
          textoCargando="Actualizando…"
        >
          Actualizar datos
        </Boton>
      }
    >
      <PestanasBandeja
        valor={vista}
        onCambiar={setVista}
        pendientes={pendientes.length}
        resueltas={resueltas.length}
        etiqueta="Estado de las solicitudes de software"
      />

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null && !deOtraConsulta}>
        {cargando && (!datos || deOtraConsulta) ? (
          <EsqueletoCarga texto="Cargando solicitudes…" />
        ) : solicitudes.length === 0 ? (
          <EstadoVacio
            titulo={vista === 'PENDIENTES' ? 'No hay solicitudes pendientes' : 'Sin solicitudes'}
            icono={ICONOS.portapapeles}
            descripcion={
              vista === 'PENDIENTES'
                ? 'Cuando un docente pida un software que no está en el catálogo, aparecerá aquí.'
                : 'No hay solicitudes con este estado.'
            }
          />
        ) : (
          <ul className="saie-stagger m-0 flex list-none flex-col gap-3 p-0">
            {solicitudes.map((s) => (
              <TarjetaSolicitud
                key={s.id}
                solicitud={s}
                onAprobar={abrirAprobacion}
                onRechazar={abrirRechazo}
              />
            ))}
          </ul>
        )}
      </ZonaActualizable>

      <DialogoConfirmacion
        abierto={aprobando !== null}
        titulo={`¿Aprobar «${aprobando ? nombreConVersion(aprobando) : ''}»?`}
        descripcion={
          <span className="flex flex-col gap-3">
            <span>
              {aprobando?.software
                ? 'Ya está en el catálogo. Aprobarlo no lo instala en ningún laboratorio: eso lo hace Jefatura aparte.'
                : 'Se agrega al catálogo de software. Aprobarlo no lo instala en ningún laboratorio: eso lo hace Jefatura aparte.'}
            </span>
            {/* DO-09: no crear una segunda entrada del mismo programa sin verla junto a la primera. */}
            {aprobando && !aprobando.software && otrasVersiones(aprobando).length > 0 && (
              <fieldset className="m-0 flex flex-col gap-2 border-0 p-0 text-sm">
                <legend className={`${CLASE_ETIQUETA} mb-1`}>
                  En el catálogo ya está {aprobando.nombre}
                </legend>
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="entrada-catalogo"
                    checked={usarExistente === ''}
                    onChange={() => setUsarExistente('')}
                    className="mt-0.5 h-5 w-5 accent-saie-primary"
                  />
                  <span>Crear la entrada nueva {nombreConVersion(aprobando)}</span>
                </label>
                {otrasVersiones(aprobando).map((o) => (
                  <label key={o.id} className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="entrada-catalogo"
                      checked={usarExistente === o.id}
                      onChange={() => setUsarExistente(o.id)}
                      className="mt-0.5 h-5 w-5 accent-saie-primary"
                    />
                    <span>
                      Usar {nombreConVersion(o)}, que ya está en el catálogo (
                      {o.laboratorios
                        ? `instalado en ${o.laboratorios} laboratorios`
                        : 'sin instalar'}
                      )
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            {aprobando?.seccion && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={agregarASeccion}
                  onChange={(e) => setAgregarASeccion(e.target.checked)}
                  className="mt-0.5 h-5 w-5 accent-saie-primary"
                />
                <span>
                  Añadirlo también a los requerimientos de la sección{' '}
                  <strong>
                    {aprobando.seccion.codigoCurso} · {aprobando.seccion.codigoSeccion}
                  </strong>{' '}
                  (
                  {textoDocenteSeccion(
                    aprobando.seccion.docenteSeccion,
                    aprobando.docente.id,
                  ).toLowerCase()}
                  )
                </span>
              </label>
            )}
            {/* F-08: la misma regla de versión que la edición manual, elegible al aprobar. */}
            {aprobando?.seccion && agregarASeccion && aprobando.version && (
              <label className="flex flex-col gap-1 text-sm">
                <span className={CLASE_ETIQUETA}>Versión que sirve</span>
                <select
                  value={comparacion}
                  onChange={(e) => setComparacion(e.target.value as ComparacionVersionSolicitud)}
                  className={CLASE_CAMPO}
                >
                  <option value="CUALQUIERA">Cualquier versión de {aprobando.nombre}</option>
                  <option value="MINIMA">{aprobando.version} o superior</option>
                  <option value="EXACTA">Exactamente {aprobando.version}</option>
                </select>
              </label>
            )}
            {/* F-08: el efecto en la sección, antes de confirmar. */}
            {aprobando?.seccion && agregarASeccion && (
              <EfectoAprobacion
                solicitudId={aprobando.id}
                comparacion={aprobando.version ? comparacion : 'CUALQUIERA'}
              />
            )}
          </span>
        }
        textoConfirmar="Sí, aprobar la solicitud"
        cargando={accion.cargando}
        textoCargando="Aprobando…"
        onConfirmar={confirmarAprobacion}
        onCancelar={() => setAprobando(null)}
      />

      <DialogoConfirmacion
        abierto={rechazando !== null}
        titulo={`¿Rechazar «${rechazando ? nombreConVersion(rechazando) : ''}»?`}
        variante="peligro"
        descripcion={
          <span className="flex flex-col gap-2">
            <label htmlFor="motivo-rechazo" className={CLASE_ETIQUETA}>
              Motivo del rechazo (obligatorio)
            </label>
            <textarea
              id="motivo-rechazo"
              value={motivo}
              maxLength={MAX_MOTIVO}
              rows={3}
              onChange={(e) => {
                setMotivo(e.target.value);
                setErrorMotivo(null);
              }}
              aria-invalid={errorMotivo ? true : undefined}
              aria-describedby={errorMotivo ? 'error-motivo' : undefined}
              className={`${CLASE_CAMPO} py-2`}
            />
            {errorMotivo && (
              <span id="error-motivo" role="alert" className="text-sm text-saie-danger-strong">
                {errorMotivo}
              </span>
            )}
          </span>
        }
        textoConfirmar="Rechazar la solicitud"
        cargando={accion.cargando}
        textoCargando="Rechazando…"
        onConfirmar={confirmarRechazo}
        onCancelar={() => setRechazando(null)}
      />
    </LayoutAdmin>
  );
};

export default SolicitudesSoftwareAdminPage;
