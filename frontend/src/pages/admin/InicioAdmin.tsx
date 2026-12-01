import React, { useState } from 'react';
import {
  CLAVE_RESUMEN_PENDIENTES,
  CLAVE_RESUMEN_SOLICITUDES,
  obtenerResumenPendientes,
  obtenerResumenSolicitudes,
} from '../../services/pendientes';
import { Link } from 'react-router-dom';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { VeredictoVerificacion } from '../../components/admin/VeredictoVerificacion';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { Aviso } from '../../components/ui/Aviso';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { Modal } from '../../components/ui/Modal';
import { PARAMS_SECCIONES, RUTAS, PARAM_NUEVO, rutaDatosAcademicos } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import {
  ejecutarCorrida,
  CLAVE_LABORATORIOS_ESTADO,
  obtenerAlertas,
  obtenerEscaladas,
  obtenerLaboratoriosConEstado,
  obtenerUltimaCorrida,
  obtenerSecciones,
} from '../../services/admin';
import type { ResumenAsignacionDTO, ResultadoVerificacionDTO } from '../../types/admin';
import { separarDatosIncompletos } from '../../utils/admin';
import { formatearEspacio } from '../../utils/etiquetas';
import { formatearFechaCorta } from '../../utils/fechas';
import { plural } from '../../utils/texto';
import { fraseDeAlerta } from '../../utils/alertas';
import { Icono } from '../../components/ui/Icono';
import { ICONOS } from '../../components/ui/iconos';
import { TEXTOS_ASIGNACION } from '../../config/textos';
import { Metrica, TiraMetricas } from '../../components/admin/Metrica';
import { FilaAlerta, FilaPendiente, FilaSinAula } from '../../components/admin/FilaProblema';
import type { TonoBadge } from '../../components/ui/BadgeEstado';
import { cargarSeccionesSinSoftware } from '../../services/seccionesSinSoftware';
import ReorganizacionPrioridad from '../../components/admin/ReorganizacionPrioridad';

/**
 * Issue 4.20 — inicio de Coordinación Académica.
 *
 * Es un resumen: cómo va la asignación del periodo y qué hay que resolver. Cada alerta
 * ocupa una fila y se resuelve en su propia pantalla.
 */

/** M-01: cuántas secciones hay en cada estado (basta una fila: las cifras vienen aparte). */
const cargarConteosSecciones = async () => (await obtenerSecciones({ limite: 1 })).conteos ?? null;
/** A-01: `async` para que un fallo llegue como error de carga y no rompa el Inicio. */
const cargarUltimaCorrida = async () => obtenerUltimaCorrida();

/** Cuántas alertas se listan en el Inicio; el resto se ve en “Alertas”. */
const MAXIMO_EN_INICIO = 4;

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
  if (!verificacion) return 'bg-saie-canvas text-saie-muted';
  if (verificacion.conforme) return 'bg-saie-success-soft text-saie-success-strong';
  return 'bg-saie-danger-soft text-saie-danger-strong';
}

/**
 * Issue 2.25 (riesgo R7): secciones que no entran al motor porque les faltan los horarios. No
 * esperan una decisión de Coordinación sino una carga de datos: solo se avisa cuando las hay.
 */
const AvisoDatosIncompletos: React.FC<{ cantidad: number }> = ({ cantidad }) => {
  if (cantidad === 0) return null;
  return (
    <Aviso tono="advertencia">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-sm font-semibold">
          Datos incompletos: falta cargar el horario de {plural(cantidad, 'sección', 'secciones')}.
        </p>
        <div className="flex flex-wrap gap-2">
          <BotonEnlace
            to={`${RUTAS.seccionesAdmin}?${PARAMS_SECCIONES.estado}=SIN_HORARIO`}
            variante="secundario"
            tamano="sm"
          >
            Completar horarios
          </BotonEnlace>
          <BotonEnlace to={`${RUTAS.cargaAdmin}#carga-horarios`} variante="fantasma" tamano="sm">
            Cargar CSV de horarios
          </BotonEnlace>
        </div>
      </div>
    </Aviso>
  );
};

interface Acceso {
  to: string;
  etiqueta: string;
  icono: string;
}

/** Lo que Jefatura puede tener por atender, dicho en una fila. */
interface Pendiente {
  id: string;
  clase: string;
  tono: TonoBadge;
  titulo: string;
  detalle: string;
  to: string;
}

const RUTA_INCIDENCIAS = `${RUTAS.pendientesAdmin}?pestana=incidencias`;
const RUTA_ALERTAS = `${RUTAS.pendientesAdmin}?pestana=alertas`;

/**
 * Inicio de Jefatura de Laboratorios (Issue 4.16), en una sola pantalla: las cuatro cifras de lo
 * pendiente (J-23), la lista de lo que espera su atención y las tareas frecuentes. El mapa está en
 * “Laboratorios”, vista “Plano”.
 */
const InicioJefatura: React.FC = () => {
  const alertas = useCarga(obtenerAlertas, { clave: 'alertas' });
  const resumen = useCarga(obtenerResumenPendientes, { clave: CLAVE_RESUMEN_PENDIENTES });
  const labs = useCarga(obtenerLaboratoriosConEstado, { clave: CLAVE_LABORATORIOS_ESTADO });
  const software = useCarga(cargarSeccionesSinSoftware, { clave: 'pendientes:secciones' });

  const laboratorios = labs.datos ?? [];
  const activos = laboratorios.filter((l) => l.habilitado);
  const inoperativas = activos.reduce((t, l) => t + (l.pcsMalogradas ?? 0), 0);
  const totalPcs = inoperativas + activos.reduce((t, l) => t + l.capacidadReal, 0);
  const conPcsFueraDeServicio = activos.filter((l) => (l.pcsMalogradas ?? 0) > 0);
  const error = alertas.error ?? labs.error ?? resumen.error ?? software.error;
  const reintentar = () => {
    alertas.recargar();
    labs.recargar();
    resumen.recargar();
    software.recargar();
  };
  const cargandoTodo =
    (alertas.cargando && !alertas.datos) || (software.cargando && !software.datos);
  const r = resumen.datos;
  const cargandoResumen = resumen.cargando && !r;

  const pendientes: Pendiente[] = [
    ...(software.datos ?? []).map((s) => ({
      id: s.id,
      clase: 'Sin software',
      tono: 'peligro' as const,
      titulo: s.titulo,
      detalle: s.resumen,
      to: `${RUTAS.pendientesAdmin}?seccion=${encodeURIComponent(s.id)}`,
    })),
    ...(alertas.datos ?? [])
      .filter((a) => a.estado === 'PENDIENTE')
      .map((a) => ({
        id: a.id,
        clase: 'Alerta',
        tono: 'advertencia' as const,
        titulo: formatearEspacio(a.espacio),
        detalle: fraseDeAlerta(a.tipo, a.espacio, a.asignacionesAfectadas),
        to: RUTA_ALERTAS,
      })),
  ];
  const incidencias = r?.incidencias ?? 0;
  if (incidencias > 0) {
    pendientes.push({
      id: 'incidencias',
      clase: 'Incidencias',
      tono: 'advertencia',
      titulo: plural(incidencias, 'incidencia por atender', 'incidencias por atender'),
      detalle: 'Reportadas por los docentes.',
      to: RUTA_INCIDENCIAS,
    });
  }

  return (
    <LayoutAdmin
      titulo="Inicio"
      subtitulo="Lo que espera a Jefatura hoy y cómo están los laboratorios."
      dashboard
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <TiraMetricas etiqueta="Lo que tienes pendiente" className="grid-cols-2 lg:grid-cols-4">
          <Metrica
            compacta
            etiqueta="Secciones sin software"
            valor={r?.seccionesSinSoftware ?? null}
            cargando={cargandoResumen}
            sinDato={resumen.error ? 'no disponible' : undefined}
            tono={r?.seccionesSinSoftware ? 'peligro' : 'neutro'}
            to={RUTAS.pendientesAdmin}
            textoEnlace="Ver secciones"
            principal={Boolean(r?.seccionesSinSoftware)}
          />
          <Metrica
            compacta
            etiqueta="Incidencias pendientes"
            valor={r?.incidencias ?? null}
            detalle={
              r?.incidenciasUrgentes
                ? plural(r.incidenciasUrgentes, 'urgente', 'urgentes')
                : undefined
            }
            cargando={cargandoResumen}
            sinDato={resumen.error ? 'no disponible' : undefined}
            tono={r?.incidenciasUrgentes ? 'peligro' : r?.incidencias ? 'advertencia' : 'neutro'}
            to={RUTA_INCIDENCIAS}
            textoEnlace="Ver incidencias"
          />
          <Metrica
            compacta
            etiqueta="Alertas por cambios"
            valor={r?.alertas ?? null}
            cargando={cargandoResumen}
            sinDato={resumen.error ? 'no disponible' : undefined}
            tono={r?.alertas ? 'advertencia' : 'neutro'}
            to={RUTA_ALERTAS}
            textoEnlace="Ver alertas"
          />
          <Metrica
            compacta
            etiqueta="PCs fuera de servicio"
            valor={inoperativas}
            detalle={
              conPcsFueraDeServicio.length > 0
                ? conPcsFueraDeServicio
                    .map((l) => `${formatearEspacio(l)}: ${l.pcsMalogradas}`)
                    .join('; ')
                : `de ${totalPcs} equipos`
            }
            cargando={labs.cargando && !labs.datos}
            tono={inoperativas > 0 ? 'peligro' : 'neutro'}
            to={RUTAS.laboratoriosAdmin}
            textoEnlace="Ver laboratorios"
          />
        </TiraMetricas>

        {error && <AvisoError mensaje={error} onReintentar={reintentar} />}

        <div className="grid min-h-0 flex-1 grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]">
          <section
            aria-labelledby="titulo-atencion"
            className="flex max-h-full min-h-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-saie-divider bg-white p-4 [@media(max-height:760px)]:gap-0 [@media(max-height:760px)]:py-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="titulo-atencion" className="m-0 text-base font-bold text-saie-text">
                Por atender{pendientes.length > 0 && ` (${pendientes.length})`}
              </h2>
              {pendientes.length > 0 && (
                <BotonEnlace to={RUTAS.pendientesAdmin} variante="fantasma" tamano="sm">
                  Ver pendientes <span aria-hidden="true">→</span>
                </BotonEnlace>
              )}
            </div>
            {cargandoTodo ? (
              <EsqueletoCarga texto="Cargando pendientes…" forma="filas" filas={2} sinBorde />
            ) : pendientes.length > 0 ? (
              <ul className="m-0 list-none p-0">
                {pendientes.slice(0, MAXIMO_EN_INICIO).map(({ id, ...p }) => (
                  <FilaPendiente key={id} {...p} accion="Atender" />
                ))}
              </ul>
            ) : (
              !error && (
                <EstadoVacio
                  compacto
                  titulo="Nada por atender"
                  icono={ICONOS.escudo}
                  descripcion="No hay secciones sin software, incidencias ni alertas."
                />
              )
            )}
          </section>
          <AccesosDirectos accesos={ACCESOS_JEFATURA} />
        </div>
      </div>
    </LayoutAdmin>
  );
};

/** Las tareas frecuentes de cada rol, a un clic. */
const ACCESOS_JEFATURA: Acceso[] = [
  {
    to: `${RUTAS.softwareAdmin}?${PARAM_NUEVO}=1`,
    etiqueta: 'Agregar software',
    icono: ICONOS.libro,
  },
  { to: RUTAS.laboratoriosAdmin, etiqueta: 'Editar un laboratorio', icono: ICONOS.monitor },
  { to: RUTAS.mapaAdmin, etiqueta: 'Ver el plano', icono: ICONOS.mapa },
  { to: RUTAS.moverClasesAdmin, etiqueta: 'Salón no disponible', icono: ICONOS.calendario },
];

const ACCESOS: Acceso[] = [
  {
    to: `${RUTAS.seccionesAdmin}?${PARAM_NUEVO}=1`,
    etiqueta: 'Nueva sección',
    icono: ICONOS.libro,
  },
  {
    to: `${RUTAS.espaciosAdmin}?${PARAM_NUEVO}=1`,
    etiqueta: 'Nuevo espacio',
    icono: ICONOS.edificio,
  },
  {
    to: rutaDatosAcademicos('docentes', { nuevo: true }),
    etiqueta: 'Nuevo docente',
    icono: ICONOS.graduacion,
  },
  {
    to: `${RUTAS.cargaAdmin}#carga-matriculas`,
    etiqueta: 'Importar matrículas',
    icono: ICONOS.subir,
  },
];

/** Los atajos, como una lista de enlaces con su ícono pequeño: del tamaño del resto del texto. */
const AccesosDirectos: React.FC<{ accesos: Acceso[] }> = ({ accesos }) => (
  <nav
    aria-label="Accesos directos"
    className="flex max-h-full min-h-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-saie-divider bg-white p-4"
  >
    <h2 className="m-0 text-base font-bold text-saie-text">Accesos directos</h2>
    <ul className="m-0 flex list-none flex-col p-0">
      {accesos.map((a) => (
        <li key={a.etiqueta}>
          <Link
            to={a.to}
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-saie-primary no-underline underline-offset-2 hover:underline"
          >
            <Icono trazo={a.icono} className="h-4 w-4 shrink-0" />
            {a.etiqueta}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

/** Issue 4.20 — inicio de Coordinación Académica. */
const InicioCoordinacion: React.FC = () => {
  const escaladas = useCarga(obtenerEscaladas, { clave: 'escaladas' });
  const alertas = useCarga(obtenerAlertas, { clave: 'alertas' });
  // A-01 / F-10: la última corrida guardada, para no olvidarla al recargar (ni la automática).
  const ultima = useCarga(cargarUltimaCorrida, { clave: 'asignaciones:ultima' });
  const accionCorrida = useAccion();
  const [corriendo, setCorrida] = useState(false);
  const [confirmandoCorrida, setConfirmandoCorrida] = useState(false);
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [resumenCorrida, setResumenCorrida] = useState<ResumenAsignacionDTO | null>(null);
  const [errorAccion, setErrorAccion] = useState<{
    mensaje: string;
    reintentar: () => void;
    etiqueta?: string;
  } | null>(null);
  /** El servidor respondió 409: ya hay una corrida en curso (Issue 4.56). */
  const [otraCorrida, setOtraCorrida] = useState(false);

  const pendientesCapacidad =
    alertas.datos?.filter((a) => a.estado === 'PENDIENTE' && a.tipo === 'CAPACIDAD').length ?? 0;
  // M-01: las cifras por estado de las secciones del periodo y los pedidos de software pendientes.
  const conteos = useCarga(cargarConteosSecciones, { clave: 'secciones:conteos' });
  const solicitudes = useCarga(obtenerResumenSolicitudes, { clave: CLAVE_RESUMEN_SOLICITUDES });
  const c = conteos.datos;
  const sinHorario = c ? c.SIN_HORARIO : null;
  const periodo =
    escaladas.datos?.periodo ?? resumenCorrida?.periodo ?? ultima.datos?.periodo ?? '—';
  const hayCorrida = Boolean(resumenCorrida || ultima.datos);
  const verificacion = resumenCorrida
    ? resumenCorrida.verificacion
    : (ultima.datos?.verificacion ?? null);
  /** Corridas anteriores a A-01: sin detalle guardado, solo se sabe si salió conforme. */
  const soloVeredicto = !resumenCorrida && !verificacion && ultima.datos ? ultima.datos : null;
  // Issue 2.25: las secciones sin horarios van aparte, como “datos incompletos”.
  const { enRevision: secciones, datosIncompletos } = separarDatosIncompletos(
    escaladas.datos?.secciones ?? [],
  );

  const incompletas = datosIncompletos.length || (sinHorario ?? 0);
  const alertasPendientes = alertas.datos?.filter((a) => a.estado === 'PENDIENTE') ?? [];
  const totalProblemas = secciones.length + alertasPendientes.length;
  const cargandoProblemas =
    (escaladas.cargando && !escaladas.datos) || (alertas.cargando && !alertas.datos);
  const sinAsignar = escaladas.datos?.sinAsignar ?? 0;
  const detalleProblemas =
    [
      secciones.length > 0 && `${secciones.length} sin aula`,
      alertasPendientes.length > 0 && `${alertasPendientes.length} con aula afectada`,
    ]
      .filter(Boolean)
      .join(' · ') || undefined;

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
    setCorrida(true);
    setErrorAccion(null);
    const resultado = await accionCorrida.ejecutar(
      async () => {
        const resumen = await ejecutarCorrida();
        setResumenCorrida(resumen);
        // La corrida crea y resuelve alertas: hay que volver a pedirlas, no solo las escaladas.
        escaladas.recargar();
        alertas.recargar();
        ultima.recargar();
        conteos.recargar();
      },
      // El error se muestra en línea, con su “Reintentar”.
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

  const conforme = soloVeredicto?.conforme;

  return (
    <LayoutAdmin
      titulo="Inicio"
      subtitulo="Cómo va la asignación de aulas del periodo y qué hay que resolver."
      dashboard
    >
      <div aria-busy={corriendo} className="flex min-h-0 flex-1 flex-col gap-3">
        <AvisoDatosIncompletos cantidad={incompletas} />

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Las cifras que mueven una decisión (Issue 4.52): cada una lleva a su lista. */}
          <TiraMetricas
            etiqueta="Pendientes de Coordinación"
            className="grid-cols-1 sm:grid-cols-2"
          >
            <Metrica
              etiqueta="Alertas pendientes"
              valor={escaladas.datos && alertas.datos ? totalProblemas : null}
              detalle={detalleProblemas}
              cargando={cargandoProblemas}
              tono={pendientesCapacidad > 0 ? 'peligro' : totalProblemas ? 'advertencia' : 'neutro'}
              icono={ICONOS.alerta}
              to={RUTAS.alertasAdmin}
              textoEnlace="Ver alertas"
              principal
              compacta
            />
            {/* D-06: toda solicitud pendiente cuenta aquí, no solo las de software. */}
            <Metrica
              etiqueta="Solicitudes por atender"
              valor={solicitudes.datos?.total ?? null}
              cargando={solicitudes.cargando && solicitudes.datos === null}
              sinDato={solicitudes.error ? 'no disponible' : undefined}
              tono={solicitudes.datos?.total ? 'advertencia' : 'neutro'}
              icono={ICONOS.portapapeles}
              to={RUTAS.solicitudesAdmin}
              textoEnlace="Atender solicitudes"
              compacta
            />
          </TiraMetricas>

          {/* La asignación del periodo en una franja: cuándo fue, cómo salió y volver a correrla. */}
          <section
            aria-label="Estado de la asignación"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-saie-divider bg-white p-3 [@media(max-height:760px)]:gap-1 [@media(max-height:760px)]:py-2"
          >
            <div className="min-w-0 flex-1 basis-56">
              <h2 className="m-0 text-base font-bold text-saie-text">
                Asignación de aulas · Periodo {periodo}
              </h2>
              <p role="status" aria-live="polite" className="m-0 mt-0.5 text-sm text-saie-muted">
                {corriendo
                  ? 'Esto puede tardar hasta 1 min. No cierres esta pantalla.'
                  : otraCorrida
                    ? 'Hay otra asignación en curso. Espera a que termine y pulsa “Comprobar de nuevo”.'
                    : resumenCorrida
                      ? `Asignación terminada: se revisaron ${plural(resumenCorrida.totalSecciones, 'sección', 'secciones')} del periodo · ${resumenCorrida.asignadas} con aula nueva · ${resumenCorrida.mantenidas} conservan la suya.`
                      : ultima.datos
                        ? `Última asignación: ${formatearFechaCorta(ultima.datos.fecha)}`
                        : 'Todavía no se asignaron las aulas del periodo.'}{' '}
                {ultima.datos && !corriendo && (
                  <Link
                    to={RUTAS.auditoriaAdmin}
                    className="font-semibold text-saie-primary underline-offset-2 hover:underline"
                  >
                    Ver en el Historial
                  </Link>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {/* El resultado abre el detalle de cada regla en una ventana. */}
              {hayCorrida && (
                <button
                  type="button"
                  onClick={() => setDetalleAbierto(true)}
                  aria-label={`${TEXTOS_ASIGNACION.tituloComprobacion}: ver el detalle de las reglas`}
                  className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full pointer-coarse:min-h-11 border-0 px-4 text-sm font-bold underline-offset-2 hover:underline ${
                    soloVeredicto
                      ? conforme
                        ? 'bg-saie-success-soft text-saie-success-strong'
                        : 'bg-saie-danger-soft text-saie-danger-strong'
                      : claseVerificador(verificacion)
                  }`}
                >
                  {soloVeredicto
                    ? conforme
                      ? 'Conforme'
                      : 'No conforme'
                    : textoVerificador(verificacion)}
                </button>
              )}
              <Boton
                tamano="sm"
                onClick={() => setConfirmandoCorrida(true)}
                disabled={corriendo || otraCorrida}
                cargando={corriendo}
                textoCargando="Asignando…"
              >
                Asignar aulas del periodo
              </Boton>
            </div>
          </section>
        </div>

        {errorAccion && (
          <AvisoError
            mensaje={errorAccion.mensaje}
            onReintentar={errorAccion.reintentar}
            etiquetaAccion={errorAccion.etiqueta}
          />
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]">
          {/* Lo que hay que resolver: primero lo que no tiene aula. */}
          <section
            aria-labelledby="titulo-atencion"
            className="flex max-h-full min-h-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-saie-divider bg-white p-4 [@media(max-height:760px)]:gap-0 [@media(max-height:760px)]:py-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="titulo-atencion"
                tabIndex={-1}
                className="m-0 scroll-mt-24 text-base font-bold text-saie-text"
              >
                Alertas
                {totalProblemas > 0 && ` (${totalProblemas})`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {/* Issue 2.26: solo aparece en las primeras semanas del ciclo. */}
                <ReorganizacionPrioridad
                  deshabilitado={corriendo || otraCorrida}
                  onTerminar={() => {
                    escaladas.recargar();
                    alertas.recargar();
                    conteos.recargar();
                  }}
                />
                {totalProblemas > 0 && (
                  <BotonEnlace to={RUTAS.alertasAdmin} variante="fantasma" tamano="sm">
                    Ver todas <span aria-hidden="true">→</span>
                  </BotonEnlace>
                )}
              </div>
            </div>
            {escaladas.error && (
              <AvisoError mensaje={escaladas.error} onReintentar={escaladas.recargar} />
            )}
            {alertas.error && (
              <AvisoError mensaje={alertas.error} onReintentar={alertas.recargar} />
            )}
            {sinAsignar > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-saie-canvas px-3 py-2">
                <p className="m-0 text-sm text-saie-text">
                  {sinAsignar === 1
                    ? '1 sección todavía no tiene aula asignada.'
                    : `${sinAsignar} secciones todavía no tienen aula asignada.`}
                </p>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  onClick={() => setConfirmandoCorrida(true)}
                  disabled={corriendo || otraCorrida}
                >
                  Asignar aulas
                </Boton>
              </div>
            )}
            {cargandoProblemas ? (
              <EsqueletoCarga texto="Cargando alertas…" forma="filas" sinBorde />
            ) : totalProblemas > 0 ? (
              <ul className="m-0 list-none p-0">
                {secciones.slice(0, MAXIMO_EN_INICIO).map((s) => (
                  <FilaSinAula key={s.asignacionId} seccion={s} />
                ))}
                {alertasPendientes
                  .slice(0, Math.max(MAXIMO_EN_INICIO - secciones.length, 0))
                  .map((a) => (
                    <FilaAlerta key={a.id} alerta={a} />
                  ))}
              </ul>
            ) : (
              sinAsignar === 0 &&
              !escaladas.error &&
              !alertas.error && (
                <EstadoVacio
                  compacto
                  titulo="Nada por resolver"
                  icono={ICONOS.escudo}
                  descripcion={
                    incompletas > 0
                      ? 'Ninguna sección espera tu decisión. Las que aún no tienen aula es porque les faltan datos.'
                      : 'Todas las secciones tienen aula y no hay alertas.'
                  }
                />
              )
            )}
          </section>
          <AccesosDirectos accesos={ACCESOS} />
        </div>
      </div>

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

      <Modal
        abierto={detalleAbierto}
        onCerrar={() => setDetalleAbierto(false)}
        titulo={TEXTOS_ASIGNACION.tituloComprobacion}
      >
        <VeredictoVerificacion verificacion={verificacion} ocultarTitulo />
      </Modal>
    </LayoutAdmin>
  );
};

export const InicioAdmin: React.FC = () => {
  const { sesion } = useAuth();
  return sesion?.rol === 'JEFATURA_LABORATORIOS' ? <InicioJefatura /> : <InicioCoordinacion />;
};

export default InicioAdmin;
