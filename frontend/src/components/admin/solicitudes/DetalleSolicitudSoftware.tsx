import React, { useState } from 'react';
import { EstructuraDetalle, LineaRoja } from './EstructuraDetalle';
import { EfectoAprobacion } from '../EfectoAprobacion';
import { Boton } from '../../ui/Boton';
import { CLASE_CAMPO_TEXTO, CLASE_ETIQUETA } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { Desplegable } from '../../ui/Desplegable';
import { useAccion } from '../../../hooks/useAccion';
import { invalidarCacheCarga } from '../../../hooks/useCarga';
import {
  aprobarSolicitud,
  rechazarSolicitud,
  type ComparacionVersionSolicitud,
} from '../../../services/solicitudesSoftware';
import type { SolicitudSoftwareDTO } from '../../../types/solicitudesSoftware';
import { formatearNombre, formatearSeccion } from '../../../utils/etiquetas';
import { nombreConVersion } from '../../../utils/solicitudes';
import { plural } from '../../../utils/texto';

/** El nombre de un programa, en negrita (en vez de entre comillas). */
const Programa: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <strong className="font-semibold">{children}</strong>
);

const MAX_MOTIVO = 500;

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
  return `Sección de otro docente: ${formatearNombre(docenteSeccion.nombre)}`;
}

/**
 * Issue 4.29 — una solicitud de software de un docente, desplegada: primero qué pasa si se aprueba,
 * después para qué sección y el motivo, y las acciones. Aprobar crea la fila en el catálogo (sin
 * instalarla en ningún laboratorio); rechazar pide un motivo obligatorio. Los diálogos viven aquí.
 */
export const DetalleSolicitudSoftware: React.FC<{
  solicitud: SolicitudSoftwareDTO;
  /** Se aprobó o rechazó: hay que volver a pedir la lista. */
  onCambio: () => void;
}> = ({ solicitud: s, onCambio }) => {
  const accion = useAccion();
  const [aprobando, setAprobando] = useState(false);
  const [agregarASeccion, setAgregarASeccion] = useState(false);
  const [comparacion, setComparacion] = useState<ComparacionVersionSolicitud>('CUALQUIERA');
  // DO-09: '' = crear la entrada pedida; un id = usar esa entrada del catálogo.
  const [usarExistente, setUsarExistente] = useState('');
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const nombre = nombreConVersion(s);
  const pendiente = s.estado === 'PENDIENTE';

  function abrirAprobacion() {
    // Lo pide para su sección: lo natural es que quede como requisito de ella (se puede desmarcar).
    setAgregarASeccion(Boolean(s.seccion));
    setComparacion('CUALQUIERA');
    setUsarExistente('');
    setAprobando(true);
  }

  async function confirmarAprobacion() {
    const resultado = await accion.ejecutar(
      () =>
        aprobarSolicitud(s.id, {
          agregarASeccion,
          comparacionVersion: comparacion,
          ...(usarExistente && { softwareExistenteId: usarExistente }),
        }),
      {
        exito: (r) =>
          r.agregadaASeccion
            ? `${nombre} está en el catálogo y quedó como requisito de la sección. Si ningún laboratorio lo tiene, Jefatura lo verá en sus Pendientes.`
            : `${nombre} está en el catálogo. Falta instalarlo en un laboratorio.`,
      },
    );
    if (resultado?.ok) {
      setAprobando(false);
      invalidarCacheCarga('solicitudes');
      onCambio();
    }
  }

  async function confirmarRechazo() {
    const texto = motivo.trim();
    if (!texto) {
      setErrorMotivo('Escribe el motivo del rechazo: el docente lo verá.');
      return;
    }
    const resultado = await accion.ejecutar(() => rechazarSolicitud(s.id, texto), {
      exito: `Solicitud de ${nombre} rechazada.`,
    });
    if (resultado?.ok) {
      setRechazando(false);
      invalidarCacheCarga('solicitudes');
      onCambio();
    }
  }

  const yaHay = pendiente && !s.software ? otrasVersiones(s) : [];

  return (
    <EstructuraDetalle
      pendiente={pendiente}
      cita={{ quien: 'el docente', texto: s.justificacion }}
      resolucion={{ estado: s.estado, fecha: s.fechaResolucion }}
      acciones={
        <>
          <Boton
            variante="cancelar"
            tamano="sm"
            onClick={() => {
              setMotivo('');
              setErrorMotivo(null);
              setRechazando(true);
            }}
          >
            Rechazar
          </Boton>
          <Boton tamano="sm" onClick={abrirAprobacion}>
            Aprobar
          </Boton>
        </>
      }
      dialogos={
        <>
          <DialogoConfirmacion
            abierto={aprobando}
            titulo={`¿Aprobar ${nombre}?`}
            descripcion={
              <span className="flex flex-col gap-3">
                <span>
                  {s.software
                    ? 'Ya está en el catálogo. Aprobarlo no lo instala en ningún laboratorio: eso lo hace Jefatura aparte.'
                    : 'Se agrega al catálogo de software. Aprobarlo no lo instala en ningún laboratorio: eso lo hace Jefatura aparte.'}
                </span>
                {/* DO-09: no crear una segunda entrada del mismo programa sin verla junto a la primera. */}
                {!s.software && otrasVersiones(s).length > 0 && (
                  <fieldset className="m-0 flex flex-col gap-2 border-0 p-0 text-sm">
                    <legend className={`${CLASE_ETIQUETA} mb-1`}>
                      En el catálogo ya está {s.nombre}
                    </legend>
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        name={`entrada-catalogo-${s.id}`}
                        checked={usarExistente === ''}
                        onChange={() => setUsarExistente('')}
                        className="mt-0.5 h-4 w-4 accent-saie-primary"
                      />
                      <span>Crear la entrada nueva {nombre}</span>
                    </label>
                    {otrasVersiones(s).map((o) => (
                      <label key={o.id} className="flex items-start gap-2">
                        <input
                          type="radio"
                          name={`entrada-catalogo-${s.id}`}
                          checked={usarExistente === o.id}
                          onChange={() => setUsarExistente(o.id)}
                          className="mt-0.5 h-4 w-4 accent-saie-primary"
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
                {s.seccion && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={agregarASeccion}
                      onChange={(e) => setAgregarASeccion(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-saie-primary"
                    />
                    <span>
                      Añadirlo también a los requerimientos de la sección{' '}
                      <strong>{formatearSeccion(s.seccion)}</strong> (
                      {textoDocenteSeccion(s.seccion.docenteSeccion, s.docente.id).toLowerCase()})
                    </span>
                  </label>
                )}
                {/* F-08: la misma regla de versión que la edición manual, elegible al aprobar. */}
                {s.seccion && agregarASeccion && s.version && (
                  <Desplegable
                    etiqueta="Versión que sirve"
                    valor={comparacion}
                    onCambiar={(v) => setComparacion(v as ComparacionVersionSolicitud)}
                    opciones={[
                      { valor: 'CUALQUIERA', etiqueta: `Cualquier versión de ${s.nombre}` },
                      { valor: 'MINIMA', etiqueta: `${s.version} o superior` },
                      { valor: 'EXACTA', etiqueta: `Exactamente ${s.version}` },
                    ]}
                  />
                )}
                {/* F-08: el efecto en la sección, antes de confirmar. */}
                {s.seccion && agregarASeccion && aprobando && (
                  <EfectoAprobacion
                    solicitudId={s.id}
                    comparacion={s.version ? comparacion : 'CUALQUIERA'}
                  />
                )}
              </span>
            }
            textoConfirmar="Sí, aprobar la solicitud"
            cargando={accion.cargando}
            textoCargando="Aprobando…"
            onConfirmar={confirmarAprobacion}
            onCancelar={() => setAprobando(false)}
          />

          <DialogoConfirmacion
            abierto={rechazando}
            titulo={`¿Rechazar ${nombre}?`}
            variante="peligro"
            descripcion={
              <span className="flex flex-col gap-2">
                <label htmlFor={`motivo-rechazo-${s.id}`} className={CLASE_ETIQUETA}>
                  Motivo del rechazo (obligatorio)
                </label>
                <textarea
                  id={`motivo-rechazo-${s.id}`}
                  value={motivo}
                  maxLength={MAX_MOTIVO}
                  rows={3}
                  onChange={(e) => {
                    setMotivo(e.target.value);
                    setErrorMotivo(null);
                  }}
                  aria-invalid={errorMotivo ? true : undefined}
                  aria-describedby={errorMotivo ? `error-motivo-${s.id}` : undefined}
                  className={CLASE_CAMPO_TEXTO}
                />
                {errorMotivo && (
                  <span
                    id={`error-motivo-${s.id}`}
                    role="alert"
                    className="text-sm text-saie-danger-strong"
                  >
                    {errorMotivo}
                  </span>
                )}
              </span>
            }
            textoConfirmar="Rechazar la solicitud"
            cargando={accion.cargando}
            textoCargando="Rechazando…"
            onConfirmar={confirmarRechazo}
            onCancelar={() => setRechazando(false)}
          />
        </>
      }
    >
      {pendiente && (
        <>
          <p className="m-0 text-sm font-semibold text-saie-text">
            {s.seccion ? (
              <>
                {formatearSeccion(s.seccion)} necesitará <Programa>{nombre}</Programa> en sus
                clases.
              </>
            ) : (
              <>
                <Programa>{nombre}</Programa> entra al catálogo, sin que ninguna sección lo pida
                todavía.
              </>
            )}
          </p>
          {/* F-08: lo que eso implica: qué laboratorios lo tienen y si Jefatura debe instalarlo. */}
          {s.seccion && <EfectoAprobacion solicitudId={s.id} comparacion="CUALQUIERA" />}
          {yaHay.length > 0 && (
            <p className="m-0 text-sm text-saie-muted">
              En el catálogo ya está{' '}
              {yaHay
                .map(
                  (o) =>
                    `${nombreConVersion(o)} (${
                      o.laboratorios
                        ? `en ${plural(o.laboratorios, 'laboratorio', 'laboratorios')}`
                        : 'sin instalar'
                    })`,
                )
                .join(', ')}
              : al aprobar puedes usar esa entrada en vez de crear otra.
            </p>
          )}
        </>
      )}
      {s.estado === 'APROBADA' && (
        <p className="m-0 text-sm text-saie-text">
          <Programa>{nombre}</Programa> está en el catálogo de software
          {s.seccion ? `, pedido para ${formatearSeccion(s.seccion)}` : ''}. Instalarlo es tarea de
          Jefatura.
        </p>
      )}
      {s.estado === 'RECHAZADA' && (
        <>
          {s.motivoRechazo && (
            <LineaRoja etiqueta="Motivo del rechazo:">{s.motivoRechazo}</LineaRoja>
          )}
          <p className="m-0 text-sm text-saie-text">No se agregó al catálogo.</p>
        </>
      )}
    </EstructuraDetalle>
  );
};

export default DetalleSolicitudSoftware;
