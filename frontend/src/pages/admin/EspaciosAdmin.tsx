import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { SalonNoDisponible } from '../../components/admin/ClasesDeSalon';
import PestanasVista from '../../components/admin/PestanasVista';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import FormularioEspacio from '../../components/admin/FormularioEspacio';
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
import {
  CELDA_FILA,
  FilaDesplegable,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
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

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,1.4fr)_7rem_12rem_6rem]';
const TITULOS = ['Espacio', 'Tipo', 'Ubicación', 'Capacidad', 'Estado'];

/** El color solo para lo que pide atención; en servicio y sin novedades, texto en gris. */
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
  return <span className="text-sm text-saie-muted">En servicio</span>;
}

const CeldasEspacio: React.FC<{ espacio: EspacioAdminDTO }> = ({ espacio }) => (
  <>
    <span className={`${CELDA_FILA} text-sm font-semibold text-saie-text`}>
      {nombreEspacio(espacio.identificador)}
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
    </span>
    <span className={CELDA_FILA}>{estadoDeFila(espacio)}</span>
  </>
);

/** Una línea del detalle: el rótulo en gris a la izquierda y el dato. */
const Dato: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
  <>
    <dt className="text-saie-muted">{rotulo}</dt>
    <dd className="m-0 min-w-0 text-saie-text">{children}</dd>
  </>
);

/**
 * Lo que la fila no dice y sirve para asignar: el software de un laboratorio, las PCs fuera de
 * servicio (bajan su capacidad), los espacios contiguos (para secciones grandes) y el uso
 * previsto. Solo se muestra lo que tiene dato; se edita con el lápiz de la fila.
 */
const DetalleEspacio: React.FC<{
  espacio: EspacioAdminDTO;
  /** Espacios del panel: los contiguos llegan como ids y se muestran por su código. */
  espacios: EspacioAdminDTO[];
}> = ({ espacio, espacios }) => {
  const codigoDe = (id: string) => {
    const otro = espacios.find((e) => e.id === id);
    return otro ? formatearEspacio(otro) : id;
  };
  const esLaboratorio = espacio.tipo === 'LABORATORIO';
  const software = espacio.softwareInstalado ?? [];
  const fuera = espacio.pcsMalogradas ?? 0;

  return (
    <>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        {esLaboratorio && (
          <Dato rotulo="Software">
            {software.length > 0
              ? software.map((s) => `${s.nombre} ${s.version ?? ''}`.trim()).join(', ')
              : 'Ningún programa registrado.'}
          </Dato>
        )}
        {esLaboratorio && fuera > 0 && (
          <Dato rotulo="PCs fuera de servicio">
            <span className="font-semibold text-saie-warning-strong">
              {fuera}: entran {Math.max(0, espacio.aforoNominal - fuera)} alumnos
            </span>
          </Dato>
        )}
        {espacio.contiguos.length > 0 && (
          <Dato rotulo="Contiguo a">{espacio.contiguos.map(codigoDe).join(', ')}</Dato>
        )}
        {espacio.descripcionUso && <Dato rotulo="Uso previsto">{espacio.descripcionUso}</Dato>}
      </dl>

      {espacio.camposEditables.length === 0 && (
        <p className="m-0 text-sm text-saie-muted">
          Tu rol no puede editar este espacio.
          {esLaboratorio && (
            <>
              {' '}
              Para cambiar su software o sus PCs, usa{' '}
              <Link
                to={RUTAS.cambioLaboratorio}
                className="font-semibold text-saie-primary underline-offset-2 hover:underline"
              >
                Cambio de laboratorio
              </Link>
              .
            </>
          )}
        </p>
      )}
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
  /** El salón cuyas clases de un día se están moviendo. */
  const [noDisponibleId, setNoDisponibleId] = useState<string | null>(null);
  const [alertas, setAlertas] = useState<string[]>([]);
  const [cambiosPendientes, setCambiosPendientes] = useState(false);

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

  function alternar(espacio: EspacioAdminDTO) {
    setAlertas([]);
    if (espacio.id === seleccionado?.id) detalle.cerrar();
    // L-04: de una fila a otra sin entrada nueva en el historial.
    else if (detalle.valor !== null) detalle.reemplazar(espacio.id);
    else detalle.abrir(espacio.id);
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

  function contenidoDeFila(espacio: EspacioAdminDTO) {
    return (
      <>
        {alertas.length > 0 && (
          <Aviso tono="advertencia">
            <p className="m-0 font-semibold">
              El cambio generó {alertas.length === 1 ? 'una alerta' : `${alertas.length} alertas`}:
            </p>
            <ul className="m-0 mt-1 list-disc pl-5">
              {[...new Set(alertas)].map((motivo) => (
                <li key={motivo}>{motivo}</li>
              ))}
            </ul>
          </Aviso>
        )}
        <DetalleEspacio espacio={espacio} espacios={todos} />
        {espacio.habilitado && (
          <button
            type="button"
            onClick={() => setNoDisponibleId(espacio.id)}
            className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            No disponible un día…
          </button>
        )}
      </>
    );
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
          <FilaDesplegable
            key={e.id}
            columnas={COLUMNAS}
            celdas={<CeldasEspacio espacio={e} />}
            nombre={nombreEspacio(e.identificador)}
            onEditar={
              e.camposEditables.length > 0
                ? () => {
                    setAlertas([]);
                    setEditandoId(e.id);
                  }
                : undefined
            }
            abierta={e.id === seleccionado?.id}
            onAlternar={() => alternar(e)}
          >
            {e.id === seleccionado?.id && contenidoDeFila(e)}
          </FilaDesplegable>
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

      <Modal
        abierto={noDisponible !== null}
        onCerrar={() => setNoDisponibleId(null)}
        titulo="No disponible un día"
        subtitulo={noDisponible ? formatearEspacio(noDisponible, 'largo') : undefined}
      >
        {noDisponible && <SalonNoDisponible key={noDisponible.id} espacioId={noDisponible.id} />}
      </Modal>
    </LayoutAdmin>
  );
};

export default EspaciosAdmin;
