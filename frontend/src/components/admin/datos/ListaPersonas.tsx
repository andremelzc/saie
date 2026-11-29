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
import { Campo } from '../../ui/Campo';
import { CLASE_CAMPO } from '../../ui/campos';
import { EsqueletoCarga, EstadoVacio } from '../../ui/EstadosCarga';
import { Paginador } from '../../ui/Paginador';
import { SelectorSegmentado } from '../../ui/SelectorSegmentado';
import { CabeceraTabla, TablaDatos } from '../../ui/TablaDatos';
import { ZonaActualizable } from '../../ui/ZonaActualizable';
import { ICONOS } from '../../ui/iconos';
import { BadgeCuenta } from './BadgeCuenta';
import { ETIQUETA_ESTADO_CUENTA, ORDEN_ESTADOS_CUENTA } from './estadoCuenta';

export type TipoLista = 'docentes' | 'alumnos';

type Fila = DocenteDirectorioDTO | AlumnoDirectorioDTO;

export interface ListaPersonasProps {
  tipo: TipoLista;
  onAbrir: (id: string) => void;
  /** Cambia cuando algo se guardó fuera de la lista (alta, edición, baja): se vuelve a pedir. */
  version: number;
  /** A-03: el filtro de la cuenta, si lo controla la página (vive en la URL). */
  estadoCuenta?: FiltroEstado;
  onCambiarEstadoCuenta?: (estado: FiltroEstado) => void;
}

const TEXTO: Record<TipoLista, { singular: string; plural: string; ejemplo: string }> = {
  docentes: { singular: 'docente', plural: 'docentes', ejemplo: 'Ej. 024287, Pérez o Sistemas' },
  alumnos: { singular: 'alumno', plural: 'alumnos', ejemplo: 'Ej. 20200001 o Pérez' },
};

export type FiltroEstado = 'TODOS' | EstadoCuenta;

const esDocente = (f: Fila): f is DocenteDirectorioDTO => 'departamento' in f;

/**
 * E-01: lista de docentes o de alumnos con búsqueda por código, nombre o correo, el estado de la
 * cuenta en cada fila y un filtro por ese estado con sus cifras. Pulsar una persona abre su detalle.
 */
export const ListaPersonas: React.FC<ListaPersonasProps> = ({
  tipo,
  onAbrir,
  version,
  estadoCuenta,
  onCambiarEstadoCuenta,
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
  const todos = conteos ? Object.values(conteos).reduce((a, b) => a + b, 0) : null;

  const opciones = [
    { valor: 'TODOS' as FiltroEstado, etiqueta: `Todos${todos !== null ? ` (${todos})` : ''}` },
    ...ORDEN_ESTADOS_CUENTA.map((e) => ({
      valor: e as FiltroEstado,
      etiqueta: `${ETIQUETA_ESTADO_CUENTA[e]}${conteos ? ` (${conteos[e]})` : ''}`,
    })),
  ];

  const columnas =
    tipo === 'docentes'
      ? ['Docente', 'Departamento', 'Secciones que dicta', 'Cuenta']
      : ['Alumno', 'Correo', 'Secciones matriculadas', 'Cuenta'];

  const contenido =
    filas.length === 0 ? (
      <EstadoVacio
        icono={ICONOS.usuario}
        titulo={
          q || estado !== 'TODOS'
            ? `Ningún ${textos.singular} coincide`
            : `Aún no hay ${textos.plural}`
        }
        descripcion={
          q || estado !== 'TODOS'
            ? 'Prueba con otra búsqueda o quita el filtro de la cuenta.'
            : `Crea uno con «Nuevo ${textos.singular}» o impórtalos en Carga de datos.`
        }
      />
    ) : (
      <TablaDatos etiqueta={`Lista de ${textos.plural}`}>
        <CabeceraTabla columnas={columnas} />
        <tbody>
          {filas.map((f) => (
            <tr
              key={f.id}
              className="border-t border-saie-divider align-top hover:bg-saie-canvas/60"
            >
              <td className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => onAbrir(f.id)}
                  className="flex min-h-11 cursor-pointer flex-col items-start rounded-lg border-0 bg-transparent p-0 text-left text-saie-text hover:text-saie-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-saie-text"
                >
                  <span className="font-semibold">{formatearNombre(f.nombre)}</span>
                  <span className="saie-codigo text-xs text-saie-muted">{f.codigo}</span>
                </button>
              </td>
              <td className="px-4 py-3 text-saie-text">
                {esDocente(f) ? f.departamento : <span className="break-all">{f.correo}</span>}
              </td>
              <td className="px-4 py-3 tabular-nums">
                {esDocente(f) ? f.seccionesQueDicta : f.seccionesMatriculadas}
                {!esDocente(f) && f.movilidadReducida && (
                  <BadgeEstado tono="info" tamano="sm" className="ml-2">
                    Piso 1
                  </BadgeEstado>
                )}
              </td>
              <td className="px-4 py-3">
                <BadgeCuenta estado={f.estadoCuenta} />
              </td>
            </tr>
          ))}
        </tbody>
      </TablaDatos>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <Campo etiqueta={`Buscar ${textos.singular}`} className="max-w-xl">
          <input
            type="search"
            placeholder={textos.ejemplo}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setPagina(1);
            }}
            className={CLASE_CAMPO}
          />
        </Campo>
        <SelectorSegmentado
          etiquetaGrupo="Estado de la cuenta"
          opciones={opciones}
          valor={estado}
          ajustable
          onCambiar={(v) => {
            setEstado(v);
            setPagina(1);
          }}
        />
        <p className="m-0 text-sm text-saie-muted" aria-live="polite">
          {datos
            ? `${datos.total} ${datos.total === 1 ? textos.singular : textos.plural}${
                datos.periodo ? ` · secciones del periodo ${datos.periodo}` : ''
              }`
            : ''}
        </p>
      </div>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? (
          <EsqueletoCarga texto={`Cargando ${textos.plural}…`} forma="tabla" />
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
