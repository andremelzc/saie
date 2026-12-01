import { OCUPACION_ESPACIO } from '../../utils/diccionarios';
import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SalonNoDisponible } from '../../components/admin/ClasesDeSalon';
import { DetalleLaboratorio } from '../../components/admin/DetalleLaboratorio';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import PestanasVista from '../../components/admin/PestanasVista';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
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
import { useAuth } from '../../context/useAuth';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import { CLAVE_LABORATORIOS_ESTADO, obtenerLaboratoriosConEstado } from '../../services/admin';
import type { LaboratorioConEstadoDTO } from '../../services/admin';
import type { EstadoOcupacionEspacio } from '../../types/mapa';
import { nombreAfectada, tituloDeAlerta } from '../../utils/alertas';
import {
  compararEspacios,
  formatearEspacio,
  formatearNombre,
  formatearSeccion,
  nombrePabellon,
} from '../../utils/etiquetas';
import { formatearHora } from '../../utils/horario';
import { plural } from '../../utils/texto';
import { EditorLaboratorio } from './CambioLaboratorio';

type FiltroEstado = 'TODOS' | 'ALERTA_ACTIVA' | 'DISPONIBLE' | 'OCUPADO' | 'DESHABILITADO';

const OPCIONES_ESTADO: { valor: FiltroEstado; etiqueta: string }[] = [
  { valor: 'TODOS', etiqueta: 'Todos los estados' },
  { valor: 'ALERTA_ACTIVA', etiqueta: 'Con alerta' },
  { valor: 'DISPONIBLE', etiqueta: 'Libres ahora' },
  { valor: 'OCUPADO', etiqueta: 'Ocupados ahora' },
  { valor: 'DESHABILITADO', etiqueta: 'Fuera de servicio' },
];

// C-06: las palabras de `diccionarios.ts`, las mismas de Espacios y el Mapa.
const ETIQUETA_ESTADO: Record<EstadoOcupacionEspacio, string> = OCUPACION_ESPACIO;

/** minúsculas y sin tildes ni separadores, para buscar “lab 04” o “Lab-04” por igual. */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_10rem_7rem_11rem_6rem]';
const TITULOS = ['Laboratorio', 'Ubicación', 'PCs', 'Software', 'Ahora'];

/** El color solo para lo que pide atención: una alerta o un laboratorio fuera de servicio. */
function estadoDeFila(lab: LaboratorioConEstadoDTO): React.ReactNode {
  if (lab.asignable === false) {
    return <span className="text-sm text-saie-muted">No recibe clases</span>;
  }
  if (lab.estado === 'ALERTA_ACTIVA') {
    return <BadgeEstado tono="advertencia">{ETIQUETA_ESTADO.ALERTA_ACTIVA}</BadgeEstado>;
  }
  if (lab.estado === 'DESHABILITADO') {
    return <BadgeEstado tono="peligro">{ETIQUETA_ESTADO.DESHABILITADO}</BadgeEstado>;
  }
  return (
    <span className="text-sm text-saie-muted">
      {lab.estado ? ETIQUETA_ESTADO[lab.estado] : '—'}
    </span>
  );
}

const CeldasLaboratorio: React.FC<{ lab: LaboratorioConEstadoDTO }> = ({ lab }) => {
  const fuera = lab.pcsMalogradas ?? 0;
  const reducido = lab.aforoNominal > 0 && lab.capacidadReal < lab.aforoNominal;
  const programas = (lab.softwareInstalado ?? []).length;
  return (
    <>
      <span className={`${CELDA_FILA} text-sm font-semibold text-saie-text`}>
        {formatearEspacio(lab)}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {nombrePabellon(lab.pabellon)} · Piso {lab.piso}
      </span>
      <span className={`${CELDA_FILA} text-sm tabular-nums text-saie-text`}>
        <span className="lg:sr-only">PCs: </span>
        {lab.aforoNominal}
        {reducido && (
          <span className="block font-semibold text-saie-warning-strong">
            {fuera} fuera de servicio
          </span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {plural(programas, 'programa', 'programas')}
      </span>
      <span className={CELDA_FILA}>{estadoDeFila(lab)}</span>
    </>
  );
};

/**
 * Listado de laboratorios (Issue 4.16): búsqueda y filtros por pabellón, piso y estado ahora. Cada
 * fila se despliega para consultar y, para Jefatura, su lápiz abre la edición de software y PCs.
 * Jefatura ve solo los suyos.
 */
export const LaboratoriosAdminPage: React.FC = () => {
  const { sesion } = useAuth();
  const esJefatura = sesion?.rol === 'JEFATURA_LABORATORIOS';
  const { datos, cargando, error, recargar } = useCarga(obtenerLaboratoriosConEstado, {
    clave: CLAVE_LABORATORIOS_ESTADO,
  });
  const [texto, setTexto] = useState('');
  const [pabellon, setPabellon] = useState('TODOS');
  const [piso, setPiso] = useState('TODOS');
  const [estado, setEstado] = useState<FiltroEstado>('TODOS');
  // La fila abierta vive en la URL (`?lab=<id>`): “Atrás” la cierra y el enlace se comparte.
  const detalle = useDetalleEnUrl('lab');
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [noDisponibleId, setNoDisponibleId] = useState<string | null>(null);
  const [cambiosPendientes, setCambiosPendientes] = useState(false);
  /** Cambia al guardar: el detalle abierto se vuelve a pedir. */
  const [version, setVersion] = useState(0);
  const { mostrar } = useAvisos();
  const textoDiferido = useValorDiferido(texto);
  // `?editar=<id>` (desde el plano) abre la edición de ese laboratorio en cuanto carga, una vez,
  // con la lista filtrada en él.
  const [params] = useSearchParams();
  const [editarAlCargar, setEditarAlCargar] = useState(() => params.get('editar'));
  if (editarAlCargar && datos) {
    setEditarAlCargar(null);
    const lab = datos.find((l) => l.id === editarAlCargar);
    if (lab && esJefatura && lab.asignable !== false) {
      setEditandoId(lab.id);
      setTexto(lab.identificador);
      setPabellon(lab.pabellon);
    }
  }

  const todos = datos ?? [];
  const pabellones = [...new Set(todos.map((l) => l.pabellon))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
  const pisos = [...new Set(todos.map((l) => l.piso))].sort((a, b) => a - b);
  const busqueda = normalizar(textoDiferido);
  const laboratorios = todos
    .filter((l) => !busqueda || normalizar(l.identificador).includes(busqueda))
    .filter((l) => pabellon === 'TODOS' || l.pabellon === pabellon)
    .filter((l) => piso === 'TODOS' || String(l.piso) === piso)
    .filter((l) => estado === 'TODOS' || l.estado === estado)
    // C-07: los que no reciben clases (aforo 0, como el Data center) van al final.
    .sort(
      (a, b) =>
        Number(a.asignable === false) - Number(b.asignable === false) || compararEspacios(a, b),
    );
  const filtrando = texto !== '' || pabellon !== 'TODOS' || piso !== 'TODOS' || estado !== 'TODOS';
  // La cifra de cada opción: los laboratorios en ese estado, sin contar el propio filtro de estado.
  const conteoEstado = (valor: FiltroEstado) =>
    todos.filter((l) => valor === 'TODOS' || l.estado === valor).length;
  const enEdicion = todos.find((l) => l.id === editandoId) ?? null;
  const noDisponible = todos.find((l) => l.id === noDisponibleId) ?? null;

  const limpiar = () => {
    setTexto('');
    setPabellon('TODOS');
    setPiso('TODOS');
    setEstado('TODOS');
  };

  const alternar = (id: string) => {
    if (id === detalle.valor) detalle.cerrar();
    else if (detalle.valor !== null) detalle.reemplazar(id);
    else detalle.abrir(id);
  };

  return (
    <LayoutAdmin
      titulo="Laboratorios"
      subtitulo={
        esJefatura
          ? 'Tus laboratorios: estado ahora, equipos y software.'
          : 'Todos los laboratorios: estado ahora, equipos y software.'
      }
      actualizar={{
        onActualizar: () => {
          recargar();
          setVersion((v) => v + 1);
        },
        cargando,
      }}
    >
      <PestanasVista grupo="laboratorios" />
      <FilaFiltros etiqueta="Filtrar laboratorios" className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-56"
          etiqueta="Buscar laboratorio"
          placeholder="Buscar laboratorio"
          valor={texto}
          onCambiar={setTexto}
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
            ...pabellones.map((p) => ({ valor: p, etiqueta: nombrePabellon(p) })),
          ]}
        />
        <Desplegable
          etiqueta="Piso"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={piso}
          onCambiar={setPiso}
          className="[&_button]:min-w-40"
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
          opciones={OPCIONES_ESTADO.map((o) => ({
            valor: o.valor,
            etiqueta: o.etiqueta,
            detalle: datos ? conteoEstado(o.valor) : undefined,
          }))}
        />
        <BotonQuitarFiltros visible={filtrando} onQuitar={limpiar} />
        {datos && (
          <p
            className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-28 sm:text-right"
            aria-live="polite"
          >
            {plural(laboratorios.length, 'laboratorio', 'laboratorios')}
          </p>
        )}
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null}>
        {cargando && !datos ? (
          <EsqueletoCarga
            texto="Cargando laboratorios…"
            forma="tabla"
            columnas={COLUMNAS}
            celdas={TITULOS.length}
          />
        ) : todos.length === 0 ? (
          <EstadoVacio
            titulo="Sin laboratorios"
            icono={ICONOS.monitor}
            descripcion="No hay laboratorios registrados a tu cargo."
          />
        ) : (
          <TablaDesplegable
            etiqueta="Laboratorios"
            columnas={COLUMNAS}
            titulos={TITULOS}
            vacio={
              laboratorios.length === 0 ? (
                <div
                  role="status"
                  className="flex flex-col items-center gap-1 px-4 py-10 text-center"
                >
                  <p className="m-0 text-sm font-semibold text-saie-text">
                    Ningún laboratorio coincide con los filtros.
                  </p>
                  <p className="m-0 text-sm text-saie-muted">
                    Prueba con otra búsqueda u otro filtro.
                  </p>
                </div>
              ) : undefined
            }
          >
            {laboratorios.map((lab) => (
              <FilaDesplegable
                key={lab.id}
                columnas={COLUMNAS}
                celdas={<CeldasLaboratorio lab={lab} />}
                nombre={formatearEspacio(lab)}
                subtituloDetalle={`Laboratorio · ${lab.pabellon}, piso ${lab.piso}`}
                onEditar={
                  esJefatura && lab.asignable !== false ? () => setEditandoId(lab.id) : undefined
                }
                abierta={lab.id === detalle.valor}
                onAlternar={() => alternar(lab.id)}
              >
                {lab.id === detalle.valor && (
                  <DetalleLaboratorio
                    key={`${lab.id}|${version}`}
                    laboratorioId={lab.id}
                    puedeEditar={esJefatura}
                    ahora={
                      lab.asignacion && {
                        clase: formatearSeccion({
                          ...lab.asignacion,
                          tipoEspacioRequerido: lab.tipo,
                        }),
                        detalle: `${
                          lab.asignacion.docenteNombre
                            ? formatearNombre(lab.asignacion.docenteNombre)
                            : 'Docente por asignar'
                        } · hasta las ${formatearHora(lab.asignacion.horaFin)}`,
                      }
                    }
                    alertas={lab.alertas.map((a) => ({
                      titulo: tituloDeAlerta(a.tipo, a.asignacionesAfectadas),
                      secciones: (a.asignacionesAfectadas ?? []).map((x) => nombreAfectada(x)),
                    }))}
                    acciones={
                      <>
                        {lab.habilitado && lab.asignable !== false && (
                          <Boton
                            variante="secundario"
                            tamano="sm"
                            onClick={() => setNoDisponibleId(lab.id)}
                          >
                            No disponible un día
                          </Boton>
                        )}
                        {esJefatura && lab.asignable !== false && (
                          <Boton tamano="sm" onClick={() => setEditandoId(lab.id)}>
                            Editar laboratorio
                          </Boton>
                        )}
                      </>
                    }
                  />
                )}
              </FilaDesplegable>
            ))}
          </TablaDesplegable>
        )}
      </ZonaActualizable>

      <Modal
        abierto={enEdicion !== null}
        onCerrar={() => setEditandoId(null)}
        titulo={enEdicion ? `Editar ${formatearEspacio(enEdicion)}` : 'Editar laboratorio'}
        subtitulo="Software instalado y PCs fuera de servicio."
        hayCambios={cambiosPendientes}
      >
        {enEdicion && (
          <EditorLaboratorio
            key={enEdicion.id}
            laboratorioId={enEdicion.id}
            onCancelar={() => setEditandoId(null)}
            onCambiosPendientes={setCambiosPendientes}
            onGuardado={(mensaje) => {
              setEditandoId(null);
              invalidarCacheCarga(`laboratorio:${enEdicion.id}`);
              setVersion((v) => v + 1);
              recargar();
              mostrar('exito', mensaje);
            }}
          />
        )}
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

export default LaboratoriosAdminPage;
