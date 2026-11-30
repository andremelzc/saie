import React, { useState } from 'react';
import { EsqueletoCarga } from '../estudiante/ElementosHorario';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { Campo } from '../ui/Campo';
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
export const PedirSoftware: React.FC<{ onEnviado?: () => void }> = ({ onEnviado }) => {
  const secciones = useCarga(() => obtenerSeccionesParaClase('docente'), {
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

  const renderResultados = (): React.ReactNode => {
    if (!resultados) return null;
    return (
      <div className="flex flex-col gap-2">
        {resultados.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">«{texto.trim()}» no está en el catálogo.</p>
        ) : (
          <ul aria-label="Programas del catálogo" className="m-0 flex list-none flex-col gap-2 p-0">
            {resultados.map((s) => {
              const elegido = eleccion?.tipo === 'CATALOGO' && eleccion.software.id === s.id;
              return (
                <li
                  key={s.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                    elegido ? 'border-saie-primary bg-saie-primary/5' : 'border-saie-divider'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="m-0 font-semibold">{nombreConVersion(s)}</p>
                    <p className="m-0 text-sm text-saie-muted">
                      {etiquetaCategoria(s.categoria)} ·{' '}
                      {s.laboratorios
                        ? `instalado en ${plural(s.laboratorios, 'laboratorio', 'laboratorios')}`
                        : 'todavía no está instalado en ningún laboratorio'}
                    </p>
                  </div>
                  <Boton
                    variante={elegido ? 'primario' : 'secundario'}
                    aria-pressed={elegido}
                    onClick={() => setEleccion({ tipo: 'CATALOGO', software: s })}
                  >
                    {elegido ? 'Elegido' : 'Pedirlo para mi sección'}
                  </Boton>
                </li>
              );
            })}
          </ul>
        )}
        <Boton
          variante="fantasma"
          claseContenedor="self-start"
          aria-pressed={eleccion?.tipo === 'NUEVO'}
          onClick={() => {
            setEleccion({ tipo: 'NUEVO' });
            setNombre(texto.trim());
          }}
        >
          {resultados.length === 0
            ? 'Pedir que lo agreguen al catálogo'
            : 'No es ninguno de estos: pedir otro programa o versión'}
        </Boton>
      </div>
    );
  };

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Campo etiqueta="Sección">
          <select
            value={seccionId}
            onChange={(e) => {
              setSeccionId(e.target.value);
              setErrores((p) => ({ ...p, seccion: undefined }));
            }}
            aria-invalid={errores.seccion ? true : undefined}
            aria-describedby={errores.seccion ? 'error-seccion-software' : undefined}
            className={CLASE_CAMPO}
          >
            <option value="">Elige una sección…</option>
            {deLaboratorio.map((s) => (
              <option key={s.seccionId} value={s.seccionId}>
                {formatearSeccion(s)}
              </option>
            ))}
          </select>
        </Campo>
        <ErrorCampo id="error-seccion-software" mensaje={errores.seccion} />
      </div>

      <div className="flex flex-col gap-1">
        <Campo
          etiqueta="Busca el programa en el catálogo"
          ayuda="Si ya está, lo pides para tu sección sin esperar a que lo agreguen."
        >
          <div className="flex gap-2">
            <input
              type="search"
              value={texto}
              maxLength={100}
              onChange={(e) => {
                setTexto(e.target.value);
                setErrores((p) => ({ ...p, texto: undefined }));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void buscar();
                }
              }}
              aria-invalid={errores.texto ? true : undefined}
              aria-describedby={errores.texto ? 'error-texto-software' : undefined}
              className={CLASE_CAMPO}
            />
            <Boton
              variante="secundario"
              cargando={busqueda.cargando}
              textoCargando="Buscando…"
              onClick={() => void buscar()}
            >
              Buscar
            </Boton>
          </div>
        </Campo>
        <ErrorCampo id="error-texto-software" mensaje={errores.texto} />
      </div>

      {renderResultados()}

      {eleccion?.tipo === 'NUEVO' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
          <Campo etiqueta="Versión (opcional)">
            <input
              type="text"
              value={version}
              maxLength={30}
              onChange={(e) => setVersion(e.target.value)}
              className={CLASE_CAMPO}
            />
          </Campo>
          <Campo etiqueta="Categoría (opcional)">
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaSoftware | '')}
              className={CLASE_CAMPO}
            >
              <option value="">Sin categoría</option>
              {CATEGORIAS_SOFTWARE.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.etiqueta}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      )}

      {eleccion && (
        <>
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
                aria-describedby={
                  errores.justificacion ? 'error-justificacion-software' : undefined
                }
                className={`${CLASE_CAMPO} py-2`}
              />
            </Campo>
            <ErrorCampo id="error-justificacion-software" mensaje={errores.justificacion} />
          </div>
          {errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}
          <Boton
            type="submit"
            claseContenedor="self-start"
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            {eleccion.tipo === 'CATALOGO'
              ? `Pedir ${nombreConVersion(eleccion.software)} para mi sección`
              : 'Enviar solicitud'}
          </Boton>
        </>
      )}
      {!eleccion && errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}
    </form>
  );
};

export default PedirSoftware;
