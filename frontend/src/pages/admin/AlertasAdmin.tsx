import React, { useContext, useState } from 'react';
import { ContextoIncrustado } from '../../components/admin/contextoIncrustado';
import { Modal } from '../../components/ui/Modal';
import { useAvisos } from '../../components/ui/useAvisos';
import { EditorLaboratorio } from './CambioLaboratorio';
import { useSearchParams } from 'react-router-dom';
import {
  CabeceraProblemas,
  ProblemaAlerta,
  ProblemaSinAula,
} from '../../components/admin/FilaProblema';
import { DetalleSinAula } from '../../components/admin/DetalleSinAula';
import { Aviso } from '../../components/ui/Aviso';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import TarjetaAlerta from '../../components/admin/TarjetaAlerta';
import { ICONOS } from '../../components/ui/iconos';
import { EsqueletoCarga } from '../../components/ui/EstadosCarga';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { Desplegable } from '../../components/ui/Desplegable';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { Boton } from '../../components/ui/Boton';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import {
  obtenerAlertas,
  obtenerEscaladas,
  resolverAlerta,
  reubicarSeccionesAlerta,
  simularReubicacionAlerta,
} from '../../services/admin';
import type {
  AlertaDTO,
  ResultadoReubicacionDTO,
  SeccionEscaladaDTO,
  TipoAlerta,
} from '../../types/admin';
import { ETIQUETA_TIPO_ALERTA, formatearEspacio } from '../../utils/etiquetas';
import {
  describirMotivoEscalamiento,
  resumirReubicacion,
  rotuloSeccion,
  separarDatosIncompletos,
} from '../../utils/admin';
import { PARAMS_PROBLEMAS } from '../../config/rutas';
import { plural } from '../../utils/texto';

/** `TODAS`, un motivo de sección sin aula (`SIN_AULA:CAPACIDAD_INSUFICIENTE`) o un tipo de alerta. */
type Filtro = string;

const PREFIJO_SIN_AULA = 'SIN_AULA:';

/** El tipo de una alerta de aula, dicho como lo que pasa (igual que en la tabla). */
const ETIQUETAS_ALERTA: Record<TipoAlerta, string> = {
  ...ETIQUETA_TIPO_ALERTA,
  SOFTWARE: 'Falta software',
  CAPACIDAD: 'No caben',
  ESPACIO_DESHABILITADO: 'Aula deshabilitada',
  // D-03: no es una solicitud (esas van a “Solicitudes”), sino lo que el sistema detecta: una
  // sección con alumnos con movilidad reducida que quedó fuera del piso 1.
  ACCESIBILIDAD: 'Fuera del piso 1',
};

/** Por qué una sección puede quedar sin aula; “Sin horarios definidos” no va aquí (es un dato incompleto). */
const MOTIVOS_SIN_AULA = [
  'SOFTWARE_FALTANTE',
  'CAPACIDAD_INSUFICIENTE',
  'HORARIO_BLOQUEADO',
  'CONTIGUEDAD_NO_ALCANZADA',
  'SIN_ESPACIOS_DISPONIBLES',
];

const TIPOS_ALERTA: TipoAlerta[] = [
  'SOFTWARE',
  'CAPACIDAD',
  'ESPACIO_DESHABILITADO',
  'ACCESIBILIDAD',
];

/** Minúsculas y sin tildes, para que “calculo” encuentre “Cálculo”. */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function coincide(busqueda: string, campos: (string | null | undefined)[]): boolean {
  if (!busqueda) return true;
  return campos.some((c) => c && normalizar(c).includes(busqueda));
}

/** Los programas que faltan en el laboratorio de la alerta, para llegar marcados. */
const faltantesDe = (a: AlertaDTO) => [
  ...new Set(
    a.asignacionesAfectadas.flatMap(
      (x) => x.faltantes?.flatMap((f) => (f.softwareId ? [f.softwareId] : [])) ?? [],
    ),
  ),
];

const codigoMotivo = (s: SeccionEscaladaDTO) =>
  describirMotivoEscalamiento(s.motivoEscalamiento).codigo ?? 'OTRO';

/**
 * Issue 4.10 — lista real de alertas. El backend ya restringe a Jefatura a sus laboratorios.
 * Al resolver una alerta se quita de la lista local y se confirma con un aviso; no se inventa
 * un estado “Resuelta” que el backend no devuelve.
 */
/**
 * El cuerpo de la tabla cuando no hay filas. Sin alertas es una buena noticia (✓ en verde); con
 * filtros, solo dice que nada coincide.
 */
const SinFilas: React.FC<{ busqueda: string; filtrando: boolean; bien: string }> = ({
  busqueda,
  filtrando,
  bien,
}) => (
  <div role="status" className="flex flex-col items-center gap-1 px-4 py-10 text-center">
    {filtrando ? (
      <>
        <p className="m-0 text-sm font-semibold text-saie-text">
          {busqueda
            ? 'Ninguna alerta coincide con la búsqueda.'
            : 'Ninguna alerta con este motivo.'}
        </p>
        <p className="m-0 text-sm text-saie-muted">Prueba con otra búsqueda u otro motivo.</p>
      </>
    ) : (
      <>
        <p className="m-0 inline-flex items-center gap-2 text-sm font-semibold text-saie-success-strong">
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            viewBox="0 0 24 24"
          >
            <path d={ICONOS.checkCirculo} />
          </svg>
          No hay alertas pendientes
        </p>
        <p className="m-0 text-sm text-saie-muted">{bien}</p>
      </>
    )}
  </div>
);

export const AlertasAdmin: React.FC = () => {
  const { sesion } = useAuth();
  const incrustada = useContext(ContextoIncrustado);
  const { mostrar } = useAvisos();
  /** Jefatura instala lo que falta sin salir de la alerta. */
  const [instalando, setInstalando] = useState<AlertaDTO | null>(null);
  const [hayCambios, setHayCambios] = useState(false);
  const { datos, cargando, error, recargar } = useCarga(obtenerAlertas, { clave: 'alertas' });
  const { ejecutar } = useAccion();
  const [resueltasLocal, setResueltasLocal] = useState<Set<string>>(new Set());
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [reubicando, setReubicando] = useState<string | null>(null);
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';
  const [errorAccion, setErrorAccion] = useState<{
    mensaje: string;
    /** Sin “Reintentar” cuando la causa sigue presente (AC-03): reintentar daría lo mismo. */
    reintentar?: () => void;
  } | null>(null);
  const [filtroElegido, setFiltroElegido] = useState<Filtro>('TODAS');
  const [busqueda, setBusqueda] = useState('');

  // Coordinación ve aquí también las secciones sin aula; Jefatura, solo las alertas.
  const escaladas = useCarga(obtenerEscaladas, { clave: 'escaladas', habilitado: esCoordinacion });
  const sinAula = esCoordinacion
    ? separarDatosIncompletos(escaladas.datos?.secciones ?? []).enRevision
    : [];
  // La fila abierta va en la URL: así el Inicio enlaza a uno concreto y “Atrás” lo cierra.
  const [params, setParams] = useSearchParams();
  const seccionAbierta = params.get(PARAMS_PROBLEMAS.seccion);
  const alertaAbierta = params.get(PARAMS_PROBLEMAS.alerta);
  // Solo se lleva a la vista el que venía en el enlace, no los que se abren a mano.
  const [enlazado] = useState(() => seccionAbierta ?? alertaAbierta);
  /** Resultado del último reintento: se muestra en su fila o, si salió de la lista, arriba. */
  const [reintento, setReintento] = useState<{ id: string; texto: string } | null>(null);
  const alternar = (tipo: keyof typeof PARAMS_PROBLEMAS, id: string) => {
    const abierto = params.get(PARAMS_PROBLEMAS[tipo]) === id;
    setReintento(null);
    // Se conservan los demás parámetros: dentro de Pendientes, la pestaña.
    const siguientes = new URLSearchParams(params);
    Object.values(PARAMS_PROBLEMAS).forEach((p) => siguientes.delete(p));
    if (!abierto) siguientes.set(PARAMS_PROBLEMAS[tipo], id);
    setParams(siguientes, { replace: true });
  };

  const base = (datos ?? []).filter((a) => !resueltasLocal.has(a.id));
  // Las opciones del filtro: todos los motivos posibles, con su cifra (también los que están en 0).
  const motivosSinAula = new Map<string, { etiqueta: string; total: number }>(
    esCoordinacion
      ? MOTIVOS_SIN_AULA.map((codigo) => [
          codigo,
          { etiqueta: describirMotivoEscalamiento(`[${codigo}]`).etiqueta, total: 0 },
        ])
      : [],
  );
  for (const sec of sinAula) {
    const codigo = codigoMotivo(sec);
    const previo = motivosSinAula.get(codigo);
    motivosSinAula.set(codigo, {
      etiqueta: describirMotivoEscalamiento(sec.motivoEscalamiento).etiqueta,
      total: (previo?.total ?? 0) + 1,
    });
  }
  const tiposConAlertas = TIPOS_ALERTA.filter(
    (tipo) => esCoordinacion || tipo !== 'ACCESIBILIDAD',
  ).map((tipo) => ({
    tipo,
    total: base.filter((a) => a.tipo === tipo).length,
  }));
  const filtro: Filtro =
    (filtroElegido.startsWith(PREFIJO_SIN_AULA) &&
      motivosSinAula.has(filtroElegido.slice(PREFIJO_SIN_AULA.length))) ||
    tiposConAlertas.some((t) => t.tipo === filtroElegido)
      ? filtroElegido
      : 'TODAS';
  const setFiltro = setFiltroElegido;
  const texto = normalizar(busqueda.trim());
  const alertas = base.filter(
    (a) =>
      (filtro === 'TODAS' || a.tipo === filtro) &&
      coincide(texto, [
        formatearEspacio(a.espacio),
        a.espacio.identificador,
        ...a.asignacionesAfectadas.flatMap((x) => [x.nombreCurso, x.codigoCurso]),
      ]),
  );

  async function manejarResolver(id: string) {
    if (enCurso) return;
    setEnCurso(id);
    setErrorAccion(null);
    const alerta = datos?.find((a) => a.id === id);
    const espacio = alerta && formatearEspacio(alerta.espacio);
    const resultado = await ejecutar(() => resolverAlerta(id), {
      exito: () =>
        espacio ? `Alerta de ${espacio} marcada como resuelta.` : 'Alerta marcada como resuelta.',
      // El error se muestra en línea, con su “Reintentar”.
      avisarError: false,
    });
    if (resultado?.ok) {
      // La caché de alertas quedó vieja: la próxima visita no debe mostrar esta como pendiente.
      invalidarCacheCarga('alertas');
      setResueltasLocal((prev) => new Set(prev).add(id));
    } else if (resultado) {
      const causaPersiste = resultado.error.startsWith('La causa sigue presente');
      setErrorAccion({
        mensaje: resultado.error,
        reintentar: causaPersiste ? undefined : () => manejarResolver(id),
      });
    }
    setEnCurso(null);
  }

  // Issue 2.22 / F-09: reasigna las secciones afectadas; la alerta sale de la lista solo si se
  // cerró (si alguna sección conservó su espacio sin alternativa, sigue abierta por ella).
  async function manejarReubicar(id: string, dejarSinAula?: string[]) {
    if (enCurso || reubicando) return;
    setReubicando(id);
    setErrorAccion(null);
    const resultado = await ejecutar(() => reubicarSeccionesAlerta(id, dejarSinAula), {
      exito: (r: ResultadoReubicacionDTO) => resumirReubicacion(r),
      avisarError: false,
    });
    if (resultado?.ok) {
      invalidarCacheCarga('alertas');
      invalidarCacheCarga('escaladas');
      if (resultado.valor.alertaResuelta) setResueltasLocal((prev) => new Set(prev).add(id));
      else recargar();
    } else if (resultado) {
      setErrorAccion({
        mensaje: resultado.error,
        reintentar: () => manejarReubicar(id, dejarSinAula),
      });
    }
    setReubicando(null);
  }

  const subtitulo =
    sesion?.rol === 'JEFATURA_LABORATORIOS'
      ? 'Alertas de los laboratorios bajo tu responsabilidad.'
      : 'Secciones que se quedaron sin aula y aulas asignadas que dejaron de servir.';
  const sinAulaVisibles = sinAula.filter(
    (sec) =>
      (filtro === 'TODAS' || filtro === `${PREFIJO_SIN_AULA}${codigoMotivo(sec)}`) &&
      coincide(texto, [
        rotuloSeccion(sec.seccion),
        sec.seccion.codigoCurso,
        sec.seccion.docenteNombre,
      ]),
  );
  const hayProblemas = sinAulaVisibles.length + alertas.length > 0;
  const filtrando = filtro !== 'TODAS' || texto !== '';
  const total = base.length + sinAula.length;
  const visibles = alertas.length + sinAulaVisibles.length;
  const cargandoProblemas = (cargando && !datos) || (escaladas.cargando && !escaladas.datos);
  // El que se tenía abierto ya no está: se resolvió (o el enlace quedó viejo).
  const salio =
    Boolean(seccionAbierta && escaladas.datos) &&
    !sinAula.some((s) => s.seccion.id === seccionAbierta);

  function recargarProblemas() {
    invalidarCacheCarga('alertas');
    invalidarCacheCarga('secciones:');
    recargar();
    escaladas.recargar();
  }

  return (
    <LayoutAdmin
      titulo="Alertas"
      subtitulo={subtitulo}
      actualizar={
        incrustada
          ? undefined
          : {
              onActualizar: () => {
                recargar();
                if (esCoordinacion) escaladas.recargar();
              },
              cargando,
            }
      }
    >
      {/*
        J-32: la misma fila de filtros que las demás tablas del panel, sin etiquetas visibles (la
        lupa y “Todos los motivos” ya dicen qué es cada uno). El motivo agrupa las secciones sin
        aula y las alertas de aula, con su cifra; a la derecha, cuántas se ven.
      */}
      <FilaFiltros etiqueta="Filtrar alertas" className="items-center!">
        {/* El buscador ocupa el espacio que dejan el motivo y la cifra. */}
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-64"
          etiqueta="Buscar alertas"
          placeholder={
            esCoordinacion ? 'Buscar curso, docente o aula' : 'Buscar laboratorio o curso'
          }
          valor={busqueda}
          onCambiar={setBusqueda}
        />
        <Desplegable
          etiqueta="Motivo"
          etiquetaVisible={false}
          valorNeutro="TODAS"
          valor={filtro}
          onCambiar={setFiltroElegido}
          opciones={[
            {
              valor: 'TODAS',
              etiqueta: 'Todos los motivos',
              detalle: base.length + sinAula.length,
            },
            ...(motivosSinAula.size > 0
              ? [
                  {
                    grupo: 'Sin aula',
                    opciones: [...motivosSinAula].map(([codigo, { etiqueta, total }]) => ({
                      valor: `${PREFIJO_SIN_AULA}${codigo}`,
                      etiqueta,
                      detalle: total,
                    })),
                  },
                ]
              : []),
            ...(tiposConAlertas.length > 0
              ? [
                  {
                    grupo: 'Aula afectada',
                    opciones: tiposConAlertas.map(({ tipo, total }) => ({
                      valor: tipo,
                      etiqueta: ETIQUETAS_ALERTA[tipo],
                      detalle: total,
                    })),
                  },
                ]
              : []),
          ]}
        />
        <BotonQuitarFiltros
          visible={filtrando}
          onQuitar={() => {
            setFiltro('TODAS');
            setBusqueda('');
          }}
        />
        {/* Cuántas se ven: con filtros, “1 de 2”; sin filtros, el total. */}
        {/* Ancho fijo: que “1 de 12 alertas” no achique el buscador al filtrar. */}
        <p
          role="status"
          className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-32 sm:text-right"
        >
          {/* Mientras carga no hay cifra: “0 alertas” sería falso. */}
          {cargandoProblemas
            ? ''
            : filtrando
              ? `${visibles} de ${plural(total, 'alerta', 'alertas')}`
              : plural(total, 'alerta', 'alertas')}
        </p>
      </FilaFiltros>

      {errorAccion && (
        <AvisoError mensaje={errorAccion.mensaje} onReintentar={errorAccion.reintentar} />
      )}
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}

      {escaladas.error && (
        <AvisoError mensaje={escaladas.error} onReintentar={escaladas.recargar} />
      )}
      {salio && (
        // Salió de la lista tras su reintento: se le asignó espacio, y el aviso dice cuál.
        <Aviso tono={reintento?.id === seccionAbierta ? 'exito' : 'info'} role="status">
          <p className="m-0 text-sm font-semibold">
            {reintento?.id === seccionAbierta
              ? reintento.texto
              : 'Esa sección ya no figura entre las que están sin aula.'}
          </p>
          {sinAula[0] && (
            <Boton
              variante="secundario"
              tamano="sm"
              className="mt-2"
              onClick={() => alternar('seccion', sinAula[0].seccion.id)}
            >
              Ver la siguiente
            </Boton>
          )}
        </Aviso>
      )}
      {cargandoProblemas ? (
        <EsqueletoCarga
          texto="Cargando alertas…"
          forma="tabla"
          columnas="grid-cols-[minmax(0,2fr)_minmax(0,1fr)_13rem_5rem_5rem]"
          celdas={4}
        />
      ) : (
        !error &&
        !escaladas.error && (
          <ZonaActualizable actualizando={cargando && datos !== null}>
            {/*
              La tabla se queda aunque no haya filas: el vacío es un mensaje en su cuerpo, no otra
              pantalla. “Quitar filtros” ya está en la fila de filtros.
            */}
            <div className="overflow-hidden rounded-xl border border-saie-divider bg-white">
              <CabeceraProblemas
                titulos={esCoordinacion ? undefined : ['Laboratorio', 'Afecta a']}
              />
              {hayProblemas ? (
                <ul aria-label="Alertas" className="m-0 list-none p-0">
                  {sinAulaVisibles.map((s) => (
                    <ProblemaSinAula
                      key={s.asignacionId}
                      seccion={s}
                      abierta={seccionAbierta === s.seccion.id}
                      enfocar={enlazado === s.seccion.id}
                      onAlternar={() => alternar('seccion', s.seccion.id)}
                    >
                      <DetalleSinAula
                        seccion={s}
                        resultado={reintento?.id === s.seccion.id ? reintento.texto : null}
                        onResultado={(texto) => setReintento({ id: s.seccion.id, texto })}
                        onCambio={recargarProblemas}
                      />
                    </ProblemaSinAula>
                  ))}
                  {alertas.map((a) => (
                    <ProblemaAlerta
                      key={a.id}
                      alerta={a}
                      abierta={alertaAbierta === a.id}
                      enfocar={enlazado === a.id}
                      onAlternar={() => alternar('alerta', a.id)}
                    >
                      <TarjetaAlerta
                        enFila
                        alerta={a}
                        onResolver={manejarResolver}
                        resolviendo={enCurso === a.id}
                        reubicando={reubicando === a.id}
                        {...(esCoordinacion
                          ? {
                              onReubicar: manejarReubicar,
                              simularReubicacion: simularReubicacionAlerta,
                              onPedidoInstalacion: recargarProblemas,
                            }
                          : { onInstalar: () => setInstalando(a) })}
                      />
                    </ProblemaAlerta>
                  ))}
                </ul>
              ) : (
                <SinFilas
                  busqueda={busqueda.trim()}
                  filtrando={filtrando}
                  bien={
                    esCoordinacion
                      ? 'Todas las secciones tienen aula y ninguna aula asignada tiene problemas.'
                      : 'Ninguno de tus laboratorios tiene problemas con sus clases.'
                  }
                />
              )}
            </div>
          </ZonaActualizable>
        )
      )}

      <Modal
        abierto={instalando !== null}
        onCerrar={() => {
          setInstalando(null);
          setHayCambios(false);
        }}
        titulo={instalando ? `Instalar en ${formatearEspacio(instalando.espacio)}` : 'Instalar'}
        subtitulo="Revisa el software marcado y guarda."
        hayCambios={hayCambios}
      >
        {instalando && (
          <EditorLaboratorio
            key={instalando.id}
            laboratorioId={instalando.espacio.id}
            marcar={faltantesDe(instalando)}
            onCancelar={() => {
              setInstalando(null);
              setHayCambios(false);
            }}
            onCambiosPendientes={setHayCambios}
            onGuardado={(mensaje) => {
              setInstalando(null);
              setHayCambios(false);
              invalidarCacheCarga(`laboratorio:${instalando.espacio.id}`);
              invalidarCacheCarga('alertas');
              recargar();
              mostrar('exito', mensaje);
            }}
          />
        )}
      </Modal>
    </LayoutAdmin>
  );
};

export default AlertasAdmin;
