import React, { useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { crearSoftwareCatalogo, editarSoftwareCatalogo } from '../../services/catalogoSoftware';
import type {
  CambiosSoftware,
  NuevoSoftware,
  SoftwareCatalogoDTO,
  TipoLicencia,
} from '../../types/catalogoSoftware';
import type { CategoriaSoftware } from '../../types/solicitudesSoftware';
import { LICENCIAS } from '../../utils/catalogoSoftware';
import { CATEGORIAS_SOFTWARE } from '../../utils/solicitudes';
import { longitudMaxima, requerido, validarCampo } from '../../utils/validacion';
import type { Regla } from '../../utils/validacion';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../ui/campos';
import { Desplegable } from '../ui/Desplegable';
import { CLASE_PIE_MODAL } from '../ui/Modal';
import { ResumenErrores } from '../ui/ResumenErrores';
import { GrupoAcciones } from '../ui/GrupoAcciones';

type Clave = 'nombre' | 'version' | 'categoria' | 'tipoLicencia' | 'fabricante' | 'descripcion';
type Valores = Record<Clave, string>;

const ETIQUETAS: Record<Clave, string> = {
  nombre: 'Nombre',
  version: 'Versión',
  categoria: 'Categoría',
  tipoLicencia: 'Licencia',
  fabricante: 'Fabricante',
  descripcion: 'Descripción',
};

/** Mismos límites que el backend (`SoftwareCrearSchema`). */
const REGLAS: Record<Clave, Regla[]> = {
  nombre: [requerido('Escribe el nombre del software.'), longitudMaxima(100)],
  version: [longitudMaxima(30)],
  categoria: [requerido('Elige una categoría.')],
  tipoLicencia: [requerido('Elige el tipo de licencia.')],
  fabricante: [longitudMaxima(100)],
  descripcion: [longitudMaxima(500)],
};

const CLAVES = Object.keys(ETIQUETAS) as Clave[];
/** E-05: los que el formulario exige; los demás se marcan “(opcional)”. */
const CLAVES_OBLIGATORIAS: Clave[] = ['nombre', 'categoria', 'tipoLicencia'];

function valoresIniciales(s: SoftwareCatalogoDTO | null): Valores {
  return {
    nombre: s?.nombre ?? '',
    version: s?.version ?? '',
    categoria: s?.categoria ?? '',
    tipoLicencia: s?.tipoLicencia ?? 'LIBRE',
    fabricante: s?.fabricante ?? '',
    descripcion: s?.descripcion ?? '',
  };
}

export interface FormularioSoftwareProps {
  /** `null` = alta; si no, edición de ese software. */
  software: SoftwareCatalogoDTO | null;
  onGuardado: (software: SoftwareCatalogoDTO) => void;
  onCancelar: () => void;
  onCambiosPendientes?: (hay: boolean) => void;
}

/**
 * Alta y edición de un software del catálogo (Issue 4.30). Valida al salir de cada campo con
 * las reglas compartidas y, al guardar, resume los errores (Issue 3.41). La versión solo se
 * escribe en el alta: otra versión es otra fila del catálogo.
 */
export const FormularioSoftware: React.FC<FormularioSoftwareProps> = ({
  software,
  onGuardado,
  onCancelar,
  onCambiosPendientes,
}) => {
  const inicial = valoresIniciales(software);
  const [valores, setValores] = useState<Valores>(inicial);
  const [errores, setErrores] = useState<Partial<Record<Clave, string>>>({});
  const [resumenVisible, setResumenVisible] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const { ejecutar, cargando } = useAccion();
  const idBase = software ? `software-${software.id}` : 'software-nuevo';

  const errorDe = (clave: Clave, v: Valores) => validarCampo(v[clave], REGLAS[clave]) ?? undefined;

  const cambiar = (clave: Clave, valor: string) => {
    const nuevos = { ...valores, [clave]: valor };
    setValores(nuevos);
    onCambiosPendientes?.(CLAVES.some((c) => nuevos[c] !== inicial[c]));
    if (errores[clave]) setErrores((e) => ({ ...e, [clave]: errorDe(clave, nuevos) }));
  };
  const alSalir = (clave: Clave) => setErrores((e) => ({ ...e, [clave]: errorDe(clave, valores) }));

  const guardar = async (evento: { preventDefault: () => void }) => {
    evento.preventDefault();
    if (cargando) return;
    const encontrados = Object.fromEntries(CLAVES.map((c) => [c, errorDe(c, valores)])) as Partial<
      Record<Clave, string>
    >;
    setErrores(encontrados);
    const primero = CLAVES.find((c) => encontrados[c]);
    if (primero) {
      setResumenVisible(true);
      document.getElementById(`${idBase}-${primero}`)?.focus();
      return;
    }
    setResumenVisible(false);
    setErrorServidor(null);

    const comunes = {
      nombre: valores.nombre.trim(),
      categoria: valores.categoria as CategoriaSoftware,
      tipoLicencia: valores.tipoLicencia as TipoLicencia,
    };
    const resultado = await ejecutar(
      () => {
        if (!software) {
          const nuevo: NuevoSoftware = {
            ...comunes,
            version: valores.version.trim(),
            ...(valores.fabricante.trim() && { fabricante: valores.fabricante.trim() }),
            ...(valores.descripcion.trim() && { descripcion: valores.descripcion.trim() }),
          };
          return crearSoftwareCatalogo(nuevo);
        }
        const cambios: CambiosSoftware = {
          ...comunes,
          fabricante: valores.fabricante.trim() || null,
          descripcion: valores.descripcion.trim() || null,
        };
        return editarSoftwareCatalogo(software.id, cambios);
      },
      {
        avisarError: false,
        exito: software ? 'Cambios guardados en el catálogo.' : 'Software agregado al catálogo.',
      },
    );
    if (resultado?.ok) onGuardado(resultado.valor);
    else if (resultado) setErrorServidor(resultado.error);
  };

  const control = (clave: Clave) => {
    const id = `${idBase}-${clave}`;
    const error = errores[clave];
    return {
      id,
      value: valores[clave],
      onBlur: () => alSalir(clave),
      'aria-required': CLAVES_OBLIGATORIAS.includes(clave) ? true : undefined,
      'aria-invalid': error ? true : undefined,
      'aria-describedby':
        [error ? `${id}-error` : null, clave === 'version' ? `${id}-ayuda` : null]
          .filter(Boolean)
          .join(' ') || undefined,
      className: `${CLASE_CAMPO_FILTRO} ${error ? 'border-saie-danger!' : ''}`,
    };
  };

  const campo = (clave: Clave, nodo: React.ReactNode, ayuda?: string, obligatorio = false) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${idBase}-${clave}`} className={CLASE_ETIQUETA}>
        {ETIQUETAS[clave]}
        {/* E-05: se marcan los opcionales; los obligatorios no llevan asterisco. */}
        {!obligatorio && <span className="ml-1 font-normal text-saie-muted">(opcional)</span>}
      </label>
      {nodo}
      {ayuda && (
        <p id={`${idBase}-${clave}-ayuda`} className={CLASE_AYUDA}>
          {ayuda}
        </p>
      )}
      {errores[clave] && (
        <p id={`${idBase}-${clave}-error`} className="m-0 text-sm font-medium text-saie-danger">
          {errores[clave]}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={guardar} noValidate className="flex grow flex-col gap-3">
      {campo(
        'nombre',
        <input
          type="text"
          {...control('nombre')}
          onChange={(e) => cambiar('nombre', e.target.value)}
        />,
        undefined,
        true,
      )}
      {campo(
        'version',
        <input
          type="text"
          placeholder="Ej. 3.12"
          {...control('version')}
          disabled={software !== null}
          onChange={(e) => cambiar('version', e.target.value)}
        />,
        software
          ? 'La versión no se cambia: para otra versión, agrega un software nuevo.'
          : 'Déjala vacía si no aplica. Con números (3.12) se puede exigir una versión mínima.',
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Desplegable
            id={`${idBase}-categoria`}
            etiqueta={ETIQUETAS.categoria}
            className="[&_button]:min-w-0"
            obligatorio
            invalido={Boolean(errores.categoria)}
            descritoPor={errores.categoria ? `${idBase}-categoria-error` : undefined}
            valor={valores.categoria}
            onCambiar={(v) => cambiar('categoria', v)}
            opciones={[
              { valor: '', etiqueta: 'Elige una categoría' },
              ...CATEGORIAS_SOFTWARE.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta })),
            ]}
          />
          {errores.categoria && (
            <p
              id={`${idBase}-categoria-error`}
              className="m-0 text-sm font-medium text-saie-danger"
            >
              {errores.categoria}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Desplegable
            id={`${idBase}-tipoLicencia`}
            etiqueta={ETIQUETAS.tipoLicencia}
            className="[&_button]:min-w-0"
            obligatorio
            invalido={Boolean(errores.tipoLicencia)}
            descritoPor={errores.tipoLicencia ? `${idBase}-tipoLicencia-error` : undefined}
            valor={valores.tipoLicencia}
            onCambiar={(v) => cambiar('tipoLicencia', v)}
            opciones={LICENCIAS.map((l) => ({ valor: l.valor, etiqueta: l.etiqueta }))}
          />
          {errores.tipoLicencia && (
            <p
              id={`${idBase}-tipoLicencia-error`}
              className="m-0 text-sm font-medium text-saie-danger"
            >
              {errores.tipoLicencia}
            </p>
          )}
        </div>
      </div>
      {campo(
        'fabricante',
        <input
          type="text"
          placeholder="Ej. Microsoft"
          {...control('fabricante')}
          onChange={(e) => cambiar('fabricante', e.target.value)}
        />,
      )}
      {campo(
        'descripcion',
        <textarea
          rows={3}
          {...control('descripcion')}
          className={`${control('descripcion').className} h-auto py-2`}
          onChange={(e) => cambiar('descripcion', e.target.value)}
        />,
      )}

      {resumenVisible && (
        <ResumenErrores
          errores={CLAVES.filter((c) => errores[c]).map((c) => ({
            idCampo: `${idBase}-${c}`,
            etiqueta: ETIQUETAS[c],
            mensaje: errores[c] as string,
          }))}
        />
      )}
      {errorServidor && <Aviso tono="error">{errorServidor}</Aviso>}

      {/* T-13: enviar al pie, a la derecha, junto a “Cancelar”. */}
      <GrupoAcciones className={`${CLASE_PIE_MODAL} mt-auto!`}>
        <Boton variante="cancelar" tamano="sm" onClick={onCancelar} disabled={cargando}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="sm" cargando={cargando} textoCargando="Guardando…">
          {software ? 'Guardar cambios' : 'Agregar al catálogo'}
        </Boton>
      </GrupoAcciones>
    </form>
  );
};

export default FormularioSoftware;
