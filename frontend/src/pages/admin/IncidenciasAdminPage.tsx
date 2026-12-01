import React, { useCallback, useContext, useState } from 'react';
import { ContextoIncrustado } from '../../components/admin/contextoIncrustado';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { Campo } from '../../components/ui/Campo';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { CLASE_CAMPO_FILTRO } from '../../components/ui/campos';
import { Desplegable } from '../../components/ui/Desplegable';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { EsqueletoCarga } from '../../components/ui/EstadosCarga';
import { Icono } from '../../components/ui/Icono';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { GrupoAcciones } from '../../components/ui/GrupoAcciones';
import { ICONOS } from '../../components/ui/iconos';
import ImagenProtegida from '../../components/ui/ImagenProtegida';
import { CLASE_PIE_MODAL, Modal } from '../../components/ui/Modal';
import {
  CELDA_FILA,
  FilaDesplegable,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { RUTAS } from '../../config/rutas';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import {
  cerrarIncidencia,
  obtenerEspacio,
  obtenerImagenIncidencia,
  obtenerIncidencias,
} from '../../services/admin';
import type {
  EstadoIncidencia,
  IncidenciaAdminDTO,
  PrioridadIncidencia,
} from '../../types/docente';
import { fechaIsoEnLima, textoDeFecha } from '../../utils/clasesEnFecha';
import {
  describirEstadoIncidencia,
  describirPrioridadIncidencia,
  etiquetaTipoIncidencia,
} from '../../utils/diccionarios';
import { esEnlaceWeb } from '../../utils/enlace';
import { formatearEspacio, formatearNombre, formatearSeccion } from '../../utils/etiquetas';
import { formatearFechaAlerta } from '../../utils/fechas';
import { plural } from '../../utils/texto';

const MIN_COMENTARIO = 3;
const MAX_COMENTARIO = 1000;
const COMENTARIO_PC = 'Se marcó 1 PC fuera de servicio hasta repararla.';
const CLAVE_INCIDENCIAS = 'incidencias';

/** Minúsculas y sin tildes, para que “proyector” encuentre “Proyéctor”. */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const ESTADOS: { valor: EstadoIncidencia; etiqueta: string }[] = [
  { valor: 'PENDIENTE', etiqueta: 'Pendientes' },
  { valor: 'RESUELTA', etiqueta: 'Resueltas' },
  { valor: 'DESCARTADA', etiqueta: 'Descartadas' },
];

const TITULO_BLOQUE = 'm-0 text-sm font-medium text-saie-muted';

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_9rem_6rem]';
const TITULOS = ['Incidencia', 'Lugar', 'Próxima clase', 'Prioridad'];

/** J-20: la próxima clase en ese espacio dice la urgencia real: “…, hoy 14:00”. */
function textoProximaClase(inc: IncidenciaAdminDTO): string {
  const p = inc.proximaClase;
  if (!p) return '—';
  const cuando =
    p.fecha === fechaIsoEnLima(new Date())
      ? `hoy ${p.horaInicio}`
      : `${textoDeFecha(p.fecha)} ${p.horaInicio}`;
  return `${formatearSeccion(p)}, ${cuando}`;
}

const Celdas: React.FC<{ inc: IncidenciaAdminDTO }> = ({ inc }) => {
  const prioridad = describirPrioridadIncidencia(inc.prioridad);
  return (
    <>
      <span className={CELDA_FILA}>
        <span className="block text-sm font-semibold text-saie-text">
          {etiquetaTipoIncidencia(inc.tipo)}
        </span>
        <span className="block truncate text-sm text-saie-muted" title={inc.descripcion}>
          {inc.descripcion}
        </span>
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {formatearEspacio(inc.espacio)}
      </span>
      <span
        className={`${CELDA_FILA} text-sm ${
          inc.proximaClase?.urgente ? 'font-semibold text-saie-danger-strong' : 'text-saie-muted'
        }`}
      >
        {inc.proximaClase?.urgente && <span className="sr-only">Urgente: </span>}
        {textoProximaClase(inc)}
      </span>
      <span className={CELDA_FILA}>
        {inc.prioridad === 'ALTA' ? (
          <BadgeEstado tono={prioridad.tono}>{prioridad.etiqueta}</BadgeEstado>
        ) : (
          <span className="text-sm text-saie-muted">{prioridad.etiqueta}</span>
        )}
      </span>
    </>
  );
};

/** Lo que hay hoy en el lugar de la incidencia: para decidir sin abrir otra pantalla. */
const EstadoDelLugar: React.FC<{ espacioId: string }> = ({ espacioId }) => {
  const cargar = useCallback(() => obtenerEspacio(espacioId), [espacioId]);
  const { datos, cargando, error, recargar } = useCarga(cargar, {
    clave: `incidencias:espacio:${espacioId}`,
  });

  if (cargando && !datos) return <EsqueletoCarga texto="Cargando el lugar…" forma="texto" />;
  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (!datos) return null;

  const esLab = datos.tipo === 'LABORATORIO';
  const inoperativas = datos.pcsMalogradas ?? 0;
  const software = datos.softwareInstalado ?? [];

  return (
    <section className="flex min-w-0 flex-col gap-2 text-sm">
      <h3 className={TITULO_BLOQUE}>Cómo está el lugar</h3>
      {esLab ? (
        <>
          <p className="m-0">
            <strong className="tabular-nums">{datos.aforoNominal}</strong> PCs
            {inoperativas > 0 ? (
              <span className="font-semibold text-saie-warning-strong">
                {' '}
                · {inoperativas} fuera de servicio
              </span>
            ) : (
              ' · todas en servicio'
            )}
          </p>
          <p className="m-0">
            <span className="text-saie-muted">Software: </span>
            {software.length === 0
              ? 'sin programas registrados'
              : software.map((s) => `${s.nombre} ${s.version ?? ''}`.trim()).join(', ')}
          </p>
        </>
      ) : (
        <p className="m-0">Aula con capacidad para {datos.aforoNominal}.</p>
      )}
    </section>
  );
};

/** El detalle de la fila: qué pasó, quién lo reportó y cómo está el lugar. */
const DetalleIncidencia: React.FC<{ inc: IncidenciaAdminDTO; onCerrar: () => void }> = ({
  inc,
  onCerrar,
}) => {
  // Issue 7.19: la foto se pide solo al abrir el detalle (con el token, como Blob).
  const cargarFoto = useCallback(() => obtenerImagenIncidencia(inc.id), [inc.id]);
  return (
    <>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-3 text-sm">
          <p className="m-0 whitespace-pre-line text-saie-text">{inc.descripcion}</p>
          {inc.tieneImagen && (
            <ImagenProtegida
              key={inc.id}
              cargar={cargarFoto}
              alt={`Foto de la incidencia ${inc.identificadorSeguimiento}`}
            />
          )}
          {inc.evidencia &&
            (esEnlaceWeb(inc.evidencia) ? (
              <a
                href={inc.evidencia}
                target="_blank"
                rel="noopener noreferrer"
                className="text-saie-primary"
              >
                Abrir evidencia
              </a>
            ) : (
              <p className="m-0 break-words">Evidencia: {inc.evidencia}</p>
            ))}
          <p className="m-0 text-saie-muted">
            {formatearNombre(inc.docente.nombre)} · {formatearSeccion(inc.asignacion)} · reportada
            el {formatearFechaAlerta(inc.fechaReporte)} ·{' '}
            <span className="saie-codigo">{inc.identificadorSeguimiento}</span>
          </p>
          {inc.comentarioCierre && (
            <p className="m-0">
              <span className="text-saie-muted">
                {describirEstadoIncidencia(inc.estado).etiqueta}
                {inc.fechaCierre && ` el ${formatearFechaAlerta(inc.fechaCierre)}`}:{' '}
              </span>
              {inc.comentarioCierre}
            </p>
          )}
        </div>
        <EstadoDelLugar espacioId={inc.espacio.id} />
      </div>
      {inc.estado === 'PENDIENTE' && (
        <div className="flex justify-end border-t border-saie-divider pt-3">
          <Boton tamano="sm" onClick={onCerrar}>
            Cerrar incidencia
          </Boton>
        </div>
      )}
    </>
  );
};

/** Formulario de cierre: resolver o descartar, siempre con un comentario. */
const CierreIncidencia: React.FC<{
  inc: IncidenciaAdminDTO;
  onCerrada: (cerrada: IncidenciaAdminDTO) => void;
}> = ({ inc, onCerrada }) => {
  const accion = useAccion();
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState<'RESUELTA' | 'DESCARTADA' | 'PC' | null>(null);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const texto = comentario.trim();
  const falta = texto.length < MIN_COMENTARIO;

  // J-08: en un laboratorio, la incidencia se cierra junto con el cambio que la resuelve.
  const esLab = inc.espacio.tipo === 'LABORATORIO';
  const pcsActuales = inc.espacio.pcsMalogradas ?? 0;
  const puedeMarcarPc =
    esLab && inc.tipo === 'EQUIPO_NO_OPERATIVO' && pcsActuales < (inc.espacio.aforoNominal ?? 0);
  const enlaceInstalacion =
    esLab && inc.tipo === 'SOFTWARE_FALTANTE'
      ? `${RUTAS.cambioLaboratorio}?lab=${encodeURIComponent(inc.espacio.id)}&incidencia=${encodeURIComponent(inc.id)}`
      : null;

  async function cerrar(estado: 'RESUELTA' | 'DESCARTADA', marcarPc = false) {
    // “Marcar 1 PC…” propone su comentario si no se escribió uno.
    const comentarioFinal = texto || (marcarPc ? COMENTARIO_PC : '');
    if (comentarioFinal.length < MIN_COMENTARIO) return;
    setEnviando(marcarPc ? 'PC' : estado);
    setErrorCierre(null);
    const resultado = await accion.ejecutar(
      () =>
        cerrarIncidencia(inc.id, {
          estado,
          comentario: comentarioFinal,
          ...(marcarPc && { pcsMalogradas: pcsActuales + 1 }),
        }),
      {
        exito: marcarPc
          ? `Incidencia ${inc.identificadorSeguimiento} resuelta: ${formatearEspacio(inc.espacio)} queda con ${pcsActuales + 1} ${pcsActuales + 1 === 1 ? 'PC' : 'PCs'} fuera de servicio.`
          : `Incidencia ${inc.identificadorSeguimiento} ${
              estado === 'RESUELTA' ? 'resuelta' : 'descartada'
            }.`,
        avisarError: false,
      },
    );
    setEnviando(null);
    if (resultado?.ok) onCerrada(resultado.valor);
    else if (resultado) setErrorCierre(resultado.error);
  }

  return (
    <div className="flex grow flex-col gap-3">
      <Campo
        etiqueta="Comentario de cierre"
        ayuda={`Qué se hizo o por qué se descarta (al menos ${MIN_COMENTARIO} caracteres). Queda en el historial de la incidencia.`}
      >
        <textarea
          value={comentario}
          rows={3}
          maxLength={MAX_COMENTARIO}
          onChange={(e) => {
            setComentario(e.target.value);
            setErrorCierre(null);
          }}
          className={`${CLASE_CAMPO_FILTRO} h-auto py-2`}
        />
      </Campo>
      {errorCierre && <Aviso tono="error">{errorCierre}</Aviso>}
      {/*
        T-09 / T-13: las acciones al pie, a la derecha y con la principal al final. T-14: descartar
        no se puede deshacer: va en “fantasma” y pide escribir el código de la incidencia.
      */}
      <GrupoAcciones className={`${CLASE_PIE_MODAL} mt-auto!`}>
        <Boton
          variante="fantasma"
          tamano="sm"
          onClick={() => setConfirmandoDescarte(true)}
          disabled={falta || enviando !== null}
        >
          Descartar
        </Boton>
        <Boton
          variante={puedeMarcarPc || enlaceInstalacion ? 'secundario' : 'primario'}
          tamano="sm"
          onClick={() => cerrar('RESUELTA')}
          disabled={falta || enviando !== null}
          cargando={enviando === 'RESUELTA'}
          textoCargando="Guardando…"
        >
          Marcar como resuelta
        </Boton>
        {puedeMarcarPc && (
          <Boton
            tamano="sm"
            onClick={() => cerrar('RESUELTA', true)}
            disabled={enviando !== null}
            cargando={enviando === 'PC'}
            textoCargando="Guardando…"
          >
            Marcar 1 PC fuera de servicio y cerrar
          </Boton>
        )}
        {enlaceInstalacion && (
          <BotonEnlace to={enlaceInstalacion} tamano="sm">
            Registrar instalación y cerrar
          </BotonEnlace>
        )}
      </GrupoAcciones>
      <DialogoConfirmacion
        abierto={confirmandoDescarte}
        titulo={`¿Descartar la incidencia ${inc.identificadorSeguimiento}?`}
        descripcion="Quedará cerrada como descartada, con tu comentario, y el docente verá ese estado."
        textoConfirmar="Descartar la incidencia"
        variante="peligro"
        nombreAEscribir={inc.identificadorSeguimiento}
        cargando={enviando === 'DESCARTADA'}
        textoCargando="Guardando…"
        onConfirmar={() => {
          void cerrar('DESCARTADA').finally(() => setConfirmandoDescarte(false));
        }}
        onCancelar={() => setConfirmandoDescarte(false)}
      />
    </div>
  );
};

/**
 * Revisión de incidencias por Jefatura de Laboratorios (Issue 7.11), con datos reales de
 * GET/PATCH /admin/incidencias (Issue 7.12): una fila por incidencia con su detalle desplegable y
 * el cierre en un modal. Al cerrarla, la lista se actualiza en el momento.
 */
export const IncidenciasAdminPage: React.FC = () => {
  const incrustada = useContext(ContextoIncrustado);
  const [estado, setEstado] = useState<EstadoIncidencia>('PENDIENTE');
  const [prioridad, setPrioridad] = useState<'TODAS' | PrioridadIncidencia>('TODAS');
  const [busqueda, setBusqueda] = useState('');
  // Incidencias cerradas en esta visita: se reflejan sin volver a pedir la lista.
  const [cerradas, setCerradas] = useState<Record<string, IncidenciaAdminDTO>>({});
  const detalle = useDetalleEnUrl('incidencia');
  const [cerrando, setCerrando] = useState<IncidenciaAdminDTO | null>(null);

  const cargar = useCallback(
    () =>
      obtenerIncidencias({
        estado,
        prioridad: prioridad === 'TODAS' ? undefined : prioridad,
      }),
    [estado, prioridad],
  );
  const { datos, cargando, error, recargar, deOtraConsulta } = useCarga(cargar, {
    clave: `${CLAVE_INCIDENCIAS}:${estado}|${prioridad}`,
  });

  const delEstado = (datos ?? [])
    .map((i) => cerradas[i.id] ?? i)
    .filter((i) => i.estado === estado);
  const texto = normalizar(busqueda.trim());
  const incidencias = delEstado.filter(
    (i) =>
      !texto ||
      [formatearEspacio(i.espacio), i.descripcion, i.docente.nombre, i.identificadorSeguimiento]
        .map(normalizar)
        .some((campo) => campo.includes(texto)),
  );
  const filtrando = estado !== 'PENDIENTE' || prioridad !== 'TODAS' || busqueda !== '';
  const vacio = ESTADOS.find((e) => e.valor === estado)?.etiqueta.toLowerCase() ?? '';

  const alternar = (id: string) => {
    if (id === detalle.valor) detalle.cerrar();
    else if (detalle.valor !== null) detalle.reemplazar(id);
    else detalle.abrir(id);
  };

  const alCerrar = (cerrada: IncidenciaAdminDTO) => {
    // Las otras vistas (resueltas/descartadas) quedaron viejas: se vuelven a pedir al entrar.
    invalidarCacheCarga(CLAVE_INCIDENCIAS);
    setCerradas((previo) => ({ ...previo, [cerrada.id]: cerrada }));
    setCerrando(null);
    detalle.cerrar();
  };

  return (
    <LayoutAdmin
      titulo="Incidencias"
      subtitulo="Problemas que reportan los docentes en aulas y laboratorios."
      actualizar={incrustada ? undefined : { onActualizar: recargar, cargando }}
    >
      <FilaFiltros etiqueta="Filtrar incidencias" className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-56"
          etiqueta="Buscar incidencias"
          placeholder="Buscar laboratorio, docente o descripción"
          valor={busqueda}
          onCambiar={setBusqueda}
        />
        <Desplegable
          etiqueta="Estado"
          etiquetaVisible={false}
          valorNeutro="PENDIENTE"
          valor={estado}
          onCambiar={(v) => setEstado(v as EstadoIncidencia)}
          className="[&_button]:min-w-40"
          opciones={ESTADOS}
        />
        <Desplegable
          etiqueta="Prioridad"
          etiquetaVisible={false}
          valorNeutro="TODAS"
          valor={prioridad}
          onCambiar={(v) => setPrioridad(v as 'TODAS' | PrioridadIncidencia)}
          className="[&_button]:min-w-48"
          opciones={[
            { valor: 'TODAS', etiqueta: 'Todas las prioridades' },
            { valor: 'ALTA', etiqueta: 'Prioridad alta' },
            { valor: 'MEDIA', etiqueta: 'Prioridad media' },
            { valor: 'BAJA', etiqueta: 'Prioridad baja' },
          ]}
        />
        <BotonQuitarFiltros
          visible={filtrando}
          onQuitar={() => {
            setEstado('PENDIENTE');
            setPrioridad('TODAS');
            setBusqueda('');
          }}
        />
        {datos && (
          <p
            className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-28 sm:text-right"
            aria-live="polite"
          >
            {plural(incidencias.length, 'incidencia', 'incidencias')}
          </p>
        )}
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null && !deOtraConsulta}>
        {cargando && (!datos || deOtraConsulta) ? (
          <EsqueletoCarga
            texto="Cargando incidencias…"
            forma="tabla"
            columnas={COLUMNAS}
            celdas={TITULOS.length}
          />
        ) : (
          <TablaDesplegable
            etiqueta="Incidencias"
            columnas={COLUMNAS}
            titulos={TITULOS}
            vacio={
              incidencias.length === 0 ? (
                // Como en Alertas: el vacío va dentro de la tabla; sin filtros es buena noticia.
                <div
                  role="status"
                  className="flex flex-col items-center gap-1 px-4 py-10 text-center"
                >
                  {delEstado.length === 0 && prioridad === 'TODAS' ? (
                    <>
                      <p className="m-0 inline-flex items-center gap-2 text-sm font-semibold text-saie-success-strong">
                        <Icono trazo={ICONOS.checkCirculo} className="h-5 w-5" />
                        Sin incidencias {vacio}
                      </p>
                      <p className="m-0 text-sm text-saie-muted">
                        {estado === 'PENDIENTE'
                          ? 'Cuando un docente reporte un problema en un aula o laboratorio, aparecerá aquí.'
                          : 'Aún no hay incidencias en este estado.'}
                      </p>
                    </>
                  ) : (
                    <p className="m-0 text-sm text-saie-muted">
                      Ninguna incidencia coincide con los filtros.
                    </p>
                  )}
                </div>
              ) : undefined
            }
          >
            {incidencias.map((inc) => (
              <FilaDesplegable
                key={inc.id}
                columnas={COLUMNAS}
                celdas={<Celdas inc={inc} />}
                nombre={`la incidencia ${inc.identificadorSeguimiento}`}
                abierta={inc.id === detalle.valor}
                onAlternar={() => alternar(inc.id)}
              >
                {inc.id === detalle.valor && (
                  <DetalleIncidencia inc={inc} onCerrar={() => setCerrando(inc)} />
                )}
              </FilaDesplegable>
            ))}
          </TablaDesplegable>
        )}
      </ZonaActualizable>

      <Modal
        abierto={cerrando !== null}
        onCerrar={() => setCerrando(null)}
        titulo="Cerrar incidencia"
        subtitulo={
          cerrando
            ? `${cerrando.identificadorSeguimiento} · ${formatearEspacio(cerrando.espacio, 'largo')}`
            : undefined
        }
      >
        {cerrando && <CierreIncidencia key={cerrando.id} inc={cerrando} onCerrada={alCerrar} />}
      </Modal>
    </LayoutAdmin>
  );
};

export default IncidenciasAdminPage;
