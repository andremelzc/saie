import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { VeredictoVerificacion } from '../../components/admin/VeredictoVerificacion';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { Drawer } from '../../components/ui/Drawer';
import {
  PARAMS_SECCIONES,
  RUTAS,
  rutaEditarHorarioSeccion,
  rutaHistorialSeccion,
} from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import {
  ejecutarCorrida,
  CLAVE_LABORATORIOS_ESTADO,
  obtenerAlertas,
  obtenerEscaladas,
  obtenerIncidencias,
  obtenerLaboratoriosConEstado,
  obtenerMapaOcupacionAdmin,
  obtenerUltimaCorrida,
  obtenerSecciones,
  reintentarSeccion,
} from '../../services/admin';
import VistaMapa from '../../components/mapa2d/VistaMapa';
import { ENLACE_PLANOS } from '../../components/mapa2d/ocupacionReal';
import { EstadoError } from '../../components/ui/EstadoError';
import { useOcupacionMapa } from '../../hooks/useOcupacionMapa';
import type {
  ResumenAsignacionDTO,
  ResultadoVerificacionDTO,
  SeccionEscaladaDTO,
  UltimaCorridaDTO,
} from '../../types/admin';
import {
  describirMotivoEscalamiento,
  fraseMotivoEscalamiento,
  rotuloSeccion,
  separarDatosIncompletos,
  softwareFaltanteDeMotivo,
} from '../../utils/admin';
import {
  formatearBloqueHorario,
  formatearEspacio,
  formatearEspacios,
  ETIQUETA_TIPO_ALERTA,
} from '../../utils/etiquetas';
import { formatearFechaCorta, formatearDiaMes } from '../../utils/fechas';
import { plural } from '../../utils/texto';
import { fraseDeAlerta } from '../../utils/alertas';
import { ICONOS } from '../../components/ui/iconos';
import { TEXTOS_ASIGNACION } from '../../config/textos';
import { Metrica, TiraMetricas } from '../../components/admin/Metrica';
import ReorganizacionPrioridad from '../../components/admin/ReorganizacionPrioridad';
import { GrupoAcciones } from '../../components/ui/GrupoAcciones';
import { CandidatosSeccion } from '../../components/admin/CandidatosSeccion';
import { obtenerSoftwarePorInstalar, obtenerSolicitudes } from '../../services/solicitudesSoftware';

/**
 * Issue 4.20 — inicio de Coordinación Académica.
 *
 * Es un tablero: todo lo que hay que ver de la asignación cabe en una pantalla sin
 * scrollear. Las listas largas (las secciones que esperan revisión) llevan su propio scroll
 * interno y el resto son tarjetas fijas.
 */

/** Incidencias de los docentes que Jefatura aún no cerró (Issue 4.60). */
const obtenerIncidenciasPendientes = () => obtenerIncidencias({ estado: 'PENDIENTE' });
/** M-01: cuántas secciones hay en cada estado (basta una fila: las cifras vienen aparte). */
const cargarConteosSecciones = async () => (await obtenerSecciones({ limite: 1 })).conteos ?? null;
/** M-01: cuántos pedidos de software esperan respuesta. */
const cargarPedidosPendientes = async () => (await obtenerSolicitudes('PENDIENTE')).total;
/** A-01: `async` para que un fallo llegue como error de carga y no rompa el Inicio. */
const cargarUltimaCorrida = async () => obtenerUltimaCorrida();

/**
 * Cifra de incidencias pendientes en el inicio de Jefatura (Issue 4.60, F-02): una
 * incidencia de prioridad alta no debe esperar a que alguien entre a buscarla.
 */
const MetricaIncidencias: React.FC = () => {
  const incidencias = useCarga(obtenerIncidenciasPendientes, { clave: 'incidencias:pendientes' });
  const total = incidencias.datos?.length ?? null;
  // Rojo si alguna pendiente es de prioridad alta; ámbar si solo hay de prioridad media o baja.
  const altas = incidencias.datos?.filter((i) => i.prioridad === 'ALTA').length ?? 0;
  return (
    <Metrica
      etiqueta="Incidencias pendientes"
      valor={total}
      cargando={incidencias.cargando && !incidencias.datos}
      sinDato={incidencias.error ? 'no disponible' : undefined}
      tono={altas > 0 ? 'peligro' : total ? 'advertencia' : 'neutro'}
      icono={ICONOS.portapapeles}
      to={RUTAS.incidenciasAdmin}
      textoEnlace="Ver incidencias"
    />
  );
};

/**
 * Enlace de acceso a una pantalla del panel. El nombre accesible es el contenido visible
 * (título, descripción y «Abrir»): un `aria-label` propio se descarta en la cola y además
 * incumple la regla «label-content-name-mismatch» de axe (WCAG 2.5.3), que exige que el texto
 * visible forme parte del nombre accesible.
 */
const Acceso: React.FC<{ to: string; titulo: string; descripcion: string; trazo: string }> = ({
  to,
  titulo,
  descripcion,
  trazo,
}) => (
  <Link
    to={to}
    className="group flex items-start gap-3 rounded-xl border border-saie-divider bg-white p-3 no-underline transition-colors hover:border-saie-primary"
  >
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-saie-primary/10 text-saie-primary"
    >
      <svg
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
      >
        <path d={trazo} />
      </svg>
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-bold text-saie-text">{titulo}</span>
      <span className="block text-sm text-saie-muted">{descripcion}</span>
    </span>
  </Link>
);

/** Acceso compacto del tablero: solo icono y título; la descripción vive en la pestaña. */
const Atajo: React.FC<{ to: string; titulo: string; trazo: string }> = ({ to, titulo, trazo }) => (
  <Link
    to={to}
    className="flex min-w-0 items-center gap-2.5 rounded-xl border border-saie-divider bg-white p-2 no-underline transition-colors hover:border-saie-primary"
  >
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-saie-primary/10 text-saie-primary"
    >
      <svg
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
      >
        <path d={trazo} />
      </svg>
    </span>
    <span className="min-w-0 break-words text-sm font-semibold leading-tight text-saie-text">
      {titulo}
    </span>
  </Link>
);

/** Texto del distintivo del verificador según el resultado de la corrida. */
function textoVerificador(verificacion: ResultadoVerificacionDTO | null): string {
  if (!verificacion) return TEXTOS_ASIGNACION.distintivoSinNada;
  if (verificacion.conforme) {
    return `Conforme · ${verificacion.totalRevisadas} revisadas`;
  }
  return `No conforme · ${plural(verificacion.totalViolaciones, 'incumplimiento', 'incumplimientos')}`;
}

/** Colores del distintivo del verificador. */
function claseVerificador(verificacion: ResultadoVerificacionDTO | null): string {
  if (!verificacion) return 'bg-white/15 text-white';
  if (verificacion.conforme) return 'bg-saie-success-soft text-saie-success-strong';
  return 'bg-saie-danger-soft text-saie-danger-strong';
}

/** A-01 / F-10: «Última asignación: 28 nov., 02:00 · automática · 228 secciones revisadas». */
function textoUltimaCorrida(u: UltimaCorridaDTO): string {
  const partes = [
    `Última asignación: ${formatearFechaCorta(u.fecha)}`,
    u.origen === 'TIEMPO' ? 'automática' : 'pedida por Coordinación',
  ];
  if (u.totalSecciones !== null) {
    partes.push(plural(u.totalSecciones, 'sección revisada', 'secciones revisadas'));
  }
  // M-01: las cifras de la corrida van aquí; la tira de arriba es solo de pendientes.
  if (u.asignadas !== null && u.mantenidas !== null) {
    partes.push(`${u.asignadas} con aula nueva`, `${u.mantenidas} conservan la suya`);
  }
  return `${partes.join(' · ')}.`;
}

/** Resultado de reintentar una sección: sigue en revisión, se le asignó aula o conserva la suya. */
function textoResultadoSeccion(
  resumen: ResumenAsignacionDTO,
  anterior?: SeccionEscaladaDTO,
): string {
  if (resumen.escaladas > 0) {
    // B-03: si el motivo es el mismo que antes, nada cambió desde el último intento.
    const motivo = resumen.resultados[0]?.motivoEscalamiento ?? null;
    if (anterior && motivo === anterior.motivoEscalamiento) {
      return `Sigue en revisión: nada cambió desde el último intento (${formatearFechaCorta(anterior.fechaEscalamiento)}). Reintenta cuando se instale el software, se libere un espacio o cambie el horario.`;
    }
    return 'Esta sección sigue en revisión, ahora por otro motivo.';
  }
  if (resumen.asignadas > 0) return 'Se le asignó un aula a esta sección.';
  return 'Esta sección conserva el aula que ya tenía.';
}

/**
 * Una sección escalada, en formato compacto: el motivo en lenguaje llano, la acción sugerida
 * y el reintento. El código interno del motivo queda plegado, bajo «Código de soporte».
 */
const FilaEscalada: React.FC<{
  seccion: SeccionEscaladaDTO;
  reintentando: boolean;
  deshabilitado: boolean;
  onReintentar: (seccion: SeccionEscaladaDTO) => void;
}> = ({ seccion, reintentando, deshabilitado, onReintentar }) => {
  const motivo = describirMotivoEscalamiento(seccion.motivoEscalamiento);
  const alumnos = seccion.seccion.alumnosMatriculados;
  const horarios = seccion.seccion.horarios ?? [];
  const esLaboratorio = seccion.seccion.tipoEspacioRequerido === 'LABORATORIO';
  // Con los laboratorios candidatos a la vista, «Revisar laboratorios» (Espacios sin filtro) sobra.
  const accion = esLaboratorio && motivo.codigo === 'SOFTWARE_FALTANTE' ? null : motivo.accion;

  return (
    <li className="flex flex-col gap-3 border-b border-saie-divider py-2.5 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          {/* «Grupo 2 · Laboratorio» en vez de «2-LAB», que se leía como «Laboratorio 2». */}
          <p className="m-0 text-sm font-semibold text-saie-text">
            {rotuloSeccion(seccion.seccion)}
          </p>
          <BadgeEstado tono="advertencia">{motivo.etiqueta}</BadgeEstado>
        </div>
        {/* §3.2: cuándo, para cuántos y quién dicta, en una línea. */}
        <p className="m-0 text-sm text-saie-muted">
          {[
            horarios
              .map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin))
              .join(' · '),
            `${alumnos} ${alumnos === 1 ? 'alumno' : 'alumnos'}`,
            seccion.seccion.docenteNombre,
            seccion.seccion.codigoCurso,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {/* B-08: el motivo una sola vez, redactado; sin el texto del motor ni su código. */}
        <p className="m-0 text-sm text-saie-text">{fraseMotivoEscalamiento(seccion)}</p>
        <p className="m-0 text-sm text-saie-text">
          {seccion.asignacionAnterior
            ? `Antes estaba en ${formatearEspacios(seccion.asignacionAnterior)} · lo perdió el ${formatearDiaMes(seccion.esperaDesde ?? seccion.fechaEscalamiento)} · `
            : `Sin aula desde el ${formatearDiaMes(seccion.esperaDesde ?? seccion.fechaEscalamiento)} · `}
          <Link
            to={rutaHistorialSeccion(seccion.seccion.id, rotuloSeccion(seccion.seccion))}
            aria-label={`Historial de ${rotuloSeccion(seccion.seccion)}`}
            className="inline-flex min-h-11 items-center font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            Historial
          </Link>
        </p>
        {/* §3.2: qué laboratorios lo tienen (y quién los ocupa) y cuáles están libres. */}
        {esLaboratorio && (
          <div className="rounded-lg bg-saie-canvas p-2">
            <CandidatosSeccion seccionId={seccion.seccion.id} conInstalar={false} />
          </div>
        )}
      </div>
      <GrupoAcciones className="w-full shrink-0 sm:w-auto sm:self-end">
        <Boton
          variante={accion ? 'secundario' : 'primario'}
          tamano="sm"
          onClick={() => onReintentar(seccion)}
          cargando={reintentando}
          textoCargando="Reintentando…"
          disabled={deshabilitado}
          title={
            motivo.codigo === 'SIN_HORARIOS_DEFINIDOS'
              ? 'Vuelve a intentar después de cargar el horario'
              : 'Vuelve a ejecutar la asignación de esta sección'
          }
        >
          Reintentar
        </Boton>
        {accion && (
          <BotonEnlace to={accion.to} variante="primario" tamano="sm">
            {accion.etiqueta}
          </BotonEnlace>
        )}
      </GrupoAcciones>
    </li>
  );
};

/**
 * Issue 2.25 (riesgo R7): secciones que no entran al motor porque les faltan los horarios. No
 * esperan una decisión de Coordinación sino una carga de datos, así que no se mezclan con las
 * escaladas ni ofrecen «Reintentar».
 */
const DatosIncompletos: React.FC<{ secciones: SeccionEscaladaDTO[] }> = ({ secciones }) => {
  if (secciones.length === 0) return null;
  return (
    <section
      aria-labelledby="titulo-datos-incompletos"
      className="flex flex-col gap-2 border-t border-saie-divider pt-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="titulo-datos-incompletos" className="m-0 text-sm font-bold text-saie-text">
          Datos incompletos: falta cargar horarios ({secciones.length})
        </h3>
        {/* La carga masiva queda como opción secundaria: para completar una sección basta con
            agregarle el horario desde Secciones, sin tocar el de las demás. */}
        <BotonEnlace to={`${RUTAS.cargaAdmin}#carga-horarios`} variante="secundario" tamano="sm">
          Cargar CSV de horarios
        </BotonEnlace>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {secciones.map((s) => (
          <li
            key={s.asignacionId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-saie-canvas px-2 py-1 text-sm text-saie-text"
          >
            <span className="flex flex-col">
              <span>{rotuloSeccion(s.seccion)}</span>
              <span className="text-saie-muted">{s.seccion.codigoCurso}</span>
            </span>
            <Link
              to={rutaEditarHorarioSeccion(s.seccion.codigoCurso, s.seccion.id)}
              aria-label={`Agregar horario a ${rotuloSeccion(s.seccion)} (${s.seccion.codigoCurso})`}
              className="font-semibold text-saie-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saie-primary"
            >
              Agregar horario
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Lista de secciones que el motor dejó sin aula, con scroll interno. */
const ListaEscaladas: React.FC<{
  secciones: SeccionEscaladaDTO[];
  cargando: boolean;
  reintentando: string | null;
  onReintentar: (seccion: SeccionEscaladaDTO) => void;
  /** Secciones sin aula por datos incompletos: se listan aparte, debajo de esta lista. */
  incompletas?: number;
  /** Secciones que nunca se asignaron (UI-01). */
  sinAsignar?: number;
  onAsignar: () => void;
  asignando: boolean;
}> = ({
  secciones,
  cargando,
  reintentando,
  onReintentar,
  incompletas = 0,
  sinAsignar = 0,
  onAsignar,
  asignando,
}) => {
  if (cargando) return <EsqueletoCarga texto="Cargando secciones pendientes…" />;

  if (secciones.length === 0 && sinAsignar > 0) {
    return (
      <EstadoVacio
        compacto
        titulo="Falta asignar aulas"
        icono={ICONOS.alerta}
        descripcion={
          sinAsignar === 1
            ? '1 sección todavía no tiene aula.'
            : `${sinAsignar} secciones todavía no tienen aula.`
        }
        accion={
          <Boton variante="secundario" tamano="sm" onClick={onAsignar} disabled={asignando}>
            Asignar aulas
          </Boton>
        }
      />
    );
  }

  if (secciones.length === 0) {
    // Si hay secciones con datos incompletos no se puede decir que todas tienen aula.
    return (
      <EstadoVacio
        compacto
        titulo="Nada por revisar"
        icono={ICONOS.escudo}
        descripcion={
          incompletas > 0
            ? 'Ninguna sección espera tu decisión. Las que aún no tienen aula figuran abajo porque les faltan datos.'
            : 'No hay secciones pendientes de revisión. Todas tienen un espacio asignado.'
        }
      />
    );
  }

  return (
    <ul className="m-0 list-none p-0 lg:overflow-y-auto">
      {secciones.map((s) => (
        <FilaEscalada
          key={s.asignacionId}
          seccion={s}
          reintentando={reintentando === s.seccion.id}
          deshabilitado={reintentando !== null && reintentando !== s.seccion.id}
          onReintentar={onReintentar}
        />
      ))}
    </ul>
  );
};

/**
 * Secciones que el motor escaló porque ningún laboratorio libre tiene el software que piden.
 * Quien instala el software es Jefatura, así que se le muestran aquí (sin alertas: una alerta
 * exige un espacio y estas secciones no tienen ninguno). Si no hay, el bloque no aparece.
 */
/**
 * J-19: lo que Coordinación aprobó para una sección y ningún laboratorio tiene. Sale solo en cuanto
 * un laboratorio lo tiene; cada pedido trae los laboratorios libres a la hora de la sección.
 */
const SoftwarePorInstalar: React.FC = () => {
  const porInstalar = useCarga(obtenerSoftwarePorInstalar, { clave: 'software-por-instalar' });
  const items = porInstalar.datos ?? [];
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="titulo-por-instalar"
      className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="titulo-por-instalar" className="m-0 text-base font-bold">
          Por instalar ({items.length})
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Coordinación aprobó estos programas para una sección y ningún laboratorio los tiene. Sin
          ellos, la sección quedará en revisión en la próxima asignación.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((p) => (
          <li
            key={p.solicitudId}
            className="flex flex-col gap-1 rounded-lg bg-saie-canvas px-3 py-2 text-sm"
          >
            <span className="font-semibold text-saie-text">{p.software}</span>
            <span className="text-saie-muted">
              Para {rotuloSeccion({ ...p.seccion, tipoEspacioRequerido: 'LABORATORIO' })} ·{' '}
              {p.seccion.codigoCurso} · {p.docente}
              {p.fechaAprobacion && ` · aprobado el ${formatearDiaMes(p.fechaAprobacion)}`}
            </span>
            <div className="mt-1">
              <CandidatosSeccion seccionId={p.seccion.id} conInstalar />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

const SeccionesEsperanSoftware: React.FC = () => {
  const escaladas = useCarga(obtenerEscaladas, { clave: 'escaladas' });
  const secciones = (escaladas.datos?.secciones ?? []).filter(
    (s) => describirMotivoEscalamiento(s.motivoEscalamiento).codigo === 'SOFTWARE_FALTANTE',
  );
  if (secciones.length === 0) return null;

  return (
    <section
      aria-labelledby="titulo-esperan-software"
      className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="titulo-esperan-software" className="m-0 text-base font-bold">
          Secciones que esperan software ({secciones.length})
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Ningún laboratorio libre a su hora tiene el software que piden. Elige dónde instalarlo: al
          guardar, la sección se asigna sola a ese laboratorio.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {secciones.map((s) => {
          const falta = softwareFaltanteDeMotivo(s.motivoEscalamiento);
          const horarios = s.seccion.horarios ?? [];
          return (
            <li
              key={s.asignacionId}
              className="flex flex-col gap-1 rounded-lg bg-saie-canvas px-3 py-2 text-sm"
            >
              <span className="font-semibold text-saie-text">{rotuloSeccion(s.seccion)}</span>
              {/* J-05: quién dicta y desde cuándo espera; la más antigua va primero. */}
              <span className="text-saie-muted">
                {s.seccion.codigoCurso}
                {s.seccion.docenteNombre && ` · ${s.seccion.docenteNombre}`}
                {` · espera desde el ${formatearDiaMes(s.esperaDesde ?? s.fechaEscalamiento)}`}
              </span>
              <span>
                <span className="text-saie-muted">Falta: </span>
                {falta.length > 0 ? falta.join(', ') : 'software requerido por la sección'}
              </span>
              <span className="text-saie-muted">
                {horarios.length > 0 &&
                  `${horarios.map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin)).join(' · ')} · `}
                {plural(
                  s.seccion.alumnosMatriculados,
                  'alumno matriculado',
                  'alumnos matriculados',
                )}
              </span>
              {/* J-01 / J-02: dónde instalar, con el laboratorio y los programas ya elegidos. */}
              <div className="mt-1">
                <CandidatosSeccion seccionId={s.seccion.id} conInstalar />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/**
 * Inicio de Jefatura de Laboratorios (Issue 4.16): alertas e incidencias pendientes, PCs fuera
 * de servicio, la alerta más reciente, accesos y el mapa de ocupación con sus laboratorios
 * resaltados (componente del mapa de los Issues 4.13 y 4.14).
 */
const InicioJefatura: React.FC = () => {
  const alertas = useCarga(obtenerAlertas, { clave: 'alertas' });
  const labs = useCarga(obtenerLaboratoriosConEstado, { clave: CLAVE_LABORATORIOS_ESTADO });
  const mapa = useOcupacionMapa(obtenerMapaOcupacionAdmin, 'admin', null);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [pisoElegido, setPisoElegido] = useState<number | 'todos' | null>(null);

  const pendientes = (alertas.datos ?? []).filter((a) => a.estado === 'PENDIENTE');
  // `obtenerAlertas` ya las devuelve de la más reciente a la más antigua.
  const destacada = pendientes[0] ?? null;
  const laboratorios = labs.datos ?? [];
  const activos = laboratorios.filter((l) => l.habilitado);
  const inoperativas = activos.reduce((t, l) => t + (l.pcsMalogradas ?? 0), 0);
  const totalPcs = inoperativas + activos.reduce((t, l) => t + l.capacidadReal, 0);
  const conPcsFueraDeServicio = activos.filter((l) => (l.pcsMalogradas ?? 0) > 0);
  const resaltados = laboratorios
    .map((l) => ENLACE_PLANOS.idDeEspacio(l.pabellon, l.identificador))
    .filter((id): id is string => id !== null);
  const pisoInicial = laboratorios.length > 0 ? Math.min(...laboratorios.map((l) => l.piso)) : 1;
  const error = alertas.error ?? labs.error;
  const reintentar = () => {
    alertas.recargar();
    labs.recargar();
  };
  const cargandoTodo = (alertas.cargando && !alertas.datos) || (labs.cargando && !labs.datos);

  return (
    <LayoutAdmin titulo="Inicio" subtitulo="Jefatura de Laboratorios">
      <TiraMetricas etiqueta="Resumen de laboratorios" className="grid-cols-2 lg:grid-cols-3">
        <Metrica
          etiqueta="Alertas pendientes"
          valor={pendientes.length}
          cargando={alertas.cargando && !alertas.datos}
          tono={pendientes.length > 0 ? 'peligro' : 'neutro'}
          icono={ICONOS.alerta}
          to={RUTAS.alertasAdmin}
          textoEnlace="Ver alertas"
          principal={pendientes.length > 0}
        />
        <MetricaIncidencias />
        <Metrica
          etiqueta="PCs fuera de servicio"
          valor={`${inoperativas} de ${totalPcs}`}
          cargando={labs.cargando && !labs.datos}
          tono={inoperativas > 0 ? 'peligro' : 'neutro'}
          icono={inoperativas > 0 ? ICONOS.errorCirculo : ICONOS.checkCirculo}
          to={RUTAS.laboratoriosAdmin}
          textoEnlace="Ver laboratorios"
          className="col-span-2 lg:col-span-1"
        />
      </TiraMetricas>

      {conPcsFueraDeServicio.length > 0 && (
        <p className="m-0 text-sm text-saie-text">
          <span className="font-semibold">Con PCs fuera de servicio: </span>
          {conPcsFueraDeServicio
            .map((l) => `${formatearEspacio(l)}: ${l.pcsMalogradas}`)
            .join('; ')}
        </p>
      )}

      {error && <AvisoError mensaje={error} onReintentar={reintentar} />}
      {cargandoTodo ? (
        <EsqueletoCarga texto="Cargando resumen…" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
            <section
              aria-labelledby="titulo-alerta-destacada"
              className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4"
            >
              <h2 id="titulo-alerta-destacada" className="m-0 text-base font-bold">
                Alerta más reciente
              </h2>
              {destacada ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <BadgeEstado tono="advertencia">
                      {ETIQUETA_TIPO_ALERTA[destacada.tipo]}
                    </BadgeEstado>
                    <span className="text-sm font-semibold">
                      {formatearEspacio(destacada.espacio)}
                    </span>
                    <span className="text-sm text-saie-muted">
                      {formatearFechaCorta(destacada.fechaDeteccion)}
                    </span>
                  </div>
                  <p className="m-0 text-sm">
                    {fraseDeAlerta(
                      destacada.tipo,
                      destacada.espacio,
                      destacada.asignacionesAfectadas,
                    )}
                  </p>
                  <BotonEnlace
                    to={RUTAS.alertasAdmin}
                    variante="fantasma"
                    tamano="sm"
                    className="self-start"
                  >
                    Ver todas las alertas →
                  </BotonEnlace>
                </>
              ) : (
                <p className="m-0 text-sm text-saie-muted">
                  No hay alertas pendientes en tus laboratorios.
                </p>
              )}
            </section>

            <SeccionesEsperanSoftware />
            <SoftwarePorInstalar />

            <nav aria-label="Accesos de Jefatura" className="grid gap-3">
              <Acceso
                to={RUTAS.laboratoriosAdmin}
                titulo="Ver todos mis laboratorios"
                descripcion="Búsqueda y filtros por piso y estado, con aforo real."
                trazo={ICONOS.monitor}
              />
              <Acceso
                to={RUTAS.alertasAdmin}
                titulo="Alertas de mis laboratorios"
                descripcion="Revisa y marca como resueltas las alertas."
                trazo={ICONOS.alerta}
              />
              <Acceso
                to={RUTAS.cambioLaboratorio}
                titulo="Reportar cambio de laboratorio"
                descripcion="Software instalado y PCs malogradas o reparadas."
                trazo={ICONOS.ajustes}
              />
              <Acceso
                to={RUTAS.softwareAdmin}
                titulo="Catálogo de software"
                descripcion="Consulta qué software pueden tener los laboratorios."
                trazo={ICONOS.libro}
              />
              <Acceso
                to={RUTAS.clavesAdmin}
                titulo="Cambiar mi clave"
                descripcion="Actualiza la clave de acceso a tu cuenta."
                trazo={ICONOS.escudo}
              />
            </nav>
          </div>

          <section
            aria-labelledby="titulo-vista-mapa"
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4 lg:col-span-7"
          >
            <h2 id="titulo-vista-mapa" className="m-0 text-base font-bold">
              Tus laboratorios en el mapa de ocupación
            </h2>
            {mapa.error ? (
              <EstadoError mensaje={mapa.error} onReintentar={mapa.recargar} />
            ) : !mapa.datos ? (
              <EsqueletoCarga texto="Cargando el mapa…" />
            ) : (
              <VistaMapa
                espacios={mapa.datos.espacios}
                seleccionado={seleccionado}
                onSeleccionar={setSeleccionado}
                resaltados={resaltados}
                piso={pisoElegido ?? pisoInicial}
                onPisoCambiado={setPisoElegido}
              />
            )}
          </section>
        </div>
      )}
    </LayoutAdmin>
  );
};

/** Issue 4.20 — inicio de Coordinación Académica, en modo tablero. */
const InicioCoordinacion: React.FC = () => {
  const escaladas = useCarga(obtenerEscaladas, { clave: 'escaladas' });
  const alertas = useCarga(obtenerAlertas, { clave: 'alertas' });
  // A-01 / F-10: la última corrida guardada, para no olvidarla al recargar (ni la automática).
  const ultima = useCarga(cargarUltimaCorrida, { clave: 'asignaciones:ultima' });
  const accionCorrida = useAccion();
  const accionSeccion = useAccion();
  const [corriendo, setCorrida] = useState(false);
  const [confirmandoCorrida, setConfirmandoCorrida] = useState(false);
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [reintentando, setReintentando] = useState<string | null>(null);
  const [resumenCorrida, setResumenCorrida] = useState<ResumenAsignacionDTO | null>(null);
  const [resultadoSeccion, setResultadoSeccion] = useState<{
    resumen: ResumenAsignacionDTO;
    seccion: SeccionEscaladaDTO;
  } | null>(null);
  const [ultimaCorrida, setUltimaCorrida] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<{
    mensaje: string;
    reintentar: () => void;
    etiqueta?: string;
  } | null>(null);
  /** El servidor respondió 409: ya hay una corrida en curso (Issue 4.56). */
  const [otraCorrida, setOtraCorrida] = useState(false);

  const pendientes = alertas.datos?.filter((a) => a.estado === 'PENDIENTE').length ?? 0;
  const pendientesCapacidad =
    alertas.datos?.filter((a) => a.estado === 'PENDIENTE' && a.tipo === 'CAPACIDAD').length ?? 0;
  // M-01: las cifras por estado de las secciones del periodo y los pedidos de software pendientes.
  const conteos = useCarga(cargarConteosSecciones, { clave: 'secciones:conteos' });
  const pedidos = useCarga(cargarPedidosPendientes, { clave: 'solicitudes:pendientes:total' });
  const c = conteos.datos;
  const sinAula = c ? c.EN_REVISION + c.SIN_ASIGNAR + c.SIN_HORARIO : null;
  const sinHorario = c ? c.SIN_HORARIO : null;
  const detalleSinAula = c
    ? [
        c.EN_REVISION > 0 && `${c.EN_REVISION} en revisión`,
        c.SIN_HORARIO > 0 && `${c.SIN_HORARIO} sin horario`,
        c.SIN_ASIGNAR > 0 && `${c.SIN_ASIGNAR} sin asignar`,
      ]
        .filter(Boolean)
        .join(' · ') || undefined
    : undefined;
  const periodo =
    escaladas.datos?.periodo ?? resumenCorrida?.periodo ?? ultima.datos?.periodo ?? '—';
  const hayCorrida = Boolean(resumenCorrida || ultima.datos);
  const verificacion = resumenCorrida
    ? resumenCorrida.verificacion
    : (ultima.datos?.verificacion ?? null);
  /** Corridas anteriores a A-01: sin detalle guardado, solo se sabe si salió conforme. */
  const soloVeredicto = !resumenCorrida && !verificacion && ultima.datos ? ultima.datos : null;
  // Issue 2.25: las secciones sin horarios van aparte, como «datos incompletos».
  const { enRevision: secciones, datosIncompletos } = separarDatosIncompletos(
    escaladas.datos?.secciones ?? [],
  );

  /** Vuelve a pedir lo que la corrida pudo cambiar y libera el botón si ya no hay otra en curso. */
  function comprobarCorrida() {
    setOtraCorrida(false);
    setErrorAccion(null);
    escaladas.recargar();
    alertas.recargar();
    ultima.recargar();
    conteos.recargar();
  }

  async function correr() {
    if (corriendo || otraCorrida) return;
    setConfirmandoCorrida(false);
    setResultadoSeccion(null);
    setCorrida(true);
    setErrorAccion(null);
    const resultado = await accionCorrida.ejecutar(
      async () => {
        const resumen = await ejecutarCorrida();
        setResumenCorrida(resumen);
        setUltimaCorrida(new Date().toISOString());
        // La corrida crea y resuelve alertas: hay que volver a pedirlas, no solo las escaladas.
        escaladas.recargar();
        alertas.recargar();
        ultima.recargar();
        conteos.recargar();
      },
      // El error se muestra en línea, con su «Reintentar».
      { avisarError: false },
    );
    if (resultado && !resultado.ok) {
      if (resultado.estado === 409) {
        // Otra corrida sigue en curso: no se lanza una segunda hasta comprobarlo.
        setOtraCorrida(true);
        setErrorAccion({
          mensaje: resultado.error,
          reintentar: comprobarCorrida,
          etiqueta: 'Comprobar de nuevo',
        });
      } else if (resultado.tiempoAgotado) {
        // No se afirma que falló: pudo terminar. Se ofrece actualizar, no repetirla.
        setErrorAccion({
          mensaje: resultado.error,
          reintentar: comprobarCorrida,
          etiqueta: 'Actualizar datos',
        });
      } else {
        setErrorAccion({ mensaje: resultado.error, reintentar: correr });
      }
    }
    setCorrida(false);
  }

  async function reintentar(seccion: SeccionEscaladaDTO) {
    if (reintentando) return;
    setReintentando(seccion.seccion.id);
    setErrorAccion(null);
    const resultado = await accionSeccion.ejecutar(
      async () => {
        // El resultado de una sección no es la corrida del periodo: se muestra aparte.
        const resumen = await reintentarSeccion(seccion.seccion.id);
        setResultadoSeccion({ resumen, seccion });
        escaladas.recargar();
        alertas.recargar();
      },
      { avisarError: false },
    );
    if (resultado && !resultado.ok) {
      setErrorAccion({ mensaje: resultado.error, reintentar: () => reintentar(seccion) });
    }
    setReintentando(null);
  }

  return (
    <LayoutAdmin dashboard titulo="Inicio" subtitulo="Coordinación Académica">
      {/*
        El tablero ocupa lo que queda del `main` (que es una columna flex) una vez descontados
        el título y los espacios. Antes iba con `lg:h-full`, que sumaba el 100 % de `main` al
        título y desbordaba: `main` recorta con `lg:overflow-hidden` y la última fila quedaba
        inalcanzable, sin scroll para recuperarla.
      */}
      <div
        aria-busy={corriendo}
        className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-rows-[auto_auto_1fr]"
      >
        {/*
          FILA 1 — las cifras que mueven una decisión (Issue 4.52). «Esperan revisión» es la
          principal y es la única vez que aparece esa cifra en el tablero; cada métrica lleva a
          su lista y mientras carga muestra un esqueleto.
        */}
        <TiraMetricas etiqueta="Pendientes de Coordinación" className="grid-cols-2 lg:grid-cols-4">
          {/* M-01 / B-06: cada cifra es un pendiente y lleva a resolverlo. */}
          <Metrica
            etiqueta="Secciones sin aula"
            valor={sinAula}
            detalle={detalleSinAula}
            cargando={conteos.cargando && !conteos.datos}
            tono={sinAula ? 'advertencia' : 'neutro'}
            icono={ICONOS.alerta}
            to={`${RUTAS.seccionesAdmin}?${PARAMS_SECCIONES.estado}=EN_REVISION`}
            textoEnlace="Ver en Secciones"
            principal
          />
          <Metrica
            etiqueta="Pedidos de software"
            valor={pedidos.datos ?? null}
            cargando={pedidos.cargando && pedidos.datos === null}
            tono={pedidos.datos ? 'advertencia' : 'neutro'}
            icono={ICONOS.portapapeles}
            to={RUTAS.solicitudesSoftwareAdmin}
            textoEnlace="Atender pedidos"
          />
          <Metrica
            etiqueta="Alertas pendientes"
            valor={pendientes}
            detalle={pendientesCapacidad > 0 ? `${pendientesCapacidad} de capacidad` : undefined}
            cargando={alertas.cargando && !alertas.datos}
            tono={pendientesCapacidad > 0 ? 'peligro' : pendientes > 0 ? 'advertencia' : 'neutro'}
            icono={ICONOS.errorCirculo}
            to={RUTAS.alertasAdmin}
            textoEnlace="Ver alertas"
          />
          <Metrica
            etiqueta="Datos del periodo"
            valor={sinHorario === null ? null : sinHorario > 0 ? sinHorario : 'Listo'}
            detalle={
              sinHorario === null
                ? undefined
                : sinHorario > 0
                  ? sinHorario === 1
                    ? 'sección sin horario'
                    : 'secciones sin horario'
                  : 'para asignar'
            }
            cargando={conteos.cargando && !conteos.datos}
            tono={sinHorario ? 'advertencia' : 'exito'}
            icono={ICONOS.edificio}
            to={
              sinHorario
                ? `${RUTAS.seccionesAdmin}?${PARAMS_SECCIONES.estado}=SIN_HORARIO`
                : RUTAS.cargaAdmin
            }
            textoEnlace={sinHorario ? 'Completar horarios' : 'Ver carga de datos'}
          />
        </TiraMetricas>

        {/* FILA 2 — estado de la corrida y veredicto del verificador */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/*
            La tarjeta guinda se estira hasta la altura de la del verificador, que es la que
            crece al abrir el detalle de las reglas. Por eso reparte su contenido con
            `justify-between`: el estado arriba y la acción abajo. Antes llevaba
            `justify-center` y el texto quedaba flotando en medio de un bloque vacío de color.
          */}
          <section
            aria-label="Estado de la asignación"
            className="flex flex-col justify-between gap-3 rounded-2xl bg-gradient-to-br from-saie-primary to-saie-primary-dark p-4 text-white lg:col-span-8"
          >
            <div className="min-w-0">
              <p className="m-0 text-sm text-white/80">Asignación de aulas · Periodo {periodo}</p>
              <p role="status" aria-live="polite" className="m-0 mt-0.5 text-sm">
                {resumenCorrida
                  ? `Asignación terminada: se revisaron ${plural(resumenCorrida.totalSecciones, 'sección', 'secciones')} del periodo · ${resumenCorrida.asignadas} con aula nueva · ${resumenCorrida.mantenidas} conservan la suya.`
                  : ultima.datos
                    ? textoUltimaCorrida(ultima.datos)
                    : 'Asigna las aulas del periodo para ver cuántas secciones cambian o conservan su aula.'}
              </p>
              {ultimaCorrida ? (
                <p className="m-0 mt-1 text-sm text-white/75">
                  Última actualización: {formatearFechaCorta(ultimaCorrida)}
                </p>
              ) : (
                ultima.datos && (
                  <Link
                    to={RUTAS.auditoriaAdmin}
                    className="mt-1 inline-flex min-h-11 items-center text-sm text-white underline"
                  >
                    Ver en el Historial
                  </Link>
                )
              )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-start gap-2">
                <Boton
                  variante="claro"
                  onClick={() => setConfirmandoCorrida(true)}
                  disabled={corriendo || otraCorrida}
                  aria-describedby="motivo-corrida"
                  cargando={corriendo}
                  textoCargando="Asignando…"
                >
                  Asignar aulas del periodo
                </Boton>
              </div>
              <p id="motivo-corrida" className="m-0 text-sm text-white/85">
                {corriendo
                  ? 'Esto puede tardar hasta 1 min. No cierres esta pantalla.'
                  : otraCorrida
                    ? 'Hay otra asignación en curso. Espera a que termine y pulsa «Comprobar de nuevo».'
                    : ''}
              </p>
            </div>
          </section>

          <section
            aria-label={TEXTOS_ASIGNACION.tituloComprobacion}
            className="flex flex-col gap-2 rounded-2xl border border-saie-divider bg-white p-4 lg:col-span-4"
          >
            <h2 className="m-0 text-base font-bold text-saie-text">
              {TEXTOS_ASIGNACION.tituloComprobacion}
            </h2>
            {hayCorrida ? (
              <>
                <p className="m-0 text-sm text-saie-muted">
                  {verificacion
                    ? `${verificacion.totalRevisadas} asignaciones revisadas contra las 7 reglas de asignación.`
                    : soloVeredicto
                      ? 'Veredicto de la última asignación; su detalle está en el Historial.'
                      : 'Esta asignación no dejó resultados que comprobar.'}
                </p>
                {soloVeredicto ? (
                  <span
                    className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
                      soloVeredicto.conforme
                        ? 'bg-saie-success-soft text-saie-success-strong'
                        : 'bg-saie-danger-soft text-saie-danger-strong'
                    }`}
                  >
                    {soloVeredicto.conforme ? 'Conforme' : 'No conforme'}
                  </span>
                ) : (
                  <span
                    className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${claseVerificador(verificacion)}`}
                  >
                    {textoVerificador(verificacion)}
                  </span>
                )}
                {/* El detalle de las siete reglas abre un drawer: el tablero no crece y no se
                    esconde tras un scroll dentro de la tarjeta. Se muestra también sin
                    verificación para explicar que no hubo nada que revisar. */}
                <Boton
                  variante="secundario"
                  tamano="sm"
                  onClick={() => setDetalleAbierto(true)}
                  className="w-fit!"
                >
                  Ver el detalle de las reglas
                </Boton>
              </>
            ) : (
              <p className="m-0 text-sm text-saie-muted">
                Corre la asignación para ver el veredicto: comprueba que no haya doble reservas, que
                el aula tenga capacidad y el software necesario.
              </p>
            )}
          </section>
        </div>

        {/* FILA 3 — lo que hay que resolver y los accesos a las demás pantallas */}
        <div className="grid min-h-0 grid-cols-1 gap-4 lg:grid-cols-12">
          <section
            aria-labelledby="titulo-atencion"
            className="flex min-h-0 flex-col gap-2 rounded-2xl border border-saie-divider bg-white p-4 lg:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="titulo-atencion"
                tabIndex={-1}
                className="m-0 scroll-mt-24 text-base font-bold text-saie-text"
              >
                Secciones que requieren revisión
              </h2>
              {/* Issue 2.26: solo aparece en las primeras semanas del ciclo. */}
              <ReorganizacionPrioridad
                deshabilitado={corriendo || otraCorrida}
                onTerminar={() => {
                  escaladas.recargar();
                  alertas.recargar();
                }}
              />
            </div>
            {escaladas.error && (
              <AvisoError mensaje={escaladas.error} onReintentar={escaladas.recargar} />
            )}
            {errorAccion && (
              <AvisoError
                mensaje={errorAccion.mensaje}
                onReintentar={errorAccion.reintentar}
                etiquetaAccion={errorAccion.etiqueta}
              />
            )}
            {resultadoSeccion && (
              <Aviso tono="info" role="status">
                <p className="m-0 font-semibold">
                  Nuevo intento para {resultadoSeccion.seccion.seccion.codigoCurso} ·{' '}
                  {resultadoSeccion.seccion.seccion.codigoSeccion}
                </p>
                <p className="m-0 mt-0.5 text-sm">
                  {textoResultadoSeccion(resultadoSeccion.resumen, resultadoSeccion.seccion)}
                </p>
              </Aviso>
            )}
            <div className="min-h-0 flex-1 lg:overflow-y-auto">
              <ListaEscaladas
                secciones={secciones}
                cargando={escaladas.cargando && !escaladas.datos}
                reintentando={reintentando}
                onReintentar={reintentar}
                incompletas={datosIncompletos.length}
                sinAsignar={escaladas.datos?.sinAsignar}
                onAsignar={() => setConfirmandoCorrida(true)}
                asignando={corriendo || otraCorrida}
              />
            </div>
            <DatosIncompletos secciones={datosIncompletos} />
          </section>

          {/*
            La columna derecha solo tiene los accesos: «Requieren tu atención» repetía las dos
            cifras que ya están en la fila de métricas y obligaba a ocultar la columna tras un
            scroll propio para que el tablero cabiera en 1280×800. La grilla de dos columnas
            deja los cinco accesos a la vista sin scroll alguno.
          */}
          <section
            aria-labelledby="titulo-accesos"
            className="flex min-h-0 flex-col gap-2 rounded-2xl border border-saie-divider bg-white p-4 lg:col-span-4"
          >
            <h2 id="titulo-accesos" className="m-0 text-base font-bold text-saie-text">
              Accesos
            </h2>
            <div className="grid min-h-0 gap-2 sm:grid-cols-2 lg:grid-cols-2">
              <Atajo to={RUTAS.laboratoriosAdmin} titulo="Laboratorios" trazo={ICONOS.monitor} />
              <Atajo
                to={RUTAS.altaAlumnoAdmin}
                titulo="Alta de alumnos"
                trazo={ICONOS.graduacion}
              />
              <Atajo to={RUTAS.altaDocenteAdmin} titulo="Alta de docentes" trazo={ICONOS.pizarra} />
              <Atajo to={RUTAS.clavesAdmin} titulo="Claves" trazo={ICONOS.escudo} />
              <Atajo
                to={RUTAS.softwareAdmin}
                titulo="Catálogo de software"
                trazo={ICONOS.monitor}
              />
            </div>
          </section>
        </div>
      </div>

      {/*
        El detalle de las siete reglas vive en un drawer: es información de consulta que
        aparece a petición, no algo que deba caber en el tablero. El drawer trae consigo el
        cierre con Escape, el foco atrapado y el bloqueo del scroll del fondo.
      */}
      <DialogoConfirmacion
        abierto={confirmandoCorrida}
        titulo="¿Asignar las aulas del periodo?"
        descripcion={`Se volverán a asignar las aulas de las secciones del periodo ${periodo}. Las asignaciones que siguen siendo válidas se conservan y no se duplican aulas.`}
        textoConfirmar="Sí, asignar aulas"
        cargando={corriendo}
        textoCargando="Asignando…"
        onConfirmar={correr}
        onCancelar={() => setConfirmandoCorrida(false)}
      />

      <Drawer
        abierto={detalleAbierto}
        onCerrar={() => setDetalleAbierto(false)}
        titulo={TEXTOS_ASIGNACION.tituloComprobacion}
      >
        <VeredictoVerificacion verificacion={verificacion} ocultarTitulo />
      </Drawer>
    </LayoutAdmin>
  );
};

export const InicioAdmin: React.FC = () => {
  const { sesion } = useAuth();
  return sesion?.rol === 'JEFATURA_LABORATORIOS' ? <InicioJefatura /> : <InicioCoordinacion />;
};

export default InicioAdmin;
