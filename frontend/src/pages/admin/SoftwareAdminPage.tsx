import React, { useCallback, useState } from 'react';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { FormularioSoftware } from '../../components/admin/FormularioSoftware';
import { UsoSoftware } from '../../components/admin/UsoSoftware';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO_FILTRO } from '../../components/ui/campos';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { Drawer } from '../../components/ui/Drawer';
import { BotonFila, FilaClicable } from '../../components/ui/FilaClicable';
import { MenuAcciones } from '../../components/ui/MenuAcciones';
import { FiltrosActivos } from '../../components/ui/FiltrosActivos';
import type { FiltroActivo } from '../../components/ui/FiltrosActivos';
import { ICONOS } from '../../components/ui/iconos';
import { Paginador } from '../../components/ui/Paginador';
import { CabeceraTabla, TablaDatos } from '../../components/ui/TablaDatos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { RUTAS } from '../../config/rutas';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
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

type FiltroEstado = 'ACTIVOS' | 'BAJA' | 'TODOS';

const OPCIONES_ESTADO: { valor: FiltroEstado; etiqueta: string }[] = [
  { valor: 'ACTIVOS', etiqueta: 'Activos' },
  { valor: 'BAJA', etiqueta: 'Dados de baja' },
  { valor: 'TODOS', etiqueta: 'Todos' },
];

const InsigniaEstado: React.FC<{ activo: boolean }> = ({ activo }) => (
  <BadgeEstado tono={activo ? 'exito' : 'neutro'}>{activo ? 'Activo' : 'De baja'}</BadgeEstado>
);

/**
 * C-03: «En uso» se pulsa y abre en qué laboratorios está y qué secciones lo exigen.
 */
const EnUso: React.FC<{ s: SoftwareCatalogoDTO; onVer: (s: SoftwareCatalogoDTO) => void }> = ({
  s,
  onVer,
}) =>
  s.uso.laboratorios === 0 && s.uso.secciones === 0 ? (
    <span>{textoUso(s.uso)}</span>
  ) : (
    <button
      type="button"
      onClick={() => onVer(s)}
      className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-saie-primary underline underline-offset-2 hover:no-underline"
    >
      {textoUso(s.uso)}
      <span className="sr-only">: ver dónde se usa {nombreSoftware(s)}</span>
    </button>
  );

/** Lo que se puede hacer con una fila del catálogo, además de abrirla. */
interface AccionesFila {
  /** Solo Jefatura edita (J-27: el catálogo es suyo). */
  puedeEditar: boolean;
  onEditar: (s: SoftwareCatalogoDTO) => void;
  onVerUso: (s: SoftwareCatalogoDTO) => void;
  onCambiarEstado: (s: SoftwareCatalogoDTO) => void;
}

const seUsa = (s: SoftwareCatalogoDTO) => s.uso.laboratorios > 0 || s.uso.secciones > 0;

/** T-08: abrir la fila edita (Jefatura) o muestra dónde se usa (consulta). */
function abrirFila(s: SoftwareCatalogoDTO, a: AccionesFila): (() => void) | null {
  if (a.puedeEditar) return () => a.onEditar(s);
  return seUsa(s) ? () => a.onVerUso(s) : null;
}

/**
 * T-08 / T-14: las acciones extra de una fila van en «⋯»; dar de baja es la destructiva: va al
 * final, en rojo, y pide confirmación.
 */
const MenuFila: React.FC<{ s: SoftwareCatalogoDTO; a: AccionesFila }> = ({ s, a }) => (
  <MenuAcciones
    etiqueta={`Más acciones de ${nombreSoftware(s)}`}
    acciones={[
      ...(seUsa(s) ? [{ etiqueta: 'Ver dónde se usa', onSeleccionar: () => a.onVerUso(s) }] : []),
      s.activo
        ? { etiqueta: 'Dar de baja', onSeleccionar: () => a.onCambiarEstado(s), peligro: true }
        : { etiqueta: 'Reactivar', onSeleccionar: () => a.onCambiarEstado(s) },
    ]}
  />
);

/** Chips de los filtros que no están en su valor por defecto (Issue 4.40). */
function chipsDeFiltros(
  f: { texto: string; categoria: 'TODAS' | CategoriaSoftware; estado: FiltroEstado },
  quitar: { quitarTexto: () => void; quitarCategoria: () => void; quitarEstado: () => void },
): FiltroActivo[] {
  const chips: FiltroActivo[] = [];
  if (f.texto.trim()) {
    chips.push({
      id: 'q',
      etiqueta: 'Nombre',
      valor: f.texto.trim(),
      onQuitar: quitar.quitarTexto,
    });
  }
  if (f.categoria !== 'TODAS') {
    chips.push({
      id: 'categoria',
      etiqueta: 'Categoría',
      valor: etiquetaCategoria(f.categoria),
      onQuitar: quitar.quitarCategoria,
    });
  }
  if (f.estado !== 'ACTIVOS') {
    const opcion = OPCIONES_ESTADO.find((o) => o.valor === f.estado);
    chips.push({
      id: 'estado',
      etiqueta: 'Estado',
      valor: opcion?.etiqueta ?? '',
      onQuitar: quitar.quitarEstado,
    });
  }
  return chips;
}

/** Filtro de estado → parámetro `activo` del backend (`undefined` = todos). */
function activoDeFiltro(estado: FiltroEstado): boolean | undefined {
  if (estado === 'TODOS') return undefined;
  return estado === 'ACTIVOS';
}

/** Título del vacío: sin filtros es el catálogo vacío; con filtros, sin coincidencias. */
const VacioCatalogo: React.FC<{
  conFiltros: boolean;
  puedeEditar: boolean;
  onLimpiar: () => void;
  onAgregar: () => void;
}> = ({ conFiltros, puedeEditar, onLimpiar, onAgregar }) => {
  if (conFiltros) {
    return (
      <EstadoVacio
        titulo="Sin coincidencias"
        icono={ICONOS.monitor}
        descripcion="Ningún software coincide con los filtros."
        accion={
          <Boton variante="secundario" tamano="sm" onClick={onLimpiar}>
            Limpiar filtros
          </Boton>
        }
      />
    );
  }
  return (
    <EstadoVacio
      titulo="El catálogo está vacío"
      icono={ICONOS.monitor}
      descripcion="Agrega el software que se instala en los laboratorios."
      accion={
        puedeEditar ? (
          <Boton variante="secundario" tamano="sm" onClick={onAgregar}>
            Agregar software
          </Boton>
        ) : undefined
      }
    />
  );
};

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

/** Tabla (desde `lg`) y tarjetas (por debajo) del catálogo. */
const ListaCatalogo: React.FC<{ items: SoftwareCatalogoDTO[]; acciones: AccionesFila }> = ({
  items,
  acciones,
}) => (
  <>
    <div className="hidden lg:block">
      <TablaDatos etiqueta="Software del catálogo">
        <CabeceraTabla
          columnas={[
            'Software',
            'Categoría',
            'Licencia',
            'En uso',
            'Estado',
            ...(acciones.puedeEditar ? ['Acciones'] : []),
          ]}
        />
        <tbody>
          {items.map((s) => {
            const abrir = abrirFila(s, acciones);
            const celdas = (
              <>
                <td className="px-4 py-3">
                  {abrir ? (
                    <BotonFila
                      onAbrir={abrir}
                      textoOculto={acciones.puedeEditar ? ', editar' : ', ver dónde se usa'}
                    >
                      {nombreSoftware(s)}
                    </BotonFila>
                  ) : (
                    <span className="block font-semibold">{nombreSoftware(s)}</span>
                  )}
                  {s.fabricante && (
                    <span className="block text-sm text-saie-muted">{s.fabricante}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm">{etiquetaCategoria(s.categoria)}</td>
                <td className="px-4 py-3 text-sm">{etiquetaLicencia(s.tipoLicencia)}</td>
                <td className="px-4 py-3 text-sm">
                  <EnUso s={s} onVer={acciones.onVerUso} />
                </td>
                <td className="px-4 py-3">
                  <InsigniaEstado activo={s.activo} />
                </td>
                {acciones.puedeEditar && (
                  <td className="px-4 py-3 text-right">
                    <MenuFila s={s} a={acciones} />
                  </td>
                )}
              </>
            );
            return abrir ? (
              <FilaClicable key={s.id} onAbrir={abrir}>
                {celdas}
              </FilaClicable>
            ) : (
              <tr key={s.id} className="border-t border-saie-divider align-top">
                {celdas}
              </tr>
            );
          })}
        </tbody>
      </TablaDatos>
    </div>
    <ul className="m-0 flex list-none flex-col gap-2 p-0 lg:hidden">
      {items.map((s) => {
        const abrir = abrirFila(s, acciones);
        return (
          <li
            key={s.id}
            className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                {abrir ? (
                  <BotonFila
                    onAbrir={abrir}
                    textoOculto={acciones.puedeEditar ? ', editar' : ', ver dónde se usa'}
                  >
                    {nombreSoftware(s)}
                  </BotonFila>
                ) : (
                  <p className="m-0 font-semibold">{nombreSoftware(s)}</p>
                )}
                <p className="m-0 text-sm text-saie-muted">
                  {etiquetaCategoria(s.categoria)} · {etiquetaLicencia(s.tipoLicencia)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <InsigniaEstado activo={s.activo} />
                {acciones.puedeEditar && <MenuFila s={s} a={acciones} />}
              </div>
            </div>
            <p className="m-0 text-sm">
              En uso: <EnUso s={s} onVer={acciones.onVerUso} />
            </p>
          </li>
        );
      })}
    </ul>
  </>
);

/**
 * Issue 4.30 — catálogo de software. Lista filtrable por nombre, categoría y estado, con
 * cuántos laboratorios y secciones usan cada software. J-27: Jefatura da de alta, edita y da de
 * baja (lógica, con aviso de su uso); Coordinación lo consulta. J-26: está en el menú de Jefatura. Los formularios de
 * laboratorios y secciones eligen el software de este catálogo: no se escribe a mano.
 */
export const SoftwareAdminPage: React.FC = () => {
  const { sesion } = useAuth();
  const puedeEditar = sesion?.rol === 'JEFATURA_LABORATORIOS';
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';
  const [viendoUso, setViendoUso] = useState<SoftwareCatalogoDTO | null>(null);
  const [texto, setTexto] = useState('');
  const [categoria, setCategoria] = useState<'TODAS' | CategoriaSoftware>('TODAS');
  const [estado, setEstado] = useState<FiltroEstado>('ACTIVOS');
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(50);
  const textoDiferido = useValorDiferido(texto.trim());
  const [editando, setEditando] = useState<SoftwareCatalogoDTO | 'nuevo' | null>(null);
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
  const chips = chipsDeFiltros(
    { texto, categoria, estado },
    {
      quitarTexto: () => filtrar(setTexto)(''),
      quitarCategoria: () => filtrar(setCategoria)('TODAS'),
      quitarEstado: () => filtrar(setEstado)('ACTIVOS'),
    },
  );

  const textosEstado = cambiandoEstado ? textosCambioEstado(cambiandoEstado) : null;
  const esNuevo = editando === 'nuevo';
  const softwareEditado = editando === null || esNuevo ? null : editando;

  const contenido = () => {
    if (cargando && !datos) {
      return <EsqueletoCarga texto="Cargando el catálogo…" forma="tabla" />;
    }
    if (items.length === 0) {
      return (
        <VacioCatalogo
          conFiltros={chips.length > 0}
          puedeEditar={puedeEditar}
          onLimpiar={limpiar}
          onAgregar={() => setEditando('nuevo')}
        />
      );
    }
    return (
      <div className="flex flex-col gap-3">
        <ListaCatalogo
          items={items}
          acciones={{
            puedeEditar,
            onEditar: setEditando,
            onVerUso: setViendoUso,
            onCambiarEstado: setCambiandoEstado,
          }}
        />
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
      </div>
    );
  };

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
      <section aria-label="Filtros del catálogo" className="flex flex-col gap-3">
        <FilaFiltros etiqueta="Filtrar el catálogo">
          <Campo etiqueta="Buscar por nombre">
            <input
              type="search"
              placeholder="Ej. Python"
              value={texto}
              onChange={(e) => filtrar(setTexto)(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            />
          </Campo>
          <Campo etiqueta="Categoría">
            <select
              value={categoria}
              onChange={(e) => filtrar(setCategoria)(e.target.value as 'TODAS' | CategoriaSoftware)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODAS">Todas</option>
              {CATEGORIAS_SOFTWARE.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.etiqueta}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Estado">
            <select
              value={estado}
              onChange={(e) => filtrar(setEstado)(e.target.value as FiltroEstado)}
              className={CLASE_CAMPO_FILTRO}
            >
              {OPCIONES_ESTADO.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </option>
              ))}
            </select>
          </Campo>
        </FilaFiltros>
        <FiltrosActivos filtros={chips} onLimpiar={limpiar} />
      </section>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {contenido()}
      </ZonaActualizable>

      <Drawer
        abierto={editando !== null}
        onCerrar={() => {
          setEditando(null);
          setHayCambios(false);
        }}
        titulo={esNuevo ? 'Agregar software' : 'Editar software'}
        subtitulo={softwareEditado ? nombreSoftware(softwareEditado) : undefined}
        hayCambios={hayCambios}
      >
        {editando !== null && (
          <div className="flex flex-col gap-6">
            <FormularioSoftware
              software={softwareEditado}
              onCambiosPendientes={setHayCambios}
              onCancelar={() => {
                setEditando(null);
                setHayCambios(false);
              }}
              onGuardado={() => {
                setEditando(null);
                setHayCambios(false);
                refrescar();
              }}
            />
          </div>
        )}
      </Drawer>

      <Drawer
        abierto={viendoUso !== null}
        onCerrar={() => setViendoUso(null)}
        titulo="Dónde se usa"
        subtitulo={viendoUso ? nombreSoftware(viendoUso) : undefined}
        tamano="md"
      >
        {viendoUso && <UsoSoftware softwareId={viendoUso.id} />}
      </Drawer>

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
