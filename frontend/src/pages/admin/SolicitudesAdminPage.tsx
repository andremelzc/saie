import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import {
  CabeceraSolicitudes,
  FilaSolicitud,
  type DatosFilaSolicitud,
} from '../../components/admin/solicitudes/FilaSolicitud';
import DetalleSolicitudSoftware from '../../components/admin/solicitudes/DetalleSolicitudSoftware';
import DetalleSolicitudLaboratorio from '../../components/admin/solicitudes/DetalleSolicitudLaboratorio';
import DetalleDeclaracionAccesibilidad from '../../components/admin/solicitudes/DetalleDeclaracionAccesibilidad';
import DetalleClaseEnFecha from '../../components/admin/solicitudes/DetalleClaseEnFecha';
import { BotonQuitarFiltros } from '../../components/ui/BotonQuitarFiltros';
import { CampoBusqueda } from '../../components/ui/CampoBusqueda';
import { Desplegable } from '../../components/ui/Desplegable';
import { EsqueletoCarga } from '../../components/ui/EstadosCarga';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { ICONOS } from '../../components/ui/iconos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { obtenerAccesibilidad } from '../../services/accesibilidad';
import { obtenerClasesParaCoordinacion } from '../../services/clasesEnFecha';
import { obtenerSolicitudesLaboratorio } from '../../services/fusionLaboratorio';
import { CLAVE_RESUMEN_SOLICITUDES } from '../../services/pendientes';
import { obtenerSolicitudes } from '../../services/solicitudesSoftware';
import type { SolicitudAccesibilidadAdminDTO } from '../../types/accesibilidad';
import type { ClaseEnFechaDTO } from '../../types/clasesEnFecha';
import type { SolicitudLaboratorioDTO } from '../../types/fusionLaboratorio';
import type { SolicitudSoftwareDTO } from '../../types/solicitudesSoftware';
import { TIPO_CLASE_FECHA, cuandoDeClase } from '../../utils/clasesEnFecha';
import { formatearNombre, formatearSeccion } from '../../utils/etiquetas';
import { ESTADO_CLASE_FECHA } from '../../utils/estadosClaseEnFecha';
import { formatearDiaMes } from '../../utils/fechas';
import { PEDIDO_SENTIDO } from '../../utils/fusionLaboratorio';
import { ESTADO_SOLICITUD, nombreConVersion } from '../../utils/solicitudes';
import { plural } from '../../utils/texto';

type Tipo = 'accesibilidad' | 'tipo-aula' | 'software' | 'clases-dia';
const TIPOS: Tipo[] = ['accesibilidad', 'tipo-aula', 'software', 'clases-dia'];
type FiltroTipo = Tipo | 'TODOS';
type FiltroEstado = 'PENDIENTES' | 'RESUELTAS' | 'TODAS';

const ETIQUETA_TIPO: Record<Tipo, string> = {
  accesibilidad: 'Accesibilidad',
  'tipo-aula': 'Tipo de aula',
  software: 'Software',
  'clases-dia': 'Clase de un día',
};

/** Una fila de la tabla, venga de la bandeja que venga. */
interface Fila extends DatosFilaSolicitud {
  clave: string;
  tipoSolicitud: Tipo;
  pendiente: boolean;
  /** Urgente o sin aula: va antes que las demás pendientes. */
  prioritaria: boolean;
  /** Para ordenar: cuándo llegó (pendientes) o cuándo se resolvió (resueltas). */
  orden: string;
  busqueda: (string | null | undefined)[];
  detalle: (onCambio: () => void) => React.ReactNode;
}

/** Todas las de software (sin filtrar por estado): el filtro de la tabla decide. */
const todasLasDeSoftware = () => obtenerSolicitudes();

/** Minúsculas y sin tildes, para que “calculo” encuentre “Cálculo”. */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function filaSoftware(s: SolicitudSoftwareDTO): Fila {
  const docente = formatearNombre(s.docente.nombre);
  return {
    clave: `software:${s.id}`,
    tipoSolicitud: 'software',
    pendiente: s.estado === 'PENDIENTE',
    prioritaria: false,
    orden: s.estado === 'PENDIENTE' ? s.fechaSolicitud : (s.fechaResolucion ?? s.fechaSolicitud),
    titulo: nombreConVersion(s),
    subtitulo: s.seccion ? `Para ${formatearSeccion(s.seccion)}` : undefined,
    quien: docente,
    tipo: ETIQUETA_TIPO.software,
    estado: ESTADO_SOLICITUD[s.estado],
    enviada: formatearDiaMes(s.fechaSolicitud),
    busqueda: [s.nombre, docente, s.seccion?.nombreCurso, s.seccion?.codigoCurso],
    detalle: (onCambio) => <DetalleSolicitudSoftware solicitud={s} onCambio={onCambio} />,
  };
}

function filaLaboratorio(s: SolicitudLaboratorioDTO): Fila {
  const docente = formatearNombre(s.docente.nombre);
  const curso = formatearNombre(s.curso.nombre);
  return {
    clave: `tipo-aula:${s.id}`,
    tipoSolicitud: 'tipo-aula',
    pendiente: s.estado === 'PENDIENTE',
    prioritaria: false,
    orden: s.estado === 'PENDIENTE' ? s.fechaSolicitud : (s.fechaResolucion ?? s.fechaSolicitud),
    titulo: `${curso} · Grupo ${s.grupo}`,
    subtitulo: PEDIDO_SENTIDO[s.sentido],
    quien: docente,
    tipo: ETIQUETA_TIPO['tipo-aula'],
    estado: ESTADO_SOLICITUD[s.estado],
    enviada: formatearDiaMes(s.fechaSolicitud),
    busqueda: [curso, s.curso.codigo, docente],
    detalle: (onCambio) => <DetalleSolicitudLaboratorio solicitud={s} onCambio={onCambio} />,
  };
}

function filaAccesibilidad(s: SolicitudAccesibilidadAdminDTO): Fila {
  const nombre = formatearNombre(s.alumno.nombre);
  return {
    clave: `accesibilidad:${s.id}`,
    tipoSolicitud: 'accesibilidad',
    pendiente: s.estado === 'PENDIENTE',
    prioritaria: false,
    orden: s.estado === 'PENDIENTE' ? s.fechaSolicitud : (s.fechaResolucion ?? s.fechaSolicitud),
    titulo: s.fechaFin ? 'Clases en el piso 1 (temporal)' : 'Clases en el piso 1',
    subtitulo: plural(s.secciones.length, 'clase', 'clases'),
    quien: `${nombre}${s.tipo === 'DOCENTE' ? ' (docente)' : ''}`,
    tipo: ETIQUETA_TIPO.accesibilidad,
    estado: ESTADO_SOLICITUD[s.estado],
    enviada: formatearDiaMes(s.fechaSolicitud),
    busqueda: [nombre, s.alumno.codigo, ...s.secciones.map((x) => x.nombreCurso)],
    detalle: (onCambio) => <DetalleDeclaracionAccesibilidad solicitud={s} onCambio={onCambio} />,
  };
}

function filaClase(c: ClaseEnFechaDTO, aprobadas: Map<string, number>): Fila {
  const pendiente = c.estado === 'PENDIENTE' || c.sinAula;
  const seccion = formatearSeccion({ nombreCurso: c.curso.nombre, codigoSeccion: c.codigoSeccion });
  return {
    clave: `clases-dia:${c.id}`,
    tipoSolicitud: 'clases-dia',
    pendiente,
    prioritaria: c.sinAula || c.urgente,
    orden: c.creadaEn,
    titulo: seccion,
    subtitulo: cuandoDeClase(c),
    quien: c.docente
      ? formatearNombre(c.docente)
      : c.pedidaPorDocente
        ? 'Sin docente'
        : 'Administración',
    tipo: TIPO_CLASE_FECHA[c.tipo],
    estado: c.sinAula
      ? { etiqueta: 'Sin aula', tono: 'peligro' }
      : c.urgente && c.estado === 'PENDIENTE'
        ? { etiqueta: 'Urgente', tono: 'peligro' }
        : ESTADO_CLASE_FECHA[c.estado],
    enviada: formatearDiaMes(c.creadaEn),
    busqueda: [seccion, c.curso.codigo, c.docente],
    detalle: (onCambio) => (
      <DetalleClaseEnFecha
        clase={c}
        aprobadasDelDocente={c.docente ? aprobadas.get(c.docente) : undefined}
        onCambio={onCambio}
      />
    ),
  };
}

/** Pendientes: lo urgente primero y luego lo que más espera. Resueltas: lo último primero. */
function ordenar(a: Fila, b: Fila): number {
  if (a.pendiente !== b.pendiente) return a.pendiente ? -1 : 1;
  if (a.pendiente) {
    if (a.prioritaria !== b.prioritaria) return a.prioritaria ? -1 : 1;
    return a.orden.localeCompare(b.orden);
  }
  return b.orden.localeCompare(a.orden);
}

/** El cuerpo de la tabla sin filas: sin pendientes es una buena noticia; con filtros, nada coincide. */
const SinFilas: React.FC<{ busqueda: string; filtrando: boolean; estado: FiltroEstado }> = ({
  busqueda,
  filtrando,
  estado,
}) => (
  <div role="status" className="flex flex-col items-center gap-1 px-4 py-10 text-center">
    {filtrando || estado !== 'PENDIENTES' ? (
      <>
        <p className="m-0 text-sm font-semibold text-saie-text">
          {busqueda
            ? 'Ninguna solicitud coincide con la búsqueda.'
            : estado === 'RESUELTAS'
              ? 'Aún no hay solicitudes resueltas de este tipo.'
              : 'Ninguna solicitud de este tipo.'}
        </p>
        <p className="m-0 text-sm text-saie-muted">Prueba con otra búsqueda u otro filtro.</p>
      </>
    ) : (
      <>
        <p className="m-0 inline-flex items-center gap-2 text-sm font-semibold text-saie-success-strong">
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
            <path d={ICONOS.checkCirculo} />
          </svg>
          No hay solicitudes por resolver
        </p>
        <p className="m-0 text-sm text-saie-muted">
          Cuando un docente o un alumno pida algo, aparecerá aquí.
        </p>
      </>
    )}
  </div>
);

/**
 * D-03: lo que piden las personas (accesibilidad, tipo de aula, software y clases de un día) en
 * una sola tabla, como “Alertas”: se filtra por tipo y estado, y cada fila se despliega con lo que
 * pasa si se aprueba, el motivo de quien lo pidió y las acciones. `?tipo=` abre con ese tipo.
 */
export const SolicitudesAdminPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const software = useCarga(todasLasDeSoftware, { clave: 'solicitudes' });
  const laboratorio = useCarga(obtenerSolicitudesLaboratorio, { clave: 'solicitudes-laboratorio' });
  const accesibilidad = useCarga(obtenerAccesibilidad, { clave: 'accesibilidad' });
  const clases = useCarga(obtenerClasesParaCoordinacion, { clave: 'clases-en-fecha-admin' });
  const fuentes = [software, laboratorio, accesibilidad, clases];

  const pedido = params.get('tipo') as Tipo | null;
  const filtroTipo: FiltroTipo = pedido && TIPOS.includes(pedido) ? pedido : 'TODOS';
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('PENDIENTES');
  const [busqueda, setBusqueda] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);

  function cambiarTipo(valor: string) {
    const siguientes = new URLSearchParams(params);
    if (valor === 'TODOS') siguientes.delete('tipo');
    else siguientes.set('tipo', valor);
    setParams(siguientes, { replace: true });
  }

  function recargarTodo() {
    invalidarCacheCarga(CLAVE_RESUMEN_SOLICITUDES);
    fuentes.forEach((f) => f.recargar());
  }

  const aprobadasPorDocente = new Map(
    (clases.datos?.porDocente ?? []).map((d) => [d.docente, d.total]),
  );
  const filas: Fila[] = [
    ...(accesibilidad.datos
      ? [...accesibilidad.datos.pendientes, ...accesibilidad.datos.aprobadas].map(filaAccesibilidad)
      : []),
    ...(laboratorio.datos
      ? [...laboratorio.datos.pendientes, ...laboratorio.datos.resueltas].map(filaLaboratorio)
      : []),
    ...(software.datos?.items ?? []).map(filaSoftware),
    ...(clases.datos
      ? [...clases.datos.sinAula, ...clases.datos.pendientes, ...clases.datos.proximas].map((c) =>
          filaClase(c, aprobadasPorDocente),
        )
      : []),
  ].sort(ordenar);

  const porEstado = filas.filter((f) =>
    filtroEstado === 'TODAS' ? true : filtroEstado === 'PENDIENTES' ? f.pendiente : !f.pendiente,
  );
  const texto = normalizar(busqueda.trim());
  const visibles = porEstado.filter(
    (f) =>
      (filtroTipo === 'TODOS' || f.tipoSolicitud === filtroTipo) &&
      (!texto || [f.titulo, ...f.busqueda].some((c) => c && normalizar(c).includes(texto))),
  );
  const cuantas = (t: Tipo) => porEstado.filter((f) => f.tipoSolicitud === t).length;
  const filtrando = filtroTipo !== 'TODOS' || texto !== '';
  const pendientes = filas.filter((f) => f.pendiente).length;

  const cargandoPrimera = fuentes.some((f) => f.cargando && !f.datos);
  const errores = fuentes.filter((f) => f.error);
  const cargando = fuentes.some((f) => f.cargando);

  const nombreEstado =
    filtroEstado === 'PENDIENTES' ? 'pendiente' : filtroEstado === 'RESUELTAS' ? 'resuelta' : '';
  const cifra = (n: number) =>
    nombreEstado
      ? plural(n, `solicitud ${nombreEstado}`, `solicitudes ${nombreEstado}s`)
      : plural(n, 'solicitud', 'solicitudes');

  return (
    <LayoutAdmin
      titulo="Solicitudes"
      subtitulo="Lo que piden docentes y alumnos y espera tu decisión"
      actualizar={{ onActualizar: recargarTodo, cargando }}
    >
      <FilaFiltros etiqueta="Filtrar solicitudes" className="items-center!">
        <CampoBusqueda
          className="min-w-0 flex-1 sm:min-w-64"
          etiqueta="Buscar solicitudes"
          placeholder="Buscar curso, docente o alumno"
          valor={busqueda}
          onCambiar={setBusqueda}
        />
        <Desplegable
          etiqueta="Tipo"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={filtroTipo}
          onCambiar={cambiarTipo}
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los tipos', detalle: porEstado.length },
            ...TIPOS.map((t) => ({ valor: t, etiqueta: ETIQUETA_TIPO[t], detalle: cuantas(t) })),
          ]}
        />
        <Desplegable
          etiqueta="Estado"
          etiquetaVisible={false}
          valorNeutro="PENDIENTES"
          valor={filtroEstado}
          onCambiar={(v) => setFiltroEstado(v as FiltroEstado)}
          className="[&_button]:min-w-44"
          opciones={[
            { valor: 'PENDIENTES', etiqueta: 'Pendientes', detalle: pendientes },
            { valor: 'RESUELTAS', etiqueta: 'Resueltas', detalle: filas.length - pendientes },
            { valor: 'TODAS', etiqueta: 'Todas', detalle: filas.length },
          ]}
        />
        <BotonQuitarFiltros
          visible={filtrando || filtroEstado !== 'PENDIENTES'}
          onQuitar={() => {
            cambiarTipo('TODOS');
            setFiltroEstado('PENDIENTES');
            setBusqueda('');
          }}
        />
        {/* Ancho fijo: que “1 de 12 solicitudes pendientes” no achique el buscador al filtrar. */}
        <p
          role="status"
          className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-52 sm:text-right"
        >
          {/* Mientras carga no hay cifra: “0 solicitudes” sería falso. */}
          {cargandoPrimera
            ? ''
            : filtrando
              ? `${visibles.length} de ${cifra(porEstado.length)}`
              : cifra(porEstado.length)}
        </p>
      </FilaFiltros>

      {errores.map((f, i) => (
        <AvisoError key={i} mensaje={f.error!} onReintentar={f.recargar} />
      ))}

      {cargandoPrimera ? (
        <EsqueletoCarga
          texto="Cargando solicitudes…"
          forma="tabla"
          columnas="grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_10rem_8rem_5rem_5rem]"
          celdas={5}
        />
      ) : (
        <ZonaActualizable actualizando={cargando}>
          <div className="overflow-hidden rounded-xl border border-saie-divider bg-white">
            <CabeceraSolicitudes />
            {visibles.length > 0 ? (
              <ul aria-label="Solicitudes" className="m-0 list-none p-0">
                {visibles.map((f) => (
                  <FilaSolicitud
                    key={f.clave}
                    {...f}
                    abierta={abierta === f.clave}
                    onAlternar={() => setAbierta(abierta === f.clave ? null : f.clave)}
                  >
                    {f.detalle(recargarTodo)}
                  </FilaSolicitud>
                ))}
              </ul>
            ) : (
              <SinFilas busqueda={busqueda.trim()} filtrando={filtrando} estado={filtroEstado} />
            )}
          </div>
        </ZonaActualizable>
      )}
    </LayoutAdmin>
  );
};

export default SolicitudesAdminPage;
