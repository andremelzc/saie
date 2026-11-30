import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PaginaDocente from '../../components/docente/PaginaDocente';
import AvisosCambioAula from '../../components/docente/AvisosCambioAula';
import { BadgeEstadoClase, EstadoVacio } from '../../components/estudiante/ElementosHorario';
import MarcaCambio from '../../components/clases/MarcaCambio';
import { textoDeCambio } from '../../utils/clasesEnFecha';
import { EstadoError } from '../../components/ui/EstadoError';
import { RUTAS } from '../../config/rutas';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_HORARIO_DOCENTE, obtenerHorarioDocente } from '../../services/docente';
import { obtenerAccesibilidadDocente } from '../../services/accesibilidad';
import { CLAVE_ACCESIBILIDAD_DOCENTE } from '../../services/solicitudesDocente';
import { formatearFechaCivil } from '../../utils/fechas';
import type { DiaSemana } from '../../types/consulta';
import type { HorarioDocenteDTO } from '../../types/docente';
import { proximaClaseDocente } from '../../utils/docente';
import type { ProximaClase } from '../../utils/docente';
import { fechaLarga } from '../../utils/fechas';
import {
  ABREVIATURA_DIA,
  agruparClases,
  cuentaRegresiva,
  DIAS_LECTIVOS,
  diaDeFecha,
  ETIQUETA_DIA,
  estadoDeClase,
  etiquetaTipoClase,
  fechaActual,
  formatearMinutos,
  formatearRango,
  minutosDeFecha,
  resumenSemana,
  resumenUbicacion,
  rotuloClase,
  saludoSegunHora,
  sesionesDeDia,
} from '../../utils/horario';
import { plural } from '../../utils/texto';
import { formatearNombre } from '../../utils/etiquetas';

const UN_MINUTO_MS = 60_000;

const TarjetaProximaClase: React.FC<{ proxima: ProximaClase | null; ahora: number }> = ({
  proxima,
  ahora,
}) => {
  if (!proxima) {
    return (
      <div className="flex flex-col gap-1">
        <h2 className="m-0 font-serif text-xl font-bold">No tienes clases programadas</h2>
        <p className="m-0 text-sm text-white/85">
          Cuando se asignen aulas a tus secciones, tu próxima clase aparecerá aquí.
        </p>
      </div>
    );
  }

  const { sesion, dia, esHoy } = proxima;
  const estado = esHoy ? estadoDeClase(sesion, ahora) : 'PROXIMA';
  const enCurso = estado === 'EN_CURSO';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-sm font-bold text-white/85">
          {enCurso ? 'Clase en curso' : 'Tu próxima clase'}
        </p>
        {esHoy && <BadgeEstadoClase estado={estado} />}
      </div>
      <h2 className="m-0 font-serif text-2xl font-bold leading-8">
        {formatearNombre(sesion.nombreCurso)}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-white/90">
        <li className="flex flex-wrap items-center gap-2">
          <span className="font-medium">
            {esHoy ? 'Hoy' : ETIQUETA_DIA[dia]} ·{' '}
            {formatearRango(sesion.horaInicio, sesion.horaFin)}
          </span>
          {esHoy && (
            <span
              className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold"
              aria-live="polite"
            >
              {cuentaRegresiva(sesion, ahora)}
            </span>
          )}
        </li>
        <li>
          {rotuloClase(sesion)} — {resumenUbicacion(sesion.espacios, 'largo')}
        </li>
        {sesion.cambioEnFecha && (
          <li className="rounded-lg bg-white/15 px-2.5 py-1 font-medium">
            {textoDeCambio(sesion.cambioEnFecha)}
          </li>
        )}
      </ul>
    </div>
  );
};

/** Las cuatro cifras del docente en el periodo. */
function cifrasDocente(horario: HorarioDocenteDTO): { valor: string; etiqueta: string }[] {
  const r = resumenSemana(horario);
  const secciones = horario.asignacionesActivas.length;
  const alumnos = horario.alumnosACargo ?? 0;
  const cursos = new Set(horario.asignacionesActivas.map((a) => a.codigoCurso)).size;
  return [
    {
      valor: String(secciones),
      etiqueta: secciones === 1 ? 'sección activa' : 'secciones activas',
    },
    {
      valor: String(r.clases),
      etiqueta: r.clases === 1 ? 'clase por semana' : 'clases por semana',
    },
    {
      valor: String(alumnos),
      etiqueta: `${alumnos === 1 ? 'alumno' : 'alumnos'} en ${plural(cursos, 'curso', 'cursos')}`,
    },
    { valor: formatearMinutos(r.minutos), etiqueta: 'de clase a la semana' },
  ];
}

/** De lunes a sábado: cuántas clases hay cada día y cuál es hoy. */
const SemanaDeUnVistazo: React.FC<{ horario: HorarioDocenteDTO; hoy: DiaSemana }> = ({
  horario,
  hoy,
}) => (
  <section aria-labelledby="titulo-semana" className="flex min-w-0 flex-col gap-2">
    <h2 id="titulo-semana" className="m-0 text-sm font-bold text-saie-text">
      Tu semana de un vistazo
    </h2>
    <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-6">
      {DIAS_LECTIVOS.map((d) => {
        const cantidad = (horario.dias[d] ?? []).length;
        const esHoy = d === hoy;
        return (
          <li key={d}>
            <Link
              to={RUTAS.horarioDocente}
              aria-label={`${ETIQUETA_DIA[d]}${esHoy ? ', hoy' : ''}, ${
                cantidad === 1 ? '1 clase' : `${cantidad} clases`
              }`}
              className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm no-underline transition-colors pointer-coarse:min-h-11 ${
                esHoy
                  ? 'border-saie-primary bg-saie-primary text-white'
                  : cantidad === 0
                    ? 'border-saie-divider text-saie-muted hover:bg-saie-primary/10'
                    : 'border-saie-divider text-saie-text hover:bg-saie-primary/10'
              }`}
            >
              <span aria-hidden="true">{ABREVIATURA_DIA[d]}</span>
              <span aria-hidden="true" className="font-bold tabular-nums">
                {cantidad}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  </section>
);

/**
 * Portada del portal docente (Issue 7.8), con el mismo esquema que la del alumno: la clase en
 * curso o la próxima con su cuenta regresiva, los cambios de aula, las clases de hoy y, al final,
 * la semana con las cifras del periodo. Los datos salen de GET /docente/horario (Issue 7.12).
 */
export const InicioDocentePage: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorarioDocente, {
    clave: CLAVE_HORARIO_DOCENTE,
  });
  const [referencia, setReferencia] = useState<Date>(ahora ?? fechaActual);

  // La cuenta regresiva se actualiza cada minuto (salvo en pruebas, con una hora fija).
  useEffect(() => {
    if (ahora) return undefined;
    const temporizador = setInterval(() => setReferencia(fechaActual()), UN_MINUTO_MS);
    return () => clearInterval(temporizador);
  }, [ahora]);

  const minutos = minutosDeFecha(referencia);
  const hoy = diaDeFecha(referencia);
  const proxima = datos ? proximaClaseDocente(datos, hoy, minutos) : null;
  const clasesHoy = useMemo(() => (datos ? sesionesDeDia(datos, hoy) : []), [datos, hoy]);
  const hayClases = datos ? resumenSemana(datos).clases > 0 : false;

  return (
    <PaginaDocente
      titulo="Portal del docente"
      descripcion={datos?.periodo ? `Periodo lectivo ${datos.periodo}` : undefined}
    >
      {error && <EstadoError mensaje={error} onReintentar={recargar} />}

      <section
        aria-label="Próxima clase"
        aria-busy={cargando && !datos}
        className="flex min-w-0 flex-col gap-3 rounded-2xl bg-gradient-to-br from-saie-primary to-saie-primary-dark p-5 text-white"
      >
        <p className="m-0 text-sm text-white/80">
          {saludoSegunHora(referencia)} · {fechaLarga(referencia)}
        </p>
        {error ? (
          <p className="m-0 text-sm text-white/90">No pudimos cargar tu horario.</p>
        ) : cargando && !datos ? (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">Cargando tu próxima clase…</span>
            <span
              aria-hidden="true"
              className="saie-pulso block h-7 w-2/3 rounded-md bg-white/25"
            />
            <span
              aria-hidden="true"
              className="saie-pulso block h-4 w-1/2 rounded-md bg-white/25"
            />
          </div>
        ) : (
          <TarjetaProximaClase proxima={proxima} ahora={minutos} />
        )}
      </section>

      {/* Issue 7.18: el cambio de aula va justo bajo la próxima clase, que ya muestra la actual. */}
      {datos && <AvisosCambioAula cambios={datos.cambiosDeAula ?? []} />}

      {datos && (
        <section aria-labelledby="titulo-hoy" className="flex flex-col gap-2">
          <h2 id="titulo-hoy" className="m-0 text-sm font-bold text-saie-text">
            Tus clases de hoy
          </h2>
          {clasesHoy.length === 0 ? (
            <EstadoVacio
              compacto
              titulo="Hoy no tienes clases"
              descripcion="Revisa tu horario de la semana o el estado de tu laboratorio."
            />
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {agruparClases(clasesHoy).map((grupo) => (
                <li
                  key={`${grupo.codigoCurso}-${grupo.grupo}`}
                  className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4"
                >
                  <div>
                    <p className="m-0 font-bold">{grupo.nombreCurso}</p>
                    <p className="m-0 text-sm text-saie-muted">
                      {grupo.codigoCurso} · Grupo {grupo.grupo}
                    </p>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {grupo.clases.map((s) => (
                      <li
                        key={`${s.seccionId}-${s.horaInicio}`}
                        className="flex flex-col gap-0.5 border-t border-saie-divider pt-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">
                            {etiquetaTipoClase(s.tipoEspacioRequerido)}
                          </span>
                          <BadgeEstadoClase estado={estadoDeClase(s, minutos)} />
                        </div>
                        <span className="text-sm text-saie-muted tabular-nums">
                          {formatearRango(s.horaInicio, s.horaFin)} · {resumenUbicacion(s.espacios)}
                        </span>
                        <MarcaCambio cambio={s.cambioEnFecha} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {cargando && !datos && (
        <div
          aria-hidden="true"
          className="saie-esqueleto h-24 rounded-2xl border border-saie-divider"
        />
      )}
      {datos && (
        <div className="flex flex-col gap-4 rounded-2xl border border-saie-divider bg-white p-4 lg:flex-row lg:items-end lg:justify-between">
          {hayClases && <SemanaDeUnVistazo horario={datos} hoy={hoy} />}
          <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-1 p-0 text-sm">
            {cifrasDocente(datos).map((c) => (
              <li key={c.etiqueta} className="flex items-baseline gap-1.5">
                <span className="whitespace-nowrap font-bold tabular-nums">{c.valor}</span>
                <span className="text-saie-muted">{c.etiqueta}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* DO-04: el pedido se hace en «Mis solicitudes»; aquí solo su estado, si hay uno. */}
      <LineaAccesibilidad />
    </PaginaDocente>
  );
};

/** DO-04: «Aulas en el piso 1: aprobado hasta el 15 dic.», con enlace a «Mis solicitudes». */
const LineaAccesibilidad: React.FC = () => {
  const { datos } = useCarga(obtenerAccesibilidadDocente, { clave: CLAVE_ACCESIBILIDAD_DOCENTE });
  if (!datos) return null;
  const s = datos.solicitud;
  let estado: string | null = null;
  if (datos.aprobada) {
    const hasta = formatearFechaCivil(datos.vigenteHasta);
    estado = hasta ? `aprobado hasta el ${hasta}` : 'aprobado';
  } else if (s?.estado === 'PENDIENTE') {
    estado = 'pendiente de Coordinación';
  } else if (s?.estado === 'RECHAZADA') {
    estado = 'no aprobado';
  }
  if (!estado) return null;
  return (
    <p className="m-0 text-sm text-saie-text">
      <span className="font-semibold">Aulas en el piso 1:</span> {estado} ·{' '}
      <Link
        to={`${RUTAS.solicitudesDocente}?nueva=accesibilidad`}
        className="font-semibold text-saie-primary underline-offset-2 hover:underline"
      >
        Ver o cambiar
      </Link>
    </p>
  );
};

export default InicioDocentePage;
