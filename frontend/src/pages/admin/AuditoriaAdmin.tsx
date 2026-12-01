import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SelectorRangoFechas } from '../../components/ui/fechas/SelectorRangoFechas';
import { RUTAS, PARAMS_HISTORIAL } from '../../config/rutas';
import { ICONOS } from '../../components/ui/iconos';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import PestanasVista from '../../components/admin/PestanasVista';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { Aviso } from '../../components/ui/Aviso';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { useAuth } from '../../context/useAuth';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { Desplegable } from '../../components/ui/Desplegable';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { useCarga } from '../../hooks/useCarga';
import { usePaginacion } from '../../hooks/usePaginacion';
import { PERIODO_TODOS, usePeriodoFiltro } from '../../hooks/usePeriodoFiltro';
import { obtenerAuditoria, obtenerEspacios, obtenerHistorial } from '../../services/admin';
import type {
  EstadoAsignacion,
  HistorialAsignacionDTO,
  RegistroAuditoriaDTO,
  TipoEventoAuditoria,
  VeredictoCorridaDTO,
} from '../../types/admin';
import { describirMotivoEscalamiento, motivoBreve } from '../../utils/admin';
import { formatearFechaCorta } from '../../utils/fechas';
import {
  agruparPorCorrida,
  agruparRegistrosPorCorrida,
  insigniaVeredicto,
  plegarReemplazadas,
  tituloDeCorrida,
  ubicacionDeEspacios,
  veredictoDeRegistro,
} from '../../utils/historial';
import type { GrupoCorrida } from '../../utils/historial';
import { describirEstadoAsignacion, describirEventoAuditoria } from '../../utils/diccionarios';
import { Paginador } from '../../components/ui/Paginador';
import { BuscadorSeccion } from '../../components/admin/BuscadorSeccion';
import type { SeccionElegida } from '../../components/admin/BuscadorSeccion';
import { LineaTiempoSeccion } from '../../components/admin/LineaTiempoSeccion';
import {
  CELDA_FILA,
  FilaDesplegable,
  FilaTabla,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
import { fraseDeRegistro, indexarEspacios } from '../../utils/textoMotor';
import type { EspaciosPorId } from '../../utils/textoMotor';
import { formatearEspacios } from '../../utils/etiquetas';
import { useSearchParams } from 'react-router-dom';
import { formatearSeccion } from '../../utils/etiquetas';
import type { EntradaRegistro } from '../../utils/historial';
import { plural } from '../../utils/texto';

/** Vuelve a pedir los datos cuando cambia `version` (botón “Actualizar”), sin tocar los filtros. */
function useRecargarAl(version: number, recargar: () => void): void {
  const anterior = useRef(version);
  useEffect(() => {
    if (anterior.current === version) return;
    anterior.current = version;
    recargar();
  }, [version, recargar]);
}

type Vista = 'historial' | 'auditoria';

/** L-05: la fecha en una sola línea: “26 nov., 12:28”. */
const Fecha: React.FC<{ iso: string }> = ({ iso }) => (
  <time dateTime={iso} className="whitespace-nowrap">
    {formatearFechaCorta(iso)}
  </time>
);

/** Insignia del estado de una asignación. */
const InsigniaEstado: React.FC<{ estado: string }> = ({ estado }) => {
  const descripcion = describirEstadoAsignacion(estado);
  return <BadgeEstado tono={descripcion.tono}>{descripcion.etiqueta}</BadgeEstado>;
};

const ESTADOS_FILTRO: EstadoAsignacion[] = ['VIGENTE', 'ESCALADA', 'HISTORICA'];
const EVENTOS_FILTRO: TipoEventoAuditoria[] = [
  'ASIGNACION',
  'ESCALAMIENTO',
  'ALERTA',
  'VERIFICACION',
  'EDICION_ESPACIO',
  'EDICION_SECCION',
  'CAMBIO_LABORATORIO',
  'CAMBIO_PERIODO',
  'ASIGNACION_MANUAL',
  'IMPORTACION',
  'IMPORTACION_DESHECHA',
  'DECISION_PISO_1',
  'DECISION_SOFTWARE',
  'DECISION_TIPO_AULA',
  'DECISION_CLASE_EN_FECHA',
  'DECISION_INSTALACION',
];

/** J-20: lo que Jefatura ve en su Historial: solo lo que pasó en los laboratorios. */
const EVENTOS_LABORATORIO: TipoEventoAuditoria[] = [
  'EDICION_ESPACIO',
  'CAMBIO_LABORATORIO',
  'DECISION_INSTALACION',
  'DECISION_SOFTWARE',
  'ALERTA',
];

/** Motivo de una escalada en lenguaje llano; null si la asignación no está en revisión. */
function motivoLlano(a: HistorialAsignacionDTO): { etiqueta: string; descripcion: string } | null {
  // B-02: la asignación a mano muestra su motivo.
  if (a.manual) return { etiqueta: 'Asignada a mano', descripcion: a.motivoManual ?? '' };
  if (a.estado !== 'ESCALADA') return null;
  // Como en Alertas: “Falta software: MATLAB R2024a”, no la frase del motor.
  return {
    etiqueta: describirMotivoEscalamiento(a.motivoEscalamiento).etiqueta,
    descripcion: motivoBreve(a.motivoEscalamiento),
  };
}

/** Filtros comunes a las dos vistas: sección elegida y rango de fechas (Issue 4.46). */
interface FiltrosComunes {
  seccion: SeccionElegida | null;
  /** Fechas `AAAA-MM-DD` del campo `date`; vacías = sin límite. */
  desde: string;
  hasta: string;
}

/** Límites del rango en ISO (todo el día de `hasta`), o `null` si el rango no es válido. */
function rangoIso(f: FiltrosComunes): { desde?: string; hasta?: string } | null {
  if (f.desde && f.hasta && f.desde > f.hasta) return null;
  return {
    ...(f.desde && { desde: new Date(`${f.desde}T00:00:00`).toISOString() }),
    ...(f.hasta && { hasta: new Date(`${f.hasta}T23:59:59.999`).toISOString() }),
  };
}

function dentroDelRango(fecha: string, rango: { desde?: string; hasta?: string }): boolean {
  const t = Date.parse(fecha);
  if (rango.desde && t < Date.parse(rango.desde)) return false;
  if (rango.hasta && t > Date.parse(rango.hasta)) return false;
  return true;
}

const DatosSeccion: React.FC<{ a: HistorialAsignacionDTO }> = ({ a }) => (
  <>
    <span className="block font-semibold text-saie-text">{formatearSeccion(a)}</span>
    <span className="saie-codigo block text-saie-muted">{a.codigoCurso}</span>
  </>
);

const DatosAula: React.FC<{ a: HistorialAsignacionDTO }> = ({ a }) =>
  a.espacios.length > 0 ? (
    <>
      <span className="block">{formatearEspacios(a.espacios)}</span>
      <span className="block text-sm text-saie-muted">{ubicacionDeEspacios(a.espacios)}</span>
    </>
  ) : (
    <span>—</span>
  );

const DatosEstado: React.FC<{ a: HistorialAsignacionDTO }> = ({ a }) => {
  const motivo = motivoLlano(a);
  return (
    <>
      <InsigniaEstado estado={a.estado} />
      {motivo && <span className="mt-1 block text-sm text-saie-muted">{motivo.descripcion}</span>}
    </>
  );
};

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.4fr)_minmax(0,1.4fr)_8rem_6rem]';
const TITULOS = ['Sección', 'Aula', 'Estado', 'Fecha'];

/**
 * Una corrida: su resumen con el veredicto de la comprobación (L-05) y sus secciones, cada una una
 * sola vez. Al abrir una fila se ve todo lo que pasó con esa sección, incluido lo reemplazado.
 */
const GrupoHistorial: React.FC<{
  grupo: GrupoCorrida;
  indice: number;
  veredicto: VeredictoCorridaDTO | null;
  onAlternar: (id: string) => void;
  abiertaId: string | null;
}> = ({ grupo, indice, veredicto, onAlternar, abiertaId }) => {
  const idTitulo = `corrida-${indice}`;
  const principales = plegarReemplazadas(grupo.items).map((f) => f.principal);
  const resumen: GrupoCorrida = {
    ...grupo,
    asignadas: principales.filter((a) => a.estado !== 'ESCALADA').length,
    enRevision: principales.filter((a) => a.estado === 'ESCALADA').length,
  };
  const insignia = veredicto ? insigniaVeredicto(veredicto) : null;
  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={idTitulo} className="m-0 text-sm font-bold text-saie-text">
          {tituloDeCorrida(resumen)}
        </h3>
        {insignia && <BadgeEstado tono={insignia.tono}>{insignia.etiqueta}</BadgeEstado>}
      </div>
      <TablaDesplegable
        etiqueta={`Asignaciones: ${tituloDeCorrida(resumen)}`}
        columnas={COLUMNAS}
        titulos={TITULOS}
      >
        {principales.map((a) => (
          <FilaDesplegable
            key={a.id}
            columnas={COLUMNAS}
            nombre={formatearSeccion(a)}
            abierta={a.id === abiertaId}
            onAlternar={() => onAlternar(a.id)}
            celdas={
              <>
                <span className={`${CELDA_FILA} text-sm`}>
                  <DatosSeccion a={a} />
                </span>
                <span className={`${CELDA_FILA} text-sm`}>
                  <DatosAula a={a} />
                </span>
                <span className={`${CELDA_FILA} text-sm`}>
                  <DatosEstado a={a} />
                </span>
                <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
                  <Fecha iso={a.fechaAsignacion} />
                </span>
              </>
            }
          >
            <p className="m-0 text-sm text-saie-muted">
              {a.codigoCurso} · periodo {a.periodo}
            </p>
            <LineaTiempoSeccion seccionId={a.seccionId} />
          </FilaDesplegable>
        ))}
      </TablaDesplegable>
    </section>
  );
};

interface PropsVista {
  /** Cambia al pulsar “Actualizar”: vuelve a pedir los datos conservando los filtros. */
  version: number;
  comunes: FiltrosComunes;
  /** Los filtros comunes, que cada vista coloca en su única fila: sección y fechas. */
  buscador: React.ReactNode;
  fechas: React.ReactNode;
  hayComunes: boolean;
  limpiarComunes: () => void;
}

const VistaHistorial: React.FC<PropsVista> = ({
  version,
  comunes,
  buscador,
  fechas,
  hayComunes,
  limpiarComunes,
}) => {
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const filtroPeriodo = usePeriodoFiltro();
  const periodo = filtroPeriodo.periodo;
  const [estado, setEstado] = useState<'TODOS' | EstadoAsignacion>('TODOS');
  const seccionId = comunes.seccion?.id;
  const rango = rangoIso(comunes);
  const { pagina, tamano, setPagina, cambiarTamano } = usePaginacion(
    'saie:historial:tamanoPagina',
    `${filtroPeriodo.valor}|${estado}|${seccionId ?? ''}|${rango?.desde ?? ''}|${rango?.hasta ?? ''}`,
  );

  const cargar = useCallback(
    () =>
      obtenerHistorial({
        periodo: periodo || undefined,
        estado: estado === 'TODOS' ? undefined : estado,
        seccionId,
        pagina,
        limite: tamano,
      }),
    [periodo, estado, seccionId, pagina, tamano],
  );

  const {
    datos,
    cargando: cargandoDatos,
    error,
    recargar,
    deOtraConsulta,
  } = useCarga(cargar, {
    clave: `historial:${periodo}|${estado}|${seccionId ?? ''}|${pagina}|${tamano}`,
    // Se espera a saber cuál es el vigente para no pedir el historial dos veces.
    habilitado: filtroPeriodo.listo,
  });
  // Mientras no se sabe el periodo vigente tampoco hay datos: es carga, no “sin resultados”.
  const cargando = cargandoDatos || !filtroPeriodo.listo;
  useRecargarAl(version, recargar);
  // El historial no filtra por fecha en el servidor: el rango se aplica a lo recibido.
  const items = useMemo(
    () => (datos?.items ?? []).filter((a) => !rango || dentroDelRango(a.fechaAsignacion, rango)),
    [datos, rango],
  );
  const grupos = useMemo(() => agruparPorCorrida(items), [items]);
  const hayFiltros = hayComunes || filtroPeriodo.cambiado || estado !== 'TODOS';
  const limpiar = () => {
    filtroPeriodo.restablecer();
    setEstado('TODOS');
    limpiarComunes();
  };

  return (
    <div className="flex flex-col gap-4">
      <FilaFiltros etiqueta="Filtrar asignaciones" className="items-center!">
        {buscador}
        <Desplegable
          etiqueta="Periodo"
          etiquetaVisible={false}
          valorNeutro={filtroPeriodo.vigente ?? ''}
          valor={filtroPeriodo.valor}
          onCambiar={filtroPeriodo.elegir}
          deshabilitado={!filtroPeriodo.listo}
          className="[&_button]:min-w-44"
          opciones={[
            { valor: PERIODO_TODOS, etiqueta: 'Todos los periodos' },
            ...filtroPeriodo.periodos.map((p) => ({
              valor: p,
              etiqueta: p === filtroPeriodo.vigente ? `${p} (vigente)` : p,
            })),
          ]}
        />
        <Desplegable
          etiqueta="Estado"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={estado}
          onCambiar={(v) => setEstado(v as 'TODOS' | EstadoAsignacion)}
          className="[&_button]:min-w-44"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los estados' },
            ...ESTADOS_FILTRO.map((e) => ({
              valor: e,
              etiqueta: describirEstadoAsignacion(e).etiqueta,
            })),
          ]}
        />
        {fechas}
        <BotonQuitarFiltros visible={hayFiltros} onQuitar={limpiar} />
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {(comunes.desde || comunes.hasta) && datos && datos.total > datos.items.length && (
        <Aviso tono="info">
          El filtro de fechas se aplica solo a las {datos.items.length} asignaciones de esta página.
          Cambia de página para ver las demás.
        </Aviso>
      )}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga
            texto="Cargando historial…"
            forma="tabla"
            columnas={COLUMNAS}
            celdas={TITULOS.length}
          />
        ) : items.length === 0 ? (
          hayFiltros ? (
            <EstadoVacio
              titulo="Sin coincidencias"
              icono={ICONOS.portapapeles}
              descripcion="Ninguna asignación coincide con los filtros. Prueba con otra sección o fechas."
              accion={
                <Boton variante="secundario" tamano="sm" onClick={limpiar}>
                  Limpiar filtros
                </Boton>
              }
            />
          ) : (
            <EstadoVacio
              titulo="Sin asignaciones registradas"
              icono={ICONOS.portapapeles}
              descripcion="Cuando se asignen aulas, aquí quedará el registro de cada asignación."
              accion={
                <BotonEnlace to={RUTAS.inicioAdmin} variante="secundario" tamano="sm">
                  Ir a Asignar aulas
                </BotonEnlace>
              }
            />
          )
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap justify-between gap-2 text-sm text-saie-muted">
              <p className="m-0">Abre una sección para ver todo lo que pasó con ella.</p>
              <p className="m-0" aria-live="polite">
                {plural(datos?.total ?? 0, 'asignación', 'asignaciones')}
              </p>
            </div>
            {grupos.map((grupo, i) => (
              <GrupoHistorial
                veredicto={(grupo.corridaId && datos?.veredictos?.[grupo.corridaId]) || null}
                abiertaId={abiertaId}
                key={grupo.corridaId ?? 'individual'}
                grupo={grupo}
                indice={i}
                onAlternar={(id) => setAbiertaId((previa) => (previa === id ? null : id))}
              />
            ))}
          </div>
        )}
      </ZonaActualizable>
      <Paginador
        pagina={pagina}
        tamano={tamano}
        total={datos?.total ?? 0}
        onCambiarPagina={setPagina}
        onCambiarTamano={cambiarTamano}
        etiqueta="Paginación del historial"
        nombreRegistros="asignaciones"
      />
    </div>
  );
};

/** El color del texto según el tono de la insignia: solo lo que falla se destaca. */
const COLOR_TONO: Record<string, string> = {
  peligro: 'font-semibold text-saie-danger-strong',
  advertencia: 'font-semibold text-saie-warning-strong',
};

/** Lo que pasó en una frase y, debajo en gris, su contexto. Sin el texto técnico del motor. */
const DetalleRegistro: React.FC<{ r: RegistroAuditoriaDTO; espacios: EspaciosPorId }> = ({
  r,
  espacios,
}) => {
  const { frase, contexto } = fraseDeRegistro(r, espacios);
  const veredicto = veredictoDeRegistro(r);
  const tono = veredicto ? insigniaVeredicto(veredicto).tono : undefined;
  return (
    <span className="flex flex-col">
      <span className={tono ? (COLOR_TONO[tono] ?? 'text-saie-text') : 'text-saie-text'}>
        {frase}.
      </span>
      {contexto && <span className="text-saie-muted">{contexto}</span>}
    </span>
  );
};

/**
 * L-05: una corrida en el registro de actividad, en una fila: cuántas asignó y cuántas pasaron a
 * revisión, el resultado de la comprobación (en rojo solo si hubo incumplimientos) y, a pedido,
 * qué pasó con cada sección.
 */
const BloqueCorrida: React.FC<{
  bloque: Extract<EntradaRegistro, { tipo: 'corrida' }>;
  espacios: EspaciosPorId;
}> = ({ bloque, espacios }) => {
  const [abierto, setAbierto] = useState(false);
  const veredicto = bloque.comprobacion ? veredictoDeRegistro(bloque.comprobacion) : null;
  const insignia = veredicto ? insigniaVeredicto(veredicto) : null;
  const partes = [
    plural(bloque.asignadas, 'asignada', 'asignadas'),
    ...(bloque.enRevision > 0 ? [`${bloque.enRevision} en revisión`] : []),
  ];
  return (
    <span className="flex flex-col">
      <span className="text-saie-text">Asignación automática: {partes.join(', ')}.</span>
      <span className="flex flex-wrap items-baseline gap-x-3">
        {insignia && (
          <span className={COLOR_TONO[insignia.tono] ?? 'text-saie-muted'}>
            {insignia.etiqueta}
          </span>
        )}
        {bloque.registros.length > 0 && (
          <button
            type="button"
            aria-expanded={abierto}
            onClick={() => setAbierto((v) => !v)}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            {abierto ? 'Ocultar las secciones' : 'Ver cada sección'}
          </button>
        )}
      </span>
      {abierto && (
        <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
          {bloque.registros.map((r) => (
            <li key={r.id} className="text-saie-text">
              {fraseDeRegistro(r, espacios).frase}.
            </li>
          ))}
        </ul>
      )}
    </span>
  );
};

/** Rejilla de la actividad: qué pasó, sección y fecha (la última columna es la de acciones). */
const COLUMNAS_ACTIVIDAD = 'lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_9rem_0]';

const VistaAuditoria: React.FC<
  PropsVista & { espacios: EspaciosPorId; tiposPermitidos?: TipoEventoAuditoria[] }
> = ({
  tiposPermitidos = EVENTOS_FILTRO,
  version,
  comunes,
  buscador,
  fechas,
  hayComunes,
  limpiarComunes,
  espacios,
}) => {
  const [tipo, setTipo] = useState<'TODOS' | TipoEventoAuditoria>('TODOS');
  const rango = rangoIso(comunes);
  const desde = rango?.desde;
  const hasta = rango?.hasta;
  const { pagina, tamano, setPagina, cambiarTamano } = usePaginacion(
    'saie:auditoria:tamanoPagina',
    `${tipo}|${desde ?? ''}|${hasta ?? ''}|${comunes.seccion?.id ?? ''}`,
  );

  const cargar = useCallback(
    () =>
      obtenerAuditoria({
        tipo: tipo === 'TODOS' ? undefined : tipo,
        tipos:
          tipo === 'TODOS' && tiposPermitidos !== EVENTOS_FILTRO
            ? tiposPermitidos.join(',')
            : undefined,
        desde,
        hasta,
        pagina,
        limite: tamano,
      }),
    [tipo, tiposPermitidos, desde, hasta, pagina, tamano],
  );

  const { datos, cargando, error, recargar, deOtraConsulta } = useCarga(cargar, {
    clave: `auditoria:${tiposPermitidos.join(',')}|${tipo}|${desde ?? ''}|${hasta ?? ''}|${pagina}|${tamano}`,
  });
  useRecargarAl(version, recargar);
  const seccionId = comunes.seccion?.id;
  // La auditoría no filtra por sección en el servidor: se filtra lo recibido.
  const items = (datos?.items ?? []).filter((r) => !seccionId || r.seccion?.id === seccionId);
  // L-05: los asientos de una corrida se leen como un solo bloque con su veredicto.
  const entradas = agruparRegistrosPorCorrida(items);
  const hayFiltros = hayComunes || tipo !== 'TODOS';
  const limpiar = () => {
    setTipo('TODOS');
    limpiarComunes();
  };

  return (
    <div className="flex flex-col gap-4">
      <FilaFiltros etiqueta="Filtrar el registro de actividad" className="items-center!">
        {buscador}
        <Desplegable
          etiqueta="Tipo de evento"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={tipo}
          onCambiar={(v) => setTipo(v as 'TODOS' | TipoEventoAuditoria)}
          className="[&_button]:min-w-52"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los eventos' },
            ...tiposPermitidos.map((e) => ({
              valor: e,
              etiqueta: describirEventoAuditoria(e).etiqueta,
            })),
          ]}
        />
        {fechas}
        <BotonQuitarFiltros visible={hayFiltros} onQuitar={limpiar} />
        {datos && (
          <p className="m-0 text-sm text-saie-muted sm:ml-auto" aria-live="polite">
            {plural(datos.total, 'registro', 'registros')}
          </p>
        )}
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {seccionId && datos && datos.total > datos.items.length && (
        <Aviso tono="info">
          El filtro de sección se aplica solo a los {datos.items.length} registros de esta página.
          Cambia de página para ver los demás.
        </Aviso>
      )}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga texto="Cargando auditoría…" forma="tabla" />
        ) : items.length === 0 ? (
          hayFiltros ? (
            <EstadoVacio
              titulo="Sin coincidencias"
              icono={ICONOS.portapapeles}
              descripcion="Ningún registro coincide con los filtros. Prueba con otra sección o fechas."
              accion={
                <Boton variante="secundario" tamano="sm" onClick={limpiar}>
                  Limpiar filtros
                </Boton>
              }
            />
          ) : (
            <EstadoVacio
              titulo="Sin actividad registrada"
              icono={ICONOS.portapapeles}
              descripcion="Cada asignación automática de aulas deja aquí su registro."
              accion={
                <BotonEnlace to={RUTAS.inicioAdmin} variante="secundario" tamano="sm">
                  Ir a Asignar aulas
                </BotonEnlace>
              }
            />
          )
        ) : (
          <TablaDesplegable
            etiqueta="Registro de actividad"
            columnas={COLUMNAS_ACTIVIDAD}
            titulos={['Qué pasó', 'Sección', 'Fecha']}
          >
            {entradas.map((e) => {
              const fecha = e.tipo === 'corrida' ? e.fecha : e.registro.fechaHora;
              const seccion = e.tipo === 'registro' ? e.registro.seccion : null;
              return (
                <FilaTabla
                  key={e.tipo === 'corrida' ? e.corridaId : e.registro.id}
                  columnas={COLUMNAS_ACTIVIDAD}
                  celdas={
                    <>
                      <span className={`${CELDA_FILA} text-sm`}>
                        {e.tipo === 'corrida' ? (
                          <BloqueCorrida bloque={e} espacios={espacios} />
                        ) : (
                          <DetalleRegistro r={e.registro} espacios={espacios} />
                        )}
                      </span>
                      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
                        {seccion ? formatearSeccion(seccion) : ''}
                      </span>
                      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
                        <Fecha iso={fecha} />
                      </span>
                    </>
                  }
                />
              );
            })}
          </TablaDesplegable>
        )}
      </ZonaActualizable>
      <Paginador
        pagina={pagina}
        tamano={tamano}
        total={datos?.total ?? 0}
        onCambiarPagina={setPagina}
        onCambiarTamano={cambiarTamano}
        etiqueta="Paginación del registro de actividad"
        nombreRegistros="registros"
      />
    </div>
  );
};

const cargarEspacios = () => obtenerEspacios();

/**
 * Issue 4.32 — auditoría e historial de asignaciones.
 *
 * Issue 4.46: buscador de sección o curso y rango de fechas comunes a las dos vistas; pulsar una
 * fila del historial abre la línea de tiempo de esa sección en un drawer.
 * Issue 4.49: los registros se leen como frases con el aula y su ubicación, sin UUID; el texto
 * del motor queda bajo “Detalle técnico”.
 */
export const AuditoriaAdmin: React.FC<{ vista?: Vista }> = ({ vista = 'historial' }) => {
  const { sesion } = useAuth();
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';
  // Antes “Actualizar” recargaba toda la página y se perdían la pestaña, los filtros y el scroll.
  const [version, setVersion] = useState(0);
  // C-14: desde el detalle de una sección se llega con ella ya elegida.
  const [parametros] = useSearchParams();
  const [comunes, setComunes] = useState<FiltrosComunes>(() => {
    const id = parametros.get(PARAMS_HISTORIAL.seccionId);
    const nombre = parametros.get(PARAMS_HISTORIAL.nombre) ?? 'Sección elegida';
    return { seccion: id ? { id, nombre } : null, desde: '', hasta: '' };
  });
  // Para nombrar las aulas que el motor guarda como UUID (Issue 4.49).
  const { datos: listaEspacios } = useCarga(cargarEspacios, { clave: 'espacios:nombres' });
  const espacios = useMemo(() => indexarEspacios(listaEspacios), [listaEspacios]);

  const limpiarComunes = () => setComunes({ seccion: null, desde: '', hasta: '' });
  const buscador = (
    <BuscadorSeccion
      elegida={comunes.seccion}
      onElegir={(seccion) => setComunes((c) => ({ ...c, seccion }))}
      onQuitar={() => setComunes((c) => ({ ...c, seccion: null }))}
      className="sm:min-w-56 sm:flex-1"
    />
  );
  const fechas = (
    <SelectorRangoFechas
      etiqueta="Fechas"
      desde={comunes.desde}
      hasta={comunes.hasta}
      onCambiar={(desde, hasta) => setComunes((c) => ({ ...c, desde, hasta }))}
      className="sm:w-60"
    />
  );
  const propsVista = {
    version,
    comunes,
    buscador,
    fechas,
    hayComunes: Boolean(comunes.seccion || comunes.desde || comunes.hasta),
    limpiarComunes,
  };

  return (
    <LayoutAdmin
      // Coordinación lo ve dentro de “Reportes”; Jefatura, como su “Historial”.
      titulo={esCoordinacion ? 'Reportes' : 'Historial'}
      subtitulo={
        esCoordinacion
          ? 'El cuadro de aulas del periodo, el historial de asignaciones y la actividad'
          : 'Qué cambió en los laboratorios y cuándo.'
      }
      actualizar={{ onActualizar: () => setVersion((v) => v + 1) }}
    >
      {/* Una sola fila de pestañas: cada vista es su propia ruta. */}
      <PestanasVista grupo="reportes" />
      {esCoordinacion ? (
        <section aria-label={vista === 'historial' ? 'Asignaciones' : 'Actividad'}>
          {vista === 'historial' ? (
            <VistaHistorial {...propsVista} />
          ) : (
            <VistaAuditoria {...propsVista} espacios={espacios} />
          )}
        </section>
      ) : (
        // Jefatura no asigna aulas: su Historial es la actividad de los laboratorios.
        <VistaAuditoria {...propsVista} espacios={espacios} tiposPermitidos={EVENTOS_LABORATORIO} />
      )}
    </LayoutAdmin>
  );
};

export default AuditoriaAdmin;
