import React, { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { isAxiosError } from 'axios';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { Icono } from '../../components/ui/Icono';
import { ICONOS } from '../../components/ui/iconos';
import { PARAMS_SECCIONES, RUTAS } from '../../config/rutas';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO } from '../../components/ui/campos';
import { CabeceraTabla, TablaDatos } from '../../components/ui/TablaDatos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { useCarga } from '../../hooks/useCarga';
import { usePeriodoFiltro } from '../../hooks/usePeriodoFiltro';
import SelectorPeriodo from '../../components/admin/SelectorPeriodo';
import {
  descargarInformeExcel,
  descargarInformePdf,
  obtenerReporteAsignaciones,
} from '../../services/admin';
import { mensajeDeError } from '../../services/errores';
import type { ReporteSeccionDTO } from '../../types/admin';
import type { DiaSemana, TipoEspacio } from '../../types/consulta';
import { formatearFechaCorta } from '../../utils/fechas';
import { FiltrosActivos } from '../../components/ui/FiltrosActivos';
import type { FiltroActivo } from '../../components/ui/FiltrosActivos';
import { etiquetaDia, formatearEspacio, formatearNombre, grupoYTipo } from '../../utils/etiquetas';
import CambiosDelInforme from '../../components/clases/CambiosDelInforme';

type FiltroTipo = 'TODOS' | 'AULA_TEORICA' | 'LABORATORIO';
type FiltroEstado = 'TODAS' | 'CON_AULA' | 'SIN_AULA';
type Agrupacion = 'NINGUNA' | 'CICLO' | 'AULA' | 'CURSO';
/** A-09: «TODOS», el número del ciclo o «SIN» (cursos sin ciclo cargado). */
type FiltroCiclo = string;

const SIN_CICLO = 'SIN';

function etiquetaCiclo(ciclo: number | null | undefined): string {
  return ciclo != null ? `Ciclo ${ciclo}` : 'Sin ciclo registrado';
}

/** P-01: guarda el PDF que generó el servidor con un nombre que dice qué es. */
function guardarArchivo(blob: Blob, nombre: string): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Revocar en el siguiente ciclo: algunos navegadores cancelan la descarga si se revoca antes.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const DIAS: DiaSemana[] = [
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
  'DOMINGO',
];

const ETIQUETA_TIPO: Record<Exclude<FiltroTipo, 'TODOS'>, string> = {
  AULA_TEORICA: 'Aulas teóricas',
  LABORATORIO: 'Laboratorios',
};
const ETIQUETA_ESTADO: Record<Exclude<FiltroEstado, 'TODAS'>, string> = {
  CON_AULA: 'Con aula',
  SIN_AULA: 'Sin aula',
};

/** Sin tildes ni mayúsculas, para que «matematica» encuentre «Matemática». */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** T-01: «Grupo 2 · Laboratorio», nunca «2-LAB». */
function grupoDe(s: ReporteSeccionDTO): string {
  return grupoYTipo({
    codigoSeccion: s.codigoSeccion,
    tipoEspacioRequerido: s.tipoEspacioRequerido as TipoEspacio,
  });
}

function claveFila(s: ReporteSeccionDTO): string {
  return `${s.codigoCurso}-${s.codigoSeccion}`;
}

/** A-09: la fila sin aula lleva a la sección en Secciones, donde se resuelve. */
function enlaceSeccion(s: ReporteSeccionDTO): string {
  const params = new URLSearchParams({ [PARAMS_SECCIONES.buscar]: s.codigoCurso });
  if (s.seccionId) params.set(PARAMS_SECCIONES.seccion, s.seccionId);
  return `${RUTAS.seccionesAdmin}?${params.toString()}`;
}

interface Grupo {
  clave: string;
  titulo: string | null;
  filas: ReporteSeccionDTO[];
}

function agrupar(filas: ReporteSeccionDTO[], modo: Agrupacion): Grupo[] {
  if (modo === 'NINGUNA') return [{ clave: 'todas', titulo: null, filas }];
  const grupos = new Map<string, Grupo>();
  for (const s of filas) {
    let clave: string;
    let titulo: string;
    if (modo === 'CICLO') {
      // Como el reporte del SUM: ciclo 1, 2…; los cursos sin ciclo, al final.
      clave = s.ciclo != null ? `ciclo-${String(s.ciclo).padStart(2, '0')}` : 'ciclo-zz';
      titulo = etiquetaCiclo(s.ciclo);
    } else if (modo === 'AULA') {
      clave = s.aula ? `${s.aula.pabellon}|${s.aula.identificador}` : '~sin-aula';
      titulo = s.aula ? `${formatearEspacio(s.aula)} · piso ${s.aula.piso}` : 'Sin aula asignada';
    } else {
      clave = s.codigoCurso;
      titulo = `${formatearNombre(s.nombreCurso)} · ${s.codigoCurso}`;
    }
    const grupo = grupos.get(clave) ?? { clave, titulo, filas: [] };
    grupo.filas.push(s);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].sort((a, b) => a.clave.localeCompare(b.clave, 'es'));
}

/** Celda del aula: el aula con su ubicación o, si falta, la marca y el enlace para resolverla. */
const CeldaAula: React.FC<{ seccion: ReporteSeccionDTO }> = ({ seccion: s }) =>
  s.aula ? (
    <span>
      <span className="font-semibold">{formatearEspacio(s.aula)}</span>
      <span className="block text-sm text-saie-muted">
        {s.aula.pabellon} · piso {s.aula.piso}
      </span>
    </span>
  ) : (
    <span className="flex flex-col items-start gap-1">
      <BadgeEstado tono="advertencia">Sin aula asignada</BadgeEstado>
      <Link
        to={enlaceSeccion(s)}
        className="saie-no-imprimir text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
      >
        Resolver<span className="sr-only"> {`${s.codigoCurso} ${grupoDe(s)}`}</span>
      </Link>
    </span>
  );

/**
 * A-10: el software solo importa en laboratorios. En pantalla es un ícono con los programas en
 * el tooltip; al imprimir, la lista. Las aulas teóricas dejan la celda en blanco, sin «—».
 */
const CeldaSoftware: React.FC<{ seccion: ReporteSeccionDTO }> = ({ seccion: s }) => {
  if (s.tipoEspacioRequerido !== 'LABORATORIO' || s.softwareRequerido.length === 0) return null;
  const lista = s.softwareRequerido.join(', ');
  return (
    <>
      <span className="inline-flex items-center gap-1 text-saie-muted print:hidden" title={lista}>
        <Icono trazo={ICONOS.monitor} className="h-4 w-4" />
        <span className="text-xs tabular-nums" aria-hidden="true">
          {s.softwareRequerido.length}
        </span>
        <span className="sr-only">Software: {lista}</span>
      </span>
      <span className="hidden text-xs print:inline">{lista}</span>
    </>
  );
};

/**
 * Issue 4.33 — informe de salones.
 *
 * Las secciones sin aula aparecen marcadas: es justo lo que hay que revisar antes de presentar
 * el cuadro. A-09: se busca, se filtra (también por ciclo) y se agrupa. P-01: el documento que se
 * entrega es el PDF que arma el servidor, con cabecera, una tabla por ciclo y número de página;
 * los filtros de la pantalla no lo recortan.
 */
export const ReporteSalones: React.FC = () => {
  const filtroPeriodo = usePeriodoFiltro();
  const periodo = filtroPeriodo.periodo;
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<FiltroTipo>('TODOS');
  const [dia, setDia] = useState<DiaSemana | 'TODOS'>('TODOS');
  const [estado, setEstado] = useState<FiltroEstado>('TODAS');
  const [ciclo, setCiclo] = useState<FiltroCiclo>('TODOS');
  const [agrupacion, setAgrupacion] = useState<Agrupacion>('NINGUNA');
  const [descargando, setDescargando] = useState<'pdf' | 'xlsx' | null>(null);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      return await obtenerReporteAsignaciones(periodo || undefined);
    } catch (error) {
      // 404: no hay ningún periodo con secciones. No es un fallo: es el estado vacío (Issue 4.57).
      if (isAxiosError(error) && error.response?.status === 404) return null;
      throw error;
    }
  }, [periodo]);

  const {
    datos,
    cargando: cargandoDatos,
    error,
    recargar,
    deOtraConsulta,
  } = useCarga(cargar, {
    clave: `reporte:${periodo}`,
    // Se espera a saber cuál es el vigente para no pedir el informe dos veces.
    habilitado: filtroPeriodo.listo,
  });
  // Mientras no se sabe el periodo vigente tampoco hay datos: es carga, no «sin resultados».
  const cargando = cargandoDatos || !filtroPeriodo.listo;
  // `datos` es `null` mientras carga y también si no hay periodo: lo distingue `cargando`.
  const sinSecciones = !cargando && !error && (datos === null || datos.secciones.length === 0);

  const filas = useMemo(() => {
    const buscado = normalizar(texto);
    return (datos?.secciones ?? []).filter((s) => {
      if (tipo !== 'TODOS' && s.tipoEspacioRequerido !== tipo) return false;
      if (dia !== 'TODOS' && !(s.dias ?? []).includes(dia)) return false;
      if (estado === 'SIN_AULA' && !s.sinAula) return false;
      if (estado === 'CON_AULA' && s.sinAula) return false;
      if (ciclo === SIN_CICLO && s.ciclo != null) return false;
      if (ciclo !== 'TODOS' && ciclo !== SIN_CICLO && String(s.ciclo ?? '') !== ciclo) return false;
      if (!buscado) return true;
      const pajar = normalizar(
        [
          s.codigoCurso,
          s.nombreCurso,
          grupoDe(s),
          s.docente ?? '',
          s.aula ? formatearEspacio(s.aula) : '',
        ].join(' '),
      );
      return pajar.includes(buscado);
    });
  }, [datos, texto, tipo, dia, estado, ciclo]);
  // A-09: los ciclos que hay en el periodo; el filtro solo aparece si algún curso lo tiene.
  const ciclos = useMemo(() => {
    const secciones = datos?.secciones ?? [];
    const numeros = [...new Set(secciones.flatMap((s) => (s.ciclo != null ? [s.ciclo] : [])))];
    return {
      numeros: numeros.sort((a, b) => a - b),
      haySinCiclo: secciones.some((s) => s.ciclo == null),
    };
  }, [datos]);
  const conCiclos = ciclos.numeros.length > 0;
  const grupos = useMemo(() => agrupar(filas, agrupacion), [filas, agrupacion]);
  // A-10: la columna Software solo aparece si en lo que se ve hay laboratorios.
  const conSoftware = filas.some((s) => s.tipoEspacioRequerido === 'LABORATORIO');
  const columnas = [
    'Código',
    'Curso',
    'Sección',
    'Aula',
    'Horario',
    'Docente',
    'Alumnos',
    ...(conSoftware ? ['Software'] : []),
  ];

  const filtrosActivos: FiltroActivo[] = [
    ...(filtroPeriodo.cambiado
      ? [
          {
            id: 'periodo',
            etiqueta: 'Periodo',
            valor: filtroPeriodo.valor,
            onQuitar: filtroPeriodo.restablecer,
          },
        ]
      : []),
    ...(texto.trim()
      ? [{ id: 'texto', etiqueta: 'Búsqueda', valor: texto.trim(), onQuitar: () => setTexto('') }]
      : []),
    ...(tipo !== 'TODOS'
      ? [
          {
            id: 'tipo',
            etiqueta: 'Tipo',
            valor: ETIQUETA_TIPO[tipo],
            onQuitar: () => setTipo('TODOS'),
          },
        ]
      : []),
    ...(dia !== 'TODOS'
      ? [{ id: 'dia', etiqueta: 'Día', valor: etiquetaDia(dia), onQuitar: () => setDia('TODOS') }]
      : []),
    ...(estado !== 'TODAS'
      ? [
          {
            id: 'estado',
            etiqueta: 'Estado',
            valor: ETIQUETA_ESTADO[estado],
            onQuitar: () => setEstado('TODAS'),
          },
        ]
      : []),
    ...(ciclo !== 'TODOS'
      ? [
          {
            id: 'ciclo',
            etiqueta: 'Ciclo',
            valor: ciclo === SIN_CICLO ? 'Sin ciclo registrado' : ciclo,
            onQuitar: () => setCiclo('TODOS'),
          },
        ]
      : []),
  ];
  const filtrado =
    Boolean(texto.trim()) ||
    tipo !== 'TODOS' ||
    dia !== 'TODOS' ||
    estado !== 'TODAS' ||
    ciclo !== 'TODOS';

  function limpiarFiltros() {
    filtroPeriodo.restablecer();
    setTexto('');
    setTipo('TODOS');
    setDia('TODOS');
    setEstado('TODAS');
    setCiclo('TODOS');
  }

  /** P-01: el PDF institucional lo genera el servidor; aquí solo se descarga. */
  /** P-01: el PDF institucional o el Excel, los dos generados en el servidor. */
  async function descargar(formato: 'pdf' | 'xlsx') {
    if (!datos) return;
    setDescargando(formato);
    setErrorPdf(null);
    try {
      const archivo =
        formato === 'pdf'
          ? await descargarInformePdf(datos.periodo)
          : await descargarInformeExcel(datos.periodo);
      guardarArchivo(archivo, `informe-salones-${datos.periodo}.${formato}`);
    } catch (e) {
      setErrorPdf(
        `No se pudo descargar el ${formato === 'pdf' ? 'PDF' : 'Excel'}. ${mensajeDeError(e)}`,
      );
    } finally {
      setDescargando(null);
    }
  }
  const [ultimoFormato, setUltimoFormato] = useState<'pdf' | 'xlsx'>('pdf');

  return (
    <LayoutAdmin
      titulo="Informe de salones"
      actualizar={{ onActualizar: recargar, cargando }}
      subtitulo="Las secciones del periodo con el aula que tienen asignada, listo para presentar."
      acciones={
        <div className="flex flex-wrap gap-2 saie-no-imprimir">
          <Boton
            variante="secundario"
            onClick={() => {
              setUltimoFormato('xlsx');
              void descargar('xlsx');
            }}
            cargando={descargando === 'xlsx'}
            disabled={
              !datos || sinSecciones || descargando !== null || (cargando && deOtraConsulta)
            }
          >
            Descargar Excel
          </Boton>
          <Boton
            variante="primario"
            onClick={() => {
              setUltimoFormato('pdf');
              void descargar('pdf');
            }}
            cargando={descargando === 'pdf'}
            disabled={
              !datos || sinSecciones || descargando !== null || (cargando && deOtraConsulta)
            }
          >
            Descargar PDF
          </Boton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {errorPdf && (
          <div className="saie-no-imprimir">
            <AvisoError mensaje={errorPdf} onReintentar={() => void descargar(ultimoFormato)} />
          </div>
        )}
        <section
          aria-label="Filtros del informe"
          className={`saie-no-imprimir grid grid-cols-2 gap-3 md:grid-cols-4 ${
            conCiclos ? 'xl:grid-cols-8' : 'xl:grid-cols-7'
          }`}
        >
          <SelectorPeriodo filtro={filtroPeriodo} className="col-span-2 md:col-span-1" />
          <Campo etiqueta="Buscar" className="col-span-2">
            <input
              type="search"
              placeholder="Curso, código, docente o aula"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className={CLASE_CAMPO}
            />
          </Campo>
          <Campo etiqueta="Tipo">
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as FiltroTipo)}
              className={CLASE_CAMPO}
            >
              <option value="TODOS">Todos</option>
              <option value="AULA_TEORICA">{ETIQUETA_TIPO.AULA_TEORICA}</option>
              <option value="LABORATORIO">{ETIQUETA_TIPO.LABORATORIO}</option>
            </select>
          </Campo>
          <Campo etiqueta="Día">
            <select
              value={dia}
              onChange={(e) => setDia(e.target.value as DiaSemana | 'TODOS')}
              className={CLASE_CAMPO}
            >
              <option value="TODOS">Todos</option>
              {DIAS.map((d) => (
                <option key={d} value={d}>
                  {etiquetaDia(d)}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Estado">
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value as FiltroEstado)}
              className={CLASE_CAMPO}
            >
              <option value="TODAS">Todas</option>
              <option value="CON_AULA">{ETIQUETA_ESTADO.CON_AULA}</option>
              <option value="SIN_AULA">{ETIQUETA_ESTADO.SIN_AULA}</option>
            </select>
          </Campo>
          {conCiclos && (
            <Campo etiqueta="Ciclo">
              <select
                value={ciclo}
                onChange={(e) => setCiclo(e.target.value)}
                className={CLASE_CAMPO}
              >
                <option value="TODOS">Todos</option>
                {ciclos.numeros.map((n) => (
                  <option key={n} value={String(n)}>
                    {etiquetaCiclo(n)}
                  </option>
                ))}
                {ciclos.haySinCiclo && <option value={SIN_CICLO}>Sin ciclo registrado</option>}
              </select>
            </Campo>
          )}
          <Campo etiqueta="Agrupar">
            <select
              value={agrupacion}
              onChange={(e) => setAgrupacion(e.target.value as Agrupacion)}
              className={CLASE_CAMPO}
            >
              <option value="NINGUNA">Sin agrupar</option>
              {conCiclos && <option value="CICLO">Por ciclo</option>}
              <option value="CURSO">Por curso</option>
              <option value="AULA">Por aula</option>
            </select>
          </Campo>
        </section>
        <FiltrosActivos
          filtros={filtrosActivos}
          onLimpiar={limpiarFiltros}
          className="saie-no-imprimir"
        />

        {error && (
          <div className="saie-no-imprimir">
            <AvisoError mensaje={error} onReintentar={recargar} />
          </div>
        )}

        <ZonaActualizable actualizando={cargando && datos !== null && !deOtraConsulta}>
          {cargando && (!datos || deOtraConsulta) ? (
            <EsqueletoCarga texto="Preparando el informe…" forma="tabla" />
          ) : sinSecciones ? (
            <EstadoVacio
              titulo="No hay secciones en este periodo"
              icono={ICONOS.documento}
              descripcion={
                filtroPeriodo.cambiado
                  ? `El periodo ${periodo} no tiene secciones cargadas. Revisa el periodo o carga los cursos y secciones.`
                  : 'Todavía no hay secciones cargadas. Carga los cursos y secciones para armar el informe.'
              }
              accion={
                <BotonEnlace to={RUTAS.cargaAdmin} variante="secundario" tamano="sm">
                  Ir a Datos académicos
                </BotonEnlace>
              }
            />
          ) : datos ? (
            <article className="flex flex-col gap-5">
              <header className="flex flex-wrap items-end justify-between gap-3 border-b border-saie-divider pb-4">
                <div>
                  <h2 className="m-0 text-h2 text-saie-text">Cuadro de asignación de aulas</h2>
                  <p className="m-0 mt-1 text-sm text-saie-muted">
                    Periodo {datos.periodo} · generado el {formatearFechaCorta(datos.generadoEn)}
                  </p>
                </div>
                <dl className="m-0 flex flex-wrap gap-4 text-sm">
                  <div>
                    <dt className="text-sm text-saie-muted">Secciones</dt>
                    <dd className="m-0 text-lg font-bold text-saie-text">
                      {datos.totales.secciones}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-saie-muted">Con aula</dt>
                    <dd className="m-0 text-lg font-bold text-saie-text">
                      {datos.totales.asignadas}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-saie-muted">Sin aula</dt>
                    <dd className="m-0 text-lg font-bold text-saie-danger-strong">
                      {datos.totales.sinAula}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-saie-muted">Aulas usadas</dt>
                    <dd className="m-0 text-lg font-bold text-saie-text">
                      {datos.totales.aulasDistintas}
                    </dd>
                  </div>
                </dl>
              </header>

              {datos.totales.sinAula > 0 && estado !== 'SIN_AULA' && (
                <div className="saie-no-imprimir flex flex-wrap items-center justify-between gap-3 rounded-xl border border-saie-warning-strong/30 bg-saie-warning-soft p-3 text-sm font-medium text-saie-warning-strong">
                  <p className="m-0">
                    {datos.totales.sinAula === 1
                      ? '1 sección todavía no tiene aula: conviene resolverla antes de presentar el cuadro.'
                      : `${datos.totales.sinAula} secciones todavía no tienen aula: conviene resolverlas antes de presentar el cuadro.`}
                  </p>
                  <Boton variante="secundario" tamano="sm" onClick={() => setEstado('SIN_AULA')}>
                    {datos.totales.sinAula === 1 ? 'Ver la sección' : 'Ver solo esas'}
                  </Boton>
                </div>
              )}

              {filtrado && (
                <p className="m-0 text-sm text-saie-muted" aria-live="polite">
                  <strong className="text-saie-text">{filas.length}</strong> de{' '}
                  {datos.secciones.length} secciones coinciden
                  <span className="hidden print:inline">
                    {' '}
                    · {filtrosActivos.map((f) => `${f.etiqueta}: ${f.valor}`).join(' · ')}
                  </span>
                </p>
              )}

              {filas.length === 0 ? (
                <EstadoVacio
                  titulo="Ninguna sección coincide"
                  descripcion="Cambia la búsqueda o quita algún filtro."
                  accion={
                    <Boton variante="secundario" tamano="sm" onClick={limpiarFiltros}>
                      Limpiar filtros
                    </Boton>
                  }
                />
              ) : (
                <>
                  {/*
                    Tabla desde `lg` y al imprimir; tarjetas por debajo (Issue 3.54). El cambio es CSS: no
                    hay parpadeo al cargar y el documento impreso conserva el cuadro.
                  */}
                  <div className="flex flex-col gap-4 lg:hidden print:hidden">
                    {grupos.map((g) => (
                      <section key={g.clave} className="flex flex-col gap-3">
                        {g.titulo && (
                          <h3 className="m-0 text-base font-bold text-saie-text">
                            {g.titulo}{' '}
                            <span className="text-sm font-normal text-saie-muted">
                              ({g.filas.length})
                            </span>
                          </h3>
                        )}
                        <ul className="m-0 flex list-none flex-col gap-3 p-0">
                          {g.filas.map((s) => (
                            <li
                              key={claveFila(s)}
                              className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4 text-sm"
                            >
                              <p className="m-0 font-semibold">
                                <span className="saie-codigo text-sm">{s.codigoCurso}</span> ·
                                {grupoDe(s)}
                                <span className="block text-sm font-normal text-saie-muted">
                                  {formatearNombre(s.nombreCurso)}
                                </span>
                              </p>
                              <div>
                                <span className="block text-sm text-saie-muted">Aula</span>
                                <CeldaAula seccion={s} />
                              </div>
                              <dl className="m-0 grid grid-cols-1 gap-1 text-sm">
                                <div>
                                  <dt className="inline text-saie-muted">Horario: </dt>
                                  <dd className="m-0 inline">{s.horarios.join(' · ') || '—'}</dd>
                                </div>
                                <div>
                                  <dt className="inline text-saie-muted">Docente: </dt>
                                  <dd className="m-0 inline">
                                    {s.docente ? formatearNombre(s.docente) : '—'}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="inline text-saie-muted">Alumnos: </dt>
                                  <dd className="m-0 inline tabular-nums">
                                    {s.alumnosMatriculados}
                                  </dd>
                                </div>
                                {s.tipoEspacioRequerido === 'LABORATORIO' &&
                                  s.softwareRequerido.length > 0 && (
                                    <div>
                                      <dt className="inline text-saie-muted">Software: </dt>
                                      <dd className="m-0 inline">
                                        {s.softwareRequerido.join(', ')}
                                      </dd>
                                    </div>
                                  )}
                              </dl>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>

                  <div className="hidden lg:block print:block">
                    <TablaDatos
                      etiqueta="Cuadro de asignación de aulas"
                      className="saie-imprimir-tabla"
                    >
                      <CabeceraTabla compacta columnas={columnas} />
                      {grupos.map((g) => (
                        <tbody key={g.clave}>
                          {g.titulo && (
                            <tr className="border-t border-saie-divider bg-saie-canvas">
                              <th
                                scope="colgroup"
                                colSpan={columnas.length}
                                className="px-3 py-2 text-left text-sm font-bold text-saie-text"
                              >
                                {g.titulo}{' '}
                                <span className="font-normal text-saie-muted">
                                  ({g.filas.length})
                                </span>
                              </th>
                            </tr>
                          )}
                          {g.filas.map((s) => (
                            <tr key={claveFila(s)} className="border-t border-saie-divider">
                              <td className="px-3 py-2 saie-codigo text-sm">{s.codigoCurso}</td>
                              <td className="px-3 py-2">{formatearNombre(s.nombreCurso)}</td>
                              <td className="px-3 py-2 font-semibold">{grupoDe(s)}</td>
                              <td className="px-3 py-2">
                                <CeldaAula seccion={s} />
                              </td>
                              <td className="px-3 py-2 text-sm">{s.horarios.join(' · ') || '—'}</td>
                              <td className="px-3 py-2 text-sm">
                                {s.docente ? formatearNombre(s.docente) : '—'}
                              </td>
                              <td className="px-3 py-2 text-center tabular-nums">
                                {s.alumnosMatriculados}
                              </td>
                              {conSoftware && (
                                <td className="px-3 py-2 text-sm">
                                  <CeldaSoftware seccion={s} />
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      ))}
                    </TablaDatos>
                  </div>
                </>
              )}

              <CambiosDelInforme cambios={datos.cambiosPorFecha} />

              <footer className="border-t border-saie-divider pt-3 text-sm text-saie-muted">
                <p className="m-0">
                  Total de alumnos matriculados: {datos.totales.alumnos}. Documento generado por el
                  SAIE; los horarios están en hora de Lima.
                </p>
              </footer>
            </article>
          ) : null}
        </ZonaActualizable>
      </div>
    </LayoutAdmin>
  );
};

export default ReporteSalones;
