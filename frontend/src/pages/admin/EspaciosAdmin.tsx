import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SalonNoDisponible } from '../../components/admin/ClasesDeSalon';
import PestanasVista from '../../components/admin/PestanasVista';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import FormularioEspacio from '../../components/admin/FormularioEspacio';
import ModalEspacioAdmin from '../../components/admin/ModalEspacioAdmin';
import { OjoDetalle } from '../../components/ui/OjoDetalle';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { Desplegable } from '../../components/ui/Desplegable';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { ICONOS } from '../../components/ui/iconos';
import { Modal } from '../../components/ui/Modal';
import { CELDA_FILA, FilaTabla, TablaDesplegable } from '../../components/ui/TablaDesplegable';
import { MenuAcciones, type AccionMenu } from '../../components/ui/MenuAcciones';
import { CLASE_BOTON_ICONO } from '../../components/ui/clasesIcono';
import { useAvisos } from '../../components/ui/useAvisos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useAltaDesdeEnlace } from '../../hooks/useAltaDesdeEnlace';
import { useCarga } from '../../hooks/useCarga';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { obtenerEspacios } from '../../services/admin';
import type { EspacioAdminDTO, ResultadoEdicionEspacioDTO, TipoEspacio } from '../../types/admin';
import { etiquetaTipoEspacio } from '../../utils/diccionarios';
import { compararEspacios, formatearEspacio, nombreEspacio } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';

type Filtro = 'TODOS' | TipoEspacio;
type FiltroEstado = 'TODOS' | 'EN_SERVICIO' | 'FUERA';

const COLUMNAS =
  'lg:grid-cols-[minmax(0,1.5fr)_8rem_minmax(0,1.2fr)_6rem_minmax(0,1.5fr)_11rem_6rem]';
const TITULOS = ['Espacio', 'Tipo', 'Ubicación', 'Capacidad', 'Contiguo a', 'Estado'];

/** Todos los estados con el mismo badge (color, ícono y texto), también “En servicio”. */
function estadoDeFila(espacio: EspacioAdminDTO): React.ReactNode {
  if (!espacio.habilitado) return <BadgeEstado tono="peligro">Fuera de servicio</BadgeEstado>;
  if (espacio.tipo === 'LABORATORIO') {
    if (espacio.pcsMalogradas == null) {
      return <BadgeEstado tono="neutro">PCs sin registrar</BadgeEstado>;
    }
    if (espacio.pcsMalogradas > 0) {
      return (
        <BadgeEstado tono="advertencia">
          {plural(espacio.pcsMalogradas, 'PC malograda', 'PCs malogradas')}
        </BadgeEstado>
      );
    }
  }
  return <BadgeEstado tono="exito">En servicio</BadgeEstado>;
}

/**
 * Las celdas de un espacio. Lo que antes se veía al desplegar la fila va en ella: los contiguos en
 * su columna y, bajo el nombre, el uso previsto y el software de un laboratorio.
 */
const CeldasEspacio: React.FC<{ espacio: EspacioAdminDTO; espacios: EspacioAdminDTO[] }> = ({
  espacio,
  espacios,
}) => {
  const contiguos = espacio.contiguos
    .map((id) => espacios.find((e) => e.id === id))
    .filter((e): e is EspacioAdminDTO => Boolean(e))
    .sort(compararEspacios)
    .map((e) => nombreEspacio(e.identificador));
  const software =
    espacio.tipo === 'LABORATORIO'
      ? (espacio.softwareInstalado ?? []).map((sw) => `${sw.nombre} ${sw.version ?? ''}`.trim())
      : [];
  const fuera = espacio.pcsMalogradas ?? 0;
  return (
    <>
      <span className={CELDA_FILA}>
        <span className="block text-sm font-semibold text-saie-text">
          {nombreEspacio(espacio.identificador)}
        </span>
        {espacio.descripcionUso && (
          <span className="block truncate text-xs text-saie-muted" title={espacio.descripcionUso}>
            {espacio.descripcionUso}
          </span>
        )}
        {espacio.tipo === 'LABORATORIO' && (
          <span
            className="block truncate text-xs text-saie-muted"
            title={software.length > 0 ? software.join(', ') : undefined}
          >
            {software.length > 0
              ? plural(software.length, 'programa instalado', 'programas instalados')
              : 'Sin software registrado'}
          </span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {etiquetaTipoEspacio(espacio.tipo)}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {espacio.pabellon} · Piso {espacio.piso}
      </span>
      <span className={`${CELDA_FILA} text-sm tabular-nums text-saie-text`}>
        <span className="lg:sr-only">Capacidad: </span>
        {espacio.aforoNominal > 0 ? espacio.aforoNominal : '—'}
        {fuera > 0 && (
          <span className="block text-xs text-saie-warning-strong">
            entran {Math.max(0, espacio.aforoNominal - fuera)}
          </span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-text`}>
        <span className="lg:sr-only">Contiguo a: </span>
        {contiguos.length > 0 ? contiguos.join(', ') : <span className="text-saie-muted">—</span>}
      </span>
      <span className={CELDA_FILA}>{estadoDeFila(espacio)}</span>
    </>
  );
};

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

/** Listado de espacios (Issue 4.15): se consulta en la fila y se crea o edita en un modal. */
export const EspaciosAdmin: React.FC = () => {
  const cargar = React.useCallback(() => obtenerEspacios(), []);
  const { datos, cargando, error, recargar } = useCarga(cargar);
  const { mostrar } = useAvisos();
  const { sesion } = useAuth();
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [pabellon, setPabellon] = useState('TODOS');
  const [piso, setPiso] = useState('TODOS');
  const [estado, setEstado] = useState<FiltroEstado>('TODOS');
  const [texto, setTexto] = useState('');
  // La fila abierta vive en la URL por id (`?espacio=<id>`): “Atrás” la cierra y el enlace se
  // comparte (Issue 4.51). AC-02: por id y no por nombre, porque hay aulas con el mismo nombre en
  // los dos pabellones.
  const detalle = useDetalleEnUrl('espacio');
  /** El espacio recién creado o editado: el listado tarda en recargarse y no debe parecer “inexistente”. */
  const [guardadoReciente, setGuardadoReciente] = useState<EspacioAdminDTO | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const altaPedida = useAltaDesdeEnlace();
  const [creando, setCreando] = useState(altaPedida);
  /** El espacio cuya ficha está abierta (el ojo de la fila). */
  const [fichaId, setFichaId] = useState<string | null>(null);
  /** El salón cuyas clases de un día se están moviendo. */
  const [noDisponibleId, setNoDisponibleId] = useState<string | null>(null);
  const [alertas, setAlertas] = useState<string[]>([]);
  const [cambiosPendientes, setCambiosPendientes] = useState(false);
  const navegar = useNavigate();
  // `?espacio=<id>&editar=1` (desde el plano) abre la edición en cuanto carga el listado, una vez.
  const [params] = useSearchParams();
  const [editarAlCargar, setEditarAlCargar] = useState(() => params.get('editar') === '1');

  // El alta es solo de Coordinación Académica (así lo define el endpoint del backend).
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';

  const base = datos ?? [];
  const todos =
    guardadoReciente && datos && !base.some((e) => e.id === guardadoReciente.id)
      ? [...base, guardadoReciente]
      : base;
  const seleccionado =
    detalle.valor === null
      ? null
      : (todos.find((e) => e.id === detalle.valor) ?? espacioPorNombreUnico(todos, detalle.valor));
  if (editarAlCargar && datos !== null && !cargando) {
    setEditarAlCargar(false);
    if (seleccionado && seleccionado.camposEditables.length > 0) {
      setEditandoId(seleccionado.id);
      // Detrás del modal, la lista queda solo con ese espacio (“Quitar filtros” la devuelve).
      setTexto(seleccionado.identificador);
      setPabellon(seleccionado.pabellon);
    }
  }
  const detalleNoEncontrado =
    detalle.valor !== null && datos !== null && !cargando && seleccionado === null;
  const pabellones = [...new Set(base.map((e) => e.pabellon))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
  const pisos = [...new Set(base.map((e) => e.piso))].sort((a, b) => a - b);

  const termino = texto.trim().toLowerCase();
  const coincide = (e: EspacioAdminDTO) =>
    (filtro === 'TODOS' || e.tipo === filtro) &&
    (pabellon === 'TODOS' || e.pabellon === pabellon) &&
    (piso === 'TODOS' || String(e.piso) === piso) &&
    (estado === 'TODOS' || e.habilitado === (estado === 'EN_SERVICIO')) &&
    e.identificador.toLowerCase().includes(termino);
  const coincidencias = todos.filter(coincide).length;
  // La fila que se acaba de guardar no desaparece aunque deje de cumplir los filtros.
  const visibles = todos
    .filter((e) => coincide(e) || (e.id === seleccionado?.id && e.id === guardadoReciente?.id))
    .sort(compararEspacios);

  const filtrando =
    termino !== '' ||
    filtro !== 'TODOS' ||
    pabellon !== 'TODOS' ||
    piso !== 'TODOS' ||
    estado !== 'TODOS';

  function limpiarFiltros() {
    setFiltro('TODOS');
    setPabellon('TODOS');
    setPiso('TODOS');
    setEstado('TODOS');
    setTexto('');
  }

  function salirDelFormulario() {
    setEditandoId(null);
    setCreando(false);
  }

  function manejarGuardado(resultado: ResultadoEdicionEspacioDTO) {
    const esNuevo = creando;
    setGuardadoReciente(resultado.espacio);
    detalle.reemplazar(resultado.espacio.id);
    salirDelFormulario();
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

  const cuantos = (t: TipoEspacio) => base.filter((e) => e.tipo === t).length;
  const fueraDeServicio = base.filter((e) => !e.habilitado).length;
  const cifra = plural(todos.length, 'espacio', 'espacios');

  const enEdicion = todos.find((e) => e.id === editandoId) ?? null;
  const noDisponible = todos.find((e) => e.id === noDisponibleId) ?? null;
  const ficha = todos.find((e) => e.id === fichaId) ?? null;

  /** Las opciones de un espacio, en el menú que abre su flecha (antes, un detalle desplegado). */
  function opcionesDeFila(espacio: EspacioAdminDTO): AccionMenu[] {
    const opciones: (AccionMenu | false)[] = [
      espacio.habilitado && {
        etiqueta: 'No disponible un día',
        onSeleccionar: () => setNoDisponibleId(espacio.id),
      },
      {
        etiqueta: 'Ver en el plano',
        onSeleccionar: () =>
          navegar(
            `${RUTAS.mapaAdmin}?espacio=${encodeURIComponent(espacio.id)}&piso=${espacio.piso}`,
          ),
      },
      // Jefatura cambia el software y las PCs desde “Cambio de laboratorio”.
      espacio.tipo === 'LABORATORIO' &&
        espacio.camposEditables.length === 0 && {
          etiqueta: 'Cambiar software o PCs',
          onSeleccionar: () => navegar(RUTAS.cambioLaboratorio),
        },
    ];
    return opciones.filter((o): o is AccionMenu => Boolean(o));
  }

  // El listado tiene tres estados: cargando, sin espacios registrados y la tabla.
  const contenidoListado = (() => {
    if (cargando && !datos)
      return (
        <EsqueletoCarga
          texto="Cargando espacios…"
          forma="tabla"
          columnas={COLUMNAS}
          celdas={TITULOS.length}
        />
      );
    if (todos.length === 0) {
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
    return (
      <TablaDesplegable
        etiqueta="Espacios"
        columnas={COLUMNAS}
        titulos={TITULOS}
        vacio={
          visibles.length === 0 ? (
            <div role="status" className="flex flex-col items-center gap-1 px-4 py-10 text-center">
              <p className="m-0 text-sm font-semibold text-saie-text">
                Ningún espacio coincide con los filtros.
              </p>
              <p className="m-0 text-sm text-saie-muted">Prueba con otra búsqueda u otro filtro.</p>
            </div>
          ) : undefined
        }
      >
        {visibles.map((e) => (
          <FilaTabla
            key={e.id}
            columnas={COLUMNAS}
            celdas={<CeldasEspacio espacio={e} espacios={todos} />}
            marcada={e.id === seleccionado?.id}
            acciones={
              <>
                <button
                  type="button"
                  aria-label={`Ver la ficha de ${nombreEspacio(e.identificador)}`}
                  aria-haspopup="dialog"
                  title="Ver detalle"
                  onClick={() => setFichaId(e.id)}
                  className={CLASE_BOTON_ICONO}
                >
                  <OjoDetalle />
                </button>
                {e.camposEditables.length > 0 && (
                  <button
                    type="button"
                    aria-label={`Editar ${nombreEspacio(e.identificador)}`}
                    title="Editar"
                    onClick={() => {
                      setAlertas([]);
                      setEditandoId(e.id);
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
                  etiqueta={`Opciones de ${nombreEspacio(e.identificador)}`}
                  acciones={opcionesDeFila(e)}
                />
              </>
            }
          />
        ))}
      </TablaDesplegable>
    );
  })();

  return (
    <LayoutAdmin
      titulo="Espacios"
      actualizar={{ onActualizar: recargar, cargando }}
      subtitulo="Aulas teóricas y laboratorios de los dos pabellones."
      acciones={
        esCoordinacion && (
          <Boton variante="primario" onClick={() => setCreando(true)}>
            Nuevo espacio
          </Boton>
        )
      }
    >
      <PestanasVista grupo="espacios" />
      <FilaFiltros etiqueta="Filtrar espacios" className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-48"
          etiqueta="Buscar espacio"
          placeholder="Buscar espacio"
          valor={texto}
          onCambiar={setTexto}
        />
        <Desplegable
          etiqueta="Tipo de espacio"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={filtro}
          onCambiar={(v) => setFiltro(v as Filtro)}
          className="[&_button]:min-w-40"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los tipos', detalle: base.length },
            { valor: 'AULA_TEORICA', etiqueta: 'Aulas teóricas', detalle: cuantos('AULA_TEORICA') },
            { valor: 'LABORATORIO', etiqueta: 'Laboratorios', detalle: cuantos('LABORATORIO') },
          ]}
        />
        <Desplegable
          etiqueta="Pabellón"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={pabellon}
          onCambiar={setPabellon}
          className="[&_button]:min-w-48"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los pabellones' },
            ...pabellones.map((p) => ({ valor: p, etiqueta: p })),
          ]}
        />
        <Desplegable
          etiqueta="Piso"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={piso}
          onCambiar={setPiso}
          className="[&_button]:min-w-36"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los pisos' },
            ...pisos.map((p) => ({ valor: String(p), etiqueta: `Piso ${p}` })),
          ]}
        />
        <Desplegable
          etiqueta="Estado"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={estado}
          onCambiar={(v) => setEstado(v as FiltroEstado)}
          className="[&_button]:min-w-44"
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los estados', detalle: base.length },
            {
              valor: 'EN_SERVICIO',
              etiqueta: 'En servicio',
              detalle: base.length - fueraDeServicio,
            },
            { valor: 'FUERA', etiqueta: 'Fuera de servicio', detalle: fueraDeServicio },
          ]}
        />
        <BotonQuitarFiltros visible={filtrando} onQuitar={limpiarFiltros} />
        {datos && (
          <p
            role="status"
            className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-28 sm:text-right"
          >
            {filtrando ? `${coincidencias} de ${cifra}` : cifra}
          </p>
        )}
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {alertas.length > 0 && (
        <Aviso tono="advertencia">
          <p className="m-0 font-semibold">
            El cambio de {seleccionado ? formatearEspacio(seleccionado) : 'el espacio'} generó{' '}
            {alertas.length === 1 ? 'una alerta' : `${alertas.length} alertas`}:
          </p>
          <ul className="m-0 mt-1 list-disc pl-5">
            {[...new Set(alertas)].map((motivo) => (
              <li key={motivo}>{motivo}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {detalleNoEncontrado && (
        <Aviso tono="advertencia" className="flex flex-wrap items-center justify-between gap-3">
          <span>
            {ES_UUID.test(detalle.valor ?? '')
              ? 'No encontramos ese espacio. Puede que se haya eliminado.'
              : `No encontramos el espacio “${detalle.valor}”. Puede que el enlace sea antiguo o que el código haya cambiado.`}
          </span>
          <Boton variante="secundario" tamano="sm" onClick={detalle.cerrar}>
            Quitar del enlace
          </Boton>
        </Aviso>
      )}

      <ZonaActualizable actualizando={cargando && datos !== null}>
        {contenidoListado}
      </ZonaActualizable>

      <Modal
        abierto={(creando && esCoordinacion) || enEdicion !== null}
        onCerrar={salirDelFormulario}
        titulo={enEdicion ? `Editar ${formatearEspacio(enEdicion)}` : 'Nuevo espacio'}
        subtitulo={
          enEdicion ? `${etiquetaTipoEspacio(enEdicion.tipo)} · piso ${enEdicion.piso}` : undefined
        }
        hayCambios={cambiosPendientes}
        tamano="formulario"
      >
        <FormularioEspacio
          key={enEdicion?.id ?? 'nuevo'}
          modo={enEdicion ? 'editar' : 'crear'}
          espacio={enEdicion ?? undefined}
          espacios={todos}
          onGuardado={manejarGuardado}
          onCancelar={salirDelFormulario}
          onCambiosPendientes={setCambiosPendientes}
        />
      </Modal>

      <ModalEspacioAdmin
        espacio={
          ficha && {
            id: ficha.id,
            espacioId: ficha.id,
            tipo: ficha.tipo,
            estado: 'DISPONIBLE',
            nombre: ficha.identificador,
            aforo: ficha.aforoNominal,
          }
        }
        espacios={todos}
        esJefatura={sesion?.rol === 'JEFATURA_LABORATORIOS'}
        onCerrar={() => setFichaId(null)}
        desdeLista={{
          onEditar: () => {
            if (!ficha) return;
            setFichaId(null);
            setAlertas([]);
            setEditandoId(ficha.id);
          },
        }}
      />

      <Modal
        abierto={noDisponible !== null}
        onCerrar={() => setNoDisponibleId(null)}
        titulo="No disponible un día"
        subtitulo={noDisponible ? formatearEspacio(noDisponible, 'largo') : undefined}
        tamano="formulario"
      >
        {noDisponible && <SalonNoDisponible key={noDisponible.id} espacioId={noDisponible.id} />}
      </Modal>
    </LayoutAdmin>
  );
};

export default EspaciosAdmin;
