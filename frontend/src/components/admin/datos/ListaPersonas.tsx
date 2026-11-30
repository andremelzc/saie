import React, { useCallback, useState } from 'react';
import { useCarga } from '../../../hooks/useCarga';
import { useValorDiferido } from '../../../hooks/useValorDiferido';
import {
  obtenerDirectorioAlumnos,
  obtenerDirectorioDocentes,
} from '../../../services/datosAcademicos';
import type {
  AlumnoDirectorioDTO,
  DocenteDirectorioDTO,
  EstadoCuenta,
  ListadoDirectorioDTO,
} from '../../../types/datosAcademicos';
import { formatearNombre } from '../../../utils/etiquetas';
import { AvisoError } from '../LayoutAdmin';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { BotonQuitarFiltros } from '../../ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../ui/CampoBusqueda';
import { Desplegable } from '../../ui/Desplegable';
import { EsqueletoCarga, EstadoVacio } from '../../ui/EstadosCarga';
import { FilaFiltros } from '../../ui/FilaFiltros';
import { Paginador } from '../../ui/Paginador';
import { CELDA_FILA, FilaDesplegable, TablaDesplegable } from '../../ui/TablaDesplegable';
import { ZonaActualizable } from '../../ui/ZonaActualizable';
import { ICONOS } from '../../ui/iconos';
import { BadgeCuenta } from './BadgeCuenta';
import { ETIQUETA_ESTADO_CUENTA, ORDEN_ESTADOS_CUENTA } from './estadoCuenta';

export type TipoLista = 'docentes' | 'alumnos';

type Fila = DocenteDirectorioDTO | AlumnoDirectorioDTO;

export interface ListaPersonasProps {
  tipo: TipoLista;
  /** Cambia cuando algo se guardó (alta, edición, baja): se vuelve a pedir. */
  version: number;
  /** A-03: el filtro de la cuenta, si lo controla la página (vive en la URL). */
  estadoCuenta?: FiltroEstado;
  onCambiarEstadoCuenta?: (estado: FiltroEstado) => void;
  /** La persona con la fila abierta. */
  abiertaId: string | null;
  onAlternar: (id: string) => void;
  onEditar: (id: string) => void;
  onCerrarDetalle: () => void;
  detalle: (id: string, fueraDeSuFila?: boolean) => React.ReactNode;
}

const TEXTO: Record<TipoLista, { singular: string; plural: string; ejemplo: string }> = {
  docentes: { singular: 'docente', plural: 'docentes', ejemplo: 'Buscar código, nombre o área' },
  alumnos: { singular: 'alumno', plural: 'alumnos', ejemplo: 'Buscar código o nombre' },
};

export type FiltroEstado = 'TODOS' | EstadoCuenta;

const esDocente = (f: Fila): f is DocenteDirectorioDTO => 'departamento' in f;

const COLUMNAS = 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_7rem_14rem_6rem]';

/** El color solo para lo que pide atención: sin cuenta o con el acceso desactivado. */
const estadoDeCuenta = (estado: EstadoCuenta) =>
  estado === 'DESACTIVADA' || estado === 'SIN_CUENTA' ? (
    <BadgeCuenta estado={estado} />
  ) : (
    <span className="text-sm text-saie-muted">{ETIQUETA_ESTADO_CUENTA[estado]}</span>
  );

const CeldasPersona: React.FC<{ persona: Fila }> = ({ persona: f }) => (
  <>
    <span className={CELDA_FILA}>
      <span className="block text-sm font-semibold text-saie-text">
        {formatearNombre(f.nombre)}
      </span>
      <span className="saie-codigo block text-sm text-saie-muted">{f.codigo}</span>
    </span>
    <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
      {esDocente(f) ? f.departamento : <span className="break-all">{f.correo}</span>}
    </span>
    <span className={`${CELDA_FILA} text-sm tabular-nums text-saie-text`}>
      <span className="lg:sr-only">Secciones: </span>
      {esDocente(f) ? f.seccionesQueDicta : f.seccionesMatriculadas}
      {!esDocente(f) && f.movilidadReducida && (
        <BadgeEstado tono="info" tamano="sm" className="ml-2">
          Piso 1
        </BadgeEstado>
      )}
    </span>
    <span className={CELDA_FILA}>{estadoDeCuenta(f.estadoCuenta)}</span>
  </>
);

/**
 * E-01: lista de docentes o de alumnos con búsqueda por código, nombre o correo y filtro por el
 * estado de la cuenta, con sus cifras. Cada fila se despliega para consultar y tiene su lápiz.
 */
export const ListaPersonas: React.FC<ListaPersonasProps> = ({
  tipo,
  version,
  estadoCuenta,
  onCambiarEstadoCuenta,
  abiertaId,
  onAlternar,
  onEditar,
  onCerrarDetalle,
  detalle,
}) => {
  const [texto, setTexto] = useState('');
  const [estadoLocal, setEstadoLocal] = useState<FiltroEstado>('TODOS');
  const estado = estadoCuenta ?? estadoLocal;
  const setEstado = onCambiarEstadoCuenta ?? setEstadoLocal;
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(50);
  const q = useValorDiferido(texto).trim();

  const cargar = useCallback((): Promise<ListadoDirectorioDTO<Fila>> => {
    const filtros = {
      q: q || undefined,
      estadoCuenta: estado === 'TODOS' ? undefined : estado,
      pagina,
      limite: tamano,
    };
    return tipo === 'docentes'
      ? obtenerDirectorioDocentes(filtros)
      : obtenerDirectorioAlumnos(filtros);
  }, [tipo, q, estado, pagina, tamano]);

  const { datos, cargando, error, recargar, deOtraConsulta } = useCarga(cargar, {
    clave: `directorio:${tipo}|${q}|${estado}|${pagina}|${tamano}|${version}`,
  });

  const textos = TEXTO[tipo];
  const filas = datos?.items ?? [];
  const conteos = datos?.conteos;
  const todos = conteos ? Object.values(conteos).reduce((a, b) => a + b, 0) : undefined;
  const filtrando = texto !== '' || estado !== 'TODOS';
  // La persona de un enlace puede no estar en esta página: su detalle se muestra aparte.
  const fueraDeLaPagina =
    abiertaId !== null && datos !== null && !cargando && !filas.some((f) => f.id === abiertaId);

  const titulos =
    tipo === 'docentes'
      ? ['Docente', 'Departamento', 'Secciones', 'Cuenta']
      : ['Alumno', 'Correo', 'Secciones', 'Cuenta'];

  const contenido =
    filas.length === 0 && !filtrando ? (
      <EstadoVacio
        icono={ICONOS.usuario}
        titulo={`Aún no hay ${textos.plural}`}
        descripcion={`Crea uno con «Nuevo ${textos.singular}» o impórtalos en Datos académicos.`}
      />
    ) : (
      <TablaDesplegable
        etiqueta={`Lista de ${textos.plural}`}
        columnas={COLUMNAS}
        titulos={titulos}
        vacio={
          filas.length === 0 ? (
            <div role="status" className="flex flex-col items-center gap-1 px-4 py-10 text-center">
              <p className="m-0 text-sm font-semibold text-saie-text">
                Ningún {textos.singular} coincide.
              </p>
              <p className="m-0 text-sm text-saie-muted">Prueba con otra búsqueda u otro filtro.</p>
            </div>
          ) : undefined
        }
      >
        {filas.map((f) => (
          <FilaDesplegable
            key={f.id}
            columnas={COLUMNAS}
            celdas={<CeldasPersona persona={f} />}
            nombre={formatearNombre(f.nombre)}
            onEditar={() => onEditar(f.id)}
            abierta={f.id === abiertaId}
            onAlternar={() => onAlternar(f.id)}
          >
            {f.id === abiertaId && detalle(f.id)}
          </FilaDesplegable>
        ))}
      </TablaDesplegable>
    );

  return (
    <div className="flex flex-col gap-4">
      <FilaFiltros etiqueta={`Filtrar ${textos.plural}`} className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:max-w-md sm:min-w-56"
          etiqueta={`Buscar ${textos.singular}`}
          placeholder={textos.ejemplo}
          valor={texto}
          onCambiar={(v) => {
            setTexto(v);
            setPagina(1);
          }}
        />
        <Desplegable
          etiqueta="Estado de la cuenta"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={estado}
          className="[&_button]:min-w-60"
          onCambiar={(v) => {
            setEstado(v as FiltroEstado);
            setPagina(1);
          }}
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todas las cuentas', detalle: todos },
            ...ORDEN_ESTADOS_CUENTA.map((e) => ({
              valor: e,
              etiqueta: ETIQUETA_ESTADO_CUENTA[e],
              detalle: conteos?.[e],
            })),
          ]}
        />
        <BotonQuitarFiltros
          visible={filtrando}
          onQuitar={() => {
            setTexto('');
            setEstado('TODOS');
            setPagina(1);
          }}
        />
        <p
          className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-28 sm:text-right"
          aria-live="polite"
        >
          {datos ? `${datos.total} ${datos.total === 1 ? textos.singular : textos.plural}` : ''}
        </p>
      </FilaFiltros>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {fueraDeLaPagina && (
        <section
          aria-label={`Detalle del ${textos.singular}`}
          className="flex flex-col gap-3 rounded-lg border border-saie-divider bg-white p-4"
        >
          {detalle(abiertaId, true)}
          <div>
            <Boton variante="fantasma" tamano="sm" onClick={onCerrarDetalle}>
              Cerrar detalle
            </Boton>
          </div>
        </section>
      )}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga
            texto={`Cargando ${textos.plural}…`}
            forma="tabla"
            columnas={COLUMNAS}
            celdas={4}
          />
        ) : (
          contenido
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
        etiqueta={`Paginación de ${textos.plural}`}
        nombreRegistros={textos.plural}
      />
    </div>
  );
};

export default ListaPersonas;
