import BuscarMejorAula from '../../components/admin/BuscarMejorAula';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PARAMS_SECCIONES, RUTAS, VALOR_EDITAR_HORARIO } from '../../config/rutas';
import { ICONOS } from '../../components/ui/iconos';
import { BotonEnlace } from '../../components/ui/BotonEnlace';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import ActivacionSeccion from '../../components/admin/datos/ActivacionSeccion';
import AlumnosSeccion from '../../components/admin/datos/AlumnosSeccion';
import NuevaSeccion from '../../components/admin/datos/NuevaSeccion';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { EstadoAsignacion } from '../../components/ui/EstadoAsignacion';
import { Paginador } from '../../components/ui/Paginador';
import { FiltrosActivos } from '../../components/ui/FiltrosActivos';
import type { FiltroActivo } from '../../components/ui/FiltrosActivos';
import { Boton } from '../../components/ui/Boton';
import { ResumenErrores } from '../../components/ui/ResumenErrores';
import { admiteVersionMinima } from '../../utils/catalogoSoftware';
import { CabeceraTabla, TablaDatos } from '../../components/ui/TablaDatos';
import { CLASE_PIE_DRAWER, Drawer } from '../../components/ui/Drawer';
import { BotonFila, FilaClicable } from '../../components/ui/FilaClicable';
import { navegacionDeLista } from '../../utils/navegacionDetalle';
import { useAvisos } from '../../components/ui/useAvisos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../../components/ui/campos';
import { useAccion } from '../../hooks/useAccion';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { useCarga } from '../../hooks/useCarga';
import { usePeriodoFiltro } from '../../hooks/usePeriodoFiltro';
import SelectorPeriodo from '../../components/admin/SelectorPeriodo';
import EditorHorarioSeccion from '../../components/admin/EditorHorarioSeccion';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import {
  editarSeccion,
  obtenerCatalogoActivo,
  obtenerDocentes,
  obtenerSecciones,
} from '../../services/admin';
import type { DocenteParaAsignarDTO } from '../../services/admin';
import type {
  CambiosSeccion,
  ComparacionVersion,
  ResultadoEdicionSeccionDTO,
  SeccionAdminDTO,
  SoftwareDTO,
  TipoEspacio,
} from '../../types/admin';
import { formatearFechaCorta } from '../../utils/fechas';
import {
  formatearBloqueHorario,
  formatearEspacios,
  formatearNombre,
  formatearSeccion,
} from '../../utils/etiquetas';
import { etiquetaTipoEspacio } from '../../utils/diccionarios';
import {
  aFranjas,
  aFranjasEditables,
  idCampoFranja,
  mensajeGuardadoSeccion,
  mismasFranjas,
  textoFranja,
  validarFranjas,
} from '../../utils/franjasSeccion';
import type { FranjaEditable } from '../../utils/franjasSeccion';
import { HistorialRecienteSeccion } from '../../components/admin/HistorialRecienteSeccion';
import { CandidatosSeccion } from '../../components/admin/CandidatosSeccion';
import { fraseMotivoEscalamiento } from '../../utils/admin';
import { reintentarSeccion } from '../../services/admin';
import type { EstadoSeccion, PendienteSeccion } from '../../types/admin';

/** B-04: los estados del filtro, en el orden en que importan a Coordinación. */
const ESTADOS: { valor: EstadoSeccion; etiqueta: string }[] = [
  { valor: 'EN_REVISION', etiqueta: 'En revisión' },
  { valor: 'SIN_HORARIO', etiqueta: 'Sin horario' },
  { valor: 'SIN_ASIGNAR', etiqueta: 'Sin asignar' },
  { valor: 'CON_AULA', etiqueta: 'Con aula' },
  { valor: 'INACTIVA', etiqueta: 'Inactivas' },
];
const esEstado = (v: string | null): v is EstadoSeccion => ESTADOS.some((e) => e.valor === v);

/** A-03: lo que le falta a una sección, con el mismo texto que los avisos del estado del periodo. */
const PENDIENTES: { valor: PendienteSeccion; etiqueta: string }[] = [
  { valor: 'SIN_DOCENTE', etiqueta: 'Sin docente' },
  { valor: 'SIN_MATRICULAS', etiqueta: 'Sin alumnos' },
  { valor: 'LABORATORIO_SIN_SOFTWARE', etiqueta: 'Laboratorio sin software' },
];
const esPendiente = (v: string | null): v is PendienteSeccion =>
  PENDIENTES.some((p) => p.valor === v);

const COMPARACIONES: { valor: ComparacionVersion; etiqueta: string }[] = [
  { valor: 'CUALQUIERA', etiqueta: 'Cualquier versión' },
  { valor: 'MINIMA', etiqueta: 'Versión mínima o superior' },
  { valor: 'EXACTA', etiqueta: 'Versión exacta' },
];

/** Tamaño de página recordado entre visitas (Issue 4.38). */
const CLAVE_TAMANO_PAGINA = 'saie:secciones:tamanoPagina';
const TAMANOS_PAGINA = [25, 50, 100, 200];
const TAMANO_POR_DEFECTO = 50;

function leerTamanoPagina(): number {
  try {
    const valor = Number(window.localStorage.getItem(CLAVE_TAMANO_PAGINA));
    return TAMANOS_PAGINA.includes(valor) ? valor : TAMANO_POR_DEFECTO;
  } catch {
    return TAMANO_POR_DEFECTO;
  }
}

function guardarTamanoPagina(tamano: number): void {
  try {
    window.localStorage.setItem(CLAVE_TAMANO_PAGINA, String(tamano));
  } catch {
    // Sin almacenamiento (modo privado, bloqueado): se usa el tamaño solo en esta visita.
  }
}

/** El estado de la asignación en lenguaje llano: lo que le importa a quien coordina. */
function EtiquetaEstado({ seccion }: { seccion: SeccionAdminDTO }): React.ReactNode {
  return (
    <EstadoAsignacion
      estado={seccion.asignacion?.estado}
      cantidadEspacios={seccion.asignacion?.espacios.length ?? 0}
    />
  );
}

/** La fila de una sección en la tabla de escritorio. */
/** T-08: toda la fila abre el detalle; el nombre es el botón para el teclado. */
const FilaSeccion: React.FC<{
  seccion: SeccionAdminDTO;
  onVer: (s: SeccionAdminDTO) => void;
  seleccionada?: boolean;
}> = ({ seccion, onVer, seleccionada = false }) => (
  <FilaClicable onAbrir={() => onVer(seccion)} seleccionada={seleccionada}>
    <td className="px-4 py-3">
      <BotonFila onAbrir={() => onVer(seccion)}>{formatearSeccion(seccion)}</BotonFila>
      <span className="saie-codigo block text-sm text-saie-muted">{seccion.codigoCurso}</span>
    </td>
    <td className="px-4 py-3">{etiquetaTipoEspacio(seccion.tipoEspacioRequerido)}</td>
    <td className="px-4 py-3">
      {seccion.asignacion?.espacios.length ? (
        <span className="font-medium text-saie-text">
          {formatearEspacios(seccion.asignacion.espacios)}
        </span>
      ) : (
        <span className="text-saie-muted">—</span>
      )}
    </td>
    <td className="px-4 py-3">
      {seccion.docente?.nombre ? (
        formatearNombre(seccion.docente.nombre)
      ) : (
        <span className="text-saie-muted">—</span>
      )}
    </td>
    <td className="px-4 py-3 text-center tabular-nums">{seccion.alumnosMatriculados}</td>
    <td className="px-4 py-3">
      <EtiquetaEstado seccion={seccion} />
    </td>
  </FilaClicable>
);

/** La tarjeta de una sección en móvil (una tabla de siete columnas no cabe a 320 px). */
const TarjetaSeccion: React.FC<{
  seccion: SeccionAdminDTO;
  onVer: (s: SeccionAdminDTO) => void;
}> = ({ seccion, onVer }) => (
  <article
    aria-label={formatearSeccion(seccion)}
    className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4"
  >
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="m-0 text-base font-bold text-saie-text">{formatearSeccion(seccion)}</h3>
        <p className="saie-codigo m-0 text-sm text-saie-muted">{seccion.codigoCurso}</p>
      </div>
      <EtiquetaEstado seccion={seccion} />
    </header>
    <dl className="m-0 grid grid-cols-2 gap-2 text-sm">
      <div>
        <dt className="text-sm text-saie-muted">Aula</dt>
        <dd className="m-0 font-medium text-saie-text">
          {seccion.asignacion?.espacios.length
            ? formatearEspacios(seccion.asignacion.espacios)
            : '—'}
        </dd>
      </div>
      <div>
        <dt className="text-sm text-saie-muted">Alumnos</dt>
        <dd className="m-0 font-medium text-saie-text">{seccion.alumnosMatriculados}</dd>
      </div>
      <div>
        <dt className="text-sm text-saie-muted">Docente</dt>
        <dd className="m-0 font-medium text-saie-text">
          {seccion.docente?.nombre ? formatearNombre(seccion.docente.nombre) : '—'}
        </dd>
      </div>
      <div>
        <dt className="text-sm text-saie-muted">Tipo</dt>
        <dd className="m-0 font-medium text-saie-text">
          {etiquetaTipoEspacio(seccion.tipoEspacioRequerido)}
        </dd>
      </div>
    </dl>
    <div className="flex justify-end">
      <Boton variante="fantasma" tamano="sm" onClick={() => onVer(seccion)}>
        Ver detalle <span className="sr-only">de {formatearSeccion(seccion)}</span>
      </Boton>
    </div>
  </article>
);

/** ¿El software marcado en el formulario es el mismo que ya exige la sección? */
function mismoSoftware(
  elegidos: Record<string, ComparacionVersion>,
  actuales: SeccionAdminDTO['softwareRequerido'],
): boolean {
  const ids = Object.keys(elegidos);
  return (
    ids.length === actuales.length && actuales.every((s) => elegidos[s.id] === s.comparacionVersion)
  );
}

/** Formulario de edición: tipo de aula, docente, software requerido (Issue 4.31) y horario (4.62). */
const FormularioSeccion: React.FC<{
  seccion: SeccionAdminDTO;
  docentes: DocenteParaAsignarDTO[];
  catalogo: SoftwareDTO[];
  onGuardado: (resultado: ResultadoEdicionSeccionDTO) => void;
  onCancelar: () => void;
  /** Avisa al drawer si hay cambios sin guardar, para pedir confirmación al cerrarlo. */
  onCambiosPendientes?: (hay: boolean) => void;
}> = ({ seccion, docentes, catalogo, onGuardado, onCancelar, onCambiosPendientes }) => {
  const [tipo, setTipo] = useState<TipoEspacio>(seccion.tipoEspacioRequerido);
  const [docenteId, setDocenteId] = useState<string>(seccion.docente?.id ?? '');
  const [busqueda, setBusqueda] = useState('');
  const [elegidos, setElegidos] = useState<Record<string, ComparacionVersion>>(() =>
    Object.fromEntries(seccion.softwareRequerido.map((s) => [s.id, s.comparacionVersion])),
  );
  const [franjas, setFranjas] = useState<FranjaEditable[]>(() =>
    aFranjasEditables(seccion.horarios),
  );
  /** Issue 4.62: los errores del horario se muestran al intentar guardar y luego al corregir. */
  const [validarHorario, setValidarHorario] = useState(false);
  const erroresFranjas = useMemo(
    () => (validarHorario ? validarFranjas(franjas) : {}),
    [franjas, validarHorario],
  );
  const horarioCambiado = !mismasFranjas(franjas, seccion.horarios);
  const { ejecutar } = useAccion();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Issue 3.41: error del tipo de espacio y resumen al intentar guardar. */
  const [errorTipo, setErrorTipo] = useState<string | null>(null);
  const [resumenVisible, setResumenVisible] = useState(false);
  const validarTipo = (t: TipoEspacio, software: Record<string, ComparacionVersion>) =>
    t === 'AULA_TEORICA' && Object.keys(software).length > 0
      ? 'Un aula teórica no tiene software: elige «Laboratorio» o quita el software marcado.'
      : null;

  const hayCambios =
    tipo !== seccion.tipoEspacioRequerido ||
    docenteId !== (seccion.docente?.id ?? '') ||
    !mismoSoftware(elegidos, seccion.softwareRequerido) ||
    horarioCambiado;

  useEffect(() => {
    onCambiosPendientes?.(hayCambios);
    return () => onCambiosPendientes?.(false);
  }, [hayCambios, onCambiosPendientes]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return catalogo;
    return catalogo.filter((s) => s.nombre.toLowerCase().includes(q));
  }, [catalogo, busqueda]);

  const alternar = (id: string) => {
    setElegidos((actual) => {
      const copia = { ...actual };
      if (copia[id]) delete copia[id];
      else copia[id] = 'CUALQUIERA';
      return copia;
    });
  };

  const guardar = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (guardando) return;
    const errorEncontrado = validarTipo(tipo, elegidos);
    setErrorTipo(errorEncontrado);
    const erroresHorario = validarFranjas(franjas);
    setValidarHorario(true);
    const primeraFranjaConError = franjas.find((f) => erroresHorario[f.clave]);
    if (errorEncontrado || primeraFranjaConError) {
      setResumenVisible(true);
      document
        .getElementById(
          errorEncontrado
            ? `tipo-seccion-${seccion.id}`
            : idCampoFranja(`horario-${seccion.id}`, primeraFranjaConError!.clave),
        )
        ?.focus();
      return;
    }
    setResumenVisible(false);
    setGuardando(true);
    setError(null);
    const cambios: CambiosSeccion = {
      tipoEspacioRequerido: tipo,
      docenteId: docenteId === '' ? null : docenteId,
      softwareRequerido: Object.entries(elegidos).map(([softwareId, comparacionVersion]) => ({
        softwareId,
        comparacionVersion,
      })),
      // Solo se envía si cambió: así un cambio de docente no dispara una reasignación.
      ...(horarioCambiado && { horarios: aFranjas(franjas) }),
    };
    // El error se muestra en línea, dentro del formulario.
    const resultado = await ejecutar(() => editarSeccion(seccion.id, cambios), {
      avisarError: false,
    });
    setGuardando(false);
    if (resultado?.ok) onGuardado(resultado.valor);
    else if (resultado) setError(resultado.error);
  };

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Campo etiqueta="Tipo de espacio que necesita">
            <select
              id={`tipo-seccion-${seccion.id}`}
              value={tipo}
              onChange={(e) => {
                const nuevo = e.target.value as TipoEspacio;
                setTipo(nuevo);
                if (errorTipo) setErrorTipo(validarTipo(nuevo, elegidos));
              }}
              onBlur={() => setErrorTipo(validarTipo(tipo, elegidos))}
              aria-invalid={errorTipo ? true : undefined}
              aria-describedby={errorTipo ? `tipo-seccion-${seccion.id}-error` : undefined}
              className={CLASE_CAMPO}
            >
              <option value="AULA_TEORICA">Aula teórica</option>
              <option value="LABORATORIO">Laboratorio</option>
            </select>
          </Campo>
          {errorTipo && (
            <p
              id={`tipo-seccion-${seccion.id}-error`}
              className="m-0 text-sm font-medium text-saie-danger"
            >
              {errorTipo}
            </p>
          )}
        </div>

        <Campo etiqueta="Docente">
          <select
            value={docenteId}
            onChange={(e) => setDocenteId(e.target.value)}
            className={CLASE_CAMPO}
          >
            <option value="">Sin asignar</option>
            {docentes.map((d) => (
              <option key={d.id} value={d.id}>
                {formatearNombre(d.nombre)} ({d.codigoDocente})
              </option>
            ))}
          </select>
        </Campo>
      </div>

      <EditorHorarioSeccion
        idBase={`horario-${seccion.id}`}
        franjas={franjas}
        onCambiar={setFranjas}
        errores={erroresFranjas}
        deshabilitado={guardando}
      />

      <fieldset className="m-0 flex flex-col gap-2">
        <legend className={CLASE_ETIQUETA}>Software que exige la sección</legend>
        <p className="m-0 text-sm text-saie-muted">
          Marca lo que el laboratorio debe tener instalado. La asignación automática solo elige un
          laboratorio que cumpla con todo lo listado.
        </p>
        <input
          type="search"
          placeholder="Buscar software…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className={`${CLASE_CAMPO} sticky top-0 z-10`}
          aria-label="Buscar software del catálogo"
        />
        <ul className="m-0 list-none rounded-xl border border-saie-divider bg-white p-2">
          {filtrados.length === 0 && (
            <li className="p-3 text-sm text-saie-muted">No hay software que coincida.</li>
          )}
          {filtrados.map((s) => {
            const marcado = Boolean(elegidos[s.id]);
            return (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-2 border-b border-saie-divider py-1.5 last:border-b-0"
              >
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 text-sm text-saie-text">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-saie-primary"
                    checked={marcado}
                    onChange={() => alternar(s.id)}
                  />
                  <span>
                    {s.nombre}
                    {s.version ? ` ${s.version}` : ''}
                  </span>
                </label>
                {marcado && (
                  <select
                    value={elegidos[s.id]}
                    aria-label={`Regla de versión para ${s.nombre}`}
                    onChange={(e) =>
                      setElegidos((actual) => ({
                        ...actual,
                        [s.id]: e.target.value as ComparacionVersion,
                      }))
                    }
                    className="min-h-11 rounded-lg border border-saie-border bg-white px-2 py-1 text-sm"
                  >
                    {COMPARACIONES.map((c) => (
                      <option
                        key={c.valor}
                        value={c.valor}
                        // Spec 08 §3: «mínima» solo con versiones numéricas (3.11, 2024.1).
                        disabled={c.valor === 'MINIMA' && !admiteVersionMinima(s.version ?? '')}
                      >
                        {c.etiqueta}
                        {c.valor === 'MINIMA' && !admiteVersionMinima(s.version ?? '')
                          ? ' (no aplica a esta versión)'
                          : ''}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      {resumenVisible && (errorTipo || Object.keys(erroresFranjas).length > 0) && (
        <ResumenErrores
          errores={[
            ...(errorTipo
              ? [
                  {
                    idCampo: `tipo-seccion-${seccion.id}`,
                    etiqueta: 'Tipo de espacio que necesita',
                    mensaje: errorTipo,
                  },
                ]
              : []),
            ...franjas.flatMap((f, i) =>
              erroresFranjas[f.clave]
                ? [
                    {
                      idCampo: idCampoFranja(`horario-${seccion.id}`, f.clave),
                      etiqueta: `Franja ${i + 1} (${textoFranja(f)})`,
                      mensaje: erroresFranjas[f.clave],
                    },
                  ]
                : [],
            ),
          ]}
        />
      )}
      {error && <Aviso tono="error">{error}</Aviso>}

      {/* T-13: al pie, a la derecha: «Cancelar» y luego el envío. */}
      <div className={`${CLASE_PIE_DRAWER} flex flex-wrap items-center justify-end gap-3`}>
        {hayCambios && (
          <BadgeEstado tono="advertencia" className="mr-auto">
            Cambios sin guardar
          </BadgeEstado>
        )}
        <Boton variante="cancelar" tamano="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="sm" cargando={guardando} textoCargando="Guardando…">
          Guardar cambios
        </Boton>
      </div>
    </form>
  );
};

/**
 * Issue 4.31 — gestión individual de secciones.
 *
 * Hasta ahora las secciones solo se manageban por carga masiva. Aquí se ven una por una con su
 * aula, su docente y el software que exigen, y se pueden editar sin reimportar el CSV.
 */
/**
 * B-05: el bloque de una sección en revisión: el motivo redactado, desde cuándo, dónde podría ir
 * (laboratorios) y «Reintentar».
 */
const EnRevision: React.FC<{
  seccion: SeccionAdminDTO;
  puedeReintentar: boolean;
  onReintentado: (texto: string, tono: 'exito' | 'info') => void;
}> = ({ seccion, puedeReintentar, onReintentado }) => {
  const { ejecutar, cargando } = useAccion();
  const asignacion = seccion.asignacion!;
  const reintentar = async () => {
    const resultado = await ejecutar(() => reintentarSeccion(seccion.id), { avisarError: true });
    if (resultado?.ok) {
      const r = resultado.valor.resultados[0];
      if (r?.estado === 'VIGENTE') onReintentado('La sección quedó asignada.', 'exito');
      else if (r?.motivoEscalamiento === asignacion.motivoEscalamiento) {
        onReintentado('Sigue en revisión: nada cambió desde el último intento.', 'info');
      } else onReintentado('Sigue en revisión, ahora por otro motivo.', 'info');
    }
  };
  return (
    <section
      aria-label="Por qué está en revisión"
      className="flex flex-col gap-2 rounded-xl border border-saie-warning-strong/30 bg-saie-warning-soft p-4 text-sm"
    >
      <p className="m-0 font-semibold text-saie-text">
        En revisión desde el {formatearFechaCorta(asignacion.fechaAsignacion)}
      </p>
      <p className="m-0 text-saie-text">
        {fraseMotivoEscalamiento({
          motivoEscalamiento: asignacion.motivoEscalamiento,
          seccion: {
            alumnosMatriculados: seccion.alumnosMatriculados,
            tipoEspacioRequerido: seccion.tipoEspacioRequerido,
            softwareRequerido: seccion.softwareRequerido,
            horarios: seccion.horarios,
          },
        })}
      </p>
      {seccion.tipoEspacioRequerido === 'LABORATORIO' && (
        <CandidatosSeccion seccionId={seccion.id} conInstalar={false} />
      )}
      {puedeReintentar && (
        <div>
          <Boton tamano="sm" onClick={reintentar} cargando={cargando} textoCargando="Reintentando…">
            Reintentar
          </Boton>
        </div>
      )}
    </section>
  );
};

export const SeccionesAdmin: React.FC = () => {
  const [params, setParams] = useSearchParams();
  // Un enlace puede traer la búsqueda ya puesta (`?buscar=DEMO001`), p. ej. desde «Datos
  // incompletos» del Inicio: así la sección enlazada queda en la primera página.
  const [texto, setTexto] = useState(() => params.get(PARAMS_SECCIONES.buscar) ?? '');
  const [tipo, setTipo] = useState<'TODOS' | TipoEspacio>('TODOS');
  // B-04: el estado vive en la URL (`?estado=EN_REVISION`), así otras pantallas enlazan al filtro.
  const valorEstado = params.get(PARAMS_SECCIONES.estado);
  const estado: 'TODOS' | EstadoSeccion = esEstado(valorEstado) ? valorEstado : 'TODOS';
  // A-03: lo que le falta también vive en la URL (`?pendiente=SIN_DOCENTE`).
  const valorPendiente = params.get(PARAMS_SECCIONES.pendiente);
  const pendiente: 'TODOS' | PendienteSeccion = esPendiente(valorPendiente)
    ? valorPendiente
    : 'TODOS';
  const filtroPeriodo = usePeriodoFiltro();
  const periodo = filtroPeriodo.periodo;
  const [pagina, setPagina] = useState(1);
  const [tamanoPagina, setTamanoPagina] = useState(leerTamanoPagina);
  // El detalle abierto vive en la URL (`?seccion=<id>`): «Atrás» lo cierra y el enlace se comparte (Issue 4.51).
  const detalle = useDetalleEnUrl(PARAMS_SECCIONES.seccion);
  const seleccionadaId = detalle.valor;
  const [editando, setEditando] = useState(false);
  // `?editar=horario` abre la edición en cuanto la sección carga (una sola vez y solo si el rol
  // puede editarla): Coordinación llega directo a agregar el horario que falta.
  const [editarAlCargar, setEditarAlCargar] = useState(
    () => params.get(PARAMS_SECCIONES.editar) === VALOR_EDITAR_HORARIO,
  );
  const [cambiosPendientes, setCambiosPendientes] = useState(false);
  /** Issue 4.62: avisos del último guardado (choque de docente…): quedan a la vista en el detalle. */
  const [advertencias, setAdvertencias] = useState<string[]>([]);
  const { mostrar } = useAvisos();

  // Se espera una pausa al escribir para no pedir al servidor una vez por tecla (Issue 4.41).
  const textoDiferido = useValorDiferido(texto);

  const cargar = useCallback(async () => {
    return obtenerSecciones({
      q: textoDiferido.trim() || undefined,
      tipo: tipo === 'TODOS' ? undefined : tipo,
      estado: estado === 'TODOS' ? undefined : estado,
      pendiente: pendiente === 'TODOS' ? undefined : pendiente,
      periodo: periodo || undefined,
      pagina,
      limite: tamanoPagina,
    });
  }, [textoDiferido, tipo, estado, pendiente, periodo, pagina, tamanoPagina]);

  const {
    datos,
    cargando: cargandoDatos,
    error,
    recargar,
    deOtraConsulta,
  } = useCarga(cargar, {
    clave: `secciones:${textoDiferido.trim()}|${tipo}|${estado}|${pendiente}|${periodo}|${pagina}|${tamanoPagina}`,
    // Se espera a saber cuál es el vigente para no pedir el listado dos veces.
    habilitado: filtroPeriodo.listo,
  });
  // Mientras no se sabe el periodo vigente tampoco hay datos: es carga, no «sin resultados».
  const cargando = cargandoDatos || !filtroPeriodo.listo;
  // Docentes y catálogo solo hacen falta al editar: no se piden hasta abrir la edición (Issue 3.49).
  const docentes = useCarga(obtenerDocentes, { clave: 'docentes', habilitado: editando });
  const catalogo = useCarga(obtenerCatalogoActivo, {
    clave: 'catalogo-activo',
    habilitado: editando,
  });

  /** El listado vacío es una referencia estable: si no, invalidaría los `useMemo` de abajo. */
  const secciones = useMemo(() => datos?.items ?? [], [datos]);
  /** Total real de la consulta (no solo de la página): lo devuelve el backend. */
  const total = datos?.total ?? 0;

  // Al filtrar se vuelve a la página 1: la página anterior puede no existir con el filtro nuevo.
  const cambiarTexto = (valor: string) => {
    setTexto(valor);
    setPagina(1);
  };
  const cambiarTipo = (valor: 'TODOS' | TipoEspacio) => {
    setTipo(valor);
    setPagina(1);
  };
  const cambiarEstado = (valor: 'TODOS' | EstadoSeccion) => {
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        if (valor === 'TODOS') siguiente.delete(PARAMS_SECCIONES.estado);
        else siguiente.set(PARAMS_SECCIONES.estado, valor);
        return siguiente;
      },
      { replace: true },
    );
    setPagina(1);
  };
  const cambiarPendiente = (valor: 'TODOS' | PendienteSeccion) => {
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        if (valor === 'TODOS') siguiente.delete(PARAMS_SECCIONES.pendiente);
        else siguiente.set(PARAMS_SECCIONES.pendiente, valor);
        return siguiente;
      },
      { replace: true },
    );
    setPagina(1);
  };
  const conteos = datos?.conteos;
  const restablecerPeriodo = () => {
    filtroPeriodo.restablecer();
    setPagina(1);
  };
  const limpiarFiltros = () => {
    setTexto('');
    setTipo('TODOS');
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev);
        siguiente.delete(PARAMS_SECCIONES.estado);
        siguiente.delete(PARAMS_SECCIONES.pendiente);
        return siguiente;
      },
      { replace: true },
    );
    filtroPeriodo.restablecer();
    setPagina(1);
  };
  const filtrosActivos: FiltroActivo[] = [
    ...(texto.trim()
      ? [{ id: 'q', etiqueta: 'Búsqueda', valor: texto.trim(), onQuitar: () => cambiarTexto('') }]
      : []),
    ...(tipo !== 'TODOS'
      ? [
          {
            id: 'tipo',
            etiqueta: 'Tipo de espacio',
            valor: etiquetaTipoEspacio(tipo),
            onQuitar: () => cambiarTipo('TODOS'),
          },
        ]
      : []),
    ...(estado !== 'TODOS'
      ? [
          {
            id: 'estado',
            etiqueta: 'Estado',
            valor: ESTADOS.find((e) => e.valor === estado)?.etiqueta ?? estado,
            onQuitar: () => cambiarEstado('TODOS'),
          },
        ]
      : []),
    ...(pendiente !== 'TODOS'
      ? [
          {
            id: 'pendiente',
            etiqueta: 'Le falta',
            valor: PENDIENTES.find((p) => p.valor === pendiente)?.etiqueta ?? pendiente,
            onQuitar: () => cambiarPendiente('TODOS'),
          },
        ]
      : []),
    ...(filtroPeriodo.cambiado
      ? [
          {
            id: 'periodo',
            etiqueta: 'Periodo',
            valor: filtroPeriodo.valor,
            onQuitar: restablecerPeriodo,
          },
        ]
      : []),
  ];
  const cambiarTamanoPagina = (tamano: number) => {
    setTamanoPagina(tamano);
    guardarTamanoPagina(tamano);
    setPagina(1);
  };

  /**
   * La sección abierta se deriva del listado: así siempre muestra los datos frescos de la
   * última carga, sin necesitar un efecto que sincronice estados.
   */
  const seleccionada = useMemo(
    () => secciones.find((s) => s.id === seleccionadaId) ?? null,
    [secciones, seleccionadaId],
  );

  // Se ajusta durante el render (no en un efecto) y se consume una sola vez: si la sección no
  // llegó en el listado, no se abre en edición otra que se elija después.
  if (editarAlCargar && !cargando && datos !== null) {
    setEditarAlCargar(false);
    if (seleccionada && seleccionada.camposEditables.length > 0) setEditando(true);
  }

  const abrirDetalle = (seccion: SeccionAdminDTO) => {
    detalle.abrir(seccion.id);
    setEditando(false);
    setAdvertencias([]);
  };

  // Un enlace con una sección que no existe (o ya no está en el periodo) se explica, no rompe la pantalla.
  // Con filtros activos no se avisa: la sección puede existir y solo estar fuera de la búsqueda.
  const sinFiltros =
    texto === '' && tipo === 'TODOS' && estado === 'TODOS' && !filtroPeriodo.cambiado;
  // Solo se afirma que no existe si el listado completo cabe en la página cargada: si hay más
  // páginas, la sección puede estar en otra.
  const detalleNoEncontrado =
    seleccionadaId !== null &&
    datos !== null &&
    !cargando &&
    seleccionada === null &&
    sinFiltros &&
    total <= secciones.length;

  const manejarGuardado = (resultado: ResultadoEdicionSeccionDTO) => {
    setEditando(false);
    setAdvertencias(resultado.advertencias ?? []);
    recargar();
    const { tono, texto } = mensajeGuardadoSeccion(resultado);
    mostrar(tono, texto);
  };

  const lista =
    secciones.length === 0 ? (
      <EstadoVacio
        titulo="Sin secciones"
        icono={ICONOS.libro}
        descripcion="Cuando se carguen cursos y secciones, aparecerán aquí."
        accion={
          <BotonEnlace to={RUTAS.cargaAdmin} variante="secundario" tamano="sm">
            Ir a Carga de datos
          </BotonEnlace>
        }
      />
    ) : (
      // Tabla desde `lg` y tarjetas por debajo, resueltas con CSS para que no haya parpadeo (Issue 3.54).
      <>
        <div className="hidden lg:block">
          <TablaDatos etiqueta="Listado de secciones">
            <CabeceraTabla columnas={['Sección', 'Tipo', 'Aula', 'Docente', 'Alumnos', 'Estado']} />
            <tbody>
              {secciones.map((s) => (
                <FilaSeccion
                  key={s.id}
                  seccion={s}
                  onVer={abrirDetalle}
                  seleccionada={s.id === seleccionadaId}
                />
              ))}
            </tbody>
          </TablaDatos>
        </div>
        <ul
          className="m-0 flex list-none flex-col gap-3 p-0 lg:hidden"
          aria-label="Listado de secciones"
        >
          {secciones.map((s) => (
            <li key={s.id}>
              <TarjetaSeccion seccion={s} onVer={abrirDetalle} />
            </li>
          ))}
        </ul>
      </>
    );

  return (
    <LayoutAdmin
      titulo="Secciones"
      subtitulo="Cada curso del periodo, su aula asignada y el software que exige."
      actualizar={{ onActualizar: recargar, cargando: cargando }}
      // DA-02: crear una sección sin CSV; al crearla se abre su detalle.
      acciones={
        <NuevaSeccion
          onCreada={(nueva, avisos) => {
            mostrar('exito', `Se creó ${formatearSeccion(nueva)}.`);
            setAdvertencias(avisos);
            cambiarTexto(nueva.codigoCurso);
            detalle.abrir(nueva.id);
          }}
        />
      }
    >
      <section aria-label="Filtros de secciones" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="Buscar sección">
            <input
              type="search"
              placeholder="Ej. 2020101 o Cálculo"
              value={texto}
              onChange={(e) => cambiarTexto(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            />
          </Campo>
          <Campo etiqueta="Tipo de espacio">
            <select
              value={tipo}
              onChange={(e) => cambiarTipo(e.target.value as 'TODOS' | TipoEspacio)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODOS">Todos</option>
              <option value="AULA_TEORICA">Aulas teóricas</option>
              <option value="LABORATORIO">Laboratorios</option>
            </select>
          </Campo>
          <Campo etiqueta="Estado">
            <select
              value={estado}
              onChange={(e) => cambiarEstado(e.target.value as 'TODOS' | EstadoSeccion)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODOS">Todos</option>
              {ESTADOS.map((e) => (
                <option key={e.valor} value={e.valor}>
                  {e.etiqueta}
                  {conteos ? ` (${conteos[e.valor]})` : ''}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Le falta">
            <select
              value={pendiente}
              onChange={(e) => cambiarPendiente(e.target.value as 'TODOS' | PendienteSeccion)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODOS">Nada en particular</option>
              {PENDIENTES.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.etiqueta}
                </option>
              ))}
            </select>
          </Campo>
          <SelectorPeriodo
            filtro={{
              ...filtroPeriodo,
              elegir: (valor) => {
                filtroPeriodo.elegir(valor);
                setPagina(1);
              },
            }}
          />
        </div>
        <FiltrosActivos filtros={filtrosActivos} onLimpiar={limpiarFiltros} />
        <p className="m-0 text-sm text-saie-muted" aria-live="polite">
          {total} {total === 1 ? 'sección' : 'secciones'}
          {/* B-04: cuántas hay en cada estado; las que esperan algo, primero. */}
          {conteos &&
            estado === 'TODOS' &&
            ESTADOS.filter((e) => conteos[e.valor] > 0)
              .map((e) => ` · ${conteos[e.valor]} ${e.etiqueta.toLowerCase()}`)
              .join('')}
        </p>
      </section>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {detalleNoEncontrado && (
        <Aviso tono="advertencia" className="flex flex-wrap items-center justify-between gap-3">
          <span>
            No encontramos esa sección. Puede que el enlace sea antiguo o que ya no esté en el
            periodo.
          </span>
          <Boton variante="secundario" tamano="sm" onClick={detalle.cerrar}>
            Quitar del enlace
          </Boton>
        </Aviso>
      )}
      <ZonaActualizable actualizando={cargando && datos !== null} inerte={deOtraConsulta}>
        {cargando && !datos ? <EsqueletoCarga texto="Cargando secciones…" forma="tabla" /> : lista}
      </ZonaActualizable>

      <Paginador
        pagina={pagina}
        tamano={tamanoPagina}
        total={total}
        onCambiarPagina={setPagina}
        onCambiarTamano={cambiarTamanoPagina}
        opcionesTamano={TAMANOS_PAGINA}
        etiqueta="Paginación de secciones"
        nombreRegistros="secciones"
      />

      <Drawer
        abierto={seleccionada !== null}
        onCerrar={() => {
          detalle.cerrar();
          setEditando(false);
          setAdvertencias([]);
        }}
        titulo={seleccionada ? formatearSeccion(seleccionada) : 'Sección'}
        subtitulo={seleccionada?.codigoCurso}
        insignia={seleccionada && <EtiquetaEstado seccion={seleccionada} />}
        hayCambios={editando && cambiosPendientes}
        vista={editando ? 'editar' : 'detalle'}
        fijoEnPantallaAncha
        navegacion={
          editando
            ? undefined
            : navegacionDeLista(
                secciones,
                seleccionada,
                (s) => s.id,
                (s) => {
                  detalle.reemplazar(s.id);
                  setAdvertencias([]);
                },
              )
        }
      >
        {seleccionada && (
          <div className="flex flex-col gap-5">
            {!editando && advertencias.length > 0 && (
              <Aviso tono="advertencia">
                <p className="m-0 font-semibold">Revisa antes de seguir:</p>
                <ul className="m-0 mt-1 flex list-disc flex-col gap-1 pl-5">
                  {advertencias.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </Aviso>
            )}
            <dl className="m-0 rounded-xl border border-saie-divider bg-white p-4 text-sm">
              <div className="border-b border-saie-divider py-2">
                <dt className="text-sm font-semibold text-saie-muted">Aula asignada</dt>
                <dd className="m-0 text-saie-text">
                  {seleccionada.asignacion?.espacios.length
                    ? formatearEspacios(seleccionada.asignacion.espacios, 'largo')
                    : 'Sin aula: esta sección espera revisión.'}
                </dd>
              </div>
              <div className="border-b border-saie-divider py-2">
                <dt className="text-sm font-semibold text-saie-muted">Docente</dt>
                <dd className="m-0 text-saie-text">
                  {seleccionada.docente ? (
                    `${formatearNombre(seleccionada.docente.nombre)} (${seleccionada.docente.codigoDocente})`
                  ) : (
                    <span className="text-saie-muted">Sin asignar</span>
                  )}
                </dd>
              </div>
              <div className="border-b border-saie-divider py-2">
                <dt className="text-sm font-semibold text-saie-muted">Horarios</dt>
                <dd className="m-0 text-saie-text">
                  {seleccionada.horarios.length === 0 ? (
                    'Sin horarios registrados.'
                  ) : (
                    // Un bloque por línea: con tres o más bloques una sola cadena no se lee (Issue 4.44).
                    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                      {seleccionada.horarios.map((h) => (
                        <li
                          key={`${h.diaSemana}-${h.horaInicio}-${h.horaFin}`}
                          className="tabular-nums"
                        >
                          {formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin)}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              <div className="py-2">
                <dt className="text-sm font-semibold text-saie-muted">Software requerido</dt>
                <dd className="m-0 text-saie-text">
                  {seleccionada.softwareRequerido.length === 0
                    ? 'No exige software: sirve cualquier aula del tipo pedido.'
                    : seleccionada.softwareRequerido
                        .map((s) => `${s.nombre}${s.version ? ` ${s.version}` : ''}`)
                        .join(', ')}
                </dd>
              </div>
            </dl>

            {seleccionada.asignacion && seleccionada.asignacion.estado !== 'ESCALADA' && (
              <p className="m-0 text-sm text-saie-muted">
                Asignada el {formatearFechaCorta(seleccionada.asignacion.fechaAsignacion)}
              </p>
            )}

            {/* B-05: por qué está en revisión y qué hacer, sin volver al Inicio. */}
            {!editando && seleccionada.asignacion?.estado === 'ESCALADA' && (
              <EnRevision
                key={seleccionada.id}
                seccion={seleccionada}
                puedeReintentar={seleccionada.camposEditables.length > 0}
                onReintentado={(texto, tono) => {
                  recargar();
                  mostrar(tono, texto);
                }}
              />
            )}

            {!editando && (
              <HistorialRecienteSeccion
                key={seleccionada.id}
                seccionId={seleccionada.id}
                nombre={formatearSeccion(seleccionada)}
              />
            )}

            {/* DA-03 y §8.6 C: matricular, retirar y «Pegar lista». */}
            {!editando && seleccionada.camposEditables.length > 0 && (
              <AlumnosSeccion
                key={`alumnos-${seleccionada.id}`}
                seccionId={seleccionada.id}
                activa={seleccionada.activa !== false}
                onCambio={recargar}
              />
            )}

            {/* F-21: mejorar la asignación a mitad del ciclo, con vista previa (solo Coordinación). */}
            {!editando &&
              seleccionada.camposEditables.length > 0 &&
              seleccionada.asignacion?.estado === 'VIGENTE' &&
              seleccionada.asignacion.espacios.length > 1 && (
                <BuscarMejorAula
                  key={seleccionada.id}
                  seccionId={seleccionada.id}
                  onAplicado={(mensaje) => {
                    recargar();
                    mostrar('exito', mensaje);
                  }}
                />
              )}

            {editando ? (
              // Docentes y catálogo se piden al abrir la edición (y salen de la caché si ya se vieron).
              docentes.datos && catalogo.datos ? (
                <FormularioSeccion
                  seccion={seleccionada}
                  docentes={docentes.datos}
                  catalogo={catalogo.datos.items}
                  onGuardado={manejarGuardado}
                  onCancelar={() => setEditando(false)}
                  onCambiosPendientes={setCambiosPendientes}
                />
              ) : docentes.error || catalogo.error ? (
                <AvisoError
                  mensaje={docentes.error ?? catalogo.error ?? ''}
                  onReintentar={() => {
                    if (docentes.error) docentes.recargar();
                    if (catalogo.error) catalogo.recargar();
                  }}
                />
              ) : (
                <EsqueletoCarga texto="Cargando docentes y catálogo de software…" />
              )
            ) : (
              <div className="flex flex-col gap-2">
                {seleccionada.camposEditables.length > 0 ? (
                  <>
                    <p className="m-0 text-sm text-saie-muted">
                      Puedes cambiar el tipo de aula, el docente, el software que exige la sección y
                      su horario.
                    </p>
                    <div>
                      <Boton variante="primario" tamano="sm" onClick={() => setEditando(true)}>
                        Editar sección
                      </Boton>
                    </div>
                  </>
                ) : (
                  <p className="m-0 text-sm text-saie-muted">
                    Tu rol solo puede consultar las secciones: la edición es de Coordinación
                    Académica.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {/* DA-02: baja lógica y reactivación, al pie del detalle (solo Coordinación). */}
        {seleccionada && !editando && seleccionada.camposEditables.length > 0 && (
          <div className="mt-5">
            <ActivacionSeccion seccion={seleccionada} onCambio={recargar} />
          </div>
        )}
      </Drawer>
    </LayoutAdmin>
  );
};

export default SeccionesAdmin;
