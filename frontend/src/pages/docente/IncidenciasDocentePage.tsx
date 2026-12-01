import React, { useCallback, useState } from 'react';
import { resumenUbicacion, textoFranjas } from '../../utils/horario';
import PaginaDocente from '../../components/docente/PaginaDocente';
import { EsqueletoCarga, EstadoVacio } from '../../components/estudiante/ElementosHorario';
import { Aviso } from '../../components/ui/Aviso';
import { ImagenProtegida } from '../../components/ui/ImagenProtegida';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { Campo } from '../../components/ui/Campo';
import {
  CLASE_AYUDA,
  CLASE_CAMPO_FILTRO,
  CLASE_CAMPO_TEXTO,
  CLASE_ETIQUETA,
} from '../../components/ui/campos';
import { Desplegable } from '../../components/ui/Desplegable';
import { CLASE_PIE_MODAL, Modal } from '../../components/ui/Modal';
import {
  CELDA_FILA,
  FilaDesplegable,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
import { EstadoError } from '../../components/ui/EstadoError';
import { ICONOS } from '../../components/ui/iconos';
import { Icono } from '../../components/ui/Icono';
import { useAccion } from '../../hooks/useAccion';
import { useCarga, type EstadoCarga } from '../../hooks/useCarga';
import {
  CLAVE_HORARIO_DOCENTE,
  CLAVE_INCIDENCIAS_DOCENTE,
  obtenerHorarioDocente,
  obtenerImagenIncidenciaDocente,
  obtenerMisIncidencias,
  reportarIncidencia,
  subirImagenIncidencia,
} from '../../services/docente';
import type {
  AsignacionActivaDocenteDTO,
  IncidenciaDocenteDTO,
  IncidenciaRegistradaDTO,
  PrioridadIncidencia,
  TipoIncidencia,
} from '../../types/docente';
import type { EspacioAsignadoDTO } from '../../types/consulta';
import {
  describirEstadoIncidencia,
  describirPrioridadIncidencia,
  etiquetaTipoIncidencia,
  TIPO_INCIDENCIA,
} from '../../utils/diccionarios';
import { formatearFechaCorta } from '../../utils/fechas';
import { TIPOS_IMAGEN_EVIDENCIA, validarArchivoImagen } from '../../utils/imagenEvidencia';
import { formatearEspacio, formatearSeccion } from '../../utils/etiquetas';
import { proximaClaseDocente } from '../../utils/docente';
import { diaDeFecha, fechaActual, minutosDeFecha } from '../../utils/horario';
import { type HorarioDocenteDTO } from '../../types/docente';
import { esEnlaceWeb } from '../../utils/enlace';

const MIN_DESCRIPCION = 5;
const MAX_DESCRIPCION = 1000;
const MAX_EVIDENCIA = 500;

const PRIORIDADES: { valor: PrioridadIncidencia; etiqueta: string }[] = [
  { valor: 'BAJA', etiqueta: 'Baja: se puede dictar la clase con normalidad' },
  { valor: 'MEDIA', etiqueta: 'Media: afecta a parte de la clase' },
  { valor: 'ALTA', etiqueta: 'Alta: impide dictar la clase' },
];

interface Formulario {
  asignacionId: string;
  espacioId: string;
  tipo: TipoIncidencia | '';
  prioridad: PrioridadIncidencia;
  descripcion: string;
  evidencia: string;
}

interface Confirmacion {
  registro: IncidenciaRegistradaDTO;
  prioridad: PrioridadIncidencia;
  asignacion: AsignacionActivaDocenteDTO;
  espacio: EspacioAsignadoDTO;
}

/** La clase en curso o la siguiente de hoy; si hoy no queda ninguna, no se elige por la persona. */
function formularioInicial(horario: HorarioDocenteDTO | null, ahora: Date): Formulario {
  const proxima = horario
    ? proximaClaseDocente(horario, diaDeFecha(ahora), minutosDeFecha(ahora))
    : null;
  const sesion = proxima?.esHoy ? proxima.sesion : undefined;
  const asignacion = horario?.asignacionesActivas.find(
    (a) => a.codigoCurso === sesion?.codigoCurso && a.codigoSeccion === sesion?.codigoSeccion,
  );
  const deLaSesion = asignacion?.espacios.find((e) => e.id === sesion?.espacios[0]?.id);
  return {
    asignacionId: asignacion?.asignacionId ?? '',
    espacioId: (deLaSesion ?? asignacion?.espacios[0])?.id ?? '',
    tipo: '',
    prioridad: 'MEDIA',
    descripcion: '',
    evidencia: '',
  };
}

/** Confirmación con el identificador de seguimiento (Issue 7.10), en la misma ventana. */
const ConfirmacionIncidencia: React.FC<{
  c: Confirmacion;
  onOtra: () => void;
  onCerrar: () => void;
}> = ({ c, onOtra, onCerrar }) => {
  const prioridad = describirPrioridadIncidencia(c.prioridad);
  return (
    <section role="status" aria-labelledby="titulo-confirmacion" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="titulo-confirmacion" className="m-0 text-xl font-bold text-saie-success-strong">
          Incidencia registrada
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Soporte técnico (Jefatura) ya puede verla. Guarda el código para hacerle seguimiento.
        </p>
      </div>
      <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold text-saie-muted">Código de seguimiento</dt>
          <dd className="m-0 saie-codigo text-lg font-bold">
            {c.registro.identificadorSeguimiento}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-saie-muted">Prioridad</dt>
          <dd className="m-0 mt-1">
            <BadgeEstado tono={prioridad.tono}>{prioridad.etiqueta}</BadgeEstado>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-saie-muted">Ubicación</dt>
          <dd className="m-0">
            <strong className="font-semibold">{formatearEspacio(c.espacio, 'largo')}</strong>
          </dd>
        </div>
      </dl>
      <p className="m-0 text-sm">Clase: {formatearSeccion(c.asignacion)}</p>
      <div className={`${CLASE_PIE_MODAL} flex flex-wrap justify-end gap-2`}>
        <Boton variante="cancelar" onClick={onOtra}>
          Reportar otra incidencia
        </Boton>
        <Boton onClick={onCerrar}>Listo</Boton>
      </div>
    </section>
  );
};

const TITULO_DETALLE = 'text-xs font-semibold text-saie-muted';

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1.6fr)_7rem_7rem_6rem]';
const TITULOS = ['Código', 'Tipo', 'Espacio', 'Estado', 'Fecha'];

/** AC-12: lo que el docente reportó (clase, descripción, prioridad, foto y enlace) y la respuesta. */
const DetalleIncidencia: React.FC<{ i: IncidenciaDocenteDTO }> = ({ i }) => {
  // La foto se descarga solo al abrir la fila, y una vez (la función no cambia).
  const cargarFoto = useCallback(() => obtenerImagenIncidenciaDocente(i.id), [i.id]);
  return (
    <>
      <dl className="m-0 flex flex-col gap-2 text-sm">
        <div>
          <dt className={TITULO_DETALLE}>Clase</dt>
          <dd className="m-0 text-saie-text">{formatearSeccion(i.asignacion)}</dd>
        </div>
        <div>
          <dt className={TITULO_DETALLE}>Descripción</dt>
          <dd className="m-0 whitespace-pre-line text-saie-text">{i.descripcion}</dd>
        </div>
        <div>
          <dt className={TITULO_DETALLE}>Prioridad</dt>
          <dd className="m-0 text-saie-text">
            {describirPrioridadIncidencia(i.prioridad).etiqueta}
          </dd>
        </div>
        {i.tieneImagen && (
          <div>
            <dt className={TITULO_DETALLE}>Foto</dt>
            <dd className="m-0 mt-1">
              <ImagenProtegida
                cargar={cargarFoto}
                alt={`Foto de la incidencia ${i.identificadorSeguimiento}`}
              />
            </dd>
          </div>
        )}
        {i.evidencia && (
          <div>
            <dt className={TITULO_DETALLE}>Enlace</dt>
            <dd className="m-0 break-words">
              {esEnlaceWeb(i.evidencia) ? (
                <a
                  href={i.evidencia.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-saie-primary underline"
                >
                  {i.evidencia.trim()}
                </a>
              ) : (
                i.evidencia
              )}
            </dd>
          </div>
        )}
      </dl>
      {i.comentarioCierre && (
        <p className="m-0 rounded-lg bg-saie-canvas px-3 py-2 text-sm text-saie-text">
          <span className="block text-xs font-semibold text-saie-muted">
            Respuesta de Jefatura
            {i.fechaCierre ? ` · ${formatearFechaCorta(i.fechaCierre)}` : ''}
          </span>
          {i.comentarioCierre}
        </p>
      )}
    </>
  );
};

/** Una incidencia del docente con su estado (Issue 7.14); al abrirla, el detalle y la respuesta. */
const FilaIncidencia: React.FC<{
  i: IncidenciaDocenteDTO;
  abierta: boolean;
  onAlternar: () => void;
}> = ({ i, abierta, onAlternar }) => {
  const estado = describirEstadoIncidencia(i.estado);
  return (
    <FilaDesplegable
      columnas={COLUMNAS}
      nombre={i.identificadorSeguimiento}
      abierta={abierta}
      onAlternar={onAlternar}
      celdas={
        <>
          <span className={`${CELDA_FILA} saie-codigo text-sm font-semibold`}>
            {i.identificadorSeguimiento}
          </span>
          <span className={`${CELDA_FILA} text-sm`}>{etiquetaTipoIncidencia(i.tipo)}</span>
          <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
            {formatearEspacio(i.espacio, 'largo')}
          </span>
          <span className={CELDA_FILA}>
            <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>
          </span>
          <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
            {formatearFechaCorta(i.fechaReporte)}
          </span>
        </>
      }
    >
      <DetalleIncidencia i={i} />
    </FilaDesplegable>
  );
};

/** “Mis incidencias”: el error y el vacío nunca aparecen a la vez (Issue 7.16). */
const SeccionMisIncidencias: React.FC<{ estado: EstadoCarga<IncidenciaDocenteDTO[]> }> = ({
  estado,
}) => {
  const { datos, cargando, error, recargar } = estado;
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  return (
    <section aria-label="Mis incidencias" className="flex flex-col gap-3">
      {error && <EstadoError mensaje={error} onReintentar={recargar} />}
      {!datos && cargando && (
        <EsqueletoCarga
          texto="Cargando tus incidencias…"
          forma="tabla"
          columnas={COLUMNAS}
          celdas={TITULOS.length}
        />
      )}
      {datos && datos.length === 0 && (
        <EstadoVacio
          titulo="Aún no has reportado incidencias"
          icono={ICONOS.alerta}
          descripcion="Cuando reportes una, aquí verás su estado y la respuesta de Jefatura."
        />
      )}
      {datos && datos.length > 0 && (
        <TablaDesplegable etiqueta="Mis incidencias" columnas={COLUMNAS} titulos={TITULOS}>
          {datos.map((i) => (
            <FilaIncidencia
              key={i.id}
              i={i}
              abierta={abiertaId === i.id}
              onAlternar={() => setAbiertaId((previa) => (previa === i.id ? null : i.id))}
            />
          ))}
        </TablaDesplegable>
      )}
    </section>
  );
};

/**
 * Reporte de incidencias del docente (Issue 7.10), conectado a POST /docente/incidencias
 * (Issue 7.12). Solo se puede reportar sobre un espacio de una clase propia con aula vigente.
 */
export const IncidenciasDocentePage: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const horario = useCarga(obtenerHorarioDocente, { clave: CLAVE_HORARIO_DOCENTE });
  const asignaciones = horario.datos?.asignacionesActivas ?? [];
  const misIncidencias = useCarga(obtenerMisIncidencias, { clave: CLAVE_INCIDENCIAS_DOCENTE });
  const accion = useAccion();
  const [abierta, setAbierta] = useState(false);
  const [form, setForm] = useState<Formulario | null>(null);
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  // Issue 7.19 (R45): foto opcional del problema; se sube después de registrar la incidencia.
  const [foto, setFoto] = useState<File | null>(null);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null);

  const elegirFoto = (archivo: File | undefined) => {
    const error = archivo ? validarArchivoImagen(archivo) : null;
    setErrorFoto(error);
    setFoto(archivo && !error ? archivo : null);
  };

  // UI-05: el formulario arranca con la clase de ahora en cuanto llega el horario.
  const inicial = () => formularioInicial(horario.datos, ahora ?? fechaActual());
  const datos = form ?? inicial();
  const asignacion = asignaciones.find((a) => a.asignacionId === datos.asignacionId);
  const espacio = asignacion?.espacios.find((e) => e.id === datos.espacioId);

  const cambiar = <K extends keyof Formulario>(campo: K, valor: Formulario[K]) => {
    setForm((previo) => {
      const base = previo ?? inicial();
      const siguiente = { ...base, [campo]: valor };
      // Al cambiar de clase, el espacio pasa al primero de esa clase.
      if (campo === 'asignacionId') {
        const nueva = asignaciones.find((a) => a.asignacionId === valor);
        siguiente.espacioId = nueva?.espacios[0]?.id ?? '';
      }
      return siguiente;
    });
    setErrorEnvio(null);
  };

  const descripcion = datos.descripcion.trim();
  const enlaceInvalido = datos.evidencia.trim() !== '' && !esEnlaceWeb(datos.evidencia);
  // El error del enlace aparece al salir del campo, no mientras se escribe.
  const [enlaceRevisado, setEnlaceRevisado] = useState(false);
  const errorEnlace = enlaceInvalido && enlaceRevisado;
  const motivoBloqueo = !asignacion
    ? 'Elige la clase afectada.'
    : !espacio
      ? 'Elige el espacio afectado.'
      : !datos.tipo
        ? 'Elige el tipo de incidencia.'
        : descripcion.length < MIN_DESCRIPCION
          ? `Describe el problema (al menos ${MIN_DESCRIPCION} caracteres).`
          : enlaceInvalido
            ? 'Corrige el enlace o déjalo vacío.'
            : null;

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (motivoBloqueo || !asignacion || !espacio || !datos.tipo) return;
    const resultado = await accion.ejecutar(
      () =>
        reportarIncidencia({
          asignacionId: asignacion.asignacionId,
          espacioId: espacio.id,
          tipo: datos.tipo as TipoIncidencia,
          prioridad: datos.prioridad,
          descripcion,
          evidencia: datos.evidencia.trim() || undefined,
        }),
      { avisarError: false },
    );
    if (resultado?.ok) {
      setAvisoFoto(foto ? await adjuntarFoto(resultado.valor.id, foto) : null);
      misIncidencias.recargar();
      setConfirmacion({
        registro: resultado.valor,
        prioridad: datos.prioridad,
        asignacion,
        espacio,
      });
    } else if (resultado) {
      setErrorEnvio(resultado.error);
    }
  }

  /** Sube la foto; si falla, la incidencia ya quedó registrada: se avisa sin perderla. */
  async function adjuntarFoto(id: string, archivo: File): Promise<string | null> {
    const subida = await accion.ejecutar(() => subirImagenIncidencia(id, archivo), {
      avisarError: false,
    });
    if (subida?.ok) return null;
    return `La incidencia se registró, pero no se pudo adjuntar la foto${subida ? `: ${subida.error}` : '.'}`;
  }

  const reportarOtra = () => {
    setConfirmacion(null);
    setForm(null);
    setEnlaceRevisado(false);
    setErrorEnvio(null);
    setFoto(null);
    setErrorFoto(null);
    setAvisoFoto(null);
  };

  const cerrar = () => {
    if (accion.cargando) return;
    setAbierta(false);
    reportarOtra();
  };

  const cuerpo = (): React.ReactNode => {
    if (confirmacion) {
      return (
        <div className="flex flex-col gap-3">
          {avisoFoto && <Aviso tono="advertencia">{avisoFoto}</Aviso>}
          <ConfirmacionIncidencia c={confirmacion} onOtra={reportarOtra} onCerrar={cerrar} />
        </div>
      );
    }
    if (horario.cargando && !horario.datos)
      return <EsqueletoCarga texto="Cargando tus clases…" forma="formulario" />;
    if (horario.error) {
      return <EstadoError mensaje={horario.error} onReintentar={horario.recargar} />;
    }
    if (asignaciones.length === 0) {
      return (
        <EstadoVacio
          titulo="No tienes clases con aula asignada"
          icono={ICONOS.alerta}
          descripcion="Las incidencias se reportan sobre el aula o laboratorio de una de tus clases. Cuando tengas una asignada, podrás hacerlo aquí."
        />
      );
    }

    return (
      <form
        onSubmit={enviar}
        noValidate
        aria-label="Nueva incidencia"
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Desplegable
            etiqueta="Clase afectada"
            valor={datos.asignacionId}
            onCambiar={(v) => cambiar('asignacionId', v)}
            opciones={[
              { valor: '', etiqueta: 'Elige la clase' },
              ...asignaciones.map((a) => ({
                valor: a.asignacionId,
                etiqueta: formatearSeccion({ ...a, tipoEspacioRequerido: a.espacios[0]?.tipo }),
                descripcion: [textoFranjas(a.horarios), resumenUbicacion(a.espacios)]
                  .filter(Boolean)
                  .join(' · '),
              })),
            ]}
          />
          <Desplegable
            etiqueta="Espacio"
            valor={datos.espacioId}
            onCambiar={(v) => cambiar('espacioId', v)}
            deshabilitado={(asignacion?.espacios.length ?? 0) <= 1}
            opciones={
              asignacion
                ? asignacion.espacios.map((e) => ({
                    valor: e.id,
                    etiqueta: formatearEspacio(e, 'largo'),
                  }))
                : [{ valor: '', etiqueta: 'Se completa al elegir la clase' }]
            }
          />
          <Desplegable
            etiqueta="Tipo de incidencia (obligatorio)"
            obligatorio
            valor={datos.tipo}
            onCambiar={(v) => cambiar('tipo', v as TipoIncidencia | '')}
            opciones={[
              { valor: '', etiqueta: 'Elige el tipo' },
              ...Object.entries(TIPO_INCIDENCIA).map(([valor, etiqueta]) => ({ valor, etiqueta })),
            ]}
          />
          <Desplegable
            etiqueta="Prioridad"
            valor={datos.prioridad}
            onCambiar={(v) => cambiar('prioridad', v as PrioridadIncidencia)}
            opciones={PRIORIDADES}
          />
        </div>
        <Campo
          etiqueta="Descripción (obligatoria)"
          ayuda={`Qué falla y desde cuándo. ${datos.descripcion.length}/${MAX_DESCRIPCION} caracteres.`}
        >
          <textarea
            value={datos.descripcion}
            maxLength={MAX_DESCRIPCION}
            rows={4}
            required
            aria-required="true"
            onChange={(e) => cambiar('descripcion', e.target.value)}
            placeholder="Ej. Las PCs 5 y 6 no encienden."
            className={CLASE_CAMPO_TEXTO}
          />
        </Campo>
        <div className="flex flex-col gap-1">
          <div className="flex flex-col gap-1">
            <span id="titulo-foto-incidencia" className={CLASE_ETIQUETA}>
              Foto del problema (opcional)
            </span>
            {/* El input nativo queda oculto tras una tarjeta: muestra la foto elegida y deja quitarla. */}
            <div
              className={`flex items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 ${
                errorFoto ? 'border-saie-danger-strong' : 'border-saie-border'
              } focus-within:border-saie-primary focus-within:ring-3 focus-within:ring-saie-primary/20`}
            >
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-saie-primary/10 text-saie-primary"
              >
                <Icono trazo={ICONOS.subir} className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-saie-text">
                {foto ? foto.name : <span className="text-saie-muted">Ninguna foto elegida</span>}
              </span>
              {foto && (
                <button
                  type="button"
                  aria-label="Quitar la foto"
                  title="Quitar"
                  onClick={() => {
                    setFoto(null);
                    setErrorFoto(null);
                  }}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-saie-muted transition-colors hover:bg-saie-primary/10 hover:text-saie-primary"
                >
                  <Icono trazo={ICONOS.cerrar} className="h-4 w-4" />
                </button>
              )}
              <label className="shrink-0 cursor-pointer rounded-lg border border-saie-border bg-white px-3 py-1.5 text-sm font-medium text-saie-text transition-colors hover:border-saie-primary hover:text-saie-primary">
                {foto ? 'Cambiar' : 'Elegir foto'}
                <input
                  type="file"
                  accept={TIPOS_IMAGEN_EVIDENCIA.join(',')}
                  onChange={(e) => {
                    elegirFoto(e.target.files?.[0]);
                    // Permite volver a elegir el mismo archivo tras quitarlo.
                    e.target.value = '';
                  }}
                  aria-labelledby="titulo-foto-incidencia"
                  aria-invalid={errorFoto ? true : undefined}
                  aria-describedby={errorFoto ? 'error-foto-incidencia' : 'ayuda-foto-incidencia'}
                  className="sr-only"
                />
              </label>
            </div>
            <span id="ayuda-foto-incidencia" className={CLASE_AYUDA}>
              JPEG, PNG o WebP de hasta 2 MB. Jefatura la verá en la ficha de la incidencia.
            </span>
          </div>
          {errorFoto && (
            <p
              id="error-foto-incidencia"
              role="alert"
              className="m-0 text-sm text-saie-danger-strong"
            >
              {errorFoto}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <Campo etiqueta="O un enlace (opcional)" ayuda="Si la foto está en otro sitio.">
            <input
              type="url"
              value={datos.evidencia}
              maxLength={MAX_EVIDENCIA}
              onChange={(e) => cambiar('evidencia', e.target.value)}
              onBlur={() => setEnlaceRevisado(true)}
              aria-invalid={errorEnlace || undefined}
              aria-describedby={errorEnlace ? 'error-enlace-incidencia' : undefined}
              placeholder="Ej. https://drive.google.com/…"
              className={CLASE_CAMPO_FILTRO}
            />
          </Campo>
          {errorEnlace && (
            <p
              id="error-enlace-incidencia"
              role="alert"
              className="m-0 text-sm text-saie-danger-strong"
            >
              Escribe un enlace que empiece con http:// o https://
            </p>
          )}
        </div>

        {errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}

        <div className={`${CLASE_PIE_MODAL} flex flex-wrap items-start justify-end gap-2`}>
          <Boton variante="cancelar" onClick={cerrar} disabled={accion.cargando}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            disabled={motivoBloqueo !== null}
            motivoDeshabilitado={motivoBloqueo ?? undefined}
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            Enviar reporte
          </Boton>
        </div>
      </form>
    );
  };

  return (
    <PaginaDocente
      titulo="Mis incidencias"
      descripcion="Fallas de equipos, software o del espacio. Las atiende Soporte técnico (Jefatura)."
      acciones={<Boton onClick={() => setAbierta(true)}>Reportar incidencia</Boton>}
    >
      <SeccionMisIncidencias estado={misIncidencias} />
      <Modal
        abierto={abierta}
        onCerrar={cerrar}
        titulo="Nueva incidencia"
        subtitulo="La atenderá Soporte técnico (Jefatura)."
        hayCambios={!confirmacion && (form !== null || foto !== null)}
        tamano="formulario"
      >
        {cuerpo()}
      </Modal>
    </PaginaDocente>
  );
};

export default IncidenciasDocentePage;
