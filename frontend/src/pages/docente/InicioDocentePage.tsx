import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PaginaDocente from '../../components/docente/PaginaDocente';
import AvisosCambioAula from '../../components/docente/AvisosCambioAula';
import TableroInicio from '../../components/estudiante/TableroInicio';
import type { ComoLlegar } from '../../components/estudiante/TableroInicio';
import { RUTAS } from '../../config/rutas';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_HORARIO_DOCENTE, obtenerHorarioDocente } from '../../services/docente';
import { obtenerAccesibilidadDocente } from '../../services/accesibilidad';
import { CLAVE_ACCESIBILIDAD_DOCENTE } from '../../services/solicitudesDocente';
import type { EspacioAsignadoDTO } from '../../types/consulta';
import type { HorarioDocenteDTO } from '../../types/docente';
import { formatearFechaCivil, fechaLarga } from '../../utils/fechas';
import {
  fechaActual,
  formatearMinutos,
  grupoDeSeccion,
  resumenSemana,
  saludoSegunHora,
} from '../../utils/horario';
import { formatearNombre, primerNombre } from '../../utils/etiquetas';

// El mapa (planos y cálculo de la ruta) se carga solo si se pide “Cómo llegar”.
const MapaConsulta = lazy(() => import('../../components/consulta/MapaConsulta'));

const UN_MINUTO_MS = 60_000;

/**
 * Las cifras del docente en el periodo. Una sección es el curso y su grupo: la teoría y el
 * laboratorio del mismo grupo son una sola sección, no dos.
 */
function cifrasDocente(horario: HorarioDocenteDTO): { valor: string; etiqueta: string }[] {
  const r = resumenSemana(horario);
  const activas = horario.asignacionesActivas;
  const secciones = new Set(
    activas.map((a) => `${a.codigoCurso}|${grupoDeSeccion(a.codigoSeccion)}`),
  ).size;
  const cursos = new Set(activas.map((a) => a.codigoCurso)).size;
  const alumnos = horario.alumnosACargo ?? 0;
  return [
    { valor: String(cursos), etiqueta: cursos === 1 ? 'curso' : 'cursos' },
    { valor: String(secciones), etiqueta: secciones === 1 ? 'sección' : 'secciones' },
    { valor: String(alumnos), etiqueta: alumnos === 1 ? 'alumno' : 'alumnos' },
    { valor: formatearMinutos(r.minutos), etiqueta: 'de clase a la semana' },
  ];
}

/** “Tu periodo”: cursos, secciones, alumnos y horas, bajo “Tu semana”. */
const TuPeriodo: React.FC<{ horario: HorarioDocenteDTO }> = ({ horario }) => (
  <section
    aria-labelledby="titulo-periodo"
    className="flex min-w-0 flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-5"
  >
    <div>
      <h2 id="titulo-periodo" className="m-0 text-lg font-bold text-saie-text">
        Tu periodo
      </h2>
      {horario.periodo && (
        <p className="m-0 mt-0.5 text-sm text-saie-muted">Periodo lectivo {horario.periodo}</p>
      )}
    </div>
    <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
      {cifrasDocente(horario).map((c) => (
        <li key={c.etiqueta} className="flex flex-col rounded-xl bg-saie-canvas px-3 py-2.5">
          <span className="text-xl font-bold tabular-nums text-saie-text">{c.valor}</span>
          <span className="text-sm text-saie-muted">{c.etiqueta}</span>
        </li>
      ))}
    </ul>
  </section>
);

/**
 * Portada del portal docente (Issue 7.8): el mismo tablero que la del alumno (la clase de ahora o
 * la próxima, grande; el resto del día; la semana a la derecha), más las cifras del periodo y los
 * cambios de aula. Los datos salen de GET /docente/horario (Issue 7.12).
 */
export const InicioDocentePage: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorarioDocente, {
    clave: CLAVE_HORARIO_DOCENTE,
  });
  const [referencia, setReferencia] = useState<Date>(ahora ?? fechaActual);
  const [mapa, setMapa] = useState<{ titulo: string; espacios: EspacioAsignadoDTO[] } | null>(null);

  // La cuenta regresiva se actualiza cada minuto (salvo en pruebas, con una hora fija).
  useEffect(() => {
    if (ahora) return undefined;
    const temporizador = setInterval(() => setReferencia(fechaActual()), UN_MINUTO_MS);
    return () => clearInterval(temporizador);
  }, [ahora]);

  const nombre = primerNombre(datos?.nombreDocente);
  const comoLlegar: ComoLlegar = {
    abrir: (s, espacio) =>
      setMapa({
        titulo: `Cómo llegar · ${formatearNombre(s.nombreCurso)}`,
        espacios: espacio ? [espacio] : s.espacios,
      }),
  };

  return (
    <PaginaDocente
      titulo={`${saludoSegunHora(referencia)}${nombre ? `, ${nombre}` : ''}`}
      descripcion={`${fechaLarga(referencia).replace(/^./, (c) => c.toUpperCase())}${
        datos?.periodo ? ` · Periodo lectivo ${datos.periodo}` : ''
      }`}
    >
      <TableroInicio
        horario={datos ?? null}
        cargando={cargando}
        error={error}
        onReintentar={recargar}
        ahora={referencia}
        rutaHorario={RUTAS.horarioDocente}
        comoLlegar={comoLlegar}
        lateral={
          datos ? (
            <>
              <TuPeriodo horario={datos} />
              {/* DO-04: el pedido se hace en “Solicitudes”; aquí solo su estado, si hay uno. */}
              <LineaAccesibilidad />
            </>
          ) : undefined
        }
      />

      {/* Issue 7.18: los cambios de aula, a todo el ancho bajo la clase y la semana. */}
      {datos && <AvisosCambioAula cambios={datos.cambiosDeAula ?? []} />}

      {mapa && (
        <Suspense fallback={null}>
          <MapaConsulta
            titulo={mapa.titulo}
            espacios={mapa.espacios}
            onCerrar={() => setMapa(null)}
          />
        </Suspense>
      )}
    </PaginaDocente>
  );
};

/** DO-04: “Aulas en el piso 1: aprobado hasta el 15 dic.”, con enlace a “Solicitudes”. */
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
    <p className="m-0 rounded-2xl border border-saie-divider bg-white p-4 text-sm text-saie-text">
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
