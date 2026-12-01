import React, { useState } from 'react';
import { textoFranjas } from '../../utils/horario';
import { Desplegable } from '../ui/Desplegable';
import { EsqueletoCarga } from '../estudiante/ElementosHorario';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { PieAsistente } from '../ui/PieAsistente';
import { Campo } from '../ui/Campo';
import { Icono } from '../ui/Icono';
import { ICONOS } from '../ui/iconos';
import { CLASE_CAMPO } from '../ui/campos';
import { EstadoError } from '../ui/EstadoError';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import { obtenerSeccionesParaClase } from '../../services/clasesEnFecha';
import { buscarEnCatalogo, crearSolicitud } from '../../services/solicitudesSoftware';
import type { CategoriaSoftware, SoftwareDelCatalogoDTO } from '../../types/solicitudesSoftware';
import { CATEGORIAS_SOFTWARE, etiquetaCategoria, nombreConVersion } from '../../utils/solicitudes';
import { plural } from '../../utils/texto';
import { formatearSeccion } from '../../utils/etiquetas';

/** Estable entre renders: `useCarga` relanza la petición (y oculta el error) si el cargador cambia. */
const cargarSeccionesDelDocente = () => obtenerSeccionesParaClase('docente');

const ErrorCampo: React.FC<{ id: string; mensaje?: string }> = ({ id, mensaje }) =>
  mensaje ? (
    <span id={id} role="alert" className="text-sm text-saie-danger-strong">
      {mensaje}
    </span>
  ) : null;

/** Qué se pide: un programa del catálogo (como requisito) o uno nuevo. */
type Eleccion = { tipo: 'CATALOGO'; software: SoftwareDelCatalogoDTO } | { tipo: 'NUEVO' } | null;

/**
 * DO-09: el pedido de software, siempre para una sección del docente. Primero se busca en el
 * catálogo: si el programa ya está (en cualquier versión), se pide como requisito de la sección
 * sin crearlo de nuevo; si no, se propone uno nuevo.
 */
export const PedirSoftware: React.FC<{
  onEnviado?: () => void;
  /** Dentro del asistente de “Nueva solicitud”: “Atrás” vuelve a elegir el tipo. */
  onVolver?: () => void;
}> = ({ onEnviado, onVolver }) => {
  const secciones = useCarga(cargarSeccionesDelDocente, {
    clave: 'secciones-clase-en-fecha',
  });
  const busqueda = useAccion();
  const accion = useAccion();
  const [seccionId, setSeccionId] = useState('');
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<SoftwareDelCatalogoDTO[] | null>(null);
  const [eleccion, setEleccion] = useState<Eleccion>(null);
  const [nombre, setNombre] = useState('');
  const [version, setVersion] = useState('');
  const [categoria, setCategoria] = useState<CategoriaSoftware | ''>('');
  const [justificacion, setJustificacion] = useState('');
  const [errores, setErrores] = useState<{
    seccion?: string;
    texto?: string;
    nombre?: string;
    justificacion?: string;
  }>({});
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);

  const deLaboratorio = (secciones.datos ?? []).filter(
    (s) => s.tipoEspacioRequerido === 'LABORATORIO',
  );

  async function buscar(evento?: React.FormEvent) {
    evento?.preventDefault();
    const q = texto.trim();
    if (q.length < 2) {
      setErrores((p) => ({ ...p, texto: 'Escribe al menos 2 letras del nombre.' }));
      return;
    }
    setErrores((p) => ({ ...p, texto: undefined }));
    setEleccion(null);
    const r = await busqueda.ejecutar(() => buscarEnCatalogo(q), { avisarError: false });
    if (r?.ok) setResultados(r.valor);
    else if (r) setErrorEnvio(r.error);
  }

  /**
   * Al vaciar la búsqueda, lo que colgaba de ella (resultados, lo elegido y el programa nuevo a
   * medio escribir) se va con ella: sin texto no hay nada que pedir.
   */
  function vaciarBusqueda() {
    setTexto('');
    setResultados(null);
    setEleccion(null);
    setNombre('');
    setVersion('');
    setCategoria('');
    setErrores((p) => ({ ...p, texto: undefined, nombre: undefined }));
  }

  function reiniciar() {
    setTexto('');
    setResultados(null);
    setEleccion(null);
    setNombre('');
    setVersion('');
    setCategoria('');
    setJustificacion('');
    setErrores({});
    setErrorEnvio(null);
  }

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!eleccion) return;
    const nuevos = {
      seccion: seccionId ? undefined : 'Elige la sección para la que lo pides.',
      nombre:
        eleccion.tipo === 'NUEVO' && !nombre.trim() ? 'Escribe el nombre del programa.' : undefined,
      justificacion: justificacion.trim()
        ? undefined
        : 'Cuéntanos para qué lo necesitas: Coordinación lo usa para decidir.',
    };
    setErrores(nuevos);
    if (nuevos.seccion || nuevos.nombre || nuevos.justificacion) return;

    const resultado = await accion.ejecutar(
      () =>
        crearSolicitud(
          eleccion.tipo === 'CATALOGO'
            ? {
                seccionId,
                softwareId: eleccion.software.id,
                justificacion: justificacion.trim(),
              }
            : {
                seccionId,
                nombre: nombre.trim(),
                version: version.trim() || undefined,
                categoria: categoria || undefined,
                justificacion: justificacion.trim(),
              },
        ),
      { exito: 'Solicitud enviada. Coordinación la revisará.', avisarError: false },
    );
    if (resultado?.ok) {
      reiniciar();
      onEnviado?.();
    } else if (resultado) {
      setErrorEnvio(resultado.error);
    }
  }

  if (secciones.error) {
    return <EstadoError mensaje={secciones.error} onReintentar={secciones.recargar} />;
  }
  if (!secciones.datos)
    return <EsqueletoCarga texto="Cargando tus secciones…" forma="formulario" />;
  if (deLaboratorio.length === 0) {
    return (
      <Aviso tono="info">
        Solo las clases de laboratorio llevan programas, y no tienes ninguna en el periodo vigente.
      </Aviso>
    );
  }

  /** Una opción elegible (programa del catálogo o “proponer uno nuevo”), como tarjeta-radio. */
  const opcion = (
    elegido: boolean,
    onElegir: () => void,
    titulo: React.ReactNode,
    detalle: React.ReactNode,
    punteada = false,
  ) => (
    <button
      type="button"
      role="radio"
      aria-checked={elegido}
      onClick={onElegir}
      className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
        elegido
          ? 'border-saie-primary bg-saie-primary/5'
          : `${punteada ? 'border-dashed' : ''} border-saie-divider bg-white hover:border-saie-primary/60`
      }`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
          elegido ? 'border-saie-primary' : 'border-saie-border'
        }`}
      >
        {elegido && <span className="h-2.5 w-2.5 rounded-full bg-saie-primary" />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold text-saie-text">{titulo}</span>
        <span className="text-sm text-saie-muted">{detalle}</span>
      </span>
    </button>
  );

  const proponerNuevo = () => {
    setEleccion({ tipo: 'NUEVO' });
    if (!nombre) setNombre(texto.trim());
  };

  const renderResultados = (): React.ReactNode => {
    if (!resultados) {
      return (
        <p className="m-0 text-sm text-saie-muted">
          ¿No está en el catálogo?{' '}
          <button
            type="button"
            onClick={proponerNuevo}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            Pídelo
          </button>
        </p>
      );
    }
    return (
      <div role="radiogroup" aria-label="Programa que pides" className="flex flex-col gap-2">
        {resultados.length === 0 && (
          <p className="m-0 text-sm text-saie-muted">“{texto.trim()}” no está en el catálogo.</p>
        )}
        {resultados.map((s) => (
          <React.Fragment key={s.id}>
            {opcion(
              eleccion?.tipo === 'CATALOGO' && eleccion.software.id === s.id,
              () => setEleccion({ tipo: 'CATALOGO', software: s }),
              nombreConVersion(s),
              `${etiquetaCategoria(s.categoria)} · ${
                s.laboratorios
                  ? `instalado en ${plural(s.laboratorios, 'laboratorio', 'laboratorios')}`
                  : 'aún no está instalado en ningún laboratorio'
              }`,
            )}
          </React.Fragment>
        ))}
        {opcion(
          eleccion?.tipo === 'NUEVO',
          proponerNuevo,
          resultados.length === 0 ? 'Pedir que lo agreguen al catálogo' : 'No es ninguno de estos',
          'Propón el programa (o la versión) que necesitas.',
          true,
        )}
      </div>
    );
  };

  const textoEnviar =
    eleccion?.tipo === 'CATALOGO'
      ? `Pedir ${nombreConVersion(eleccion.software)}`
      : 'Enviar solicitud';
  const botonEnviar = (
    <Boton type="submit" cargando={accion.cargando} textoCargando="Enviando…" disabled={!eleccion}>
      {textoEnviar}
    </Boton>
  );

  return (
    <form onSubmit={enviar} noValidate className={`flex flex-col gap-5 ${onVolver ? 'grow' : ''}`}>
      {/* 1. Para qué sección. */}
      <div className="flex flex-col gap-1">
        <Desplegable
          etiqueta="¿Para qué sección?"
          placeholder="Elige una sección…"
          filtrable
          anchoLibre
          valor={seccionId}
          onCambiar={(v) => {
            setSeccionId(v);
            setErrores((p) => ({ ...p, seccion: undefined }));
          }}
          invalido={Boolean(errores.seccion)}
          descritoPor={errores.seccion ? 'error-seccion-software' : undefined}
          opciones={deLaboratorio.map((s) => ({
            valor: s.seccionId,
            etiqueta: formatearSeccion(s),
            descripcion: `${textoFranjas(s.franjas)} · ${plural(s.alumnos, 'alumno', 'alumnos')}`,
          }))}
        />
        <ErrorCampo id="error-seccion-software" mensaje={errores.seccion} />
      </div>

      {/* 2. Qué programa: primero se busca en el catálogo. */}
      <div className="flex flex-col gap-2">
        <label htmlFor="buscar-software" className="text-sm font-medium text-saie-text">
          ¿Qué programa necesitas?
        </label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              id="buscar-software"
              type="text"
              role="searchbox"
              value={texto}
              maxLength={100}
              placeholder="Ej.: Python, MATLAB, AutoCAD"
              autoComplete="off"
              onChange={(e) => {
                if (!e.target.value.trim()) {
                  vaciarBusqueda();
                  setTexto(e.target.value);
                  return;
                }
                setTexto(e.target.value);
                setErrores((p) => ({ ...p, texto: undefined }));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void buscar();
                } else if (e.key === 'Escape' && texto) {
                  // Escape limpia el campo en vez de cerrar el modal.
                  e.preventDefault();
                  e.stopPropagation();
                  vaciarBusqueda();
                }
              }}
              aria-invalid={errores.texto ? true : undefined}
              aria-describedby={errores.texto ? 'error-texto-software' : 'ayuda-buscar-software'}
              className={`${CLASE_CAMPO} w-full ${texto ? 'pr-10' : ''}`}
            />
            {texto && (
              <button
                type="button"
                aria-label="Borrar la búsqueda"
                title="Borrar"
                onClick={() => {
                  vaciarBusqueda();
                  document.getElementById('buscar-software')?.focus();
                }}
                className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-saie-muted transition-colors hover:bg-saie-primary/10 hover:text-saie-primary"
              >
                <Icono trazo={ICONOS.cerrar} className="h-4 w-4" />
              </button>
            )}
          </div>
          <Boton
            variante="secundario"
            cargando={busqueda.cargando}
            textoCargando="Buscando…"
            onClick={() => void buscar()}
          >
            Buscar
          </Boton>
        </div>
        <ErrorCampo id="error-texto-software" mensaje={errores.texto} />
        {!errores.texto && (
          <p id="ayuda-buscar-software" className="m-0 text-sm text-saie-muted">
            Búscalo primero: si ya está en el catálogo, lo pides sin esperar a que lo agreguen.
          </p>
        )}
        {renderResultados()}
      </div>

      {/* Programa nuevo: nombre a todo el ancho; versión y categoría, lado a lado. */}
      {eleccion?.tipo === 'NUEVO' && (
        <fieldset className="m-0 flex flex-col gap-4 rounded-xl border border-saie-divider bg-saie-canvas/60 p-4">
          <legend className="px-1 text-sm font-semibold text-saie-text">El programa nuevo</legend>
          <div className="flex flex-col gap-1">
            <Campo etiqueta="Nombre del programa">
              <input
                type="text"
                value={nombre}
                maxLength={100}
                onChange={(e) => {
                  setNombre(e.target.value);
                  setErrores((p) => ({ ...p, nombre: undefined }));
                }}
                aria-invalid={errores.nombre ? true : undefined}
                aria-describedby={errores.nombre ? 'error-nombre-software' : undefined}
                className={CLASE_CAMPO}
              />
            </Campo>
            <ErrorCampo id="error-nombre-software" mensaje={errores.nombre} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo etiqueta="Versión (opcional)">
              <input
                type="text"
                value={version}
                maxLength={30}
                placeholder="Ej.: 3.12"
                onChange={(e) => setVersion(e.target.value)}
                className={CLASE_CAMPO}
              />
            </Campo>
            <Desplegable
              etiqueta="Categoría (opcional)"
              anchoLibre
              valor={categoria}
              onCambiar={(v) => setCategoria(v as CategoriaSoftware | '')}
              opciones={[
                { valor: '', etiqueta: 'Sin categoría' },
                ...CATEGORIAS_SOFTWARE.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta })),
              ]}
            />
          </div>
        </fieldset>
      )}

      {/* 3. Para qué: con el programa ya elegido. */}
      {eleccion && (
        <div className="flex flex-col gap-1">
          <Campo
            etiqueta="¿Para qué lo necesitas?"
            ayuda="La práctica o el trabajo del curso que lo requiere."
          >
            <textarea
              value={justificacion}
              maxLength={500}
              rows={3}
              onChange={(e) => {
                setJustificacion(e.target.value);
                setErrores((p) => ({ ...p, justificacion: undefined }));
              }}
              aria-invalid={errores.justificacion ? true : undefined}
              aria-describedby={errores.justificacion ? 'error-justificacion-software' : undefined}
              className={`${CLASE_CAMPO} py-2`}
            />
          </Campo>
          <ErrorCampo id="error-justificacion-software" mensaje={errores.justificacion} />
        </div>
      )}

      {errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}

      {onVolver ? (
        <PieAsistente onVolver={onVolver}>{botonEnviar}</PieAsistente>
      ) : (
        eleccion && <div className="self-start">{botonEnviar}</div>
      )}
    </form>
  );
};

export default PedirSoftware;
