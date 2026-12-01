import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import FormularioBusqueda from '../components/consulta/FormularioBusqueda';
import HorarioConsulta from '../components/consulta/HorarioConsulta';
import TarjetaResultado from '../components/consulta/TarjetaResultado';
import { EsqueletoCarga } from '../components/estudiante/ElementosHorario';
import logoBlanco from '../assets/logo-blanco.svg';
import { EnlaceSaltar, ID_CONTENIDO } from '../components/ui/EnlaceSaltar';
import { useTituloPagina } from '../hooks/useTituloPagina';
import type { EspacioAsignadoDTO, ResultadoConsulta } from '../types/consulta';
import type { SesionDTO } from '../types/horario';
import { grupoDeSeccion, todasLasSesiones } from '../utils/horario';
import { horarioDeConsulta } from '../utils/horarioConsulta';
import { plural } from '../utils/texto';
import { formatearNombre } from '../utils/etiquetas';

// El mapa (planos y cálculo de la ruta) pesa: se carga solo si alguien pide “Cómo llegar”.
const MapaConsulta = lazy(() => import('../components/consulta/MapaConsulta'));

/** Fases de la consulta: la vista muestra solo una a la vez. */
type Fase =
  | { tipo: 'inicial' }
  | { tipo: 'cargando' }
  | { tipo: 'resultado'; resultado: ResultadoConsulta }
  | { tipo: 'sinResultado'; mensaje: string }
  | { tipo: 'error'; mensaje: string };

/** A dónde lleva el mapa abierto. */
interface DestinoMapa {
  titulo: string;
  espacios: EspacioAsignadoDTO[];
}

/** Agrupa un estado de una sola tarjeta bajo un <h2> (solo lectores de pantalla): h1 → h2 → h3. */
const EstadoUnico: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <section aria-label="Resultado de la consulta">
    <h2 className="sr-only" tabIndex={-1}>
      Resultado de la consulta
    </h2>
    {children}
  </section>
);

const conPeriodo = (texto: string, periodo: string | null) =>
  periodo ? `${texto} · periodo ${periodo}` : texto;

/** Título, resumen y horario de un resultado; o, si no hay clases, la tarjeta que lo dice. */
const Resultados: React.FC<{
  resultado: ResultadoConsulta;
  onComoLlegar: (destino: DestinoMapa) => void;
}> = ({ resultado, onComoLlegar }) => {
  const horario = useMemo(() => horarioDeConsulta(resultado), [resultado]);
  const clases = todasLasSesiones(horario).length;
  const abrirMapa = (sesion: SesionDTO, espacio?: EspacioAsignadoDTO) =>
    onComoLlegar({
      titulo: `Cómo llegar · ${formatearNombre(sesion.nombreCurso)}`,
      espacios: espacio ? [espacio] : sesion.espacios,
    });

  if (resultado.tipo === 'ALUMNO') {
    const { alumno, asignaciones } = resultado.datos;
    if (clases === 0) {
      return (
        <EstadoUnico>
          <TarjetaResultado
            sinResultado
            mensajeSinResultado={`El código ${alumno.codigo} no tiene clases asignadas por ahora.`}
          />
        </EstadoUnico>
      );
    }
    const cursos = new Set(asignaciones.map((a) => a.codigoCurso)).size;
    return (
      <HorarioConsulta
        horario={horario}
        titulo={alumno.nombre ? `Clases de ${formatearNombre(alumno.nombre)}` : 'Tus clases'}
        resumen={conPeriodo(
          `Código ${alumno.codigo} · ${plural(cursos, 'curso', 'cursos')}`,
          horario.periodo,
        )}
        onComoLlegar={abrirMapa}
      />
    );
  }

  const { curso, secciones } = resultado.datos;
  if (clases === 0) {
    return (
      <EstadoUnico>
        <TarjetaResultado
          sinResultado
          mensajeSinResultado={`El curso ${curso.codigo} no tiene secciones con espacio asignado por ahora.`}
        />
      </EstadoUnico>
    );
  }
  return (
    <HorarioConsulta
      horario={horario}
      titulo={formatearNombre(curso.nombre)}
      resumen={conPeriodo(
        `${curso.codigo} · ${plural(new Set(secciones.map((x) => grupoDeSeccion(x.codigoSeccion))).size, 'sección', 'secciones')}`,
        horario.periodo,
      )}
      onComoLlegar={abrirMapa}
    />
  );
};

/** Qué trae cada resultado: llena el estado inicial con información útil en vez de espacio vacío. */
const DATOS_DEL_RESULTADO: { titulo: string; detalle: string; trazo: string }[] = [
  {
    titulo: 'Tu horario',
    detalle: 'Por día o por semana, como en el portal.',
    trazo:
      'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5',
  },
  {
    titulo: 'Aula, pabellón y piso',
    detalle: 'El espacio exacto de cada clase.',
    trazo:
      'M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z',
  },
  {
    titulo: 'Cómo llegar',
    detalle: 'El recorrido en el mapa, desde la entrada.',
    trazo:
      'M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z',
  },
];

const QueVeras: React.FC = () => (
  <section aria-labelledby="titulo-que-veras" className="flex flex-col gap-3">
    <h2 id="titulo-que-veras" className="m-0 text-base font-bold">
      Qué verás en tu consulta
    </h2>
    <ul className="m-0 p-0 list-none grid grid-cols-1 sm:grid-cols-3 gap-3">
      {DATOS_DEL_RESULTADO.map((dato) => (
        <li
          key={dato.titulo}
          className="flex sm:flex-col items-start gap-3 p-4 bg-white border border-saie-divider rounded-xl"
        >
          <span className="shrink-0 w-10 h-10 rounded-lg bg-saie-canvas border border-saie-divider text-saie-primary flex items-center justify-center">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d={dato.trazo} />
            </svg>
          </span>
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-saie-text">{dato.titulo}</span>
            <span className="text-sm text-saie-muted">{dato.detalle}</span>
          </span>
        </li>
      ))}
    </ul>
  </section>
);

/**
 * Consulta pública de espacios (sin iniciar sesión). A la izquierda, los datos de la consulta; a
 * la derecha, el resultado como horario (el mismo del portal del alumno), y cada clase abre su
 * mapa con el recorrido. En móvil, una columna: primero la consulta, debajo el horario.
 */
export const Consulta: React.FC = () => {
  useTituloPagina('Consulta de espacios');
  const [fase, setFase] = useState<Fase>({ tipo: 'inicial' });
  const [mapa, setMapa] = useState<DestinoMapa | null>(null);
  const zonaResultado = useRef<HTMLDivElement>(null);

  // Al pasar a resultado, el foco va al título: quien navega con teclado o lector de pantalla
  // no se queda en el formulario sin saber que la respuesta ya llegó.
  useEffect(() => {
    if (fase.tipo !== 'resultado') return;
    const titulo = zonaResultado.current?.querySelector<HTMLElement>('h2');
    titulo?.focus();
  }, [fase]);

  return (
    <div className="min-h-screen bg-saie-canvas text-saie-text">
      <EnlaceSaltar />
      {/* Header fijo con ancho extendido de 1200px para separar el logo y el enlace de retorno */}
      <header className="sticky top-0 z-10 bg-saie-primary text-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-18 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-white no-underline">
            <img src={logoBlanco} alt="SAIE" className="h-10 w-auto shrink-0" />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg text-sm font-medium no-underline text-white hover:bg-white/10 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-white transition-colors"
          >
            <span aria-hidden="true">&larr;</span>
            <span>Volver al inicio</span>
          </Link>
        </div>
      </header>

      <main
        id={ID_CONTENIDO}
        tabIndex={-1}
        aria-label="Consulta de espacios"
        className="mx-auto grid max-w-6xl gap-6 px-4 py-6 focus:outline-none sm:py-10 md:px-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8"
      >
        {/* Izquierda: qué se consulta. Se queda a la vista mientras se recorre el horario. */}
        <div className="flex flex-col gap-5 lg:sticky lg:top-24">
          <div>
            <p className="m-0 mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-saie-primary">
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              Consulta pública, sin iniciar sesión
            </p>
            <h1 className="m-0 text-2xl sm:text-3xl font-bold tracking-tight">
              Consulta de espacios
            </h1>
            <p className="m-0 mt-2 text-base text-saie-muted">
              Con tu código de alumno y tu DNI ves tu horario; con el nombre o código de un curso,
              el de sus secciones. Cada clase te dice dónde es y cómo llegar.
            </p>
          </div>

          <div className="saie-rise relative bg-white border border-saie-divider rounded-2xl shadow-sm p-4 sm:p-5">
            <FormularioBusqueda
              mostrarErrorServidor={false}
              onCambio={() =>
                setFase((actual) =>
                  actual.tipo === 'error' || actual.tipo === 'sinResultado'
                    ? { tipo: 'inicial' }
                    : actual,
                )
              }
              onCargando={(cargando) => {
                if (cargando) setFase({ tipo: 'cargando' });
              }}
              onBuscar={(resultado) => setFase({ tipo: 'resultado', resultado })}
              onError={(mensaje, estado) =>
                setFase(
                  estado === 404 ? { tipo: 'sinResultado', mensaje } : { tipo: 'error', mensaje },
                )
              }
            />
          </div>
        </div>

        {/* Derecha: el resultado. */}
        <div className="min-w-0">
          {fase.tipo === 'inicial' && <QueVeras />}

          {fase.tipo === 'cargando' && (
            <div role="status" aria-label="Buscando">
              <EsqueletoCarga />
            </div>
          )}

          {fase.tipo === 'sinResultado' && (
            <EstadoUnico>
              <TarjetaResultado sinResultado mensajeSinResultado={fase.mensaje} />
            </EstadoUnico>
          )}

          {fase.tipo === 'error' && (
            <EstadoUnico>
              <TarjetaResultado error={fase.mensaje} />
            </EstadoUnico>
          )}

          {fase.tipo === 'resultado' && (
            <div ref={zonaResultado}>
              <Resultados resultado={fase.resultado} onComoLlegar={setMapa} />
            </div>
          )}
        </div>
      </main>

      {mapa && (
        <Suspense fallback={null}>
          <MapaConsulta
            titulo={mapa.titulo}
            espacios={mapa.espacios}
            onCerrar={() => setMapa(null)}
          />
        </Suspense>
      )}
    </div>
  );
};

export default Consulta;
