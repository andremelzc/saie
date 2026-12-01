import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CLAVE_RESUMEN_PENDIENTES } from '../../services/pendientes';
import { useSearchParams } from 'react-router-dom';
import { ContextoIncrustado } from '../../components/admin/contextoIncrustado';
import { CLASE_PIE_MODAL } from '../../components/ui/Modal';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { EsqueletoCarga } from '../../components/ui/EstadosCarga';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../../components/ui/campos';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { useAccion } from '../../hooks/useAccion';
import { useAdvertenciaSalida } from '../../hooks/useAdvertenciaSalida';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import {
  guardarCambioLaboratorio,
  obtenerCatalogoActivo,
  obtenerIncidencias,
  obtenerLaboratorios,
  simularCambioLaboratorio,
  type CambioLaboratorio as CambioPropuesto,
} from '../../services/admin';
import type {
  EspacioAdminDTO,
  ResultadoCambioLaboratorioDTO,
  SimulacionCambioLaboratorioDTO,
} from '../../types/admin';
import { formatearFechaCorta } from '../../utils/fechas';
import { etiquetaTipoIncidencia } from '../../utils/diccionarios';
import type { IncidenciaAdminDTO } from '../../types/docente';
import {
  compararEspacios,
  formatearEspacio,
  formatearNombre,
  nombrePabellon,
  plural,
} from '../../utils/etiquetas';
import { GrupoAcciones } from '../../components/ui/GrupoAcciones';
import { useAvisoSalidaInterna } from '../../hooks/useAvisoSalidaInterna';
import { type SoftwareDTO } from '../../types/admin';
import { CATEGORIAS_SOFTWARE, etiquetaCategoria } from '../../utils/solicitudes';
import { formatearSeccion } from '../../utils/etiquetas';
import { Desplegable } from '../../components/ui/Desplegable';

/**
 * Issue 4.19 — cambio de laboratorio (Jefatura). Software y PCs se editan en dos pestañas,
 * pero se guardan juntos: un solo botón, un solo estado de “guardado” y un solo error.
 */

type Pestana = 'software' | 'pcs';
type Mensaje = { tipo: 'exito' | 'error'; texto: string } | null;

function mismoConjunto(a: Set<string>, b: string[]): boolean {
  const conjuntoB = new Set(b);
  if (a.size !== conjuntoB.size) return false;
  return [...a].every((id) => conjuntoB.has(id));
}

/**
 * Motivo por el que el botón de guardar no está disponible. Se calcula fuera del JSX para que
 * cada estado tenga su propio texto y no haya que leer un ternario anidado.
 */
function motivoDeGuardado({
  lab,
  pcsValido,
  hayCambios,
}: {
  lab: EspacioAdminDTO | null;
  pcsValido: boolean;
  hayCambios: boolean;
}): string | undefined {
  if (!lab) return 'Elige un laboratorio primero.';
  if (!pcsValido) return 'Corrige el número de PCs.';
  if (!hayCambios) return 'No hay cambios para guardar.';
  return undefined;
}

/** Texto de la capacidad y las PCs del laboratorio elegido. */
function resumenLaboratorio(lab: EspacioAdminDTO): string {
  if (lab.pcsMalogradas == null) return 'PCs fuera de servicio sin registrar';
  return `${lab.pcsMalogradas} PCs fuera de servicio registradas`;
}

/** Pista del catálogo vacío: sin catálogo o sin coincidencias con la búsqueda. */
function mensajeCatalogoVacio(totalCatalogo: number, busqueda: string): string {
  if (totalCatalogo === 0) {
    return 'No hay software activo en el catálogo. Coordinación debe registrarlo primero.';
  }
  return `No hay software que coincida con “${busqueda.trim()}”.`;
}

/** Estado de la barra de guardado: cuántos cambios faltan guardar o si no hay ninguno. */
function insigniaCambios(lab: EspacioAdminDTO | null, cambios: number): React.ReactNode {
  if (!lab) return null;
  if (cambios === 0) return <BadgeEstado tono="neutro">Sin cambios</BadgeEstado>;
  return (
    <BadgeEstado tono="advertencia">{plural(cambios, 'cambio', 'cambios')} sin guardar</BadgeEstado>
  );
}

/** El catálogo por categorías, en el orden en que las lista el panel; sin categoría, al final. */
function agruparPorCategoria(software: SoftwareDTO[]) {
  const orden = [...CATEGORIAS_SOFTWARE.map((c) => c.valor), undefined];
  return orden
    .map((categoria) => ({
      etiqueta: etiquetaCategoria(categoria ?? null),
      programas: software.filter((s) => s.categoria === categoria),
    }))
    .filter((grupo) => grupo.programas.length > 0);
}

/** Cuántos programas se marcaron o desmarcaron respecto de lo instalado. */
function programasCambiados(seleccion: Set<string>, original: string[]): number {
  const antes = new Set(original);
  const agregados = [...seleccion].filter((id) => !antes.has(id)).length;
  const quitados = original.filter((id) => !seleccion.has(id)).length;
  return agregados + quitados;
}

type FiltroInstalados = 'todos' | 'instalados' | 'no-instalados';

/** “Lo piden 3 secciones” (J-16): cuántas asignadas aquí usan el programa. */
function textoDemanda(n: number | undefined): string | null {
  if (!n) return null;
  return n === 1 ? 'Lo pide 1 sección' : `Lo piden ${n} secciones`;
}

/** Pestaña de software: búsqueda, catálogo y selección. */
const PanelSoftware: React.FC<{
  /** J-02: programas que llegan marcados desde “Instalar aquí”; van primero y resaltados. */
  resaltados: Set<string>;
  /** J-16: por id de programa, cuántas secciones asignadas aquí lo usan. */
  demanda: Record<string, number>;
  filtro: FiltroInstalados;
  onFiltro: (f: FiltroInstalados) => void;
  instalados: Set<string>;
  hayLaboratorio: boolean;
  busqueda: string;
  onBusqueda: (valor: string) => void;
  totalCatalogo: number;
  softwareFiltrado: SoftwareDTO[];
  seleccionados: Set<string>;
  alternar: (id: string) => void;
  quitarTodos: () => void;
  errorCatalogo: string | null;
  onReintentarCatalogo: () => void;
  cargandoCatalogo: boolean;
}> = ({
  resaltados,
  demanda,
  filtro,
  onFiltro,
  instalados,
  hayLaboratorio,
  busqueda,
  onBusqueda,
  totalCatalogo,
  softwareFiltrado: softwareSinFiltro,
  seleccionados,
  alternar,
  quitarTodos,
  errorCatalogo,
  onReintentarCatalogo,
  cargandoCatalogo,
}) => {
  const softwareFiltrado = softwareSinFiltro.filter((s) =>
    filtro === 'todos'
      ? true
      : filtro === 'instalados'
        ? instalados.has(s.id)
        : !instalados.has(s.id),
  );
  const paraLaSeccion = softwareFiltrado.filter((s) => resaltados.has(s.id));
  const grupos = [
    ...(paraLaSeccion.length > 0
      ? [{ etiqueta: 'Para la sección en revisión', programas: paraLaSeccion, resaltar: true }]
      : []),
    ...agruparPorCategoria(softwareFiltrado.filter((s) => !resaltados.has(s.id))).map((g) => ({
      ...g,
      resaltar: false,
    })),
  ];
  const contenidoCatalogo = (() => {
    if (errorCatalogo) {
      return <AvisoError mensaje={errorCatalogo} onReintentar={onReintentarCatalogo} />;
    }
    if (cargandoCatalogo) {
      return <EsqueletoCarga texto="Cargando catálogo…" forma="filas" filas={4} sinBorde />;
    }
    if (softwareFiltrado.length === 0) {
      return (
        <p className="m-0 text-sm text-saie-muted">
          {mensajeCatalogoVacio(totalCatalogo, busqueda)}
        </p>
      );
    }
    // La lista crece con la página, sin desplazamiento propio, y va por categorías (J-34).
    return (
      <div className="flex flex-col gap-4">
        {grupos.map(({ etiqueta, programas, resaltar }) => (
          <fieldset
            key={etiqueta}
            className={`m-0 min-w-0 border-0 p-0 ${resaltar ? 'rounded-lg bg-saie-warning-soft p-2' : ''}`}
          >
            <legend className="mb-1 p-0 text-sm font-semibold text-saie-muted">{etiqueta}</legend>
            <ul className="m-0 grid list-none grid-cols-1 gap-x-4 gap-y-1 p-0 md:grid-cols-2">
              {programas.map((s) => (
                <li key={s.id}>
                  <label
                    className={`flex min-h-9 items-center gap-3 rounded-lg px-2 py-1 text-sm transition-colors pointer-coarse:min-h-11 ${
                      hayLaboratorio ? 'cursor-pointer hover:bg-saie-primary/10' : 'opacity-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-saie-primary"
                      disabled={!hayLaboratorio}
                      checked={seleccionados.has(s.id)}
                      onChange={() => alternar(s.id)}
                    />
                    <span>
                      {s.nombre}
                      {s.version && <span className="text-saie-muted"> {s.version}</span>}
                      {textoDemanda(demanda[s.id]) && (
                        <span className="block text-xs text-saie-muted">
                          {textoDemanda(demanda[s.id])}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>
    );
  })();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="buscar-software" className={CLASE_ETIQUETA}>
          Buscar software
        </label>
        <span className="text-sm text-saie-muted">
          <strong className="text-saie-text">{seleccionados.size}</strong> de {totalCatalogo}{' '}
          seleccionados
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          id="buscar-software"
          type="search"
          value={busqueda}
          disabled={!hayLaboratorio}
          onChange={(e) => onBusqueda(e.target.value)}
          placeholder="Nombre o versión…"
          className={`${CLASE_CAMPO_FILTRO} min-w-0 flex-1 sm:min-w-56`}
        />
        <Desplegable
          etiqueta="Mostrar programas"
          etiquetaVisible={false}
          valorNeutro="todos"
          valor={filtro}
          onCambiar={(v) => onFiltro(v as FiltroInstalados)}
          deshabilitado={!hayLaboratorio}
          className="w-full sm:w-56"
          opciones={[
            { valor: 'todos', etiqueta: 'Todos los programas' },
            { valor: 'instalados', etiqueta: 'Instalados' },
            { valor: 'no-instalados', etiqueta: 'No instalados' },
          ]}
        />
      </div>
      {contenidoCatalogo}
      {seleccionados.size > 0 && (
        <div>
          <Boton variante="fantasma" tamano="sm" disabled={!hayLaboratorio} onClick={quitarTodos}>
            Quitar todos
          </Boton>
        </div>
      )}
    </div>
  );
};

/** Pestaña de PCs: número de equipos fuera de servicio, con su efecto en el aforo (J-17). */
const PanelPcs: React.FC<{
  hayLaboratorio: boolean;
  valor: string;
  onValor: (valor: string) => void;
  valorOriginal: string;
  valido: boolean;
  maximo: number | null;
  efecto: { aforoActual: number; aforoNuevo: number; sinLugar: number } | null;
}> = ({ hayLaboratorio, valor, onValor, valorOriginal, valido, maximo, efecto }) => {
  const numero = valor === '' ? 0 : Number(valor);
  const ajustar = (delta: number) => {
    const siguiente = Math.max(0, (Number.isInteger(numero) ? numero : 0) + delta);
    onValor(String(maximo !== null ? Math.min(siguiente, maximo) : siguiente));
  };
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="pcs" className={CLASE_ETIQUETA}>
        Número total de PCs fuera de servicio
      </label>
      <div className="flex items-center gap-2">
        <Boton
          variante="secundario"
          tamano="sm"
          onClick={() => ajustar(-1)}
          disabled={!hayLaboratorio || numero <= 0}
          aria-label="Una PC fuera de servicio menos"
        >
          −
        </Boton>
        <input
          id="pcs"
          type="number"
          inputMode="numeric"
          min={0}
          max={maximo ?? undefined}
          step={1}
          value={valor}
          disabled={!hayLaboratorio}
          placeholder={valorOriginal === '' ? 'Sin registrar' : undefined}
          onChange={(e) => onValor(e.target.value)}
          aria-invalid={!valido}
          aria-describedby="pcs-ayuda pcs-efecto"
          className={`${CLASE_CAMPO_FILTRO} max-w-32 text-center`}
        />
        <Boton
          variante="secundario"
          tamano="sm"
          onClick={() => ajustar(1)}
          disabled={!hayLaboratorio || (maximo !== null && numero >= maximo)}
          aria-label="Una PC fuera de servicio más"
        >
          +
        </Boton>
      </div>
      <p id="pcs-ayuda" className={CLASE_AYUDA}>
        Baja el número si se repararon. Si no hay PCs fuera de servicio, escribe 0.
        {maximo !== null && ` Como máximo ${maximo}, el aforo del laboratorio.`}
      </p>
      <p id="pcs-efecto" aria-live="polite" className="m-0 text-sm">
        {efecto && valido && (
          <>
            Aforo real: {efecto.aforoActual} → <strong>{efecto.aforoNuevo}</strong>
            {efecto.sinLugar > 0 && (
              <span className="text-saie-danger-strong">
                {` · ${plural(efecto.sinLugar, 'sección asignada quedará', 'secciones asignadas quedarán')} sin lugar`}
              </span>
            )}
          </>
        )}
      </p>
      {!valido && (
        <p role="alert" className="m-0 text-sm font-medium text-saie-danger">
          {maximo !== null && Number(valor) > maximo
            ? `No puede haber más PCs fuera de servicio (${valor}) que puestos en el laboratorio (${maximo}).`
            : 'Ingresa un número entero mayor o igual a 0. No dejes el campo vacío si ya había un valor registrado.'}
        </p>
      )}
      {hayLaboratorio && valorOriginal === '' && (
        <p className={CLASE_AYUDA}>
          Este laboratorio aún no tiene un valor registrado. Guarda un número para registrarlo.
        </p>
      )}
    </div>
  );
};

const nombreSeccion = (s: { codigoCurso: string; codigoSeccion: string; nombreCurso: string }) =>
  `${formatearSeccion(s)} (${s.codigoCurso})`;

/**
 * J-16 / J-17: el detalle del motor es el mismo de las alertas (“Capacidad real del bloque 1 < 14
 * alumnos matriculados”); aquí se redacta para quien está por guardar.
 */
function fraseEfecto(detalle: string): string {
  const capacidad = /^Capacidad real del bloque (\d+) < (\d+) alumnos/.exec(detalle);
  if (capacidad) {
    const [, lugares, alumnos] = capacidad;
    return `tiene ${alumnos} alumnos y quedarían ${plural(Number(lugares), 'lugar', 'lugares')}`;
  }
  const software = /no tiene instalado: (.+)$/.exec(detalle);
  if (software) return `pide ${software[1]}`;
  return detalle;
}
/** J-16 / J-17: qué pasará al guardar, antes de guardar. */
const EfectoDelCambio: React.FC<{ simulacion: SimulacionCambioLaboratorioDTO }> = ({
  simulacion,
}) => {
  const { pierdenSoftware, sinLugar, podrianAsignarse } = simulacion;
  if (pierdenSoftware.length + sinLugar.length + podrianAsignarse.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      {pierdenSoftware.length > 0 && (
        <Aviso tono="advertencia">
          <p className="m-0 font-semibold">
            {plural(
              pierdenSoftware.length,
              'sección asignada aquí quedará',
              'secciones asignadas aquí quedarán',
            )}{' '}
            sin el software que pide:
          </p>
          <ul className="m-0 mt-1 pl-5">
            {pierdenSoftware.map((a) => (
              <li key={a.asignacionId}>
                {nombreSeccion(a)}: {fraseEfecto(a.detalle)}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
      {sinLugar.length > 0 && (
        <Aviso tono="advertencia">
          <p className="m-0 font-semibold">
            {plural(
              sinLugar.length,
              'sección asignada aquí quedará',
              'secciones asignadas aquí quedarán',
            )}{' '}
            sin lugar:
          </p>
          <ul className="m-0 mt-1 pl-5">
            {sinLugar.map((a) => (
              <li key={a.asignacionId}>
                {nombreSeccion(a)}: {fraseEfecto(a.detalle)}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
      {podrianAsignarse.length > 0 && (
        <Aviso tono="info">
          Con este cambio se intentará asignar aquí:{' '}
          {podrianAsignarse.map((s) => formatearSeccion(s)).join(', ')}.
        </Aviso>
      )}
    </div>
  );
};

/** AC-05 / J-03: qué se guardó, cuántas alertas generó y cómo quedaron las secciones reintentadas. */
function mensajeGuardado(partes: string[], r: ResultadoCambioLaboratorioDTO | undefined): string {
  const frases = [`Cambios guardados: ${partes.join(' y ')}.`];
  const alertas = r?.alertas?.length ?? 0;
  if (alertas > 0)
    frases.push(`Se ${alertas === 1 ? 'generó 1 alerta' : `generaron ${alertas} alertas`}.`);
  for (const s of r?.reasignadas ?? []) {
    const nombre = formatearSeccion(s);
    if (s.estado === 'VIGENTE') {
      frases.push(`${nombre} quedó asignada a ${s.espacios.join(', ')}.`);
    } else {
      frases.push(`${nombre} sigue en revisión${s.motivo ? `: ${s.motivo}` : '.'}`);
    }
  }
  return frases.join(' ');
}

const COMENTARIO_CIERRE = 'Resuelta con el cambio del laboratorio.';

/**
 * J-08: al guardar un cambio en un laboratorio con incidencias abiertas, se ofrece cerrarlas en el
 * mismo paso (y en la misma transacción): si no, el laboratorio queda al día y la incidencia abierta.
 */
const IncidenciasACerrar: React.FC<{
  incidencias: IncidenciaAdminDTO[];
  marcadas: Set<string>;
  onCambiar: (ids: Set<string>) => void;
  comentario: string;
  onComentario: (texto: string) => void;
}> = ({ incidencias, marcadas, onCambiar, comentario, onComentario }) => {
  const alternar = (id: string) => {
    const siguiente = new Set(marcadas);
    if (siguiente.has(id)) siguiente.delete(id);
    else siguiente.add(id);
    onCambiar(siguiente);
  };
  return (
    <section
      aria-labelledby="titulo-incidencias-lab"
      className="flex flex-col gap-3 border-t border-saie-divider bg-white p-5"
    >
      <h2 id="titulo-incidencias-lab" className="m-0 text-base font-bold text-saie-text">
        Incidencias abiertas de este laboratorio
      </h2>
      <p className={`m-0 ${CLASE_AYUDA}`}>
        Marca las que este cambio resuelve: se cierran al guardar.
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {incidencias.map((i) => (
          <li key={i.id}>
            <label className="flex cursor-pointer items-start gap-3 py-1.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-saie-primary"
                checked={marcadas.has(i.id)}
                onChange={() => alternar(i.id)}
              />
              <span>
                <strong>{etiquetaTipoIncidencia(i.tipo)}</strong> · {i.descripcion}{' '}
                <span className="text-saie-muted">
                  ({formatearNombre(i.docente.nombre)}, {i.identificadorSeguimiento})
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {marcadas.size > 0 && (
        <label className="flex flex-col gap-1 text-sm">
          <span className={CLASE_ETIQUETA}>Comentario de cierre</span>
          <input
            value={comentario}
            maxLength={1000}
            onChange={(e) => onComentario(e.target.value)}
            className={CLASE_CAMPO_FILTRO}
          />
        </label>
      )}
    </section>
  );
};

interface CambioLaboratorioProps {
  /** Dentro de un modal: el laboratorio ya está elegido y no se muestra el selector. */
  labFijo?: string;
  /** Programas que llegan marcados desde “Instalar aquí”. */
  marcarFijo?: string[];
  onCancelar?: () => void;
  onGuardado?: (mensaje: string) => void;
  onCambiosPendientes?: (hay: boolean) => void;
}

export const CambioLaboratorio: React.FC<CambioLaboratorioProps> = ({
  labFijo,
  marcarFijo,
  onCancelar,
  onGuardado,
  onCambiosPendientes,
}) => {
  const enModal = labFijo !== undefined;
  const labs = useCarga(obtenerLaboratorios);
  const [params] = useSearchParams();
  const [urlAplicada, setUrlAplicada] = useState(false);
  const catalogo = useCarga(obtenerCatalogoActivo);
  const [labId, setLabId] = useState('');
  // J-08: las incidencias pendientes del laboratorio que este cambio resuelve.
  const [cerrarIds, setCerrarIds] = useState<Set<string>>(
    () => new Set(params.get('incidencia') ? [params.get('incidencia')!] : []),
  );
  const [comentarioCierre, setComentarioCierre] = useState(COMENTARIO_CIERRE);
  // C-07: un espacio de aforo 0 (el Data center) no recibe clases; sigue disponible por enlace.
  const labsOrdenados = (labs.datos ?? [])
    .filter((l) => l.aforoNominal > 0 || l.id === labId)
    .sort(compararEspacios);
  const pabellones = [...new Set(labsOrdenados.map((l) => l.pabellon))];
  const [pestana, setPestana] = useState<Pestana>('software');
  const [seleccion, setSeleccion] = useState<Set<string> | null>(null);
  const [pcs, setPcs] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const { ejecutar } = useAccion();
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje>(null);
  const [ultimaGuardado, setUltimaGuardado] = useState<string | null>(null);
  /** J-02: programas que llegaron marcados desde “Instalar aquí”. */
  const [resaltados, setResaltados] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState<FiltroInstalados>('todos');
  const [simulacion, setSimulacion] = useState<{
    clave: string;
    datos: SimulacionCambioLaboratorioDTO;
  } | null>(null);
  const [confirmandoGuardar, setConfirmandoGuardar] = useState(false);

  const lab = useMemo(() => labs.datos?.find((l) => l.id === labId) ?? null, [labs.datos, labId]);
  const cargarIncidencias = useCallback(
    async () => (labId ? obtenerIncidencias({ estado: 'PENDIENTE', espacioId: labId }) : []),
    [labId],
  );
  const incidencias = useCarga(cargarIncidencias, { clave: `incidencias:laboratorio:${labId}` });
  const idsACerrar = (incidencias.datos ?? []).filter((i) => cerrarIds.has(i.id)).map((i) => i.id);
  const softwareOriginal = useMemo(() => lab?.softwareInstalado?.map((s) => s.id) ?? [], [lab]);
  const seleccionActual = seleccion ?? new Set(softwareOriginal);
  const pcsOriginal = lab?.pcsMalogradas != null ? String(lab.pcsMalogradas) : '';
  const pcsNumero = Number(pcs);
  const pcsIngresado = pcs !== '';
  // AC-05: el máximo se valida al escribir, no al guardar.
  const pcsValido = pcsIngresado
    ? Number.isInteger(pcsNumero) && pcsNumero >= 0 && (!lab || pcsNumero <= lab.aforoNominal)
    : pcsOriginal === '';
  const softwareCambiado = Boolean(lab) && !mismoConjunto(seleccionActual, softwareOriginal);
  const pcsCambiado =
    lab !== null &&
    pcsValido &&
    (lab.pcsMalogradas == null ? pcsIngresado : pcsNumero !== lab.pcsMalogradas);
  const hayCambios = softwareCambiado || pcsCambiado;
  // Cerrar la pestaña o cambiar de laboratorio con cambios sin guardar pide confirmación.
  useAdvertenciaSalida(hayCambios);
  useEffect(() => {
    onCambiosPendientes?.(hayCambios);
    return () => onCambiosPendientes?.(false);
  }, [hayCambios, onCambiosPendientes]);
  const salida = useAvisoSalidaInterna(hayCambios);
  const totalCambios =
    (softwareCambiado ? programasCambiados(seleccionActual, softwareOriginal) : 0) +
    (pcsCambiado ? 1 : 0);
  const [labPendiente, setLabPendiente] = useState<string | null>(null);
  const puedeGuardar = Boolean(lab) && hayCambios && pcsValido && !guardando;

  // J-16 / J-17: el efecto del cambio propuesto, pedido al servidor mientras se edita. Sin cambios,
  // trae igual cuántas secciones usan cada programa instalado.
  const propuesta: CambioPropuesto = {
    ...(softwareCambiado && {
      softwareIds: [...seleccionActual].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    }),
    ...(pcsCambiado && { pcsMalogradas: pcsNumero }),
  };
  const claveSimulacion = lab && pcsValido ? JSON.stringify([lab.id, propuesta]) : '';
  useEffect(() => {
    if (!claveSimulacion) return;
    const [id, cambio] = JSON.parse(claveSimulacion) as [string, CambioPropuesto];
    let vigente = true;
    const espera = setTimeout(() => {
      // Sin la simulación se puede guardar igual: el servidor valida al guardar.
      Promise.resolve()
        .then(() => simularCambioLaboratorio(id, cambio))
        .then((datos) => {
          if (vigente) setSimulacion({ clave: claveSimulacion, datos });
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [claveSimulacion]);
  const efecto = simulacion?.clave === claveSimulacion ? simulacion.datos : null;
  const demanda =
    simulacion && lab && simulacion.clave.startsWith(`["${lab.id}"`)
      ? simulacion.datos.demandaPorSoftware
      : {};
  const hayRiesgo = Boolean(
    efecto && (efecto.pierdenSoftware.length > 0 || efecto.sinLugar.length > 0),
  );

  const itemsCatalogo = catalogo.datos?.items ?? [];
  const termino = busqueda.trim().toLowerCase();
  const catalogoFiltrado = termino
    ? itemsCatalogo.filter((s) => `${s.nombre} ${s.version}`.toLowerCase().includes(termino))
    : itemsCatalogo;
  const opcionesPestana = [
    { valor: 'software' as const, etiqueta: `Software (${seleccionActual.size})` },
    {
      valor: 'pcs' as const,
      etiqueta: `PCs (${pcsOriginal === '' ? 'sin registrar' : pcsOriginal})`,
    },
  ];

  function elegirLab(id: string) {
    setLabId(id);
    if (id !== labId) setCerrarIds(new Set());
    setSeleccion(null);
    setBusqueda('');
    const elegido = labs.datos?.find((x) => x.id === id);
    setPcs(elegido?.pcsMalogradas != null ? String(elegido.pcsMalogradas) : '');
    setMensaje(null);
    setUltimaGuardado(null);
    setPestana('software');
    setResaltados(new Set());
    setFiltro('todos');
  }

  // “Reportar cambio” desde la lista de laboratorios llega con `?lab=<id>`: se elige ese laboratorio
  // una sola vez, en cuanto llega el listado.
  if (!urlAplicada && labs.datos) {
    setUrlAplicada(true);
    const deUrl = labFijo ?? params.get('lab');
    const elegido = labs.datos.find((l) => l.id === deUrl);
    if (deUrl && elegido) {
      elegirLab(deUrl);
      // J-02: “Instalar aquí” llega con `&marcar=<ids>`: esos programas quedan marcados y primero.
      const marcar = marcarFijo ?? (params.get('marcar') ?? '').split(',').filter(Boolean);
      if (marcar.length > 0) {
        const instalados = elegido.softwareInstalado?.map((x) => x.id) ?? [];
        setSeleccion(new Set([...instalados, ...marcar]));
        setResaltados(new Set(marcar));
      }
    }
  }
  // J-35: un enlace roto o viejo abre el formulario vacío; hay que decir por qué.
  const labDeUrl = params.get('lab');
  const enlaceInvalido = Boolean(
    !labId && labDeUrl && labs.datos && !labs.datos.some((l) => l.id === labDeUrl),
  );

  function alternar(id: string) {
    if (!lab) return;
    const nueva = new Set(seleccionActual);
    if (nueva.has(id)) nueva.delete(id);
    else nueva.add(id);
    setSeleccion(nueva);
    setMensaje(null);
  }

  function descartar() {
    if (lab) elegirLab(lab.id);
  }

  function cambiarPcs(valor: string) {
    setPcs(valor);
    setMensaje(null);
  }

  /** J-16 / J-17: si el cambio deja secciones sin software o sin lugar, se confirma antes. */
  function pedirGuardar() {
    if (hayRiesgo) setConfirmandoGuardar(true);
    else void guardar();
  }

  async function guardar() {
    setConfirmandoGuardar(false);
    if (!lab || !puedeGuardar || !pcsValido) return;
    setGuardando(true);
    setMensaje(null);
    const partes = [softwareCambiado && 'software', pcsCambiado && 'PCs'].filter((x): x is string =>
      Boolean(x),
    );

    // AC-05: software y PCs van juntos; si algo es inválido, no se guarda nada.
    let respuesta: ResultadoCambioLaboratorioDTO | undefined;
    const resultado = await ejecutar(
      async () => {
        respuesta = await guardarCambioLaboratorio(labId, {
          ...propuesta,
          ...(idsACerrar.length > 0 && {
            cerrarIncidencias: {
              ids: idsACerrar,
              comentario:
                comentarioCierre.trim().length >= 3 ? comentarioCierre.trim() : COMENTARIO_CIERRE,
            },
          }),
        });
      },
      { avisarError: false },
    );
    if (resultado?.ok) {
      const cerradas =
        idsACerrar.length > 0
          ? ` ${idsACerrar.length === 1 ? 'Se cerró 1 incidencia' : `Se cerraron ${idsACerrar.length} incidencias`}.`
          : '';
      setMensaje({ tipo: 'exito', texto: mensajeGuardado(partes, respuesta) + cerradas });
      setCerrarIds(new Set());
      invalidarCacheCarga('incidencias');
      // B-01 / J-06: un pedido de instalación pudo quedar atendido y las cifras de Pendientes cambian.
      invalidarCacheCarga('pedidos-instalacion');
      invalidarCacheCarga('escaladas');
      invalidarCacheCarga('software-por-instalar');
      invalidarCacheCarga('pendientes:secciones');
      invalidarCacheCarga('candidatos:');
      invalidarCacheCarga(CLAVE_RESUMEN_PENDIENTES);
      incidencias.recargar();
      setUltimaGuardado(new Date().toISOString());
      setSeleccion(null);
      setResaltados(new Set());
      labs.recargar();
      onGuardado?.(mensajeGuardado(partes, respuesta) + cerradas);
    } else if (resultado) {
      setMensaje({ tipo: 'error', texto: `${resultado.error} No se guardó ningún cambio.` });
    }
    setGuardando(false);
  }

  const motivoDeshabilitado = motivoDeGuardado({ lab, pcsValido, hayCambios });

  return (
    <LayoutAdmin
      titulo="Cambio de laboratorio"
      subtitulo="Reporta el software instalado y las PCs fuera de servicio o reparadas."
    >
      {labs.error && <AvisoError mensaje={labs.error} onReintentar={labs.recargar} />}

      {!enModal && (
        <section aria-label="Laboratorio a actualizar" className="flex flex-col gap-2">
          {/* J-18 / C-11: agrupados por pabellón, en el orden de todo el panel; sin el Data center. */}
          <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <Desplegable
              etiqueta="Laboratorio"
              className="w-full sm:w-96"
              deshabilitado={!labs.datos}
              valor={labId}
              onCambiar={(id) => (hayCambios ? setLabPendiente(id) : elegirLab(id))}
              opciones={[
                { valor: '', etiqueta: labs.cargando ? 'Cargando…' : 'Selecciona un laboratorio' },
                ...pabellones.map((pabellon) => ({
                  grupo: nombrePabellon(pabellon),
                  opciones: labsOrdenados
                    .filter((l) => l.pabellon === pabellon)
                    .map((l) => ({
                      valor: l.id,
                      etiqueta: `${formatearEspacio(l)} · piso ${l.piso}`,
                    })),
                })),
              ]}
            />
            <p className={`${CLASE_AYUDA} sm:pb-2.5`}>
              {lab
                ? `Capacidad ${lab.aforoNominal} · ${resumenLaboratorio(lab)}`
                : 'El software y las PCs se guardan juntos.'}
            </p>
          </div>
          {enlaceInvalido && (
            <Aviso tono="error">No encontramos ese laboratorio; elige uno de la lista.</Aviso>
          )}
          {labs.datos && labs.datos.length === 0 && (
            <p className="m-0 text-sm font-medium text-saie-danger">
              No hay laboratorios registrados todavía.
            </p>
          )}
        </section>
      )}

      <div
        className={
          enModal ? 'flex grow flex-col' : 'rounded-xl border border-saie-divider bg-white'
        }
      >
        <div className={enModal ? '' : 'px-5 pt-1'}>
          <SelectorSegmentado<Pestana>
            opciones={opcionesPestana}
            valor={pestana}
            onCambiar={setPestana}
            etiquetaGrupo="Qué quieres editar"
            deshabilitado={!lab}
            idBase="laboratorio"
            subrayado
            className="w-full"
          />
        </div>

        <section
          role="tabpanel"
          id={idPanelPestana('laboratorio', pestana)}
          aria-labelledby={idPestana('laboratorio', pestana)}
          className={enModal ? 'py-4' : 'p-5'}
        >
          {pestana === 'software' ? (
            <PanelSoftware
              resaltados={resaltados}
              demanda={demanda}
              filtro={filtro}
              onFiltro={setFiltro}
              instalados={new Set(softwareOriginal)}
              hayLaboratorio={Boolean(lab)}
              busqueda={busqueda}
              onBusqueda={setBusqueda}
              totalCatalogo={itemsCatalogo.length}
              softwareFiltrado={catalogoFiltrado}
              seleccionados={seleccionActual}
              alternar={alternar}
              quitarTodos={() => {
                setSeleccion(new Set());
                setMensaje(null);
              }}
              errorCatalogo={catalogo.error}
              onReintentarCatalogo={catalogo.recargar}
              cargandoCatalogo={catalogo.cargando && !catalogo.datos}
            />
          ) : (
            <PanelPcs
              hayLaboratorio={Boolean(lab)}
              valor={pcs}
              onValor={cambiarPcs}
              valorOriginal={pcsOriginal}
              valido={pcsValido}
              maximo={lab?.aforoNominal ?? null}
              efecto={
                efecto && pcsCambiado
                  ? {
                      aforoActual: efecto.aforoActual,
                      aforoNuevo: efecto.aforoNuevo,
                      sinLugar: efecto.sinLugar.length,
                    }
                  : null
              }
            />
          )}
          {efecto && hayCambios && (
            <div className="mt-4">
              <EfectoDelCambio simulacion={efecto} />
            </div>
          )}
        </section>

        {incidencias.datos && incidencias.datos.length > 0 && (
          <IncidenciasACerrar
            incidencias={incidencias.datos}
            marcadas={cerrarIds}
            onCambiar={setCerrarIds}
            comentario={comentarioCierre}
            onComentario={setComentarioCierre}
          />
        )}

        {/* Siempre a la vista mientras se recorre la lista, sobre la barra inferior (J-34). */}
        <footer
          className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
            enModal
              ? `${CLASE_PIE_MODAL} mt-auto!`
              : 'sticky bottom-[var(--saie-barra-inferior)] z-20 rounded-b-xl border-t border-saie-divider bg-white p-4'
          }`}
        >
          <div className="flex min-w-0 flex-col gap-2">
            {mensaje ? (
              <Aviso tono={mensaje.tipo}>{mensaje.texto}</Aviso>
            ) : (
              insigniaCambios(lab, totalCambios)
            )}
            {ultimaGuardado && !hayCambios && (
              <p className={CLASE_AYUDA}>
                Última actualización: {formatearFechaCorta(ultimaGuardado)}
              </p>
            )}
          </div>
          <GrupoAcciones>
            <Boton
              variante="cancelar"
              onClick={enModal ? onCancelar : descartar}
              disabled={(!enModal && !hayCambios) || guardando}
            >
              Cancelar
            </Boton>
            <Boton
              onClick={pedirGuardar}
              disabled={!puedeGuardar}
              cargando={guardando}
              textoCargando="Guardando…"
              // En el modal, “Sin cambios” ya lo dice la insignia de la izquierda.
              motivoDeshabilitado={enModal && !hayCambios ? undefined : motivoDeshabilitado}
            >
              Guardar cambios
            </Boton>
          </GrupoAcciones>
        </footer>
      </div>
      <DialogoConfirmacion
        abierto={confirmandoGuardar}
        titulo="¿Guardar de todos modos?"
        descripcion={efecto ? <EfectoDelCambio simulacion={efecto} /> : ''}
        textoConfirmar="Sí, guardar"
        textoCancelar="Revisar el cambio"
        variante="peligro"
        onConfirmar={() => void guardar()}
        onCancelar={() => setConfirmandoGuardar(false)}
      />
      <DialogoConfirmacion
        abierto={salida.destino !== null}
        titulo="¿Salir sin guardar?"
        descripcion="Tienes cambios sin guardar en este laboratorio. Si sales ahora, se perderán."
        textoConfirmar="Salir y descartar"
        textoCancelar="Seguir editando"
        variante="peligro"
        onConfirmar={salida.salir}
        onCancelar={salida.quedarse}
      />
      <DialogoConfirmacion
        abierto={labPendiente !== null}

        titulo="¿Cambiar de laboratorio?"

        descripcion="Tienes cambios sin guardar en este laboratorio. Si cambias ahora, se perderán."

        textoConfirmar="Cambiar y descartar"

        textoCancelar="Seguir editando"

        variante="peligro"

        onConfirmar={() => {
          if (labPendiente !== null) elegirLab(labPendiente);

          setLabPendiente(null);
        }}

        onCancelar={() => setLabPendiente(null)}
      />
    </LayoutAdmin>
  );
};

/** El editor de un laboratorio concreto, para abrirlo en un modal sin cambiar de pantalla. */
export const EditorLaboratorio: React.FC<{
  laboratorioId: string;
  marcar?: string[];
  onCancelar: () => void;
  onGuardado: (mensaje: string) => void;
  onCambiosPendientes?: (hay: boolean) => void;
}> = ({ laboratorioId, marcar, ...props }) => (
  <ContextoIncrustado.Provider value>
    <CambioLaboratorio labFijo={laboratorioId} marcarFijo={marcar} {...props} />
  </ContextoIncrustado.Provider>
);

export default CambioLaboratorio;
