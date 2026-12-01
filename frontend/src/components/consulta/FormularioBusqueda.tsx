import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { TEXTOS_ERROR } from '../../config/textos';
import { Boton } from '../ui/Boton';
import { estadoHttp, mensajeDeError, mensajeSeguroDelServidor } from '../../services/errores';
import type {
  ConsultaAlumnoResponseDTO,
  ConsultaCursoResponseDTO,
  ResultadoConsulta,
  TipoCodigoConsulta,
} from '../../types/consulta';
import { detectarTipoCodigo } from '../../utils/consulta';
import { formatearNombre } from '../../utils/etiquetas';
import { ICONOS } from '../ui/iconos';

export interface FormularioBusquedaProps {
  onBuscar?: (resultado: ResultadoConsulta, codigo: string, tipo: TipoCodigoConsulta) => void;
  /** Recibe el mensaje y el estado HTTP (undefined si no hubo respuesta, p. ej. sin conexión). */
  onError?: (mensaje: string, estado?: number) => void;
  onCargando?: (cargando: boolean) => void;
  /** Se llama cuando la persona edita el campo (para que la vista quite avisos ya viejos). */
  onCambio?: () => void;
  /**
   * Si es false, los errores del servidor (sin conexión, 404) no se repiten bajo el campo porque
   * la vista ya los muestra en su propia tarjeta. Los errores de formato siempre se muestran aquí.
   */
  mostrarErrorServidor?: boolean;
  className?: string;
}

/** Un curso encontrado por su nombre (GET /v1/consulta/cursos?q=). */
interface CursoEncontrado {
  codigo: string;
  nombre: string;
}

/** Se busca por nombre a partir de 3 letras, y medio segundo después de dejar de escribir. */
const MINIMO_NOMBRE = 3;
const ESPERA_BUSQUEDA_MS = 300;

/** Clases del campo grande de la consulta (código y DNI), con su estado de error. */
const claseCampoConsulta = (error: boolean) =>
  `w-full h-12 rounded-xl bg-white text-saie-text placeholder:text-saie-muted text-base border transition-colors outline-hidden ${
    error
      ? 'border-2 border-saie-danger focus:ring-3 focus:ring-saie-danger/20'
      : 'border-saie-border hover:border-saie-text/60 focus:border-2 focus:border-saie-primary focus:ring-3 focus:ring-saie-primary/20'
  } disabled:bg-saie-canvas-dark disabled:text-saie-muted disabled:border-saie-divider`;

/**
 * Consulta pública: por código de alumno (con su DNI, F-20), por código de curso o por el nombre
 * del curso. El nombre muestra los cursos que coinciden y se elige uno de la lista: casi nadie
 * recuerda el código de un curso.
 */
export const FormularioBusqueda: React.FC<FormularioBusquedaProps> = ({
  onBuscar,
  onError,
  onCargando,
  onCambio,
  mostrarErrorServidor = true,
  className = '',
}) => {
  const [codigo, setCodigo] = useState('');
  // F-20: la consulta por alumno pide también su DNI (8 dígitos).
  const [dni, setDni] = useState('');
  const [cargando, setCargando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [tocado, setTocado] = useState(false);
  // Un campo vacío al salir de él no es un error; solo lo es si se intenta enviar así.
  const [intentoEnvio, setIntentoEnvio] = useState(false);
  // Búsqueda por nombre: los cursos que coinciden con lo escrito.
  const [sugerencias, setSugerencias] = useState<{
    texto: string;
    cursos: CursoEncontrado[];
    /** La búsqueda falló (sin conexión): no es lo mismo que “no hay cursos”. */
    fallo?: boolean;
  }>({ texto: '', cursos: [] });
  const [listaAbierta, setListaAbierta] = useState(false);
  const [activo, setActivo] = useState(0);

  const tipoDetectado = detectarTipoCodigo(codigo);
  const texto = codigo.trim();
  // Lo que no es un código y tiene letras es el nombre de un curso.
  const esNombre = tipoDetectado === null && texto.length >= MINIMO_NOMBRE && /\p{L}/u.test(texto);
  const cursos = sugerencias.texto === texto ? sugerencias.cursos : [];
  const buscandoNombres = esNombre && sugerencias.texto !== texto;
  const falloNombres = sugerencias.texto === texto && sugerencias.fallo === true;
  const SIN_CONEXION_NOMBRES = 'No pudimos buscar cursos. Revisa tu conexión e inténtalo de nuevo.';

  useEffect(() => {
    if (!esNombre) return undefined;
    let vigente = true;
    const temporizador = setTimeout(() => {
      api
        .get<{ success: boolean; data: CursoEncontrado[] }>('/v1/consulta/cursos', {
          params: { q: texto },
        })
        .then((r) => {
          if (vigente) setSugerencias({ texto, cursos: r.data.data });
        })
        .catch(() => {
          if (vigente) setSugerencias({ texto, cursos: [], fallo: true });
        });
    }, ESPERA_BUSQUEDA_MS);
    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [esNombre, texto]);

  const dniValido = /^\d{8}$/.test(dni.trim());
  const faltaDni = tipoDetectado === 'ALUMNO' && !dniValido;

  // El error de formato se muestra únicamente tras perder el foco (onBlur) o intentar enviar
  const vacio = texto.length === 0;
  const errorFormato =
    tocado && tipoDetectado === null && !esNombre && !(vacio && !intentoEnvio)
      ? vacio
        ? 'Escribe tu código de alumno, o el nombre o código de un curso.'
        : 'Escribe 8 dígitos (alumno), un código de curso como 202SW0104 o al menos 3 letras del nombre del curso.'
      : null;
  const errorNombre =
    intentoEnvio && esNombre && !buscandoNombres
      ? falloNombres
        ? SIN_CONEXION_NOMBRES
        : cursos.length === 0
          ? 'No encontramos cursos con ese nombre. Prueba con otra palabra.'
          : cursos.length > 1
            ? 'Hay varios cursos con ese nombre: elige uno de la lista.'
            : null
      : null;
  const errorDni =
    intentoEnvio && faltaDni
      ? dni.trim()
        ? 'El DNI debe tener 8 dígitos.'
        : 'Escribe tu DNI para ver tus aulas.'
      : null;

  const mensajeError = (mostrarErrorServidor ? errorServidor : null) || errorFormato || errorNombre;
  const tieneError = Boolean(mensajeError);
  const mostrarLista = listaAbierta && esNombre && (cursos.length > 0 || !buscandoNombres);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCodigo(e.target.value);
    // Al escribir se resetea tocado y errorServidor para no marcar en rojo mientras escribe
    setTocado(false);
    setIntentoEnvio(false);
    setListaAbierta(true);
    setActivo(0);
    if (errorServidor) setErrorServidor(null);
    onCambio?.();
  };

  const handleDniChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDni(e.target.value.replace(/\D/g, '').slice(0, 8));
    if (errorServidor) setErrorServidor(null);
    onCambio?.();
  };

  const informarError = (err: unknown, tipo: TipoCodigoConsulta, codigoBuscado: string) => {
    const estado = estadoHttp(err);
    let mensaje = 'Error al realizar la consulta. Por favor, intenta de nuevo.';
    if (estado === undefined) {
      // Sin respuesta: un tiempo agotado se distingue de no tener conexión.
      const general = mensajeDeError(err);
      mensaje =
        general === TEXTOS_ERROR.tiempoAgotado
          ? general
          : 'No se pudo conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.';
    } else {
      mensaje =
        mensajeSeguroDelServidor(err) ??
        (estado === 404
          ? tipo === 'ALUMNO'
            ? 'No encontramos un alumno con esos datos. Revisa el código y el DNI.'
            : `No se encontró ningún curso con el código ${codigoBuscado}`
          : mensaje);
    }
    setErrorServidor(mensaje);
    onError?.(mensaje, estado);
  };

  /** Busca un curso por su código (escrito o elegido de la lista de nombres). */
  const buscarCurso = async (codigoCurso: string) => {
    setCargando(true);
    onCargando?.(true);
    setErrorServidor(null);
    try {
      const response = await api.get<{ success: boolean; data: ConsultaCursoResponseDTO }>(
        `/v1/consulta/curso/${encodeURIComponent(codigoCurso)}`,
      );
      onBuscar?.({ tipo: 'CURSO', datos: response.data.data }, codigoCurso, 'CURSO');
    } catch (err: unknown) {
      informarError(err, 'CURSO', codigoCurso);
    } finally {
      setCargando(false);
      onCargando?.(false);
    }
  };

  const elegirCurso = (curso: CursoEncontrado) => {
    setCodigo(formatearNombre(curso.nombre));
    setSugerencias({ texto: formatearNombre(curso.nombre), cursos: [curso] });
    setListaAbierta(false);
    setIntentoEnvio(false);
    void buscarCurso(curso.codigo);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTocado(true);
    setIntentoEnvio(true);
    if (cargando) return;

    if (esNombre) {
      // Con un solo curso que coincide, se busca ese; con varios, se elige de la lista.
      if (cursos.length === 1) elegirCurso(cursos[0]);
      else setListaAbierta(true);
      return;
    }
    if (tipoDetectado === null || faltaDni) return;

    if (tipoDetectado === 'CURSO') {
      void buscarCurso(texto.toUpperCase());
      return;
    }

    setCargando(true);
    onCargando?.(true);
    setErrorServidor(null);
    try {
      const response = await api.post<{ success: boolean; data: ConsultaAlumnoResponseDTO }>(
        '/v1/consulta/alumno',
        { codigo: texto, dni: dni.trim() },
      );
      onBuscar?.({ tipo: 'ALUMNO', datos: response.data.data }, texto, 'ALUMNO');
    } catch (err: unknown) {
      informarError(err, 'ALUMNO', texto);
    } finally {
      setCargando(false);
      onCargando?.(false);
    }
  };

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!mostrarLista || cursos.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((a) => Math.min(a + 1, cursos.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && cursos[activo]) {
      e.preventDefault();
      elegirCurso(cursos[activo]);
    } else if (e.key === 'Escape') {
      setListaAbierta(false);
    }
  };

  const idLista = 'cursos-por-nombre';

  const botonBuscar = (
    <Boton
      type="submit"
      tamano="lg"
      cargando={cargando}
      textoCargando="Buscando..."
      claseContenedor="w-full @md:w-auto"
      className="w-full @md:w-auto @md:min-w-30"
    >
      Buscar
    </Boton>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className={`@container w-full flex flex-col gap-3 ${className}`}
      noValidate
      aria-label="Formulario de consulta de espacios"
    >
      <div className="flex flex-col gap-2">
        <label
          htmlFor="codigo-consulta"
          className="text-sm font-medium text-saie-text flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 min-h-7"
        >
          <span>
            Código de alumno, o nombre o código del curso{' '}
            <span className="text-saie-danger font-bold" aria-hidden="true">
              *
            </span>
            <span className="sr-only">(obligatorio)</span>
          </span>
          {tipoDetectado && (
            <span className="saie-rise inline-flex items-center gap-1.5 text-sm font-semibold pl-2 pr-2.5 py-0.5 rounded-full bg-saie-canvas text-saie-primary border border-saie-divider">
              <svg
                className="w-3.5 h-3.5"
                fill="currentColor"
                viewBox="0 0 20 20"
                aria-hidden="true"
              >
                <path fillRule="evenodd" d={ICONOS.checkCirculo} clipRule="evenodd" />
              </svg>
              {tipoDetectado === 'ALUMNO' ? 'Estudiante detectado' : 'Curso detectado'}
            </span>
          )}
        </label>

        {/* Contenedor responsivo: columna si el formulario es angosto, fila si tiene espacio */}
        <div className="flex flex-col @md:flex-row gap-3">
          <div className="relative flex-1">
            {/* El ícono acompaña lo que se escribe: lupa, persona (alumno) o libro (curso) */}
            <svg
              className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 transition-colors ${
                tieneError
                  ? 'text-saie-danger'
                  : tipoDetectado
                    ? 'text-saie-primary'
                    : 'text-saie-muted'
              }`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              {tipoDetectado === 'ALUMNO' ? (
                <path d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.118a7.5 7.5 0 0115 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.5-1.632z" />
              ) : tipoDetectado === 'CURSO' ? (
                <path d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
              ) : (
                <path d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              )}
            </svg>
            <input
              id="codigo-consulta"
              name="codigo"
              type="text"
              inputMode="text"
              autoComplete="off"
              role="combobox"
              aria-expanded={mostrarLista}
              aria-controls={idLista}
              aria-autocomplete="list"
              aria-activedescendant={
                mostrarLista && cursos[activo] ? `${idLista}-${activo}` : undefined
              }
              value={codigo}
              onChange={handleChange}
              onKeyDown={alTeclear}
              onBlur={() => {
                setTocado(true);
                setListaAbierta(false);
              }}
              onFocus={() => setListaAbierta(true)}
              placeholder="Ej. 20200001, Minería de datos o 202SW0104"
              disabled={cargando}
              aria-required="true"
              aria-invalid={tieneError}
              aria-describedby={tieneError ? 'mensaje-error-consulta' : undefined}
              className={`${claseCampoConsulta(tieneError)} pl-11 pr-4`}
            />

            {/* Cursos que coinciden con el nombre escrito: se elige uno y se busca. */}
            {mostrarLista && (
              <ul
                id={idLista}
                role="listbox"
                aria-label="Cursos que coinciden"
                className="absolute inset-x-0 top-full z-30 m-0 mt-1.5 max-h-80 list-none overflow-y-auto rounded-xl border border-saie-divider bg-white p-1.5 shadow-lg"
              >
                {cursos.length === 0 ? (
                  <li className="px-3 py-2.5 text-sm text-saie-muted">
                    {falloNombres ? SIN_CONEXION_NOMBRES : `No encontramos cursos con “${texto}”.`}
                  </li>
                ) : (
                  cursos.map((c, i) => (
                    <li
                      key={c.codigo}
                      id={`${idLista}-${i}`}
                      role="option"
                      aria-selected={i === activo}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => elegirCurso(c)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          elegirCurso(c);
                        }
                      }}
                      onMouseMove={() => activo !== i && setActivo(i)}
                      className={`flex cursor-pointer flex-col rounded-lg px-3 py-2 ${
                        i === activo ? 'bg-saie-primary/8' : ''
                      }`}
                    >
                      <span className="text-sm font-semibold text-saie-text">
                        {formatearNombre(c.nombre)}
                      </span>
                      <span className="text-xs text-saie-muted">{c.codigo}</span>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          {/* F-20: con código de alumno, el botón va tras el DNI (orden visual y de tabulación). */}
          {tipoDetectado !== 'ALUMNO' && botonBuscar}
        </div>

        {tipoDetectado === 'ALUMNO' && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="dni-consulta" className="text-sm font-medium text-saie-text">
              DNI{' '}
              <span className="text-saie-danger font-bold" aria-hidden="true">
                *
              </span>
              <span className="sr-only">(obligatorio)</span>
            </label>
            <div className="flex flex-col gap-3 @md:flex-row">
              <input
                id="dni-consulta"
                name="dni"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                placeholder="8 dígitos"
                value={dni}
                onChange={handleDniChange}
                disabled={cargando}
                aria-required="true"
                aria-invalid={Boolean(errorDni)}
                aria-describedby="ayuda-dni-consulta"
                className={`${claseCampoConsulta(Boolean(errorDni))} px-4 tabular-nums @md:flex-1`}
              />
              {botonBuscar}
            </div>
            <p
              id="ayuda-dni-consulta"
              className={`m-0 text-sm ${errorDni ? 'font-medium text-saie-danger' : 'text-saie-muted'}`}
            >
              {errorDni ?? 'El que registraste en tu perfil.'}
            </p>
          </div>
        )}

        {/* Error: ícono y texto en 14 px (Guía de Estilos §4.5); nunca solo color */}
        {tieneError ? (
          <div
            id="mensaje-error-consulta"
            role="alert"
            className="flex items-start gap-2 text-sm text-saie-danger font-medium"
          >
            <svg
              className="w-4 h-4 shrink-0 mt-0.5 text-saie-danger"
              fill="currentColor"
              viewBox="0 0 20 20"
              aria-hidden="true"
            >
              <path fillRule="evenodd" d={ICONOS.errorCirculo} clipRule="evenodd" />
            </svg>
            <span>{mensajeError}</span>
          </div>
        ) : null}
      </div>
    </form>
  );
};

export default FormularioBusqueda;
