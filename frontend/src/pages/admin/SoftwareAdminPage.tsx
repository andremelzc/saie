import React, { useCallback, useState } from 'react';
import { FormularioSoftware } from '../../components/admin/FormularioSoftware';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { UsoSoftware } from '../../components/admin/UsoSoftware';
import { DatosClave, PieDetalle } from '../../components/admin/detalle/PiezasDetalle';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { Desplegable } from '../../components/ui/Desplegable';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { ICONOS } from '../../components/ui/iconos';
import { Modal } from '../../components/ui/Modal';
import { Paginador } from '../../components/ui/Paginador';
import {
  CELDA_FILA,
  FilaDesplegable,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { useAltaDesdeEnlace } from '../../hooks/useAltaDesdeEnlace';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import {
  CLAVE_CATALOGO,
  cambiarEstadoSoftwareCatalogo,
  listarCatalogo,
} from '../../services/catalogoSoftware';
import type { SoftwareCatalogoDTO } from '../../types/catalogoSoftware';
import type { CategoriaSoftware } from '../../types/solicitudesSoftware';
import { etiquetaLicencia, nombreSoftware, textoUso } from '../../utils/catalogoSoftware';
import { CATEGORIAS_SOFTWARE, etiquetaCategoria } from '../../utils/solicitudes';
import { plural } from '../../utils/texto';

type FiltroEstado = 'ACTIVOS' | 'BAJA' | 'TODOS';

const OPCIONES_ESTADO: { valor: FiltroEstado; etiqueta: string }[] = [
  { valor: 'ACTIVOS', etiqueta: 'Activos' },
  { valor: 'BAJA', etiqueta: 'Dados de baja' },
  { valor: 'TODOS', etiqueta: 'Activos y de baja' },
];

/** Filtro de estado → parámetro `activo` del backend (`undefined` = todos). */
function activoDeFiltro(estado: FiltroEstado): boolean | undefined {
  if (estado === 'TODOS') return undefined;
  return estado === 'ACTIVOS';
}

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_9rem_minmax(0,1.4fr)_7rem_6rem]';
const TITULOS = ['Software', 'Categoría', 'Licencia', 'En uso', 'Estado'];

const CeldasSoftware: React.FC<{ s: SoftwareCatalogoDTO }> = ({ s }) => (
  <>
    <span className={CELDA_FILA}>
      <span className="block text-sm font-semibold text-saie-text">{nombreSoftware(s)}</span>
      {s.fabricante && <span className="block text-sm text-saie-muted">{s.fabricante}</span>}
    </span>
    <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
      {etiquetaCategoria(s.categoria)}
    </span>
    <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
      {etiquetaLicencia(s.tipoLicencia)}
    </span>
    <span className={`${CELDA_FILA} text-sm text-saie-text`}>{textoUso(s.uso)}</span>
    <span className={CELDA_FILA}>
      {s.activo ? (
        <span className="text-sm text-saie-muted">Activo</span>
      ) : (
        <BadgeEstado tono="neutro">De baja</BadgeEstado>
      )}
    </span>
  </>
);

/** Textos de la confirmación de baja o reactivación (la baja avisa del uso, Spec 08 §2.4). */
function textosCambioEstado(s: SoftwareCatalogoDTO) {
  const nombre = nombreSoftware(s);
  if (s.activo) {
    return {
      titulo: `¿Dar de baja ${nombre}?`,
      descripcion: (
        <>
          Lo usan <strong>{textoUso(s.uso).toLowerCase()}</strong>. Seguirá registrado donde ya
          está, pero no se podrá elegir en laboratorios ni secciones nuevos.
        </>
      ),
      confirmar: 'Sí, dar de baja',
      exito: `${nombre} quedó dado de baja.`,
      variante: 'peligro' as const,
    };
  }
  return {
    titulo: `¿Reactivar ${nombre}?`,
    descripcion: 'Se podrá volver a elegir en laboratorios y secciones.',
    confirmar: 'Sí, reactivar',
    exito: `${nombre} está activo otra vez.`,
    variante: 'primario' as const,
  };
}

/**
 * Issue 4.30 — catálogo de software. Lista filtrable por nombre, categoría y estado, con cuántos
 * laboratorios y secciones usan cada programa; al desplegar la fila se ve dónde (C-03). J-27:
 * Jefatura lo agrega, edita (lápiz) y da de baja (lógica, con aviso de su uso); Coordinación lo
 * consulta. Los formularios de laboratorios y secciones eligen el software de este catálogo.
 */
export const SoftwareAdminPage: React.FC = () => {
  const { sesion } = useAuth();
  const puedeEditar = sesion?.rol === 'JEFATURA_LABORATORIOS';
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';
  const [texto, setTexto] = useState('');
  const [categoria, setCategoria] = useState<'TODAS' | CategoriaSoftware>('TODAS');
  const [estado, setEstado] = useState<FiltroEstado>('ACTIVOS');
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(50);
  const textoDiferido = useValorDiferido(texto.trim());
  const detalle = useDetalleEnUrl('software');
  const altaPedida = useAltaDesdeEnlace();
  const [editando, setEditando] = useState<SoftwareCatalogoDTO | 'nuevo' | null>(
    altaPedida ? 'nuevo' : null,
  );
  const [hayCambios, setHayCambios] = useState(false);
  const [cambiandoEstado, setCambiandoEstado] = useState<SoftwareCatalogoDTO | null>(null);
  const accionEstado = useAccion();

  const cargar = useCallback(
    () =>
      listarCatalogo({
        q: textoDiferido || undefined,
        categoria: categoria === 'TODAS' ? undefined : categoria,
        activo: activoDeFiltro(estado),
        page: pagina,
        limit: tamano,
      }),
    [textoDiferido, categoria, estado, pagina, tamano],
  );
  const { datos, cargando, error, recargar, deOtraConsulta } = useCarga(cargar, {
    clave: `${CLAVE_CATALOGO}:${textoDiferido}|${categoria}|${estado}|${pagina}|${tamano}`,
  });
  const items = datos?.items ?? [];

  const refrescar = () => {
    invalidarCacheCarga(CLAVE_CATALOGO);
    recargar();
  };

  const filtrar =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      setPagina(1);
    };
  const limpiar = () => {
    setTexto('');
    setCategoria('TODAS');
    setEstado('ACTIVOS');
    setPagina(1);
  };
  const filtrando = texto !== '' || categoria !== 'TODAS' || estado !== 'ACTIVOS';

  const alternar = (id: string) => {
    if (id === detalle.valor) detalle.cerrar();
    else if (detalle.valor !== null) detalle.reemplazar(id);
    else detalle.abrir(id);
  };
  const cerrarFormulario = () => {
    setEditando(null);
    setHayCambios(false);
  };

  const textosEstado = cambiandoEstado ? textosCambioEstado(cambiandoEstado) : null;
  const esNuevo = editando === 'nuevo';
  const softwareEditado = editando === null || esNuevo ? null : editando;

  const confirmarEstado = async () => {
    if (!cambiandoEstado) return;
    const s = cambiandoEstado;
    const resultado = await accionEstado.ejecutar(
      () => cambiarEstadoSoftwareCatalogo(s.id, !s.activo),
      { exito: textosCambioEstado(s).exito },
    );
    setCambiandoEstado(null);
    if (resultado?.ok) refrescar();
  };

  return (
    <LayoutAdmin
      titulo="Catálogo de software"
      subtitulo={
        puedeEditar
          ? 'El software que pueden tener los laboratorios y exigir las secciones.'
          : 'Consulta del software que pueden tener los laboratorios.'
      }
      actualizar={{ onActualizar: refrescar, cargando }}
      acciones={
        <div className="flex flex-wrap gap-2">
          {esCoordinacion && (
            <BotonEnlace to={`${RUTAS.solicitudesAdmin}?tipo=software`} variante="secundario">
              Solicitudes de docentes
            </BotonEnlace>
          )}
          {puedeEditar && (
            <Boton variante="primario" onClick={() => setEditando('nuevo')}>
              Agregar software
            </Boton>
          )}
        </div>
      }
    >
      <FilaFiltros etiqueta="Filtrar el catálogo" className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-56"
          etiqueta="Buscar por nombre"
          placeholder="Buscar por nombre"
          valor={texto}
          onCambiar={filtrar(setTexto)}
        />
        <Desplegable
          etiqueta="Categoría"
          etiquetaVisible={false}
          valorNeutro="TODAS"
          valor={categoria}
          onCambiar={(v) => filtrar(setCategoria)(v as 'TODAS' | CategoriaSoftware)}
          className="[&_button]:min-w-56"
          opciones={[
            { valor: 'TODAS', etiqueta: 'Todas las categorías' },
            ...CATEGORIAS_SOFTWARE.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta })),
          ]}
        />
        <Desplegable
          etiqueta="Estado"
          etiquetaVisible={false}
          valorNeutro="ACTIVOS"
          valor={estado}
          onCambiar={(v) => filtrar(setEstado)(v as FiltroEstado)}
          className="[&_button]:min-w-40"
          opciones={OPCIONES_ESTADO}
        />
        <BotonQuitarFiltros visible={filtrando} onQuitar={limpiar} />
        {datos && (
          <p
            className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-28 sm:text-right"
            aria-live="polite"
          >
            {plural(datos.total, 'programa', 'programas')}
          </p>
        )}
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga
            texto="Cargando el catálogo…"
            forma="tabla"
            columnas={COLUMNAS}
            celdas={TITULOS.length}
          />
        ) : items.length === 0 && !filtrando ? (
          <EstadoVacio
            titulo="El catálogo está vacío"
            icono={ICONOS.monitor}
            descripcion="Agrega el software que se instala en los laboratorios."
          />
        ) : (
          <TablaDesplegable
            etiqueta="Software del catálogo"
            columnas={COLUMNAS}
            titulos={TITULOS}
            vacio={
              items.length === 0 ? (
                <div
                  role="status"
                  className="flex flex-col items-center gap-1 px-4 py-10 text-center"
                >
                  <p className="m-0 text-sm font-semibold text-saie-text">
                    Ningún software coincide con los filtros.
                  </p>
                  <p className="m-0 text-sm text-saie-muted">
                    Prueba con otra búsqueda u otro filtro.
                  </p>
                </div>
              ) : undefined
            }
          >
            {items.map((s) => (
              <FilaDesplegable
                key={s.id}
                columnas={COLUMNAS}
                celdas={<CeldasSoftware s={s} />}
                nombre={nombreSoftware(s)}
                subtituloDetalle={`${etiquetaCategoria(s.categoria)} · ${etiquetaLicencia(s.tipoLicencia)}`}
                onEditar={puedeEditar ? () => setEditando(s) : undefined}
                abierta={s.id === detalle.valor}
                onAlternar={() => alternar(s.id)}
              >
                {s.id === detalle.valor && (
                  <>
                    <UsoSoftware softwareId={s.id} />
                    {/* Sus datos de catálogo (la categoría y la licencia van en el encabezado). */}
                    <DatosClave
                      datos={[
                        Boolean(s.fabricante) && { etiqueta: 'Fabricante', valor: s.fabricante },
                        Boolean(s.descripcion) && { etiqueta: 'Descripción', valor: s.descripcion },
                        !s.activo && { etiqueta: 'Estado', valor: 'De baja' },
                      ]}
                    />
                    {puedeEditar && (
                      <PieDetalle>
                        <Boton
                          variante={s.activo ? 'fantasma' : 'secundario'}
                          tamano="sm"
                          onClick={() => setCambiandoEstado(s)}
                        >
                          {s.activo ? 'Dar de baja' : 'Reactivar'}
                        </Boton>
                        <Boton tamano="sm" onClick={() => setEditando(s)}>
                          Editar
                        </Boton>
                      </PieDetalle>
                    )}
                  </>
                )}
              </FilaDesplegable>
            ))}
          </TablaDesplegable>
        )}
      </ZonaActualizable>

      <Paginador
        pagina={pagina}
        tamano={tamano}
        total={datos?.total ?? 0}
        onCambiarPagina={setPagina}
        onCambiarTamano={(t) => {
          setTamano(t);
          setPagina(1);
        }}
        opcionesTamano={[25, 50, 100]}
        nombreRegistros="programas"
      />

      <Modal
        abierto={editando !== null && puedeEditar}
        onCerrar={cerrarFormulario}
        titulo={esNuevo ? 'Agregar software' : 'Editar software'}
        subtitulo={softwareEditado ? nombreSoftware(softwareEditado) : undefined}
        hayCambios={hayCambios}
      >
        {editando !== null && (
          <FormularioSoftware
            key={softwareEditado?.id ?? 'nuevo'}
            software={softwareEditado}
            onCambiosPendientes={setHayCambios}
            onCancelar={cerrarFormulario}
            onGuardado={(guardado) => {
              cerrarFormulario();
              invalidarCacheCarga(`uso-software:${guardado.id}`);
              refrescar();
            }}
          />
        )}
      </Modal>

      <DialogoConfirmacion
        abierto={textosEstado !== null}
        titulo={textosEstado?.titulo ?? ''}
        descripcion={textosEstado?.descripcion ?? ''}
        textoConfirmar={textosEstado?.confirmar ?? ''}
        variante={textosEstado?.variante}
        cargando={accionEstado.cargando}
        textoCargando="Guardando…"
        onConfirmar={confirmarEstado}
        onCancelar={() => setCambiandoEstado(null)}
      />
    </LayoutAdmin>
  );
};

export default SoftwareAdminPage;
