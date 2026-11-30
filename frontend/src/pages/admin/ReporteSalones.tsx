import React, { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { isAxiosError } from 'axios';
import PestanasVista from '../../components/admin/PestanasVista';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { MenuDescargar } from '../../components/admin/MenuDescargar';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { Icono } from '../../components/ui/Icono';
import { ICONOS } from '../../components/ui/iconos';
import { PARAMS_SECCIONES, RUTAS, rutaProblema } from '../../config/rutas';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { Desplegable } from '../../components/ui/Desplegable';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { CELDA_FILA, FilaTabla, TablaDesplegable } from '../../components/ui/TablaDesplegable';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { useCarga } from '../../hooks/useCarga';
import { usePeriodoFiltro } from '../../hooks/usePeriodoFiltro';
import {
  descargarInformeExcel,
  descargarInformePdf,
  obtenerReporteAsignaciones,
} from '../../services/admin';
import { mensajeDeError } from '../../services/errores';
import type { ReporteSeccionDTO } from '../../types/admin';
import type { DiaSemana, TipoEspacio } from '../../types/consulta';
import { formatearFechaCorta } from '../../utils/fechas';
import { plural } from '../../utils/texto';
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

/** A-09: la sección sin aula se resuelve en Alertas, con su fila ya abierta. */
function enlaceResolver(s: ReporteSeccionDTO): string {
  return s.seccionId ? rutaProblema('seccion', s.seccionId) : enlaceSeccion(s);
}

/** Celda del curso: el nombre y, debajo en gris, el código y el grupo. */
const CeldaCurso: React.FC<{ seccion: ReporteSeccionDTO }> = ({ seccion: s }) => (
  <span className={CELDA_FILA}>
    <span className="block text-sm font-semibold text-saie-text">
      {formatearNombre(s.nombreCurso)}
    </span>
    <span className="block text-sm text-saie-muted">
      <span className="saie-codigo">{s.codigoCurso}</span> · {grupoDe(s)}
    </span>
  </span>
);

/** Celda del aula: el aula con su ubicación o, si falta, la marca («Resolver» va al final). */
const CeldaAula: React.FC<{ seccion: ReporteSeccionDTO }> = ({ seccion: s }) => (
  <span className={CELDA_FILA}>
    {s.aula ? (
      <>
        <span className="block text-sm font-semibold text-saie-text">
          {formatearEspacio(s.aula)}
        </span>
        <span className="block text-sm text-saie-muted">
          {s.aula.pabellon} · piso {s.aula.piso}
        </span>
      </>
    ) : (
      <BadgeEstado tono="advertencia">Sin aula</BadgeEstado>
    )}
  </span>
);

/**
 * A-10: el software solo importa en laboratorios. En pantalla es un ícono con los programas en
 * el tooltip; al imprimir, la lista. Las aulas teóricas dejan la celda en blanco, sin «—».
 */
const CeldaSoftware: React.FC<{ seccion: ReporteSeccionDTO }> = ({ seccion: s }) => {
  if (s.tipoEspacioRequerido !== 'LABORATORIO' || s.softwareRequerido.length === 0) {
    return <span className={CELDA_FILA} />;
  }
  const lista = s.softwareRequerido.join(', ');
  return (
    <span className={CELDA_FILA}>
      <span className="inline-flex items-center gap-1 text-saie-muted print:hidden" title={lista}>
        <Icono trazo={ICONOS.monitor} className="h-4 w-4" />
        <span className="text-xs tabular-nums" aria-hidden="true">
          {s.softwareRequerido.length}
        </span>
        <span className="sr-only">Software: {lista}</span>
      </span>
      <span className="hidden text-xs print:inline">{lista}</span>
    </span>
  );
};

const FORMATOS: { valor: 'pdf' | 'xlsx'; titulo: string; descripcion: string }[] = [
  {
    valor: 'pdf',
    titulo: 'PDF',
    descripcion: 'El cuadro para presentar: una tabla por ciclo, con cabecera y páginas.',
  },
  {
    valor: 'xlsx',
    titulo: 'Excel',
    descripcion: 'Las mismas secciones en una hoja, para ordenarlas o seguir trabajándolas.',
  },
];

/** Para que los desplegables de filtros no midan 224 px cada uno. */
const ANCHO_FILTRO = '[&_button]:min-w-40!';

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
  const filtrado =
    Boolean(texto.trim()) ||
    tipo !== 'TODOS' ||
    dia !== 'TODOS' ||
    estado !== 'TODAS' ||
    ciclo !== 'TODOS';
  // Lo que se imprime bajo las cifras cuando el cuadro está filtrado.
  const resumenFiltros = [
    texto.trim() && `Búsqueda: ${texto.trim()}`,
    tipo !== 'TODOS' && ETIQUETA_TIPO[tipo],
    dia !== 'TODOS' && etiquetaDia(dia),
    estado !== 'TODAS' && ETIQUETA_ESTADO[estado],
    ciclo !== 'TODOS' && (ciclo === SIN_CICLO ? 'Sin ciclo registrado' : `Ciclo ${ciclo}`),
  ].filter(Boolean);

  function limpiarFiltros() {
    setTexto('');
    setTipo('TODOS');
    setDia('TODOS');
    setEstado('TODAS');
    setCiclo('TODOS');
  }

  const [ultimoFormato, setUltimoFormato] = useState<'pdf' | 'xlsx'>('pdf');
  /** P-01: el PDF institucional o el Excel, los dos generados en el servidor. */
  async function descargar(formato: 'pdf' | 'xlsx') {
    if (!datos) return;
    setUltimoFormato(formato);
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

  // La tabla del panel: curso y sección juntos, el aula, el horario, el docente y los alumnos.
  const columnas = conSoftware
    ? 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_4.5rem_4.5rem_6rem]'
    : 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_4.5rem_6rem]';
  const titulos = [
    'Curso',
    'Aula',
    'Horario',
    'Docente',
    'Alumnos',
    ...(conSoftware ? ['Software'] : []),
  ];

  return (
    <LayoutAdmin
      titulo="Reportes"
      actualizar={{ onActualizar: recargar, cargando }}
      subtitulo="El cuadro de aulas del periodo, el historial de asignaciones y la actividad"
      acciones={
        <div className="saie-no-imprimir">
          <MenuDescargar
            formatos={FORMATOS}
            onElegir={(f) => void descargar(f)}
            descargando={descargando}
            deshabilitado={!datos || sinSecciones || (cargando && deOtraConsulta)}
          />
        </div>
      }
    >
      <PestanasVista grupo="reportes" />
      <div className="flex flex-col gap-4">
        {errorPdf && (
          <div className="saie-no-imprimir">
            <AvisoError mensaje={errorPdf} onReintentar={() => void descargar(ultimoFormato)} />
          </div>
        )}
        <FilaFiltros etiqueta="Filtrar el informe" className="saie-no-imprimir items-center!">
          <CampoBusqueda
            etiqueta="Buscar"
            valor={texto}
            onCambiar={setTexto}
            placeholder="Curso, código, docente o aula"
            className="sm:min-w-56 sm:flex-1"
          />
          <Desplegable
            etiqueta="Periodo"
            etiquetaVisible={false}
            valorNeutro={filtroPeriodo.vigente ?? ''}
            valor={filtroPeriodo.valor}
            onCambiar={filtroPeriodo.elegir}
            deshabilitado={!filtroPeriodo.listo || filtroPeriodo.periodos.length === 0}
            className={ANCHO_FILTRO}
            opciones={filtroPeriodo.periodos.map((p) => ({
              valor: p,
              etiqueta: p === filtroPeriodo.vigente ? `${p} (vigente)` : p,
            }))}
          />
          <Desplegable
            etiqueta="Tipo"
            etiquetaVisible={false}
            valorNeutro="TODOS"
            valor={tipo}
            onCambiar={(v) => setTipo(v as FiltroTipo)}
            className={ANCHO_FILTRO}
            opciones={[
              { valor: 'TODOS', etiqueta: 'Todos los tipos' },
              { valor: 'AULA_TEORICA', etiqueta: ETIQUETA_TIPO.AULA_TEORICA },
              { valor: 'LABORATORIO', etiqueta: ETIQUETA_TIPO.LABORATORIO },
            ]}
          />
          <Desplegable
            etiqueta="Día"
            etiquetaVisible={false}
            valorNeutro="TODOS"
            valor={dia}
            onCambiar={(v) => setDia(v as DiaSemana | 'TODOS')}
            className={ANCHO_FILTRO}
            opciones={[
              { valor: 'TODOS', etiqueta: 'Todos los días' },
              ...DIAS.map((d) => ({ valor: d, etiqueta: etiquetaDia(d) })),
            ]}
          />
          <Desplegable
            etiqueta="Aula"
            etiquetaVisible={false}
            valorNeutro="TODAS"
            valor={estado}
            onCambiar={(v) => setEstado(v as FiltroEstado)}
            className={ANCHO_FILTRO}
            opciones={[
              { valor: 'TODAS', etiqueta: 'Con y sin aula' },
              { valor: 'CON_AULA', etiqueta: ETIQUETA_ESTADO.CON_AULA },
              { valor: 'SIN_AULA', etiqueta: ETIQUETA_ESTADO.SIN_AULA },
            ]}
          />
          {conCiclos && (
            <Desplegable
              etiqueta="Ciclo"
              etiquetaVisible={false}
              valorNeutro="TODOS"
              valor={ciclo}
              onCambiar={setCiclo}
              className={ANCHO_FILTRO}
              opciones={[
                { valor: 'TODOS', etiqueta: 'Todos los ciclos' },
                ...ciclos.numeros.map((n) => ({ valor: String(n), etiqueta: etiquetaCiclo(n) })),
                ...(ciclos.haySinCiclo
                  ? [{ valor: SIN_CICLO, etiqueta: 'Sin ciclo registrado' }]
                  : []),
              ]}
            />
          )}
          <BotonQuitarFiltros visible={filtrado} onQuitar={limpiarFiltros} />
        </FilaFiltros>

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
            <article className="flex flex-col gap-3">
              <h2 className="sr-only">Cuadro de asignación de aulas · Periodo {datos.periodo}</h2>
              {/* Las cifras en una línea, como en Datos académicos; «Agrupar» cambia la vista. */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0 text-sm text-saie-muted">
                  {[
                    { n: datos.totales.secciones, uno: 'sección', varios: 'secciones' },
                    { n: datos.totales.asignadas, uno: 'con aula', varios: 'con aula' },
                    { n: datos.totales.aulasDistintas, uno: 'aula usada', varios: 'aulas usadas' },
                    { n: datos.totales.alumnos, uno: 'alumno', varios: 'alumnos' },
                  ].map((c) => (
                    <li key={c.varios}>
                      <span className="font-semibold tabular-nums text-saie-text">
                        {c.n.toLocaleString('es-PE')}
                      </span>{' '}
                      {c.n === 1 ? c.uno : c.varios}
                    </li>
                  ))}
                  <li>Generado el {formatearFechaCorta(datos.generadoEn)}</li>
                </ul>
                <div className="saie-no-imprimir flex flex-wrap items-center gap-3">
                  {filtrado && (
                    <p className="m-0 text-sm text-saie-muted" aria-live="polite">
                      {filas.length} de {plural(datos.secciones.length, 'sección', 'secciones')}
                    </p>
                  )}
                  <Desplegable
                    etiqueta="Agrupar"
                    etiquetaVisible={false}
                    valorNeutro="NINGUNA"
                    valor={agrupacion}
                    onCambiar={(v) => setAgrupacion(v as Agrupacion)}
                    className={ANCHO_FILTRO}
                    opciones={[
                      { valor: 'NINGUNA', etiqueta: 'Sin agrupar' },
                      ...(conCiclos ? [{ valor: 'CICLO', etiqueta: 'Agrupar por ciclo' }] : []),
                      { valor: 'CURSO', etiqueta: 'Agrupar por curso' },
                      { valor: 'AULA', etiqueta: 'Agrupar por aula' },
                    ]}
                  />
                </div>
              </div>

              {datos.totales.sinAula > 0 && estado !== 'SIN_AULA' && (
                <p className="saie-no-imprimir m-0 flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold text-saie-danger-strong">
                    {datos.totales.sinAula === 1
                      ? '1 sección todavía no tiene aula: resuélvela antes de presentar el cuadro.'
                      : `${datos.totales.sinAula} secciones todavía no tienen aula: resuélvelas antes de presentar el cuadro.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEstado('SIN_AULA')}
                    className="cursor-pointer border-0 bg-transparent p-0 text-saie-primary underline underline-offset-2 hover:decoration-2"
                  >
                    {datos.totales.sinAula === 1 ? 'Ver la sección' : 'Ver solo esas'}
                  </button>
                </p>
              )}

              {filtrado && (
                <p className="m-0 hidden text-sm print:block">
                  {filas.length} de {datos.secciones.length} secciones ·{' '}
                  {resumenFiltros.join(' · ')}
                </p>
              )}

              <TablaDesplegable
                etiqueta="Cuadro de asignación de aulas"
                columnas={columnas}
                titulos={titulos}
                vacio={
                  filas.length === 0 ? (
                    <EstadoVacio
                      titulo="Ninguna sección coincide"
                      descripcion="Cambia la búsqueda o quita algún filtro."
                      accion={
                        <Boton variante="secundario" tamano="sm" onClick={limpiarFiltros}>
                          Quitar filtros
                        </Boton>
                      }
                    />
                  ) : undefined
                }
              >
                {grupos.map((g) => (
                  <React.Fragment key={g.clave}>
                    {g.titulo && (
                      <li className="border-b border-saie-divider bg-saie-canvas px-4 py-2 text-sm font-semibold text-saie-text">
                        {g.titulo}{' '}
                        <span className="font-normal text-saie-muted">({g.filas.length})</span>
                      </li>
                    )}
                    {g.filas.map((s) => (
                      <FilaTabla
                        key={claveFila(s)}
                        columnas={columnas}
                        celdas={
                          <>
                            <CeldaCurso seccion={s} />
                            <CeldaAula seccion={s} />
                            <span className={`${CELDA_FILA} text-sm text-saie-text`}>
                              {s.horarios.join(' · ') || '—'}
                            </span>
                            <span className={`${CELDA_FILA} text-sm text-saie-text`}>
                              {s.docente ? formatearNombre(s.docente) : '—'}
                            </span>
                            <span className={`${CELDA_FILA} text-sm tabular-nums text-saie-text`}>
                              <span className="lg:hidden">Alumnos: </span>
                              {s.alumnosMatriculados}
                            </span>
                            {conSoftware && <CeldaSoftware seccion={s} />}
                          </>
                        }
                        acciones={
                          s.sinAula ? (
                            <Link
                              to={enlaceResolver(s)}
                              className="saie-no-imprimir text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
                            >
                              Resolver
                              <span className="sr-only"> {`${s.codigoCurso} ${grupoDe(s)}`}</span>
                            </Link>
                          ) : null
                        }
                      />
                    ))}
                  </React.Fragment>
                ))}
              </TablaDesplegable>

              <CambiosDelInforme cambios={datos.cambiosPorFecha} />

              <p className="m-0 border-t border-saie-divider pt-3 text-sm text-saie-muted">
                Documento generado por el SAIE; los horarios están en hora de Lima.
              </p>
            </article>
          ) : null}
        </ZonaActualizable>
      </div>
    </LayoutAdmin>
  );
};

export default ReporteSalones;
