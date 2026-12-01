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
import { BotonQuitarFiltros } from '../../ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../ui/CampoBusqueda';
import { Desplegable } from '../../ui/Desplegable';
import { EsqueletoCarga, EstadoVacio } from '../../ui/EstadosCarga';
import { FilaFiltros } from '../../ui/FilaFiltros';
import { Paginador } from '../../ui/Paginador';
import { CELDA_FILA, FilaTabla, TablaDesplegable } from '../../ui/TablaDesplegable';
import { CLASE_BOTON_ICONO } from '../../ui/clasesIcono';
import { ZonaActualizable } from '../../ui/ZonaActualizable';
import { ICONOS } from '../../ui/iconos';
import { OjoDetalle } from '../../ui/OjoDetalle';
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
  /** La persona cuyo detalle está abierto (en un modal): su fila queda marcada. */
  abiertaId: string | null;
  /** Abre el detalle de la persona, en un modal. */
  onAbrir: (id: string) => void;
  onEditar: (id: string) => void;
}

const TEXTO: Record<TipoLista, { singular: string; plural: string; ejemplo: string }> = {
  docentes: { singular: 'docente', plural: 'docentes', ejemplo: 'Buscar código, nombre o área' },
  alumnos: { singular: 'alumno', plural: 'alumnos', ejemplo: 'Buscar código o nombre' },
};

export type FiltroEstado = 'TODOS' | EstadoCuenta;

const esDocente = (f: Fila): f is DocenteDirectorioDTO => 'departamento' in f;

/**
 * Sin columna “Cuenta”: casi todas dicen lo mismo (activa). En su lugar va el correo, y la cuenta
 * solo se nombra, junto al nombre, cuando pide atención (sin cuenta o con el acceso desactivado).
 */
const COLUMNAS_DOCENTES =
  'lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.4fr)_minmax(0,1.8fr)_6rem_6rem]';
const COLUMNAS_ALUMNOS = 'lg:grid-cols-[minmax(0,1.8fr)_minmax(0,2fr)_7rem_6rem]';

const CeldasPersona: React.FC<{ persona: Fila }> = ({ persona: f }) => (
  <>
    <span className={CELDA_FILA}>
      <span className="block text-sm font-semibold text-saie-text">
        {formatearNombre(f.nombre)}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <span className="saie-codigo text-sm text-saie-muted">{f.codigo}</span>
        {(f.estadoCuenta === 'DESACTIVADA' || f.estadoCuenta === 'SIN_CUENTA') && (
          <BadgeCuenta estado={f.estadoCuenta} />
        )}
      </span>
    </span>
    {esDocente(f) && (
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>{f.departamento}</span>
    )}
    <span className={`${CELDA_FILA} text-sm text-saie-text`}>
      <span className="break-all">{f.correo}</span>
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
  </>
);

/**
 * E-01: lista de docentes o de alumnos con búsqueda por código, nombre o correo y filtro por el
 * estado de la cuenta, con sus cifras. Cada fila tiene su lápiz y abre su detalle en un modal.
 */
export const ListaPersonas: React.FC<ListaPersonasProps> = ({
  tipo,
  version,
  estadoCuenta,
  onCambiarEstadoCuenta,
  abiertaId,
  onAbrir,
  onEditar,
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
  const columnas = tipo === 'docentes' ? COLUMNAS_DOCENTES : COLUMNAS_ALUMNOS;
  const titulos =
    tipo === 'docentes'
      ? ['Docente', 'Departamento', 'Correo', 'Secciones']
      : ['Alumno', 'Correo', 'Secciones'];

  const contenido =
    filas.length === 0 && !filtrando ? (
      <EstadoVacio
        icono={ICONOS.usuario}
        titulo={`Aún no hay ${textos.plural}`}
        descripcion={`Crea uno con “Nuevo ${textos.singular}” o impórtalos en Datos académicos.`}
      />
    ) : (
      <TablaDesplegable
        etiqueta={`Lista de ${textos.plural}`}
        columnas={columnas}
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
        {filas.map((f) => {
          const nombre = formatearNombre(f.nombre);
          return (
            <FilaTabla
              key={f.id}
              columnas={columnas}
              celdas={<CeldasPersona persona={f} />}
              marcada={f.id === abiertaId}
              acciones={
                <>
                  <button
                    type="button"
                    aria-label={`Editar ${nombre}`}
                    title="Editar"
                    onClick={() => onEditar(f.id)}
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
                  <button
                    type="button"
                    aria-label={`Ver el detalle de ${nombre}`}
                    title="Ver detalle"
                    onClick={() => onAbrir(f.id)}
                    className={CLASE_BOTON_ICONO}
                  >
                    <OjoDetalle />
                  </button>
                </>
              }
            />
          );
        })}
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
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga
            texto={`Cargando ${textos.plural}…`}
            forma="tabla"
            columnas={columnas}
            celdas={titulos.length}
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
