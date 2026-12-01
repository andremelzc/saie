import React, { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BuscarMejorAula from '../../components/admin/BuscarMejorAula';
import CambiarSalonUnDia from '../../components/admin/CambiarSalonUnDia';
import DetalleSinAula from '../../components/admin/DetalleSinAula';
import { CandidatosSeccion } from '../../components/admin/CandidatosSeccion';
import ActivacionSeccion from '../../components/admin/datos/ActivacionSeccion';
import AlumnosSeccion from '../../components/admin/datos/AlumnosSeccion';
import NuevaSeccion from '../../components/admin/datos/NuevaSeccion';
import FormularioSeccion from '../../components/admin/FormularioSeccion';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { Desplegable } from '../../components/ui/Desplegable';
import { EstadoAsignacion } from '../../components/ui/EstadoAsignacion';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { ICONOS } from '../../components/ui/iconos';
import { Modal } from '../../components/ui/Modal';
import { Paginador } from '../../components/ui/Paginador';
import { CELDA_FILA, FilaTabla, TablaDesplegable } from '../../components/ui/TablaDesplegable';
import { MenuAcciones, type AccionMenu } from '../../components/ui/MenuAcciones';
import { LineaTiempoSeccion } from '../../components/admin/LineaTiempoSeccion';
import { CLASE_BOTON_ICONO } from '../../components/ui/clasesIcono';
import { useAvisos } from '../../components/ui/useAvisos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { PARAMS_SECCIONES, RUTAS, VALOR_EDITAR_HORARIO } from '../../config/rutas';
import { useAccion } from '../../hooks/useAccion';
import { useAltaDesdeEnlace } from '../../hooks/useAltaDesdeEnlace';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { obtenerEscaladas } from '../../services/admin';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { usePeriodoFiltro } from '../../hooks/usePeriodoFiltro';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import {
  obtenerCatalogoActivo,
  obtenerDocentes,
  obtenerSecciones,
  reintentarSeccion,
} from '../../services/admin';
import type {
  EstadoSeccion,
  PendienteSeccion,
  ResultadoEdicionSeccionDTO,
  SeccionAdminDTO,
  TipoEspacio,
} from '../../types/admin';
import { fraseMotivoEscalamiento } from '../../utils/admin';
import {
  formatearBloqueHorario,
  formatearEspacios,
  formatearNombre,
  formatearSeccion,
} from '../../utils/etiquetas';
import { formatearFechaCorta } from '../../utils/fechas';
import { mensajeGuardadoSeccion } from '../../utils/franjasSeccion';
import { plural } from '../../utils/texto';

/** B-04: los estados del filtro, en el orden en que importan a Coordinación. */
const ESTADOS: { valor: EstadoSeccion; etiqueta: string }[] = [
  { valor: 'EN_REVISION', etiqueta: 'En revisión' },
  { valor: 'SIN_HORARIO', etiqueta: 'Sin horario' },
  { valor: 'SIN_ASIGNAR', etiqueta: 'Sin asignar' },
  { valor: 'CON_AULA', etiqueta: 'Con aula' },
  { valor: 'INACTIVA', etiqueta: 'Inactivas' },
];
const esEstado = (v: string | null): v is EstadoSeccion => ESTADOS.some((e) => e.valor === v);

/** A-03: lo que le falta a una sección, con el mismo texto que los avisos del estado del periodo. */
const PENDIENTES: { valor: PendienteSeccion; etiqueta: string }[] = [
  { valor: 'SIN_DOCENTE', etiqueta: 'Sin docente' },
  { valor: 'SIN_MATRICULAS', etiqueta: 'Sin alumnos' },
  { valor: 'LABORATORIO_SIN_SOFTWARE', etiqueta: 'Laboratorio sin software' },
];
const esPendiente = (v: string | null): v is PendienteSeccion =>
  PENDIENTES.some((p) => p.valor === v);

/** Tamaño de página recordado entre visitas (Issue 4.38). */
const CLAVE_TAMANO_PAGINA = 'saie:secciones:tamanoPagina';
const TAMANOS_PAGINA = [25, 50, 100, 200];
const TAMANO_POR_DEFECTO = 50;

function leerTamanoPagina(): number {
  try {
    const valor = Number(window.localStorage.getItem(CLAVE_TAMANO_PAGINA));
    return TAMANOS_PAGINA.includes(valor) ? valor : TAMANO_POR_DEFECTO;
  } catch {
    return TAMANO_POR_DEFECTO;
  }
}

function guardarTamanoPagina(tamano: number): void {
  try {
    window.localStorage.setItem(CLAVE_TAMANO_PAGINA, String(tamano));
  } catch {
    // Sin almacenamiento (modo privado, bloqueado): se usa el tamaño solo en esta visita.
  }
}

const COLUMNAS =
  'lg:grid-cols-[minmax(0,2fr)_10rem_minmax(0,1.3fr)_minmax(0,1.3fr)_4.5rem_9rem_6rem]';
const TITULOS = ['Sección', 'Horario', 'Aula', 'Docente', 'Alumnos', 'Estado'];

/** Todos los estados con el mismo badge (color, ícono y texto), también el de “Vigente”. */
function estadoDeFila(seccion: SeccionAdminDTO): React.ReactNode {
  if (seccion.activa === false) return <BadgeEstado tono="neutro">Inactiva</BadgeEstado>;
  if (seccion.horarios.length === 0) {
    return <BadgeEstado tono="advertencia">Sin horario</BadgeEstado>;
  }
  const asignacion = seccion.asignacion;
  return (
    <EstadoAsignacion
      estado={asignacion?.estado}
      cantidadEspacios={asignacion?.espacios.length ?? 0}
    />
  );
}

const CeldasSeccion: React.FC<{ seccion: SeccionAdminDTO }> = ({ seccion }) => {
  const software =
    seccion.tipoEspacioRequerido === 'LABORATORIO' && seccion.softwareRequerido.length > 0
      ? seccion.softwareRequerido
          .map((sw) => `${sw.nombre}${sw.version ? ` ${sw.version}` : ''}`)
          .join(', ')
      : null;
  return (
    <>
      <span className={CELDA_FILA}>
        <span className="block text-sm font-semibold text-saie-text">
          {formatearSeccion(seccion)}
        </span>
        <span className="saie-codigo block text-sm text-saie-muted">{seccion.codigoCurso}</span>
        {software && (
          <span className="block truncate text-xs text-saie-muted" title={software}>
            Pide: {software}
          </span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm tabular-nums text-saie-text`}>
        <span className="lg:sr-only">Horario: </span>
        {seccion.horarios.length === 0 ? (
          <span className="text-saie-muted">Sin horario</span>
        ) : (
          seccion.horarios.map((h) => (
            <span key={`${h.diaSemana}-${h.horaInicio}`} className="block whitespace-nowrap">
              {formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin)}
            </span>
          ))
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-text`}>
        {seccion.asignacion?.espacios.length ? (
          formatearEspacios(seccion.asignacion.espacios)
        ) : (
          <span className="text-saie-muted">—</span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {seccion.docente?.nombre ? formatearNombre(seccion.docente.nombre) : '—'}
      </span>
      <span className={`${CELDA_FILA} text-sm tabular-nums text-saie-text`}>
        <span className="lg:sr-only">Alumnos: </span>
        {seccion.alumnosMatriculados}
      </span>
      <span className={CELDA_FILA}>{estadoDeFila(seccion)}</span>
    </>
  );
};

/**
 * B-05: el bloque de una sección en revisión: el motivo redactado, desde cuándo, dónde podría ir
 * (laboratorios) y “Reintentar”.
 */
const EnRevision: React.FC<{
  seccion: SeccionAdminDTO;
  puedeReintentar: boolean;
  onReintentado: (texto: string, tono: 'exito' | 'info') => void;
}> = ({ seccion, puedeReintentar, onReintentado }) => {
  const { ejecutar, cargando } = useAccion();
  const asignacion = seccion.asignacion!;
  const reintentar = async () => {
    const resultado = await ejecutar(() => reintentarSeccion(seccion.id), { avisarError: true });
    if (resultado?.ok) {
      const r = resultado.valor.resultados[0];
      if (r?.estado === 'VIGENTE') onReintentado('La sección quedó asignada.', 'exito');
      else if (r?.motivoEscalamiento === asignacion.motivoEscalamiento) {
        onReintentado('Sigue en revisión: nada cambió desde el último intento.', 'info');
      } else onReintentado('Sigue en revisión, ahora por otro motivo.', 'info');
    }
  };
  return (
    <section aria-label="Por qué está en revisión" className="flex flex-col gap-3 text-sm">
      <p className="m-0 font-semibold text-saie-text">
        En revisión desde el {formatearFechaCorta(asignacion.fechaAsignacion)}
      </p>
      <p className="m-0 text-saie-text">
        {fraseMotivoEscalamiento({
          motivoEscalamiento: asignacion.motivoEscalamiento,
          seccion: {
            alumnosMatriculados: seccion.alumnosMatriculados,
            tipoEspacioRequerido: seccion.tipoEspacioRequerido,
            softwareRequerido: seccion.softwareRequerido,
            horarios: seccion.horarios,
          },
        })}
      </p>
      {seccion.tipoEspacioRequerido === 'LABORATORIO' && (
        <CandidatosSeccion seccionId={seccion.id} conInstalar={false} />
      )}
      {puedeReintentar && (
        <div>
          <Boton tamano="sm" onClick={reintentar} cargando={cargando} textoCargando="Reintentando…">
            Reintentar
          </Boton>
        </div>
      )}
    </section>
  );
};

/**
 * “Por qué está en revisión”: el mismo detalle que en Alertas (causa, pedido a Jefatura, asignar a
 * mano…), para que la sección se lea igual en los dos lados. Sin ese dato (Jefatura, o mientras
 * carga y falla), el bloque corto de siempre.
 */
const RevisionSeccion: React.FC<{
  seccion: SeccionAdminDTO;
  puedeReintentar: boolean;
  onCambio: () => void;
  onReintentado: (texto: string, tono: 'exito' | 'info') => void;
}> = ({ seccion, puedeReintentar, onCambio, onReintentado }) => {
  const escaladas = useCarga(obtenerEscaladas, { clave: 'escaladas', habilitado: puedeReintentar });
  const [resultado, setResultado] = useState<string | null>(null);
  const escalada = escaladas.datos?.secciones.find((s) => s.seccion.id === seccion.id);

  if (resultado && !escalada) return <Aviso tono="exito">{resultado}</Aviso>;
  if (escalada) {
    return (
      <div className="flex flex-col gap-4">
        <DetalleSinAula
          seccion={escalada}
          resultado={resultado}
          onResultado={setResultado}
          onCambio={() => {
            invalidarCacheCarga('escaladas');
            escaladas.recargar();
            onCambio();
          }}
        />
      </div>
    );
  }
  if (puedeReintentar && escaladas.cargando)
    return <EsqueletoCarga texto="Cargando el detalle…" forma="detalle" filas={3} sinBorde />;
  if (seccion.asignacion?.estado !== 'ESCALADA') return null;
  return (
    <EnRevision seccion={seccion} puedeReintentar={puedeReintentar} onReintentado={onReintentado} />
  );
};

/**
 * Issue 4.31 — gestión individual de secciones: se consulta en la fila y se crea o edita en un
 * modal, sin reimportar el CSV.
 */
export const SeccionesAdmin: React.FC = () => {
  const [params, setParams] = useSearchParams();
  // Un enlace puede traer la búsqueda ya puesta (`?buscar=DEMO001`), p. ej. desde “Datos
  // incompletos” del Inicio: así la sección enlazada queda en la primera página.
  const [texto, setTexto] = useState(() => params.get(PARAMS_SECCIONES.buscar) ?? '');
  const [tipo, setTipo] = useState<'TODOS' | TipoEspacio>('TODOS');
  // B-04: el estado vive en la URL (`?estado=EN_REVISION`), así otras pantallas enlazan al filtro.
  const valorEstado = params.get(PARAMS_SECCIONES.estado);
  const estado: 'TODOS' | EstadoSeccion = esEstado(valorEstado) ? valorEstado : 'TODOS';
  // A-03: lo que le falta también vive en la URL (`?pendiente=SIN_DOCENTE`).
  const valorPendiente = params.get(PARAMS_SECCIONES.pendiente);
  const pendiente: 'TODOS' | PendienteSeccion = esPendiente(valorPendiente)
    ? valorPendiente
    : 'TODOS';
  const filtroPeriodo = usePeriodoFiltro();
  const periodo = filtroPeriodo.periodo;
  const [pagina, setPagina] = useState(1);
  const [tamanoPagina, setTamanoPagina] = useState(leerTamanoPagina);
  // La fila abierta vive en la URL (`?seccion=<id>`): “Atrás” la cierra y el enlace se comparte (Issue 4.51).
  const detalle = useDetalleEnUrl(PARAMS_SECCIONES.seccion);
  const seleccionadaId = detalle.valor;
  const [editandoId, setEditandoId] = useState<string | null>(null);
  /** La ventana abierta desde el menú de la fila. */
  const [panel, setPanel] = useState<{
    tipo: 'alumnos' | 'dia' | 'revision' | 'mejor' | 'activacion' | 'historial';
    id: string;
  } | null>(null);
  // `?editar=horario` abre la edición en cuanto la sección carga (una sola vez y solo si el rol
  // puede editarla): Coordinación llega directo a agregar el horario que falta.
  const [editarAlCargar, setEditarAlCargar] = useState(
    () => params.get(PARAMS_SECCIONES.editar) === VALOR_EDITAR_HORARIO,
  );
  const [cambiosPendientes, setCambiosPendientes] = useState(false);
  /** Issue 4.62: avisos del último guardado (choque de docente…): quedan a la vista en el detalle. */
  const [advertencias, setAdvertencias] = useState<string[]>([]);
  const { mostrar } = useAvisos();
  const altaPedida = useAltaDesdeEnlace();

  // Se espera una pausa al escribir para no pedir al servidor una vez por tecla (Issue 4.41).
  const textoDiferido = useValorDiferido(texto);

  const cargar = useCallback(async () => {
    return obtenerSecciones({
      q: textoDiferido.trim() || undefined,
      tipo: tipo === 'TODOS' ? undefined : tipo,
      estado: estado === 'TODOS' ? undefined : estado,
      pendiente: pendiente === 'TODOS' ? undefined : pendiente,
      periodo: periodo || undefined,
      pagina,
      limite: tamanoPagina,
    });
  }, [textoDiferido, tipo, estado, pendiente, periodo, pagina, tamanoPagina]);

  const {
    datos,
    cargando: cargandoDatos,
    error,
    recargar,
    deOtraConsulta,
  } = useCarga(cargar, {
    clave: `secciones:${textoDiferido.trim()}|${tipo}|${estado}|${pendiente}|${periodo}|${pagina}|${tamanoPagina}`,
    // Se espera a saber cuál es el vigente para no pedir el listado dos veces.
    habilitado: filtroPeriodo.listo,
  });
  // Mientras no se sabe el periodo vigente tampoco hay datos: es carga, no “sin resultados”.
  const cargando = cargandoDatos || !filtroPeriodo.listo;
  // Docentes y catálogo solo hacen falta al editar: no se piden hasta abrir la edición (Issue 3.49).
  const docentes = useCarga(obtenerDocentes, {
    clave: 'docentes',
    habilitado: editandoId !== null,
  });
  const catalogo = useCarga(obtenerCatalogoActivo, {
    clave: 'catalogo-activo',
    habilitado: editandoId !== null,
  });

  /** El listado vacío es una referencia estable: si no, invalidaría los `useMemo` de abajo. */
  const secciones = useMemo(() => datos?.items ?? [], [datos]);
  /** Total real de la consulta (no solo de la página): lo devuelve el backend. */
  const total = datos?.total ?? 0;

  // Al filtrar se vuelve a la página 1: la página anterior puede no existir con el filtro nuevo.
  const cambiarTexto = (valor: string) => {
    setTexto(valor);
    setPagina(1);
  };
  const cambiarTipo = (valor: 'TODOS' | TipoEspacio) => {
    setTipo(valor);
    setPagina(1);
  };
  const cambiarEstado = (valor: 'TODOS' | EstadoSeccion) => {
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        if (valor === 'TODOS') siguiente.delete(PARAMS_SECCIONES.estado);
        else siguiente.set(PARAMS_SECCIONES.estado, valor);
        return siguiente;
      },
      { replace: true },
    );
    setPagina(1);
  };
  const cambiarPendiente = (valor: 'TODOS' | PendienteSeccion) => {
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        if (valor === 'TODOS') siguiente.delete(PARAMS_SECCIONES.pendiente);
        else siguiente.set(PARAMS_SECCIONES.pendiente, valor);
        return siguiente;
      },
      { replace: true },
    );
    setPagina(1);
  };
  const conteos = datos?.conteos;
  const limpiarFiltros = () => {
    setTexto('');
    setTipo('TODOS');
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        siguiente.delete(PARAMS_SECCIONES.estado);
        siguiente.delete(PARAMS_SECCIONES.pendiente);
        return siguiente;
      },
      { replace: true },
    );
    filtroPeriodo.restablecer();
    setPagina(1);
  };
  const cambiarTamanoPagina = (tamano: number) => {
    setTamanoPagina(tamano);
    guardarTamanoPagina(tamano);
    setPagina(1);
  };

  /**
   * La sección abierta se deriva del listado: así siempre muestra los datos frescos de la
   * última carga, sin necesitar un efecto que sincronice estados.
   */
  const seleccionada = useMemo(
    () => secciones.find((s) => s.id === seleccionadaId) ?? null,
    [secciones, seleccionadaId],
  );
  const enEdicion = secciones.find((s) => s.id === editandoId) ?? null;
  const enPanel = secciones.find((s) => s.id === panel?.id) ?? null;

  // Se ajusta durante el render (no en un efecto) y se consume una sola vez: si la sección no
  // llegó en el listado, no se abre en edición otra que se elija después.
  if (editarAlCargar && !cargando && datos !== null) {
    setEditarAlCargar(false);
    if (seleccionada && seleccionada.camposEditables.length > 0) setEditandoId(seleccionada.id);
  }

  // Un enlace con una sección que no existe (o ya no está en el periodo) se explica, no rompe la pantalla.
  // Con filtros activos no se avisa: la sección puede existir y solo estar fuera de la búsqueda.
  const filtrando =
    texto !== '' ||
    tipo !== 'TODOS' ||
    estado !== 'TODOS' ||
    pendiente !== 'TODOS' ||
    filtroPeriodo.cambiado;
  // Solo se afirma que no existe si el listado completo cabe en la página cargada: si hay más
  // páginas, la sección puede estar en otra.
  const detalleNoEncontrado =
    seleccionadaId !== null &&
    datos !== null &&
    !cargando &&
    seleccionada === null &&
    !filtrando &&
    total <= secciones.length;

  const manejarGuardado = (resultado: ResultadoEdicionSeccionDTO) => {
    const id = editandoId;
    setEditandoId(null);
    setAdvertencias(resultado.advertencias ?? []);
    // La fila guardada queda abierta: ahí se ven los datos nuevos y los avisos.
    if (id) detalle.reemplazar(id);
    recargar();
    const { tono, texto } = mensajeGuardadoSeccion(resultado);
    mostrar(tono, texto);
  };

  /**
   * Las opciones de una fila, en el menú que abre su flecha. Antes la fila se desplegaba entera
   * para mostrar el horario (ahora es una columna) y estos mismos enlaces.
   */
  const opcionesDeFila = (seccion: SeccionAdminDTO): AccionMenu[] => {
    const editable = seccion.camposEditables.length > 0;
    const activa = seccion.activa !== false;
    const vigente = seccion.asignacion?.estado === 'VIGENTE';
    const abrir = (tipo: NonNullable<typeof panel>['tipo']) => () => {
      setAdvertencias([]);
      setPanel({ tipo, id: seccion.id });
    };
    const opciones: (AccionMenu | false)[] = [
      seccion.asignacion?.estado === 'ESCALADA' && {
        etiqueta: 'Ver por qué está en revisión',
        onSeleccionar: abrir('revision'),
      },
      editable &&
        vigente &&
        (seccion.asignacion?.espacios.length ?? 0) > 1 && {
          etiqueta: 'Buscar un aula mejor',
          onSeleccionar: abrir('mejor'),
        },
      editable && { etiqueta: 'Ver alumnos', onSeleccionar: abrir('alumnos') },
      // Solo si hoy tiene salón: sin aula no hay nada que cambiar.
      editable &&
        activa &&
        vigente && { etiqueta: 'Cambiar de salón por un día', onSeleccionar: abrir('dia') },
      {
        etiqueta: 'Ver historial',
        // El historial de la sección, de frente en un modal (no en otra página).
        onSeleccionar: abrir('historial'),
      },
      // DA-02: baja lógica y reactivación (solo Coordinación).
      editable && {
        etiqueta: activa ? 'Desactivar sección' : 'Reactivar sección',
        onSeleccionar: abrir('activacion'),
        peligro: activa,
      },
    ];
    return opciones.filter((o): o is AccionMenu => Boolean(o));
  };

  const lista =
    secciones.length === 0 && !filtrando ? (
      <EstadoVacio
        titulo="Sin secciones"
        icono={ICONOS.libro}
        descripcion="Cuando se carguen cursos y secciones, aparecerán aquí."
        accion={
          <BotonEnlace to={RUTAS.cargaAdmin} variante="secundario" tamano="sm">
            Ir a Datos académicos
          </BotonEnlace>
        }
      />
    ) : (
      <TablaDesplegable
        etiqueta="Secciones"
        columnas={COLUMNAS}
        titulos={TITULOS}
        vacio={
          secciones.length === 0 ? (
            <div role="status" className="flex flex-col items-center gap-1 px-4 py-10 text-center">
              <p className="m-0 text-sm font-semibold text-saie-text">
                Ninguna sección coincide con los filtros.
              </p>
              <p className="m-0 text-sm text-saie-muted">Prueba con otra búsqueda u otro filtro.</p>
            </div>
          ) : undefined
        }
      >
        {secciones.map((s) => (
          <FilaTabla
            key={s.id}
            columnas={COLUMNAS}
            celdas={<CeldasSeccion seccion={s} />}
            marcada={s.id === seleccionadaId}
            acciones={
              <>
                {s.camposEditables.length > 0 && (
                  <button
                    type="button"
                    aria-label={`Editar ${formatearSeccion(s)}`}
                    title="Editar"
                    onClick={() => {
                      setAdvertencias([]);
                      setEditandoId(s.id);
                    }}
                    className={CLASE_BOTON_ICONO}
                  >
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
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                )}
                <MenuAcciones
                  icono="flecha"
                  etiqueta={`Opciones de ${formatearSeccion(s)}`}
                  acciones={opcionesDeFila(s)}
                />
              </>
            }
          />
        ))}
      </TablaDesplegable>
    );

  const errorDeEdicion = docentes.error ?? catalogo.error;

  return (
    <LayoutAdmin
      titulo="Secciones"
      subtitulo="Cada curso del periodo, su aula asignada y el software que exige."
      actualizar={{ onActualizar: recargar, cargando: cargando }}
      acciones={
        <div className="flex flex-wrap items-center gap-2">
          {/* DA-02: crear una sección sin CSV; al crearla se abre su fila. */}
          <NuevaSeccion
            abiertaAlInicio={altaPedida}
            onCreada={(nueva, avisos) => {
              mostrar('exito', `Se creó ${formatearSeccion(nueva)}.`);
              setAdvertencias(avisos);
              cambiarTexto(nueva.codigoCurso);
              detalle.abrir(nueva.id);
            }}
          />
        </div>
      }
    >
      <FilaFiltros etiqueta="Filtrar secciones" className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-56"
          etiqueta="Buscar sección"
          placeholder="Buscar curso o código"
          valor={texto}
          onCambiar={cambiarTexto}
        />
        {/* El periodo, como en Reportes: un filtro más de la fila. */}
        <Desplegable
          etiqueta="Periodo"
          etiquetaVisible={false}
          className="[&_button]:min-w-44"
          deshabilitado={!filtroPeriodo.listo || filtroPeriodo.periodos.length === 0}
          valor={filtroPeriodo.valor}
          onCambiar={(valor) => {
            filtroPeriodo.elegir(valor);
            setPagina(1);
          }}
          opciones={
            filtroPeriodo.periodos.length === 0
              ? [{ valor: '', etiqueta: filtroPeriodo.listo ? 'Sin periodos' : 'Periodo' }]
              : filtroPeriodo.periodos.map((p) => ({
                  valor: p,
                  etiqueta: p === filtroPeriodo.vigente ? `${p} (vigente)` : p,
                }))
          }
        />
        <Desplegable
          etiqueta="Tipo de espacio"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={tipo}
          onCambiar={(v) => cambiarTipo(v as 'TODOS' | TipoEspacio)}
          className="[&_button]:min-w-40"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los tipos' },
            { valor: 'AULA_TEORICA', etiqueta: 'Aulas teóricas' },
            { valor: 'LABORATORIO', etiqueta: 'Laboratorios' },
          ]}
        />
        <Desplegable
          etiqueta="Estado"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={estado}
          onCambiar={(v) => cambiarEstado(v as 'TODOS' | EstadoSeccion)}
          className="[&_button]:min-w-44"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los estados' },
            ...ESTADOS.map((e) => ({
              valor: e.valor,
              etiqueta: e.etiqueta,
              detalle: conteos?.[e.valor],
            })),
          ]}
        />
        <Desplegable
          etiqueta="Le falta"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={pendiente}
          onCambiar={(v) => cambiarPendiente(v as 'TODOS' | PendienteSeccion)}
          className="[&_button]:min-w-48"
          opciones={[{ valor: 'TODOS', etiqueta: 'Datos que faltan' }, ...PENDIENTES]}
        />
        <BotonQuitarFiltros visible={filtrando} onQuitar={limpiarFiltros} />
        {datos && (
          <p
            role="status"
            className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-28 sm:text-right"
          >
            {/* Cada fila es una clase: la teoría y el laboratorio de un grupo van por separado. */}
            {plural(total, 'clase', 'clases')}
          </p>
        )}
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {advertencias.length > 0 && (
        <Aviso tono="advertencia">
          <p className="m-0 font-semibold">
            Revisa {seleccionada ? formatearSeccion(seleccionada) : 'la sección'} antes de seguir:
          </p>
          <ul className="m-0 mt-1 flex list-disc flex-col gap-1 pl-5">
            {advertencias.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {detalleNoEncontrado && (
        <Aviso tono="advertencia" className="flex flex-wrap items-center justify-between gap-3">
          <span>
            No encontramos esa sección. Puede que el enlace sea antiguo o que ya no esté en el
            periodo.
          </span>
          <Boton variante="secundario" tamano="sm" onClick={detalle.cerrar}>
            Quitar del enlace
          </Boton>
        </Aviso>
      )}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga
            texto="Cargando secciones…"
            forma="tabla"
            columnas={COLUMNAS}
            celdas={TITULOS.length}
          />
        ) : (
          lista
        )}
      </ZonaActualizable>

      <Paginador
        pagina={pagina}
        tamano={tamanoPagina}
        total={total}
        onCambiarPagina={setPagina}
        onCambiarTamano={cambiarTamanoPagina}
        opcionesTamano={TAMANOS_PAGINA}
        etiqueta="Paginación de secciones"
        nombreRegistros="clases"
      />

      <Modal
        abierto={enEdicion !== null}
        onCerrar={() => setEditandoId(null)}
        titulo={enEdicion ? `Editar ${formatearSeccion(enEdicion)}` : 'Editar sección'}
        subtitulo={enEdicion?.codigoCurso}
        hayCambios={cambiosPendientes}
        tamano="formulario"
      >
        {/* Docentes y catálogo se piden al abrir la edición (y salen de la caché si ya se vieron). */}
        {enEdicion &&
          (docentes.datos && catalogo.datos ? (
            <FormularioSeccion
              key={enEdicion.id}
              seccion={enEdicion}
              docentes={docentes.datos}
              catalogo={catalogo.datos.items}
              onGuardado={manejarGuardado}
              onCancelar={() => setEditandoId(null)}
              onCambiosPendientes={setCambiosPendientes}
            />
          ) : errorDeEdicion ? (
            <AvisoError
              mensaje={errorDeEdicion}
              onReintentar={() => {
                if (docentes.error) docentes.recargar();
                if (catalogo.error) catalogo.recargar();
              }}
            />
          ) : (
            <EsqueletoCarga
              texto="Cargando docentes y catálogo de software…"
              forma="formulario"
              filas={6}
            />
          ))}
      </Modal>

      <Modal
        abierto={enPanel !== null && panel?.tipo !== 'activacion'}
        onCerrar={() => setPanel(null)}
        tamano="formulario"
        titulo={
          panel?.tipo === 'dia'
            ? 'Cambiar de salón por un día'
            : panel?.tipo === 'revision'
              ? 'Por qué está en revisión'
              : panel?.tipo === 'mejor'
                ? 'Buscar un aula mejor'
                : panel?.tipo === 'historial'
                  ? 'Historial de la sección'
                  : 'Alumnos de la sección'
        }
        subtitulo={enPanel ? formatearSeccion(enPanel) : undefined}
      >
        {enPanel && panel?.tipo === 'historial' && <LineaTiempoSeccion seccionId={enPanel.id} />}
        {enPanel && panel?.tipo === 'alumnos' && (
          <AlumnosSeccion
            key={enPanel.id}
            seccionId={enPanel.id}
            activa={enPanel.activa !== false}
            onCambio={recargar}
          />
        )}
        {enPanel && panel?.tipo === 'revision' && (
          <RevisionSeccion
            seccion={enPanel}
            puedeReintentar={enPanel.camposEditables.length > 0}
            onCambio={recargar}
            onReintentado={(mensaje, tono) => {
              setPanel(null);
              recargar();
              mostrar(tono, mensaje);
            }}
          />
        )}
        {enPanel && panel?.tipo === 'mejor' && (
          <BuscarMejorAula
            seccionId={enPanel.id}
            onAplicado={(mensaje) => {
              setPanel(null);
              recargar();
              mostrar('exito', mensaje);
            }}
          />
        )}
        {enPanel && panel?.tipo === 'dia' && (
          <CambiarSalonUnDia
            key={enPanel.id}
            seccionId={enPanel.id}
            onCambiado={() => {
              setPanel(null);
              recargar();
            }}
          />
        )}
      </Modal>

      {enPanel && panel?.tipo === 'activacion' && (
        <ActivacionSeccion
          seccion={enPanel}
          abierto
          onCerrar={() => setPanel(null)}
          onCambio={() => {
            setPanel(null);
            recargar();
          }}
        />
      )}
    </LayoutAdmin>
  );
};

export default SeccionesAdmin;
