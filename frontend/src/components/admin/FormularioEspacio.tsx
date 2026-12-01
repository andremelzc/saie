import React, { useEffect, useMemo, useState } from 'react';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../ui/campos';
import { CLASE_PIE_MODAL } from '../ui/Modal';
import { Desplegable } from '../ui/Desplegable';
import { useCarga } from '../../hooks/useCarga';
import { crearEspacio, editarEspacio, obtenerCatalogoActivo } from '../../services/admin';
import { useAccion } from '../../hooks/useAccion';
import type {
  CampoEspacio,
  CambiosEspacio,
  EspacioAdminDTO,
  ListadoSoftwareDTO,
  ResultadoEdicionEspacioDTO,
  TipoEspacio,
} from '../../types/admin';
import { formatearEspacio } from '../../utils/etiquetas';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';

/**
 * Issue 4.15 — alta y edición de un espacio con los campos acotados por el rol.
 *
 * El backend decide qué se puede editar (`camposEditables`); el formulario solo muestra esos
 * campos y, al editar, envía únicamente los que cambian. Un campo fuera de lo permitido se
 * rechaza con 403, así que mandarlos “por si acaso” rompería el guardado.
 *
 * El alta es solo de Coordinación Académica (así lo define el endpoint) y sí envía todos los
 * campos del espacio, incluidos los de laboratorio cuando el tipo es laboratorio.
 *
 * La lógica (validación, cálculo de cambios y presentación) está partida en piezas pequeñas:
 * cada campo se valida por separado y cada grupo de campos es un componente, para que el
 * formulario se pueda leer y mantener por partes.
 */

const CAMPOS_COORDINACION: CampoEspacio[] = [
  'identificador',
  'pabellon',
  'piso',
  'aforoNominal',
  'contiguos',
  'habilitado',
  'descripcionUso',
];
const CAMPOS_LABORATORIO: CampoEspacio[] = ['softwareIds', 'pcsMalogradas'];

interface EstadoFormulario {
  tipo: TipoEspacio;
  identificador: string;
  pabellon: string;
  piso: string;
  aforoNominal: string;
  descripcionUso: string;
  habilitado: boolean;
  pcsMalogradas: string;
  softwareIds: string[];
  contiguos: string[];
}

export interface FormularioEspacioProps {
  /** `crear` habilita el alta (solo Coordinación); `editar` respeta `camposEditables`. */
  modo: 'crear' | 'editar';
  /** Espacio a editar. En el alta no existe todavía. */
  espacio?: EspacioAdminDTO;
  /** Espacios visibles en el panel: permiten elegir contiguos y mostrar su identificador. */
  espacios: EspacioAdminDTO[];
  onGuardado: (resultado: ResultadoEdicionEspacioDTO) => void;
  onCancelar: () => void;
  /** Avisa al modal si hay cambios sin guardar, para pedir confirmación al cerrarlo. */
  onCambiosPendientes?: (hay: boolean) => void;
}

function estadoInicial(espacio: EspacioAdminDTO): EstadoFormulario {
  return {
    tipo: espacio.tipo,
    identificador: espacio.identificador,
    pabellon: espacio.pabellon,
    piso: String(espacio.piso),
    aforoNominal: String(espacio.aforoNominal),
    descripcionUso: espacio.descripcionUso ?? '',
    habilitado: espacio.habilitado,
    pcsMalogradas: espacio.pcsMalogradas == null ? '' : String(espacio.pcsMalogradas),
    softwareIds: (espacio.softwareInstalado ?? []).map((s) => s.id),
    contiguos: [...espacio.contiguos],
  };
}

function estadoInicialAlta(): EstadoFormulario {
  return {
    tipo: 'AULA_TEORICA',
    identificador: '',
    pabellon: '',
    piso: '',
    aforoNominal: '',
    descripcionUso: '',
    habilitado: true,
    pcsMalogradas: '',
    softwareIds: [],
    contiguos: [],
  };
}

function mismoConjunto(a: string[], b: string[]): boolean {
  const conjuntoB = new Set(b);
  if (a.length !== conjuntoB.size) return false;
  return a.every((id) => conjuntoB.has(id));
}

function esEntero(v: string): boolean {
  return v.trim() !== '' && Number.isInteger(Number(v));
}

/** Aforo que se usa para validar las PCs: el del formulario si se puede editar, si no el actual. */
function aforoEfectivo(form: EstadoFormulario, campos: Set<CampoEspacio>, actual: number): number {
  if (campos.has('aforoNominal') && esEntero(form.aforoNominal)) return Number(form.aforoNominal);
  return actual;
}

/* ------------------------------------------------------------------ *
 * Validación: una función por campo. Cada una devuelve el mensaje de
 * error o `undefined` cuando el valor es válido.
 * ------------------------------------------------------------------ */

/** Los pisos de ambos pabellones. */
const PISOS = ['1', '2', '3'];

function errorIdentificador(valor: string): string | undefined {
  const limpio = valor.trim();
  if (!limpio) return 'El código del espacio es obligatorio.';
  if (limpio.length > 60) return 'El código no puede superar 60 caracteres.';
  return undefined;
}

function errorPabellon(valor: string): string | undefined {
  const limpio = valor.trim();
  if (!limpio) return 'El pabellón es obligatorio.';
  if (limpio.length > 40) return 'El pabellón no puede superar 40 caracteres.';
  return undefined;
}

function errorPiso(valor: string): string | undefined {
  if (!PISOS.includes(valor)) return 'Elige el piso: 1, 2 o 3.';
  return undefined;
}

function errorAforo(valor: string, habilitado: boolean): string | undefined {
  if (!esEntero(valor) || Number(valor) < 0) {
    return 'El aforo debe ser un número entero mayor o igual a 0.';
  }
  if (habilitado && Number(valor) < 1) {
    return 'Un espacio habilitado necesita un aforo mayor a 0.';
  }
  return undefined;
}

function errorPcs(valor: string, original: string, aforo: number): string | undefined {
  const vacio = valor.trim() === '';
  const teniaValor = original.trim() !== '';
  if (vacio && teniaValor) {
    return 'Escribe 0 si no hay PCs fuera de servicio: el dato no se puede borrar.';
  }
  if (!vacio && (!esEntero(valor) || Number(valor) < 0)) {
    return 'Las PCs fuera de servicio deben ser un número entero mayor o igual a 0.';
  }
  if (!vacio && Number(valor) > aforo) {
    return 'Las PCs fuera de servicio no pueden superar el aforo nominal.';
  }
  return undefined;
}

function errorDescripcion(valor: string): string | undefined {
  if (valor.trim().length > 120) return 'La descripción no puede superar 120 caracteres.';
  return undefined;
}

interface ReglaValidacion {
  campo: CampoEspacio;
  error: (
    form: EstadoFormulario,
    original: EstadoFormulario,
    campos: Set<CampoEspacio>,
    espacio: EspacioAdminDTO | undefined,
  ) => string | undefined;
}

/** Una regla por campo: cada una sabe validar su propio valor. */
const REGLAS_VALIDACION: ReglaValidacion[] = [
  { campo: 'identificador', error: (form) => errorIdentificador(form.identificador) },
  { campo: 'pabellon', error: (form) => errorPabellon(form.pabellon) },
  { campo: 'piso', error: (form) => errorPiso(form.piso) },
  { campo: 'aforoNominal', error: (form) => errorAforo(form.aforoNominal, form.habilitado) },
  {
    campo: 'pcsMalogradas',
    error: (form, original, campos, espacio) =>
      errorPcs(
        form.pcsMalogradas,
        original.pcsMalogradas,
        aforoEfectivo(form, campos, espacio?.aforoNominal ?? 0),
      ),
  },
  { campo: 'descripcionUso', error: (form) => errorDescripcion(form.descripcionUso) },
];

function validar(
  form: EstadoFormulario,
  campos: Set<CampoEspacio>,
  original: EstadoFormulario,
  espacio: EspacioAdminDTO | undefined,
): Record<string, string> {
  const errores: Record<string, string> = {};

  for (const regla of REGLAS_VALIDACION) {
    if (!campos.has(regla.campo)) continue;
    const error = regla.error(form, original, campos, espacio);
    if (error) errores[regla.campo] = error;
  }

  return errores;
}

/* ------------------------------------------------------------------ *
 * Cálculo de cambios: una función por grupo de campos.
 * ------------------------------------------------------------------ */

function cambiosDeIdentificacion(
  form: EstadoFormulario,
  original: EstadoFormulario,
  campos: Set<CampoEspacio>,
): CambiosEspacio {
  const cambios: CambiosEspacio = {};
  if (campos.has('identificador') && form.identificador.trim() !== original.identificador.trim()) {
    cambios.identificador = form.identificador.trim();
  }
  if (campos.has('pabellon') && form.pabellon.trim() !== original.pabellon.trim()) {
    cambios.pabellon = form.pabellon.trim();
  }
  if (campos.has('piso') && Number(form.piso) !== Number(original.piso)) {
    cambios.piso = Number(form.piso);
  }
  return cambios;
}

function cambiosDeCapacidad(
  form: EstadoFormulario,
  original: EstadoFormulario,
  campos: Set<CampoEspacio>,
): CambiosEspacio {
  const cambios: CambiosEspacio = {};
  if (campos.has('aforoNominal') && Number(form.aforoNominal) !== Number(original.aforoNominal)) {
    cambios.aforoNominal = Number(form.aforoNominal);
  }
  if (campos.has('habilitado') && form.habilitado !== original.habilitado) {
    cambios.habilitado = form.habilitado;
  }
  if (campos.has('descripcionUso')) {
    const nuevo = form.descripcionUso.trim();
    if (nuevo !== original.descripcionUso.trim()) {
      // Cadena vacía: borrar el rótulo (el backend acepta `null`).
      cambios.descripcionUso = nuevo === '' ? null : nuevo;
    }
  }
  return cambios;
}

function cambiosDeLaboratorio(
  form: EstadoFormulario,
  original: EstadoFormulario,
  campos: Set<CampoEspacio>,
): CambiosEspacio {
  const cambios: CambiosEspacio = {};
  if (campos.has('softwareIds') && !mismoConjunto(form.softwareIds, original.softwareIds)) {
    cambios.softwareIds = [...form.softwareIds];
  }
  if (campos.has('pcsMalogradas') && form.pcsMalogradas.trim() !== original.pcsMalogradas.trim()) {
    cambios.pcsMalogradas = Number(form.pcsMalogradas);
  }
  return cambios;
}

function cambiosDeContiguos(
  form: EstadoFormulario,
  original: EstadoFormulario,
  campos: Set<CampoEspacio>,
): CambiosEspacio {
  const cambios: CambiosEspacio = {};
  if (campos.has('contiguos') && !mismoConjunto(form.contiguos, original.contiguos)) {
    cambios.contiguos = [...form.contiguos];
  }
  return cambios;
}

function calcularCambios(
  form: EstadoFormulario,
  original: EstadoFormulario,
  campos: Set<CampoEspacio>,
): CambiosEspacio {
  return {
    ...cambiosDeIdentificacion(form, original, campos),
    ...cambiosDeCapacidad(form, original, campos),
    ...cambiosDeLaboratorio(form, original, campos),
    ...cambiosDeContiguos(form, original, campos),
  };
}

/**
 * El formulario va en bloques (datos, estado, software, contiguos), cada uno tras una línea: antes
 * era una sola columna larga de campos y listas donde no se veía dónde empezaba cada cosa.
 */
const CLASE_BLOQUE = 'flex flex-col gap-2 border-t border-saie-divider pt-4';
const CLASE_TITULO_BLOQUE = 'm-0 text-sm font-bold text-saie-text';

/** Casilla con su etiqueta: el patrón se repite en el estado, el software y los contiguos. */
const Casilla: React.FC<{
  id: string;
  marcada: boolean;
  onCambio: (marcada: boolean) => void;
  children: React.ReactNode;
}> = ({ id, marcada, onCambio, children }) => (
  <label
    className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-saie-text sm:min-h-9"
    htmlFor={id}
  >
    <input
      id={id}
      type="checkbox"
      className="h-5 w-5 shrink-0 accent-saie-primary sm:h-4 sm:w-4"
      checked={marcada}
      onChange={(e) => onCambio(e.target.checked)}
    />
    <span>{children}</span>
  </label>
);

/**
 * Etiqueta de campo. E-05: se marcan los opcionales con “(opcional)” y los obligatorios no llevan
 * asterisco (su control lleva `aria-required`).
 */
const EtiquetaCampo: React.FC<{
  htmlFor: string;
  obligatorio?: boolean;
  children: React.ReactNode;
}> = ({ htmlFor, obligatorio = false, children }) => (
  <label htmlFor={htmlFor} className={`${CLASE_ETIQUETA} flex items-center gap-1`}>
    <span>{children}</span>
    {!obligatorio && <span className="font-normal text-saie-muted">(opcional)</span>}
  </label>
);

/** Error de campo: texto bajo el control, con icono y en rojo (Guía de Estilos §4.5 y §5.3). */
const ErrorCampo: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <p id={id} role="alert" className="m-0 flex items-start gap-1.5 text-sm text-saie-danger">
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 h-4 w-4 shrink-0"
    >
      <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
    </svg>
    <span>{children}</span>
  </p>
);

/** Campo en error: borde de 2 px en rojo (Guía de Estilos §4.5). */
function claseCampo(error?: string): string {
  return error ? `${CLASE_CAMPO_FILTRO} border-2 border-saie-danger` : CLASE_CAMPO_FILTRO;
}

/** Un campo de texto o número con su etiqueta y, debajo, su error o un aviso. */
const Entrada: React.FC<{
  id: string;
  etiqueta: string;
  obligatorio?: boolean;
  numero?: boolean;
  valor: string;
  onCambiar: (valor: string) => void;
  error?: string;
  /** Consecuencia del cambio, solo cuando importa. */
  aviso?: string;
  placeholder?: string;
  maxLength?: number;
}> = ({
  id,
  etiqueta,
  obligatorio = false,
  numero = false,
  valor,
  onCambiar,
  error,
  aviso,
  placeholder,
  maxLength,
}) => (
  <div className="flex min-w-0 flex-col gap-1">
    <EtiquetaCampo htmlFor={id} obligatorio={obligatorio}>
      {etiqueta}
    </EtiquetaCampo>
    <input
      id={id}
      type={numero ? 'number' : 'text'}
      inputMode={numero ? 'numeric' : undefined}
      step={numero ? 1 : undefined}
      min={numero ? 0 : undefined}
      value={valor}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => onCambiar(e.target.value)}
      aria-required={obligatorio || undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `error-${id}` : aviso ? `ayuda-${id}` : undefined}
      className={claseCampo(error)}
    />
    {error ? (
      <ErrorCampo id={`error-${id}`}>{error}</ErrorCampo>
    ) : (
      aviso && (
        <p id={`ayuda-${id}`} className={CLASE_AYUDA}>
          {aviso}
        </p>
      )
    )}
  </div>
);

/** Título de un bloque de casillas. */
const Bloque: React.FC<{ titulo: string; ayuda?: string; children: React.ReactNode }> = ({
  titulo,
  ayuda,
  children,
}) => (
  <fieldset className="m-0 min-w-0 border-0 p-0">
    <legend className={`mb-1 p-0 ${CLASE_TITULO_BLOQUE}`}>{titulo}</legend>
    {ayuda && <p className={`${CLASE_AYUDA} mb-1`}>{ayuda}</p>}
    {children}
  </fieldset>
);

/** A partir de cuántos programas hace falta buscar en el catálogo. */
const SOFTWARE_CON_BUSCADOR = 9;

/** Software instalado: casillas en columnas; con un catálogo largo, además un buscador. */
const GrupoSoftware: React.FC<{
  elegidos: string[];
  alternar: (id: string, marcada: boolean) => void;
  catalogo: { error: string | null; cargando: boolean; datos: ListadoSoftwareDTO | null };
  filtrado: ListadoSoftwareDTO['items'];
  busqueda: string;
  onBusqueda: (valor: string) => void;
}> = ({ elegidos, alternar, catalogo, filtrado, busqueda, onBusqueda }) => {
  const total = catalogo.datos?.items.length ?? 0;
  const contenido = (() => {
    if (catalogo.error) {
      return <Aviso tono="error">No se pudo cargar el catálogo de software.</Aviso>;
    }
    if (filtrado.length === 0) {
      return (
        <p className={CLASE_AYUDA}>
          {total === 0
            ? 'El catálogo de software está vacío.'
            : `No hay software que coincida con “${busqueda.trim()}”.`}
        </p>
      );
    }
    return (
      <ul className="m-0 grid max-h-48 list-none grid-cols-1 gap-x-4 overflow-y-auto p-0 sm:grid-cols-[repeat(3,minmax(0,1fr))]">
        {filtrado.map((s) => (
          <li key={s.id}>
            <Casilla
              id={`software-espacio-${s.id}`}
              marcada={elegidos.includes(s.id)}
              onCambio={(marcada) => alternar(s.id, marcada)}
            >
              {s.nombre}
              {s.version && <span className="text-saie-muted"> {s.version}</span>}
            </Casilla>
          </li>
        ))}
      </ul>
    );
  })();

  return (
    <Bloque titulo="Software instalado">
      {total >= SOFTWARE_CON_BUSCADOR && (
        <input
          type="search"
          aria-label="Buscar software"
          value={busqueda}
          placeholder="Buscar software"
          onChange={(e) => onBusqueda(e.target.value)}
          className={`${CLASE_CAMPO_FILTRO} mb-1`}
        />
      )}
      {contenido}
    </Bloque>
  );
};

/** Contiguos: solo los del mismo tipo, pabellón y piso. */
const GrupoContiguos: React.FC<{
  tipo: TipoEspacio;
  conUbicacion: boolean;
  candidatos: EspacioAdminDTO[];
  elegidos: string[];
  alternar: (id: string, marcado: boolean) => void;
  /** Cuántos se quitan por haber cambiado de ubicación. */
  quitados: number;
}> = ({ tipo, conUbicacion, candidatos, elegidos, alternar, quitados }) => (
  <Bloque
    titulo="Espacios contiguos"
    ayuda={`Marca ${
      tipo === 'LABORATORIO' ? 'los laboratorios' : 'las aulas'
    } que están al lado. Si una sección no cabe en un solo salón, se le pueden asignar juntos.`}
  >
    {candidatos.length > 0 ? (
      <ul className="m-0 flex max-h-40 list-none flex-wrap gap-x-5 overflow-y-auto p-0">
        {candidatos.map((e) => (
          <li key={e.id}>
            <Casilla
              id={`contiguo-${e.id}`}
              marcada={elegidos.includes(e.id)}
              onCambio={(marcado) => alternar(e.id, marcado)}
            >
              {formatearEspacio(e)}
            </Casilla>
          </li>
        ))}
      </ul>
    ) : (
      <p className={CLASE_AYUDA}>
        {conUbicacion
          ? `No hay ${tipo === 'LABORATORIO' ? 'otros laboratorios' : 'otras aulas'} en este piso.`
          : 'Elige el pabellón y el piso para ver los contiguos.'}
      </p>
    )}
    {quitados > 0 && (
      <p className={`${CLASE_AYUDA} mt-1`}>
        Al cambiar de ubicación se{' '}
        {quitados === 1 ? 'quita 1 contiguo' : `quitan ${quitados} contiguos`} de la anterior.
      </p>
    )}
  </Bloque>
);

/** Los pabellones de la Facultad; a ellos se suman los que ya tengan espacios registrados. */
const PABELLONES = ['Antiguo Pabellón', 'Nuevo Pabellón'];

function opcionesPabellon(espacios: EspacioAdminDTO[], actual: string): string[] {
  const registrados = espacios.map((e) => e.pabellon);
  const lista = registrados.length > 0 ? registrados : PABELLONES;
  return [...new Set([...lista, actual].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}

/** El control que, al perder el foco, hace visible el error de cada campo. */
const CAMPO_POR_CONTROL: Record<string, CampoEspacio> = {
  'espacio-identificador': 'identificador',
  'espacio-pabellon': 'pabellon',
  'espacio-piso': 'piso',
  'espacio-aforo': 'aforoNominal',
  'espacio-descripcion': 'descripcionUso',
  'espacio-pcs': 'pcsMalogradas',
};

export const FormularioEspacio: React.FC<FormularioEspacioProps> = ({
  modo,
  espacio,
  espacios,
  onGuardado,
  onCancelar,
  onCambiosPendientes,
}) => {
  const original = useMemo(
    () => (modo === 'editar' && espacio ? estadoInicial(espacio) : estadoInicialAlta()),
    [modo, espacio],
  );
  const [form, setForm] = useState<EstadoFormulario>(original);
  const [busquedaSoftware, setBusquedaSoftware] = useState('');
  const { ejecutar } = useAccion();
  const [guardando, setGuardando] = useState(false);
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const catalogo = useCarga(obtenerCatalogoActivo);

  // En el alta decide Coordinación qué campos existen: los de laboratorio solo si el tipo es
  // laboratorio. Al editar manda el backend (`camposEditables`).
  const campos = useMemo(() => {
    if (modo === 'editar' && espacio) return new Set(espacio.camposEditables);
    const deLaboratorio = form.tipo === 'LABORATORIO' ? CAMPOS_LABORATORIO : [];
    return new Set<CampoEspacio>([...CAMPOS_COORDINACION, ...deLaboratorio]);
  }, [modo, espacio, form.tipo]);

  // Contiguos: del mismo tipo, pabellón y piso. Si no se mueve el espacio, los ya registrados se
  // siguen mostrando aunque no cumplan, para poder quitarlos.
  const mismaUbicacion =
    form.pabellon === original.pabellon && Number(form.piso) === Number(original.piso);
  const candidatos = espacios.filter(
    (e) =>
      e.tipo === form.tipo &&
      e.id !== espacio?.id &&
      ((e.pabellon === form.pabellon && form.piso !== '' && e.piso === Number(form.piso)) ||
        (mismaUbicacion && original.contiguos.includes(e.id))),
  );
  // Al moverlo, los que quedaron en otra ubicación no se guardan.
  const contiguosVigentes = mismaUbicacion
    ? form.contiguos
    : form.contiguos.filter((id) => candidatos.some((e) => e.id === id));
  const contiguosQuitados = form.contiguos.length - contiguosVigentes.length;
  const vigente = { ...form, contiguos: contiguosVigentes };

  const todosLosErrores = useMemo(
    () => validar(form, campos, original, espacio),
    [form, campos, original, espacio],
  );
  // UI-03: cada error aparece al salir de su campo o al intentar guardar, no al abrir.
  const [tocados, setTocados] = useState<Set<string>>(new Set());
  const [intentado, setIntentado] = useState(false);
  const errores = useMemo(
    () =>
      intentado
        ? todosLosErrores
        : Object.fromEntries(
            Object.entries(todosLosErrores).filter(([campo]) => tocados.has(campo)),
          ),
    [todosLosErrores, tocados, intentado],
  );
  const cambios = calcularCambios(vigente, original, campos);
  const hayCambios = modo === 'crear' ? true : Object.keys(cambios).length > 0;
  // En el alta “hayCambios” siempre es verdadero (hay un espacio por crear): para decidir si se
  // pide confirmación al cerrar se compara con el formulario vacío.
  const sinGuardar = JSON.stringify(form) !== JSON.stringify(original);

  useEffect(() => {
    onCambiosPendientes?.(sinGuardar);
    return () => onCambiosPendientes?.(false);
  }, [sinGuardar, onCambiosPendientes]);
  const hayErrores = Object.keys(todosLosErrores).length > 0;

  const softwareFiltrado = useMemo(() => {
    const termino = busquedaSoftware.trim().toLowerCase();
    const items = catalogo.datos?.items ?? [];
    if (!termino) return items;
    return items.filter((s) => `${s.nombre} ${s.version}`.toLowerCase().includes(termino));
  }, [catalogo.datos, busquedaSoftware]);

  function cambiar<K extends keyof EstadoFormulario>(campo: K, valor: EstadoFormulario[K]) {
    setForm((previo) => ({ ...previo, [campo]: valor }));
    setError(null);
  }

  function marcarTocado(evento: React.FocusEvent<HTMLElement>) {
    const campo = CAMPO_POR_CONTROL[evento.target.id];
    if (campo && !tocados.has(campo)) setTocados((previos) => new Set(previos).add(campo));
  }

  function cambiarTipo(tipo: TipoEspacio) {
    // Un aula teórica no tiene software ni PCs: se limpian al cambiar el tipo.
    const esLaboratorio = tipo === 'LABORATORIO';
    setForm((previo) => ({
      ...previo,
      tipo,
      softwareIds: esLaboratorio ? previo.softwareIds : [],
      pcsMalogradas: esLaboratorio ? previo.pcsMalogradas : '',
      contiguos: [],
    }));
    setError(null);
  }

  function alternarSoftware(id: string, marcada: boolean) {
    setForm((previo) => ({
      ...previo,
      softwareIds: marcada
        ? [...previo.softwareIds, id]
        : previo.softwareIds.filter((x) => x !== id),
    }));
    setError(null);
  }

  function alternarContiguo(id: string, marcado: boolean) {
    setForm((previo) => ({
      ...previo,
      contiguos: marcado ? [...previo.contiguos, id] : previo.contiguos.filter((x) => x !== id),
    }));
    setError(null);
  }

  async function guardar(confirmado = false) {
    if (guardando || !hayCambios) return;
    if (hayErrores) {
      setIntentado(true);
      return;
    }
    // T-14: dejar un espacio fuera de servicio mueve clases: se confirma antes de guardar.
    if (!confirmado && modo === 'editar' && cambios.habilitado === false) {
      setConfirmandoBaja(true);
      return;
    }
    setConfirmandoBaja(false);
    setGuardando(true);
    setError(null);
    // El error se muestra en línea, dentro del formulario.
    const salida = await ejecutar(
      async () => {
        if (modo === 'crear') {
          const creado = await crearEspacio(espacioNuevo(vigente));
          return { espacio: creado, alertas: [] };
        }
        return editarEspacio(espacio!.id, cambios);
      },
      { avisarError: false },
    );
    setGuardando(false);
    if (salida?.ok) onGuardado(salida.valor);
    else if (salida) setError(salida.error);
  }

  // Sin cambios, el botón deshabilitado ya lo dice; con errores se explica por qué.
  const motivoDeshabilitado =
    intentado && hayErrores ? 'Corrige los campos marcados antes de guardar.' : undefined;
  const tiene = (campo: CampoEspacio) => campos.has(campo);

  if (modo === 'editar' && espacio && campos.size === 0) {
    return (
      <Aviso tono="info">
        Tu rol no puede editar este espacio. Puedes consultarlo, pero no cambiar sus datos.
      </Aviso>
    );
  }

  return (
    <section
      aria-label={
        modo === 'crear'
          ? 'Nuevo espacio'
          : `Editar ${espacio ? formatearEspacio(espacio) : 'espacio'}`
      }
      className="flex grow flex-col gap-4"
      onBlur={marcarTocado}
    >
      <h3 className={CLASE_TITULO_BLOQUE}>Datos del espacio</h3>
      {modo === 'crear' && (
        <Desplegable
          id="espacio-tipo"
          etiqueta="Tipo de espacio"
          className="sm:w-1/2"
          valor={form.tipo}
          onCambiar={(v) => cambiarTipo(v as TipoEspacio)}
          opciones={[
            { valor: 'AULA_TEORICA', etiqueta: 'Aula teórica' },
            { valor: 'LABORATORIO', etiqueta: 'Laboratorio' },
          ]}
        />
      )}

      {tiene('identificador') && (
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,0.7fr)]">
          <Entrada
            id="espacio-identificador"
            etiqueta="Código del espacio"
            obligatorio
            valor={form.identificador}
            onCambiar={(v) => cambiar('identificador', v)}
            error={errores.identificador}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <Desplegable
              id="espacio-pabellon"
              etiqueta="Pabellón"
              className="[&_button]:min-w-0"
              obligatorio
              invalido={Boolean(errores.pabellon)}
              descritoPor={errores.pabellon ? 'error-pabellon' : undefined}
              valor={form.pabellon}
              onCambiar={(v) => cambiar('pabellon', v)}
              opciones={[
                { valor: '', etiqueta: 'Elige' },
                ...opcionesPabellon(espacios, original.pabellon).map((p) => ({
                  valor: p,
                  etiqueta: p,
                })),
              ]}
            />
            {errores.pabellon && <ErrorCampo id="error-pabellon">{errores.pabellon}</ErrorCampo>}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <Desplegable
              id="espacio-piso"
              etiqueta="Piso"
              className="[&_button]:min-w-0"
              obligatorio
              invalido={Boolean(errores.piso)}
              descritoPor={errores.piso ? 'error-piso' : undefined}
              valor={form.piso}
              onCambiar={(v) => cambiar('piso', v)}
              opciones={[
                { valor: '', etiqueta: 'Elige' },
                ...PISOS.map((p) => ({ valor: p, etiqueta: p })),
              ]}
            />
            {errores.piso && <ErrorCampo id="error-piso">{errores.piso}</ErrorCampo>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1.8fr)]">
        {tiene('aforoNominal') && (
          <Entrada
            id="espacio-aforo"
            etiqueta="Capacidad"
            obligatorio={form.habilitado}
            numero
            valor={form.aforoNominal}
            onCambiar={(v) => cambiar('aforoNominal', v)}
            error={errores.aforoNominal}
            aviso={
              modo === 'editar' && form.aforoNominal !== original.aforoNominal
                ? 'Se revisará si las secciones siguen cabiendo.'
                : undefined
            }
          />
        )}
        {tiene('pcsMalogradas') && (
          <Entrada
            id="espacio-pcs"
            etiqueta="PCs fuera de servicio"
            obligatorio={original.pcsMalogradas !== ''}
            numero
            valor={form.pcsMalogradas}
            placeholder={original.pcsMalogradas === '' ? 'Sin registrar' : undefined}
            onCambiar={(v) => cambiar('pcsMalogradas', v)}
            error={errores.pcsMalogradas}
          />
        )}
        {tiene('descripcionUso') && (
          <div className={`min-w-0 ${tiene('pcsMalogradas') ? '' : 'sm:col-span-2'}`}>
            <Entrada
              id="espacio-descripcion"
              etiqueta="Uso previsto"
              valor={form.descripcionUso}
              maxLength={120}
              placeholder="Ej. Sala de investigación"
              onCambiar={(v) => cambiar('descripcionUso', v)}
              error={errores.descripcionUso}
            />
          </div>
        )}
      </div>

      {tiene('habilitado') && (
        <div className={CLASE_BLOQUE}>
          <h3 className={CLASE_TITULO_BLOQUE}>Estado</h3>
          <Casilla
            id="espacio-habilitado"
            marcada={form.habilitado}
            onCambio={(marcada) => cambiar('habilitado', marcada)}
          >
            <span className="font-semibold">En servicio</span>
          </Casilla>
          {!form.habilitado && (
            <p className={CLASE_AYUDA}>
              El sistema no le asignará clases y no aparecerá en la consulta de disponibilidad.
            </p>
          )}
        </div>
      )}

      {tiene('softwareIds') && (
        <div className={CLASE_BLOQUE}>
          <GrupoSoftware
            elegidos={form.softwareIds}
            alternar={alternarSoftware}
            catalogo={catalogo}
            filtrado={softwareFiltrado}
            busqueda={busquedaSoftware}
            onBusqueda={setBusquedaSoftware}
          />
        </div>
      )}

      {tiene('contiguos') && (
        <div className={CLASE_BLOQUE}>
          <GrupoContiguos
            tipo={form.tipo}
            conUbicacion={form.pabellon !== '' && form.piso !== ''}
            candidatos={candidatos}
            elegidos={contiguosVigentes}
            alternar={alternarContiguo}
            quitados={contiguosQuitados}
          />
        </div>
      )}

      {error && <Aviso tono="error">{error}</Aviso>}

      <footer
        className={`${CLASE_PIE_MODAL} mt-auto! flex flex-wrap items-start justify-end gap-2`}
      >
        <Boton variante="cancelar" tamano="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Boton>
        <Boton
          tamano="sm"
          onClick={() => void guardar()}
          disabled={!hayCambios || (intentado && hayErrores)}
          cargando={guardando}
          textoCargando="Guardando…"
          motivoDeshabilitado={motivoDeshabilitado}
        >
          {modo === 'crear' ? 'Crear espacio' : 'Guardar cambios'}
        </Boton>
      </footer>
      <DialogoConfirmacion
        abierto={confirmandoBaja}
        titulo={`¿Dejar ${espacio ? formatearEspacio(espacio) : 'el espacio'} fuera de servicio?`}
        descripcion="No se le asignarán clases y las secciones que hoy tienen clase aquí quedarán con una alerta para reubicarlas. Puedes volver a ponerlo en servicio cuando quieras."
        textoConfirmar="Dejar fuera de servicio"
        variante="peligro"
        cargando={guardando}
        textoCargando="Guardando…"
        onConfirmar={() => void guardar(true)}
        onCancelar={() => setConfirmandoBaja(false)}
      />
    </section>
  );
};

/** Payload del alta: un aula teórica no lleva software ni PCs. */
function espacioNuevo(form: EstadoFormulario) {
  const descripcionUso = form.descripcionUso.trim();
  const base = {
    identificador: form.identificador.trim(),
    tipo: form.tipo,
    pabellon: form.pabellon.trim(),
    piso: Number(form.piso),
    aforoNominal: Number(form.aforoNominal),
    habilitado: form.habilitado,
    contiguos: form.contiguos,
    ...(descripcionUso ? { descripcionUso } : {}),
  };
  if (form.tipo !== 'LABORATORIO') return base;
  const pcs = form.pcsMalogradas.trim();
  return {
    ...base,
    softwareIds: form.softwareIds,
    pcsMalogradas: pcs === '' ? 0 : Number(pcs),
  };
}

export default FormularioEspacio;
