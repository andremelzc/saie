import React, { useState } from 'react';
import { ICONOS } from '../../components/ui/iconos';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { Link } from 'react-router-dom';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import FormularioEspacio from '../../components/admin/FormularioEspacio';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { FiltrosActivos } from '../../components/ui/FiltrosActivos';
import type { FiltroActivo } from '../../components/ui/FiltrosActivos';
import { CabeceraTabla, TablaDatos } from '../../components/ui/TablaDatos';
import { Drawer } from '../../components/ui/Drawer';
import { BotonFila, FilaClicable } from '../../components/ui/FilaClicable';
import { navegacionDeLista } from '../../utils/navegacionDetalle';
import { useAvisos } from '../../components/ui/useAvisos';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO_FILTRO } from '../../components/ui/campos';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useCarga } from '../../hooks/useCarga';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { obtenerEspacios } from '../../services/admin';
import type { EspacioAdminDTO, ResultadoEdicionEspacioDTO, TipoEspacio } from '../../types/admin';
import {
  estadoOperativoEspacio,
  etiquetaCampoEspacio,
  etiquetaTipoEspacio,
} from '../../utils/diccionarios';
import { compararEspacios, formatearEspacio } from '../../utils/etiquetas';

type Filtro = 'TODOS' | TipoEspacio;

const Dato: React.FC<{ etiqueta: string; children: React.ReactNode }> = ({
  etiqueta,
  children,
}) => (
  <div className="flex flex-col gap-0.5 border-b border-saie-divider py-2 last:border-b-0">
    <dt className="text-sm font-semibold text-saie-muted">{etiqueta}</dt>
    <dd className="m-0 text-sm text-saie-text">{children}</dd>
  </div>
);

/** Capacidad del espacio: el número, o un guion si no está definida. */
function celdaCapacidad(espacio: EspacioAdminDTO): React.ReactNode {
  if (espacio.aforoNominal > 0) return espacio.aforoNominal;
  return <span className="text-saie-muted">—</span>;
}

/** PCs malogradas: un guion en un aula teórica (C-09), sin registrar o el número. */
function celdaPcs(espacio: EspacioAdminDTO): React.ReactNode {
  if (espacio.tipo === 'AULA_TEORICA') {
    return (
      <span className="text-saie-muted">
        <span aria-hidden="true">—</span>
        <span className="sr-only">No aplica</span>
      </span>
    );
  }
  if (espacio.pcsMalogradas == null) {
    return <BadgeEstado tono="neutro">Sin registrar</BadgeEstado>;
  }
  return espacio.pcsMalogradas;
}

/** Estado del espacio: en servicio o fuera de ella. */
function celdaEstado(espacio: EspacioAdminDTO): React.ReactNode {
  const estado = estadoOperativoEspacio(espacio.habilitado);
  return <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>;
}

const TRAZO_CHEVRON = 'M9 5l7 7-7 7';

/** PCs del laboratorio en el detalle: no aplica, sin registrar o el número. */
function detallePcs(espacio: EspacioAdminDTO): React.ReactNode {
  if (espacio.tipo === 'AULA_TEORICA') {
    return <span className="text-saie-muted">No aplica: es un aula teórica.</span>;
  }
  if (espacio.pcsMalogradas == null) {
    return <BadgeEstado tono="neutro">Sin registrar</BadgeEstado>;
  }
  return `${espacio.pcsMalogradas} PCs`;
}

/** Software del laboratorio en el detalle: no aplica o la lista instalada. */
function detalleSoftware(espacio: EspacioAdminDTO): React.ReactNode {
  if (espacio.tipo === 'AULA_TEORICA') {
    return <p className="m-0 text-sm text-saie-muted">No aplica: es un aula teórica.</p>;
  }
  if (!espacio.softwareInstalado || espacio.softwareInstalado.length === 0) {
    return <p className="m-0 text-sm text-saie-muted">Sin software registrado.</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
      {espacio.softwareInstalado.map((s) => (
        <li key={s.id} className="rounded-full bg-saie-canvas px-3 py-1 text-sm text-saie-text">
          {s.nombre}
          {s.version ? ` ${s.version}` : ''}
        </li>
      ))}
    </ul>
  );
}

/** Título del drawer: el alta, la edición («Editar AULA-101») o el espacio que se consulta. */
function tituloDrawer(
  creando: boolean,
  editando: boolean,
  seleccionado: EspacioAdminDTO | null,
): string {
  if (creando) return 'Nuevo espacio';
  if (!seleccionado) return 'Espacio';
  // AC-02: el pabellón va en el título; hay aulas con el mismo nombre en los dos.
  const nombre = formatearEspacio(seleccionado);
  return editando ? `Editar ${nombre}` : nombre;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * AC-02: los enlaces viejos guardaban el nombre (`?espacio=Aula 105`). Solo se respetan si el
 * nombre es único; si se repite entre pabellones, no se adivina cuál es.
 */
function espacioPorNombreUnico(
  espacios: EspacioAdminDTO[],
  nombre: string,
): EspacioAdminDTO | null {
  const coincidencias = espacios.filter((e) => e.identificador === nombre);
  return coincidencias.length === 1 ? coincidencias[0] : null;
}

/** Segunda línea del drawer: tipo y ubicación del espacio. */
function subtituloDrawer(
  creando: boolean,
  seleccionado: EspacioAdminDTO | null,
): string | undefined {
  if (creando || !seleccionado) return undefined;
  return `${etiquetaTipoEspacio(seleccionado.tipo)} · piso ${seleccionado.piso}`;
}

/**
 * Listado de espacios. Desde `lg` es una tabla (compara filas de un vistazo) y por debajo son
 * tarjetas: una tabla de siete columnas no cabe a 320 px y obligaría a un scroll horizontal. El
 * cambio lo hace el CSS (`hidden lg:block` / `lg:hidden`), no JavaScript, así que no hay parpadeo
 * de maquetación al cargar (Issue 3.54).
 */
const ListadoEspacios: React.FC<{
  espacios: EspacioAdminDTO[];
  onVer: (espacio: EspacioAdminDTO) => void;
  /** L-04: el espacio cuyo detalle está abierto. */
  seleccionadoId?: string | null;
}> = ({ espacios, onVer, seleccionadoId = null }) => {
  const tarjetas = (
    <ul
      className="m-0 flex list-none flex-col gap-3 p-0 lg:hidden"
      aria-label="Listado de espacios"
    >
      {espacios.map((e) => (
        <li key={e.id}>
          <article className="relative flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4 hover:border-saie-primary">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="m-0 text-base font-bold text-saie-text">
                  {/* C-09: toda la tarjeta abre el detalle (el botón la cubre). */}
                  <button
                    type="button"
                    onClick={() => onVer(e)}
                    className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-saie-primary"
                  >
                    {e.identificador}
                    <span className="sr-only">, ver detalle</span>
                  </button>
                </h3>
                <p className="m-0 text-sm text-saie-muted">
                  {etiquetaTipoEspacio(e.tipo)} · {e.pabellon} · Piso {e.piso}
                </p>
              </div>
              {celdaEstado(e)}
            </header>
            <dl className="m-0 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="text-sm text-saie-muted">Capacidad</dt>
                <dd className="m-0 font-medium text-saie-text">{celdaCapacidad(e)}</dd>
              </div>
              <div>
                <dt className="text-sm text-saie-muted">PCs malogradas</dt>
                <dd className="m-0 font-medium text-saie-text">{celdaPcs(e)}</dd>
              </div>
            </dl>
          </article>
        </li>
      ))}
    </ul>
  );

  const tabla = (
    <div className="hidden lg:block">
      <TablaDatos etiqueta="Listado de espacios">
        <CabeceraTabla
          columnas={['Espacio', 'Tipo', 'Ubicación', 'Capacidad', 'PCs malogradas', 'Estado', '']}
        />
        <tbody>
          {espacios.map((e) => (
            // T-08 / C-09: la fila entera abre el detalle; el botón del nombre la hace accesible.
            <FilaClicable
              key={e.id}
              onAbrir={() => onVer(e)}
              seleccionada={e.id === seleccionadoId}
            >
              <td className="px-4 py-3">
                <BotonFila onAbrir={() => onVer(e)}>{e.identificador}</BotonFila>
              </td>
              <td className="px-4 py-3">{etiquetaTipoEspacio(e.tipo)}</td>
              <td className="px-4 py-3">
                {e.pabellon} · Piso {e.piso}
              </td>
              <td className="px-4 py-3 tabular-nums">{celdaCapacidad(e)}</td>
              <td className="px-4 py-3">{celdaPcs(e)}</td>
              <td className="px-4 py-3">{celdaEstado(e)}</td>
              <td className="px-4 py-3 text-saie-muted">
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d={TRAZO_CHEVRON} />
                </svg>
              </td>
            </FilaClicable>
          ))}
        </tbody>
      </TablaDatos>
    </div>
  );

  return (
    <>
      {tarjetas}
      {tabla}
    </>
  );
};

const DetalleEspacio: React.FC<{
  espacio: EspacioAdminDTO;
  /** Espacios del panel: los contiguos llegan como ids y se muestran por su código. */
  espacios: EspacioAdminDTO[];
  onEditar: () => void;
}> = ({ espacio, espacios, onEditar }) => {
  const codigoDe = (id: string) => {
    const espacio = espacios.find((e) => e.id === id);
    return espacio ? formatearEspacio(espacio) : id;
  };
  const campos = espacio.camposEditables;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="detalle-datos">
        <h3 id="detalle-datos" className="m-0 mb-2 text-base font-bold text-saie-text">
          Datos del espacio
        </h3>
        <dl className="m-0 rounded-xl border border-saie-divider bg-white px-4">
          <Dato etiqueta="Tipo">{etiquetaTipoEspacio(espacio.tipo)}</Dato>
          <Dato etiqueta="Ubicación">
            {espacio.pabellon} · Piso {espacio.piso}
          </Dato>
          <Dato etiqueta="Capacidad">
            {espacio.aforoNominal > 0 ? (
              `${espacio.aforoNominal} estudiantes`
            ) : (
              <span className="text-saie-muted">Sin definir</span>
            )}
          </Dato>
          <Dato etiqueta="PCs malogradas">{detallePcs(espacio)}</Dato>
          <Dato etiqueta="Estado">{celdaEstado(espacio)}</Dato>
          <Dato etiqueta="Uso previsto">
            {espacio.descripcionUso ?? 'Sin descripción registrada.'}
          </Dato>
        </dl>
      </section>

      <section aria-labelledby="detalle-software">
        <h3 id="detalle-software" className="m-0 mb-2 text-base font-bold text-saie-text">
          Software instalado
        </h3>
        {detalleSoftware(espacio)}
      </section>

      <section aria-labelledby="detalle-contiguos">
        <h3 id="detalle-contiguos" className="m-0 mb-2 text-base font-bold text-saie-text">
          Espacios contiguos
        </h3>
        {espacio.contiguos.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {espacio.contiguos.map((c) => (
              <li key={c} className="rounded-full bg-saie-canvas px-3 py-1 text-sm text-saie-text">
                {codigoDe(c)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-saie-muted">Ninguno registrado.</p>
        )}
      </section>

      <section
        aria-labelledby="detalle-edicion"
        className="flex flex-col gap-3 rounded-xl border border-saie-primary/25 bg-white p-4"
      >
        <h3 id="detalle-edicion" className="m-0 text-sm font-bold text-saie-text">
          Edición
        </h3>
        {campos.length > 0 ? (
          <>
            <p className="m-0 text-sm text-saie-muted">
              Puedes editar: {campos.map(etiquetaCampoEspacio).join(', ')}.
            </p>
            <div>
              <Boton variante="primario" tamano="sm" onClick={onEditar}>
                Editar espacio
              </Boton>
            </div>
          </>
        ) : (
          <>
            <p className="m-0 text-sm text-saie-muted">
              Tu rol no puede editar este espacio: solo puedes consultarlo.
            </p>
            {espacio.tipo === 'LABORATORIO' && (
              <p className="m-0 text-sm text-saie-muted">
                Si necesitas cambiar su software o sus PCs, usa{' '}
                <Link to={RUTAS.cambioLaboratorio} className="font-semibold text-saie-primary">
                  Cambio de laboratorio
                </Link>
                .
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
};

/** Listado de espacios para Coordinación (Issue 4.15). */
export const EspaciosAdmin: React.FC = () => {
  const cargar = React.useCallback(() => obtenerEspacios(), []);
  const { datos, cargando, error, recargar } = useCarga(cargar);
  const { mostrar } = useAvisos();
  const { sesion } = useAuth();
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [pabellon, setPabellon] = useState('TODOS');
  const [piso, setPiso] = useState('TODOS');
  const [texto, setTexto] = useState('');
  const [soloDeshabilitados, setSoloDeshabilitados] = useState(false);
  // El detalle abierto vive en la URL por id (`?espacio=<id>`): «Atrás» lo cierra y el enlace se
  // comparte (Issue 4.51). AC-02: por id y no por nombre, porque hay aulas con el mismo nombre en
  // los dos pabellones.
  const detalle = useDetalleEnUrl('espacio');
  /** El espacio recién creado o editado: el listado tarda en recargarse y no debe parecer «inexistente». */
  const [guardadoReciente, setGuardadoReciente] = useState<EspacioAdminDTO | null>(null);
  const [editando, setEditando] = useState(false);
  const [creando, setCreando] = useState(false);
  const [alertas, setAlertas] = useState<string[]>([]);
  const [cambiosPendientes, setCambiosPendientes] = useState(false);

  // El alta es solo de Coordinación Académica (así lo define el endpoint del backend).
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';

  const base = datos ?? [];
  const seleccionado =
    detalle.valor === null
      ? null
      : (base.find((e) => e.id === detalle.valor) ??
        (guardadoReciente?.id === detalle.valor ? guardadoReciente : null) ??
        espacioPorNombreUnico(base, detalle.valor));
  const detalleNoEncontrado =
    detalle.valor !== null && datos !== null && !cargando && seleccionado === null;
  const pabellones = [...new Set(base.map((e) => e.pabellon))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
  const pisos = [...new Set(base.map((e) => e.piso))].sort((a, b) => a - b);

  const espacios = base
    .filter((e) => filtro === 'TODOS' || e.tipo === filtro)
    .filter((e) => pabellon === 'TODOS' || e.pabellon === pabellon)
    .filter((e) => piso === 'TODOS' || String(e.piso) === piso)
    .filter((e) => !soloDeshabilitados || !e.habilitado)
    .filter((e) => e.identificador.toLowerCase().includes(texto.trim().toLowerCase()))
    .sort(compararEspacios);

  const nombreTipo: Record<Exclude<Filtro, 'TODOS'>, string> = {
    AULA_TEORICA: 'Aulas teóricas',
    LABORATORIO: 'Laboratorios',
  };
  const filtrosActivos: FiltroActivo[] = [
    ...(texto.trim()
      ? [{ id: 'q', etiqueta: 'Búsqueda', valor: texto.trim(), onQuitar: () => setTexto('') }]
      : []),
    ...(filtro !== 'TODOS'
      ? [
          {
            id: 'tipo',
            etiqueta: 'Tipo de espacio',
            valor: nombreTipo[filtro],
            onQuitar: () => setFiltro('TODOS'),
          },
        ]
      : []),
    ...(pabellon !== 'TODOS'
      ? [
          {
            id: 'pabellon',
            etiqueta: 'Pabellón',
            valor: pabellon,
            onQuitar: () => setPabellon('TODOS'),
          },
        ]
      : []),
    ...(piso !== 'TODOS'
      ? [{ id: 'piso', etiqueta: 'Piso', valor: `Piso ${piso}`, onQuitar: () => setPiso('TODOS') }]
      : []),
    ...(soloDeshabilitados
      ? [
          {
            id: 'deshabilitados',
            etiqueta: 'Estado',
            valor: 'Fuera de servicio',
            onQuitar: () => setSoloDeshabilitados(false),
          },
        ]
      : []),
  ];

  function limpiarFiltros() {
    setFiltro('TODOS');
    setPabellon('TODOS');
    setPiso('TODOS');
    setSoloDeshabilitados(false);
    setTexto('');
  }

  function abrirDetalle(espacio: EspacioAdminDTO) {
    detalle.abrir(espacio.id);
    setEditando(false);
    setCreando(false);
    setAlertas([]);
  }

  /** L-04: pasar a otra fila sin cerrar el detalle (sin entrada nueva en el historial). */
  const navegacion = navegacionDeLista(
    espacios,
    seleccionado,
    (e) => e.id,
    (e) => {
      detalle.reemplazar(e.id);
      setAlertas([]);
    },
  );

  function cerrarDetalle() {
    if (detalle.valor !== null) detalle.cerrar();
    setEditando(false);
    setCreando(false);
    setAlertas([]);
  }

  function abrirAlta() {
    if (detalle.valor !== null) detalle.cerrar();
    setEditando(false);
    setCreando(true);
    setAlertas([]);
  }

  function manejarGuardado(resultado: ResultadoEdicionEspacioDTO) {
    const esNuevo = creando;
    setGuardadoReciente(resultado.espacio);
    detalle.reemplazar(resultado.espacio.id);
    setEditando(false);
    setCreando(false);
    setAlertas(resultado.alertas.map((a) => a.motivo));
    // Los contiguos son bidireccionales: la lista completa puede haber cambiado.
    recargar();
    mostrar(
      'exito',
      esNuevo
        ? `Espacio ${formatearEspacio(resultado.espacio)} creado.`
        : `Espacio ${formatearEspacio(resultado.espacio)} actualizado.`,
    );
  }

  const aulas = (datos ?? []).filter((e) => e.tipo === 'AULA_TEORICA').length;
  const laboratorios = (datos ?? []).filter((e) => e.tipo === 'LABORATORIO').length;
  const fueraDeServicio = (datos ?? []).filter((e) => !e.habilitado).length;

  // El listado tiene tres estados: cargando, sin espacios registrados y con espacios.
  const contenidoListado = (() => {
    if (cargando && !datos) return <EsqueletoCarga texto="Cargando espacios…" forma="tabla" />;
    if (base.length === 0) {
      return (
        <EstadoVacio
          titulo="Sin espacios registrados"
          icono={ICONOS.edificio}
          descripcion="Cuando se carguen los espacios, aparecerán aquí."
          accion={
            <BotonEnlace to={RUTAS.cargaAdmin} variante="secundario" tamano="sm">
              Ir a Datos académicos
            </BotonEnlace>
          }
        />
      );
    }
    if (espacios.length === 0) {
      return (
        <EstadoVacio
          titulo="Sin coincidencias"
          icono={ICONOS.edificio}
          descripcion="No hay espacios que coincidan con los filtros."
          accion={
            <Boton variante="secundario" tamano="sm" onClick={limpiarFiltros}>
              Limpiar filtros
            </Boton>
          }
        />
      );
    }
    return (
      <ListadoEspacios
        espacios={espacios}
        onVer={abrirDetalle}
        seleccionadoId={seleccionado?.id ?? null}
      />
    );
  })();

  // El drawer muestra una de las tres vistas posibles: el alta, la edición o la consulta.
  const contenidoDrawer = (() => {
    if (creando) {
      return (
        <FormularioEspacio
          modo="crear"
          espacios={base}
          onGuardado={manejarGuardado}
          onCancelar={cerrarDetalle}
          onCambiosPendientes={setCambiosPendientes}
        />
      );
    }
    if (editando && seleccionado) {
      return (
        <FormularioEspacio
          modo="editar"
          espacio={seleccionado}
          espacios={base}
          onGuardado={manejarGuardado}
          onCancelar={() => setEditando(false)}
          onCambiosPendientes={setCambiosPendientes}
        />
      );
    }
    if (seleccionado) {
      return (
        <DetalleEspacio
          espacio={seleccionado}
          espacios={base}
          onEditar={() => {
            setAlertas([]);
            setEditando(true);
          }}
        />
      );
    }
    return null;
  })();

  return (
    <LayoutAdmin
      titulo="Espacios"
      actualizar={{ onActualizar: recargar, cargando }}
      subtitulo="Aulas teóricas y laboratorios de los dos pabellones."
      acciones={
        <div className="flex flex-wrap gap-2">
          {esCoordinacion && (
            <Boton variante="primario" onClick={abrirAlta}>
              Nuevo espacio
            </Boton>
          )}
          <BotonEnlace to={RUTAS.moverClasesAdmin} variante="secundario">
            Mover clases de este día
          </BotonEnlace>
        </div>
      }
    >
      <section aria-label="Filtros de espacios" className="flex flex-col gap-3">
        <FilaFiltros etiqueta="Filtrar espacios">
          <Campo etiqueta="Buscar espacio">
            <input
              type="search"
              placeholder="Ej. AULA-101"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            />
          </Campo>
          <Campo etiqueta="Tipo de espacio">
            <select
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as Filtro)}
              className={CLASE_CAMPO_FILTRO}
            >
              {/* Los totales por tipo viven solo aquí, en el filtro (Issue 4.40, DEN-09). */}
              <option value="TODOS">Todos{datos ? ` (${base.length})` : ''}</option>
              <option value="AULA_TEORICA">Aulas teóricas{datos ? ` (${aulas})` : ''}</option>
              <option value="LABORATORIO">Laboratorios{datos ? ` (${laboratorios})` : ''}</option>
            </select>
          </Campo>
          <Campo etiqueta="Pabellón">
            <select
              value={pabellon}
              onChange={(e) => setPabellon(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODOS">Todos</option>
              {pabellones.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Piso">
            <select
              value={piso}
              onChange={(e) => setPiso(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODOS">Todos</option>
              {pisos.map((p) => (
                <option key={p} value={String(p)}>
                  Piso {p}
                </option>
              ))}
            </select>
          </Campo>
        </FilaFiltros>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {datos && (
            <p className="m-0 text-sm text-saie-muted" aria-live="polite">
              <strong className="text-saie-text">{espacios.length}</strong> de {base.length}{' '}
              coinciden
              {fueraDeServicio > 0 && (
                <>
                  {' · '}
                  <span className="font-semibold text-saie-danger-strong">
                    {fueraDeServicio} fuera de servicio
                  </span>
                </>
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-6 w-6 accent-saie-primary"
                checked={soloDeshabilitados}
                onChange={(e) => setSoloDeshabilitados(e.target.checked)}
              />
              <span>Solo fuera de servicio</span>
            </label>
          </div>
        </div>
        <FiltrosActivos filtros={filtrosActivos} onLimpiar={limpiarFiltros} />
      </section>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {detalleNoEncontrado && (
        <Aviso tono="advertencia" className="flex flex-wrap items-center justify-between gap-3">
          <span>
            {ES_UUID.test(detalle.valor ?? '')
              ? 'No encontramos ese espacio. Puede que se haya eliminado.'
              : `No encontramos el espacio «${detalle.valor}». Puede que el enlace sea antiguo o que el código haya cambiado.`}
          </span>
          <Boton variante="secundario" tamano="sm" onClick={detalle.cerrar}>
            Quitar del enlace
          </Boton>
        </Aviso>
      )}

      <ZonaActualizable actualizando={cargando && datos !== null}>
        {contenidoListado}
      </ZonaActualizable>

      <Drawer
        abierto={seleccionado !== null || creando}
        onCerrar={cerrarDetalle}
        titulo={tituloDrawer(creando, editando, seleccionado)}
        subtitulo={subtituloDrawer(creando, seleccionado)}
        insignia={seleccionado && !creando ? celdaEstado(seleccionado) : undefined}
        hayCambios={(creando || editando) && cambiosPendientes}
        vista={creando ? 'crear' : editando ? 'editar' : 'detalle'}
        fijoEnPantallaAncha
        navegacion={creando || editando ? undefined : navegacion}
      >
        {(seleccionado || creando) && (
          <div className="flex flex-col gap-4">
            {alertas.length > 0 && (
              <Aviso tono="advertencia">
                <p className="m-0 font-semibold">
                  El cambio generó{' '}
                  {alertas.length === 1 ? 'una alerta' : `${alertas.length} alertas`}:
                </p>
                <ul className="m-0 mt-1 list-disc pl-5">
                  {[...new Set(alertas)].map((motivo) => (
                    <li key={motivo}>{motivo}</li>
                  ))}
                </ul>
              </Aviso>
            )}
            {contenidoDrawer}
          </div>
        )}
      </Drawer>
    </LayoutAdmin>
  );
};

export default EspaciosAdmin;
