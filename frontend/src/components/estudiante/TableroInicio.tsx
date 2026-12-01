import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { enlaceAlDia } from '../../config/rutas';
import { BadgeEstadoClase, EsqueletoCarga, EstadoVacio, UbicacionClase } from './ElementosHorario';
import AvisoCambiosDeHoy from '../clases/AvisoCambiosDeHoy';
import MarcaCambio from '../clases/MarcaCambio';
import { BotonEnlace } from '../ui/BotonEnlace';
import { EstadoError } from '../ui/EstadoError';
import { Icono } from '../ui/Icono';
import { ICONOS } from '../ui/iconos';
import type { DiaSemana, EspacioAsignadoDTO } from '../../types/consulta';
import type { HorarioSemanalDTO, SesionDTO } from '../../types/horario';
import { textoDeCambio } from '../../utils/clasesEnFecha';
import {
  DIAS_LECTIVOS,
  ETIQUETA_DIA,
  PALETA_CURSOS,
  agruparClases,
  asignarColoresCursos,
  clasesDelDia,
  cuentaRegresiva,
  diaDeFecha,
  estadoDeClase,
  etiquetaTipoClase,
  formatearRango,
  minutosDeFecha,
  ordenarSesiones,
  proximoDiaConClases,
  resumenSemana,
  resumenUbicacion,
  sesionesDeDia,
  textoClases,
  todasLasSesiones,
} from '../../utils/horario';
import type { EstadoClase, GrupoClases } from '../../utils/horario';
import { formatearNombre } from '../../utils/etiquetas';

/**
 * Cómo se llega a una clase: con un enlace a otra pantalla (el Mapa del alumno) o abriendo el
 * mapa en la misma página (el docente).
 */
export type ComoLlegar =
  | { enlace: (sesion: SesionDTO, espacio?: string) => string }
  | { abrir: (sesion: SesionDTO, espacio?: EspacioAsignadoDTO) => void };

const CLASE_BOTON_LLEGAR =
  'inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-xl border-0 bg-white px-4 text-sm font-semibold text-saie-primary no-underline transition-colors hover:bg-white/90 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white';

const BotonComoLlegar: React.FC<{ comoLlegar: ComoLlegar; sesion: SesionDTO }> = ({
  comoLlegar,
  sesion,
}) => {
  const contenido = (
    <>
      <Icono trazo={ICONOS.ruta} className="h-4 w-4" />
      {sesion.espacios.length > 1 ? 'Cómo llegar al más cercano' : 'Cómo llegar'}
    </>
  );
  return 'enlace' in comoLlegar ? (
    <Link to={comoLlegar.enlace(sesion)} className={CLASE_BOTON_LLEGAR}>
      {contenido}
    </Link>
  ) : (
    <button type="button" onClick={() => comoLlegar.abrir(sesion)} className={CLASE_BOTON_LLEGAR}>
      {contenido}
    </button>
  );
};

type Clase = GrupoClases<SesionDTO>;

/** De la primera parte a la última: la clase entera (teoría y laboratorio juntos). */
function franjaDe(clase: Clase): Pick<SesionDTO, 'horaInicio' | 'horaFin'> {
  return {
    horaInicio: clase.clases[0].horaInicio,
    horaFin: clase.clases[clase.clases.length - 1].horaFin,
  };
}

const claveDe = (clase: Clase) => `${clase.codigoCurso}-${clase.grupo}`;

/** “Teoría y laboratorio” o solo “Laboratorio”. */
function partesDe(clase: Clase): string {
  const tipos = [...new Set(clase.clases.map((s) => etiquetaTipoClase(s.tipoEspacioRequerido)))];
  return tipos.length > 1 ? 'Teoría y laboratorio' : tipos[0];
}

interface ProximoDia {
  dia: DiaSemana;
  sesiones: SesionDTO[];
}

/** Barra gris translúcida sobre la tarjeta guinda (el esqueleto claro no se vería). */
const BARRA_SOBRE_GUINDA = 'rounded bg-white/20';

const ETIQUETA_PARTE: Record<EstadoClase, string> = {
  EN_CURSO: 'Ahora',
  PROXIMA: 'Después',
  FINALIZADA: 'Terminó',
};

/** Rótulo en mayúsculas pequeñas que encabeza cada bloque de la tarjeta guinda. */
const Rotulo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-white/70">{children}</h3>
);

/**
 * La clase en curso o la próxima de hoy. Una clase es el curso y su grupo: si la teoría y el
 * laboratorio son seguidos, es una sola clase con dos partes, no dos clases.
 *
 * Mientras llega el horario no se sabe si hay clases: decir “Hoy no tienes clases” sería falso.
 * Se muestra un esqueleto, y si el horario no se pudo cargar, un texto neutro.
 */
const TarjetaProxima: React.FC<{
  clase: Clase | null;
  /** La parte que toca ahora o la siguiente: su aula es la que importa. */
  parte: SesionDTO | null;
  hayClasesHoy: boolean;
  proximoDia: ProximoDia | null;
  ahora: number;
  carga: 'cargando' | 'error' | 'listo';
  comoLlegar?: ComoLlegar;
}> = ({ clase, parte, hayClasesHoy, proximoDia, ahora, carga, comoLlegar }) => {
  if (carga === 'cargando') {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-3">
        <span className="sr-only">Cargando tu horario…</span>
        <div aria-hidden="true" className="flex flex-col gap-3">
          <span className={`${BARRA_SOBRE_GUINDA} saie-pulso h-5 w-40`} />
          <span className={`${BARRA_SOBRE_GUINDA} saie-pulso h-8 w-2/3`} />
          <span className={`${BARRA_SOBRE_GUINDA} saie-pulso h-4 w-1/2`} />
        </div>
      </div>
    );
  }
  if (carga === 'error') {
    return (
      <div className="flex flex-col gap-2">
        <h2 className="m-0 font-serif text-2xl font-bold">No pudimos mostrar tu clase</h2>
        <p className="m-0 text-sm text-white/85">
          Tu horario no se cargó. Reintenta abajo o revisa la pestaña “Horario”.
        </p>
      </div>
    );
  }
  if (!clase || !parte) {
    const primera = proximoDia?.sesiones[0] ?? null;
    return (
      <div className="flex flex-col gap-2">
        {/* Sin clases (o ya terminaron): una carita feliz, como en “Mi horario”. */}
        <span
          aria-hidden="true"
          className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-white/15"
        >
          <Icono trazo={ICONOS.caritaFeliz} className="h-7 w-7" />
        </span>
        <h2 className="m-0 font-serif text-2xl font-bold">
          {hayClasesHoy ? 'Ya terminaron tus clases de hoy' : 'Hoy no tienes clases'}
        </h2>
        {primera && proximoDia ? (
          <p className="m-0 text-base text-white/85">
            {'Lo siguiente: '}
            <strong className="font-semibold text-white">
              {formatearNombre(primera.nombreCurso)}
            </strong>
            {`, el ${ETIQUETA_DIA[proximoDia.dia].toLowerCase()} a las ${primera.horaInicio.slice(0, 5)}.`}
          </p>
        ) : (
          <p className="m-0 text-base text-white/85">
            Aprovecha para revisar tu horario de la semana.
          </p>
        )}
      </div>
    );
  }

  const franja = franjaDe(clase);
  const estado = estadoDeClase(franja, ahora);
  const enCurso = estado === 'EN_CURSO';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        {/* Un solo indicador del estado, con la cuenta regresiva: no se repite “en curso”. */}
        <p className="m-0 inline-flex w-fit items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${enCurso ? 'bg-white' : 'bg-white/60'}`}
          />
          {enCurso ? 'En curso' : 'Tu próxima clase'}
          <span className="font-normal text-white/80">· {cuentaRegresiva(franja, ahora)}</span>
        </p>
        <h2 className="m-0 font-serif text-3xl font-bold leading-tight">
          {formatearNombre(clase.nombreCurso)}
        </h2>
        <p className="m-0 text-base text-white/85">
          Grupo {clase.grupo} · {formatearRango(franja.horaInicio, franja.horaFin)}
        </p>
      </div>

      <div className="grid gap-5 border-t border-white/15 pt-4 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
        <section className="flex flex-col gap-2">
          <Rotulo>{clase.clases.length > 1 ? 'Partes de la clase' : 'Horario'}</Rotulo>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {clase.clases.map((s) => {
              const estadoParte = estadoDeClase(s, ahora);
              const actual = s === parte;
              return (
                <li
                  key={`${s.seccionId}-${s.horaInicio}`}
                  className={`flex items-baseline justify-between gap-3 text-sm ${
                    estadoParte === 'FINALIZADA' ? 'text-white/60' : ''
                  }`}
                >
                  <span className="flex flex-col">
                    <span className={actual ? 'font-bold' : 'font-medium'}>
                      {etiquetaTipoClase(s.tipoEspacioRequerido)}
                    </span>
                    <span className="tabular-nums text-white/80">
                      {formatearRango(s.horaInicio, s.horaFin)}
                    </span>
                  </span>
                  {clase.clases.length > 1 && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        actual ? 'bg-white text-saie-primary' : 'bg-white/10'
                      }`}
                    >
                      {ETIQUETA_PARTE[estadoParte]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex min-w-0 flex-col gap-2">
          <Rotulo>
            {clase.clases.length > 1
              ? `Dónde (${etiquetaTipoClase(parte.tipoEspacioRequerido).toLowerCase()})`
              : 'Dónde'}
          </Rotulo>
          {/* Cada espacio lleva a su propia ruta: en un bloque se va a uno, el que se elige. */}
          <UbicacionClase
            espacios={parte.espacios}
            tono="guinda"
            enlace={
              comoLlegar && 'enlace' in comoLlegar
                ? (e) => comoLlegar.enlace(parte, e.identificador)
                : undefined
            }
            alElegir={
              comoLlegar && 'abrir' in comoLlegar ? (e) => comoLlegar.abrir(parte, e) : undefined
            }
          />
          {parte.cambioEnFecha && (
            <p className="m-0 rounded-lg bg-white/15 px-2.5 py-1 text-sm font-medium">
              {textoDeCambio(parte.cambioEnFecha)}
            </p>
          )}
        </section>
      </div>

      {comoLlegar && parte.espacios.length > 0 && (
        <BotonComoLlegar comoLlegar={comoLlegar} sesion={parte} />
      )}
    </div>
  );
};

/** “6 clases esta semana, en 3 días”: la carga de la semana en una frase. */
function resumenDeSemana(horario: HorarioSemanalDTO): string {
  const r = resumenSemana(horario);
  const dias = r.diasConClase === 1 ? '1 día' : `${r.diasConClase} días`;
  return `${r.clases} ${r.clases === 1 ? 'clase' : 'clases'} esta semana, en ${dias}`;
}

/**
 * La semana de lunes a sábado, un día por fila: cuántas clases hay y cuál es hoy. La teoría y el
 * laboratorio del mismo grupo cuentan como una clase.
 */
const SemanaDeUnVistazo: React.FC<{
  horario: HorarioSemanalDTO;
  hoy: DiaSemana;
  rutaHorario: string;
}> = ({ horario, hoy, rutaHorario }) => (
  <section
    aria-labelledby="titulo-semana"
    className="flex min-w-0 flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-5"
  >
    <div>
      <h2 id="titulo-semana" className="m-0 text-lg font-bold text-saie-text">
        Tu semana
      </h2>
      <p className="m-0 mt-0.5 text-sm text-saie-muted">{resumenDeSemana(horario)}</p>
    </div>
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {DIAS_LECTIVOS.map((d) => {
        const cantidad = clasesDelDia(horario, d);
        const esHoy = d === hoy;
        return (
          <li key={d}>
            <Link
              to={enlaceAlDia(rutaHorario, d)}
              aria-label={`${ETIQUETA_DIA[d]}${esHoy ? ', hoy' : ''}, ${textoClases(cantidad).toLowerCase()}`}
              className={`flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 text-sm no-underline transition-colors duration-200 ${
                esHoy
                  ? 'bg-saie-primary font-bold text-white'
                  : cantidad === 0
                    ? 'text-saie-muted hover:bg-saie-primary/5'
                    : 'font-medium text-saie-text hover:bg-saie-primary/5'
              }`}
            >
              <span aria-hidden="true">
                {ETIQUETA_DIA[d]}
                {esHoy && <span className="ml-2 text-xs font-medium opacity-85">hoy</span>}
              </span>
              <span aria-hidden="true" className="tabular-nums">
                {textoClases(cantidad)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  </section>
);

/** Esqueleto de “El resto de tu día” mientras llega el horario. */
const EsqueletoDelDia: React.FC = () => (
  <section aria-label="Cargando tus clases" className="flex flex-col gap-2">
    <EsqueletoCarga texto="Cargando tus clases del día…" forma="filas" />
  </section>
);

/** Esqueleto del panel de la semana: mismas seis filas que el real, para que nada salte. */
const EsqueletoSemana: React.FC = () => (
  <section
    aria-hidden="true"
    className="flex min-w-0 flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-5"
  >
    <div className="flex flex-col gap-2">
      <span className="saie-esqueleto h-4 w-2/3 rounded" />
      <span className="saie-esqueleto h-3 w-1/2 rounded" />
    </div>
    <div className="flex flex-col gap-1">
      {DIAS_LECTIVOS.map((d) => (
        <span key={d} className="saie-esqueleto block h-11 rounded-lg" />
      ))}
    </div>
  </section>
);

/** Cuántas clases se listan antes de indicar que hay más (el resto está en “Mi horario”). */
const MAX_CLASES_VISIBLES = 4;

/** Las clases del día (curso y grupo, con sus partes), en una lista vertical con su estado. */
const ListaDeClases: React.FC<{
  titulo: string;
  /** Texto breve a la derecha del título, p. ej. cuántas clases quedan. */
  nota?: string;
  clases: Clase[];
  horario: HorarioSemanalDTO;
  /** Minutos desde las 00:00; si es null las clases son de otro día y no llevan estado. */
  ahora: number | null;
  rutaHorario: string;
}> = ({ titulo, nota, clases, horario, ahora, rutaHorario }) => {
  const visibles = clases.slice(0, MAX_CLASES_VISIBLES);
  const ocultas = clases.length - visibles.length;
  const colores = useMemo(
    () => asignarColoresCursos(todasLasSesiones(horario).map((s) => s.codigoCurso)),
    [horario],
  );
  if (clases.length === 0) return null;
  return (
    <section aria-labelledby="titulo-hoy" className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="titulo-hoy" className="m-0 text-lg font-bold text-saie-text">
          {titulo}
        </h2>
        {nota && <p className="m-0 text-sm text-saie-muted">{nota}</p>}
      </div>
      <ol className="saie-stagger m-0 flex min-h-0 list-none flex-col gap-2 p-0 pb-1">
        {visibles.map((clase) => {
          const franja = franjaDe(clase);
          const estado = ahora === null ? null : estadoDeClase(franja, ahora);
          const color = colores[clase.codigoCurso] ?? PALETA_CURSOS[0];
          return (
            <li
              key={claveDe(clase)}
              // En el teléfono: la hora arriba y el curso con sus aulas a todo el ancho (UI-08).
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 rounded-xl border border-saie-divider bg-white px-4 py-3.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto] ${
                estado === 'FINALIZADA' ? 'opacity-60' : ''
              }`}
            >
              <span className="col-start-1 row-start-1 pt-0.5 text-sm font-bold tabular-nums text-saie-text">
                {formatearRango(franja.horaInicio, franja.horaFin)}
              </span>
              <span className="col-span-2 row-start-2 flex min-w-0 flex-col gap-1 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                <span className="flex items-center gap-2 text-base font-bold leading-6 text-saie-text">
                  {/* El color del curso es el mismo en todas las pantallas (Issue 3.40). */}
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color.borde }}
                  />
                  {formatearNombre(clase.nombreCurso)}
                </span>
                <span className="text-sm text-saie-muted">
                  Grupo {clase.grupo} · {partesDe(clase)}
                </span>
                {clase.clases.map((s) => (
                  <span key={`${s.seccionId}-${s.horaInicio}`} className="flex flex-col text-sm">
                    <span className="text-saie-text">
                      {clase.clases.length > 1 && (
                        <span className="font-medium">
                          {etiquetaTipoClase(s.tipoEspacioRequerido)}:{' '}
                        </span>
                      )}
                      {resumenUbicacion(s.espacios)}
                    </span>
                    <MarcaCambio cambio={s.cambioEnFecha} className="mt-1" />
                  </span>
                ))}
              </span>
              {estado && (
                <span className="col-start-2 row-start-1 sm:col-start-3">
                  <BadgeEstadoClase estado={estado} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {ocultas > 0 && (
        <Link
          to={rutaHorario}
          className="text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
        >
          {ocultas === 1 ? 'Hay 1 clase más' : `Hay ${ocultas} clases más`}: ver el horario
        </Link>
      )}
    </section>
  );
};

export interface TableroInicioProps {
  horario: HorarioSemanalDTO | null;
  /** Mientras llega el horario por primera vez. */
  cargando: boolean;
  error: string | null;
  onReintentar: () => void;
  ahora: Date;
  /** La pantalla del horario completo (los días de “Tu semana” y “ver el horario” llevan ahí). */
  rutaHorario: string;
  comoLlegar?: ComoLlegar;
  /** Bajo “Tu semana”, en la columna derecha (p. ej. las cifras del docente). */
  lateral?: React.ReactNode;
  /** Bajo la clase de ahora y la lista del día, en la columna principal. */
  pie?: React.ReactNode;
}

/**
 * El tablero de Inicio del alumno y del docente: la clase en curso o la próxima (grande, con
 * dónde es y cómo llegar), el resto del día y, a la derecha, la semana de un vistazo. Una clase
 * es el curso y su grupo: la teoría y el laboratorio seguidos son una sola clase con dos partes.
 */
export const TableroInicio: React.FC<TableroInicioProps> = ({
  horario,
  cargando: cargandoHorario,
  error: errorHorario,
  onReintentar,
  ahora,
  rutaHorario,
  comoLlegar,
  lateral,
  pie,
}) => {
  const minutos = minutosDeFecha(ahora);
  const hoy = diaDeFecha(ahora);
  const sesionesHoy = useMemo(
    () => (horario ? ordenarSesiones(sesionesDeDia(horario, hoy)) : []),
    [horario, hoy],
  );
  const clasesHoy = useMemo(() => agruparClases(sesionesHoy), [sesionesHoy]);
  // La parte en curso o, si ninguna ha empezado, la próxima de hoy; su clase es la destacada.
  const parte = sesionesHoy.find((s) => estadoDeClase(s, minutos) !== 'FINALIZADA') ?? null;
  const destacada = parte ? (clasesHoy.find((c) => c.clases.includes(parte)) ?? null) : null;
  const proximoDia = horario && !destacada ? proximoDiaConClases(horario, hoy) : null;
  const hayClases = horario ? todasLasSesiones(horario).length > 0 : false;
  // La clase destacada ya está en la tarjeta guinda: la lista muestra solo las demás.
  const otrasHoy = clasesHoy.filter((c) => c !== destacada);
  const quedanHoy = clasesHoy.filter(
    (c) => estadoDeClase(franjaDe(c), minutos) !== 'FINALIZADA',
  ).length;
  // Sin horario todavía no se sabe si hay clases: se muestra un esqueleto, nunca “no tienes clases”.
  const cargando = cargandoHorario && !horario && !errorHorario;
  const estadoTarjeta = cargando
    ? 'cargando'
    : horario
      ? 'listo'
      : errorHorario
        ? 'error'
        : 'listo';
  const mostrarLateral = cargando || Boolean(horario && hayClases) || Boolean(lateral);

  return (
    <div
      className={`grid grid-cols-1 gap-6 lg:items-start ${mostrarLateral ? 'lg:grid-cols-12' : ''}`}
    >
      <div
        className={`flex min-h-0 min-w-0 flex-col gap-6 ${mostrarLateral ? 'lg:col-span-8' : ''}`}
      >
        <AvisoCambiosDeHoy sesiones={sesionesHoy} ahora={ahora} />

        <section
          aria-label="Tu clase de ahora"
          className="flex min-w-0 flex-col gap-4 rounded-2xl bg-gradient-to-br from-saie-primary to-saie-primary-dark p-6 text-white"
        >
          <TarjetaProxima
            clase={destacada}
            parte={parte}
            hayClasesHoy={sesionesHoy.length > 0}
            proximoDia={proximoDia}
            ahora={minutos}
            carga={estadoTarjeta}
            comoLlegar={comoLlegar}
          />
        </section>

        {errorHorario && (
          <EstadoError
            mensaje={`No pudimos cargar tu horario. ${errorHorario}`}
            onReintentar={onReintentar}
          />
        )}

        {cargando ? (
          <EsqueletoDelDia />
        ) : horario && hayClases ? (
          clasesHoy.length > 0 ? (
            otrasHoy.length > 0 ? (
              <ListaDeClases
                titulo={destacada ? 'El resto de tu día' : 'Tu día de hoy'}
                nota={
                  quedanHoy === 1 ? 'Te queda 1 clase hoy' : `Te quedan ${quedanHoy} clases hoy`
                }
                clases={otrasHoy}
                horario={horario}
                ahora={minutos}
                rutaHorario={rutaHorario}
              />
            ) : null
          ) : (
            proximoDia && (
              <ListaDeClases
                titulo={`Lo que viene el ${ETIQUETA_DIA[proximoDia.dia].toLowerCase()}`}
                clases={agruparClases(proximoDia.sesiones)}
                horario={horario}
                ahora={null}
                rutaHorario={rutaHorario}
              />
            )
          )
        ) : (
          !cargandoHorario &&
          !errorHorario && (
            <EstadoVacio
              titulo="Sin clases todavía"
              descripcion="Cuando se asignen las aulas, aquí verás tus clases del día."
              accion={
                <BotonEnlace to={rutaHorario} variante="secundario" tamano="sm">
                  Ver el horario
                </BotonEnlace>
              }
            />
          )
        )}
        {pie}
      </div>

      {mostrarLateral && (
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-4">
          {horario && hayClases ? (
            <SemanaDeUnVistazo horario={horario} hoy={hoy} rutaHorario={rutaHorario} />
          ) : (
            cargando && <EsqueletoSemana />
          )}
          {lateral}
        </div>
      )}
    </div>
  );
};

export default TableroInicio;
