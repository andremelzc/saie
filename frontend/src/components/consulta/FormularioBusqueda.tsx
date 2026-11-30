import React, { useState } from 'react';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { fechaIsoEnLima } from '../../utils/clasesEnFecha';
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

export const FormularioBusqueda: React.FC<FormularioBusquedaProps> = ({
  onBuscar,
  onError,
  onCargando,
  onCambio,
  mostrarErrorServidor = true,
  className = '',
}) => {
  const [codigo, setCodigo] = useState('');
  // F-20: la consulta por alumno pide también la fecha de nacimiento (AAAA-MM-DD).
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [cargando, setCargando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [tocado, setTocado] = useState(false);
  // Un campo vacío al salir de él no es un error; solo lo es si se intenta enviar así.
  const [intentoEnvio, setIntentoEnvio] = useState(false);

  const tipoDetectado = detectarTipoCodigo(codigo);
  const faltaFecha = tipoDetectado === 'ALUMNO' && fechaNacimiento === '';
  const esValido = tipoDetectado !== null && !faltaFecha;

  // El error de formato se muestra únicamente tras perder el foco (onBlur) o intentar enviar
  const vacio = codigo.trim().length === 0;
  const errorFormato =
    tocado && tipoDetectado === null && !(vacio && !intentoEnvio)
      ? vacio
        ? 'Escribe tu código de alumno o el código de un curso.'
        : 'Ingresa 8 dígitos (alumno) o un código de curso como 202SW0104'
      : null;
  const errorFecha =
    intentoEnvio && faltaFecha ? 'Escribe tu fecha de nacimiento para ver tus aulas.' : null;

  const mensajeError = (mostrarErrorServidor ? errorServidor : null) || errorFormato;
  const tieneError = Boolean(mensajeError);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCodigo(e.target.value);
    // Al escribir se resetea tocado y errorServidor para no marcar en rojo mientras escribe
    setTocado(false);
    setIntentoEnvio(false);
    if (errorServidor) {
      setErrorServidor(null);
    }
    onCambio?.();
  };

  const handleFechaChange = (valor: string) => {
    setFechaNacimiento(valor);
    if (errorServidor) setErrorServidor(null);
    onCambio?.();
  };

  const handleBlur = () => {
    setTocado(true);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTocado(true);
    setIntentoEnvio(true);

    if (!esValido || cargando) {
      return;
    }

    const codigoNormalizado = codigo.trim();
    setCargando(true);
    onCargando?.(true);
    setErrorServidor(null);

    try {
      if (tipoDetectado === 'ALUMNO') {
        const response = await api.post<{
          success: boolean;
          data: ConsultaAlumnoResponseDTO;
        }>('/v1/consulta/alumno', { codigo: codigoNormalizado, fechaNacimiento });

        const resultado: ResultadoConsulta = {
          tipo: 'ALUMNO',
          datos: response.data.data,
        };
        onBuscar?.(resultado, codigoNormalizado, 'ALUMNO');
      } else {
        const codigoCurso = codigoNormalizado.toUpperCase();
        const response = await api.get<{
          success: boolean;
          data: ConsultaCursoResponseDTO;
        }>(`/v1/consulta/curso/${encodeURIComponent(codigoCurso)}`);

        const resultado: ResultadoConsulta = {
          tipo: 'CURSO',
          datos: response.data.data,
        };
        onBuscar?.(resultado, codigoCurso, 'CURSO');
      }
    } catch (err: unknown) {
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
            ? tipoDetectado === 'ALUMNO'
              ? 'No encontramos un alumno con esos datos. Revisa el código y la fecha de nacimiento.'
              : `No se encontró ningún curso con el código ${codigoNormalizado.toUpperCase()}`
            : mensaje);
      }

      setErrorServidor(mensaje);
      onError?.(mensaje, estado);
    } finally {
      setCargando(false);
      onCargando?.(false);
    }
  };

  const idAyuda = 'ayuda-codigo-consulta';

  const botonBuscar = (
    <Boton
      type="submit"
      tamano="lg"
      cargando={cargando}
      textoCargando="Buscando..."
      claseContenedor="w-full lg:w-auto"
      className="w-full lg:w-auto lg:min-w-30"
    >
      Buscar
    </Boton>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className={`w-full max-w-xl mx-auto flex flex-col gap-3 ${className}`}
      noValidate
      aria-label="Formulario de consulta de espacios"
    >
      <div className="flex flex-col gap-2">
        <label
          htmlFor="codigo-consulta"
          className="text-sm font-medium text-saie-text flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 min-h-7"
        >
          <span>
            Código de alumno o curso{' '}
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

        {/* Contenedor responsivo: columna en móvil (<1024px), fila en escritorio (>=1024px) */}
        <div className="flex flex-col lg:flex-row gap-3">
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
              value={codigo}
              onChange={handleChange}
              onBlur={handleBlur}
              placeholder="Ej. 20200001 o 202SW0104"
              disabled={cargando}
              aria-required="true"
              aria-invalid={tieneError}
              aria-describedby={tieneError ? 'mensaje-error-consulta' : idAyuda}
              className={`w-full h-12 pl-11 pr-4 rounded-xl bg-white text-saie-text placeholder:text-saie-muted text-base border transition-colors outline-hidden ${
                tieneError
                  ? 'border-2 border-saie-danger focus:ring-3 focus:ring-saie-danger/20'
                  : 'border-saie-border hover:border-saie-text/60 focus:border-2 focus:border-saie-primary focus:ring-3 focus:ring-saie-primary/20'
              } disabled:bg-saie-canvas-dark disabled:text-saie-muted disabled:border-saie-divider`}
            />
          </div>

          {/* F-20: con código de alumno, el botón va tras la fecha (orden visual y de tabulación). */}
          {tipoDetectado !== 'ALUMNO' && botonBuscar}
        </div>

        {tipoDetectado === 'ALUMNO' && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
              <SelectorFecha
                id="fecha-consulta"
                nombre="fechaNacimiento"
                etiqueta={
                  <>
                    Fecha de nacimiento{' '}
                    <span className="text-saie-danger font-bold" aria-hidden="true">
                      *
                    </span>
                    <span className="sr-only">(obligatorio)</span>
                  </>
                }
                autoComplete="bday"
                conAnios
                max={fechaIsoEnLima(new Date())}
                valor={fechaNacimiento}
                onCambiar={handleFechaChange}
                deshabilitado={cargando}
                obligatorio
                invalido={Boolean(errorFecha)}
                descritoPor="ayuda-fecha-consulta"
                className="lg:flex-1"
                claseCampo={`h-12 w-full rounded-xl bg-white px-4 text-base text-saie-text border transition-colors outline-hidden lg:flex-1 ${
                  errorFecha
                    ? 'border-2 border-saie-danger focus:ring-3 focus:ring-saie-danger/20'
                    : 'border-saie-border hover:border-saie-text/60 focus:border-2 focus:border-saie-primary focus:ring-3 focus:ring-saie-primary/20'
                } disabled:bg-saie-canvas-dark disabled:text-saie-muted disabled:border-saie-divider`}
              />
              {botonBuscar}
            </div>
            <p
              id="ayuda-fecha-consulta"
              className={`m-0 text-sm ${errorFecha ? 'font-medium text-saie-danger' : 'text-saie-muted'}`}
            >
              {errorFecha ??
                'La que registraste en tu perfil. Si no la registraste, inicia sesión y agrégala.'}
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
        ) : (
          <p id={idAyuda} className="m-0 flex items-start gap-2 text-sm text-saie-muted">
            <svg
              className="w-4 h-4 shrink-0 mt-0.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
            </svg>
            <span>
              Ingresa tu código de alumno (8 dígitos, ej: 20200001) o código de curso (ej:
              202SW0104).
            </span>
          </p>
        )}
      </div>
    </form>
  );
};

export default FormularioBusqueda;
