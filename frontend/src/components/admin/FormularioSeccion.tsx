import React, { useEffect, useMemo, useState } from 'react';
import EditorHorarioSeccion from './EditorHorarioSeccion';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../ui/campos';
import { Desplegable } from '../ui/Desplegable';
import { CLASE_PIE_MODAL } from '../ui/Modal';
import { ResumenErrores } from '../ui/ResumenErrores';
import { useAccion } from '../../hooks/useAccion';
import { editarSeccion } from '../../services/admin';
import type { DocenteParaAsignarDTO } from '../../services/admin';
import type {
  CambiosSeccion,
  ComparacionVersion,
  ResultadoEdicionSeccionDTO,
  SeccionAdminDTO,
  SoftwareDTO,
  TipoEspacio,
} from '../../types/admin';
import { admiteVersionMinima } from '../../utils/catalogoSoftware';
import { formatearNombre } from '../../utils/etiquetas';
import {
  aFranjas,
  aFranjasEditables,
  idCampoFranja,
  mismasFranjas,
  textoFranja,
  validarFranjas,
} from '../../utils/franjasSeccion';
import type { FranjaEditable } from '../../utils/franjasSeccion';

const COMPARACIONES: { valor: ComparacionVersion; etiqueta: string }[] = [
  { valor: 'CUALQUIERA', etiqueta: 'Cualquier versión' },
  { valor: 'MINIMA', etiqueta: 'Versión mínima o superior' },
  { valor: 'EXACTA', etiqueta: 'Versión exacta' },
];

/** A partir de cuántos programas hace falta buscar en el catálogo. */
const SOFTWARE_CON_BUSCADOR = 9;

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

export interface FormularioSeccionProps {
  seccion: SeccionAdminDTO;
  docentes: DocenteParaAsignarDTO[];
  catalogo: SoftwareDTO[];
  onGuardado: (resultado: ResultadoEdicionSeccionDTO) => void;
  onCancelar: () => void;
  /** Avisa al modal si hay cambios sin guardar, para pedir confirmación al cerrarlo. */
  onCambiosPendientes?: (hay: boolean) => void;
}

/**
 * Edición de una sección dentro de `Modal`: tipo de aula, docente, horario (Issue 4.62) y software
 * requerido (Issue 4.31).
 */
export const FormularioSeccion: React.FC<FormularioSeccionProps> = ({
  seccion,
  docentes,
  catalogo,
  onGuardado,
  onCancelar,
  onCambiosPendientes,
}) => {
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
      ? 'Un aula teórica no tiene software: elige “Laboratorio” o quita el software marcado.'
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
    const copia = { ...elegidos };
    if (copia[id]) delete copia[id];
    else copia[id] = 'CUALQUIERA';
    setElegidos(copia);
    if (errorTipo) setErrorTipo(validarTipo(tipo, copia));
  };

  const guardar = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (guardando || !hayCambios) return;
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

  const idTipo = `tipo-seccion-${seccion.id}`;
  // Un aula teórica no exige software: el bloque solo se ve en laboratorios o si quedó marcado.
  const verSoftware = tipo === 'LABORATORIO' || Object.keys(elegidos).length > 0;

  return (
    <form onSubmit={guardar} noValidate className="flex grow flex-col gap-4">
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-1">
          <Desplegable
            id={idTipo}
            etiqueta="Tipo de espacio"
            className="[&_button]:min-w-0"
            invalido={Boolean(errorTipo)}
            descritoPor={errorTipo ? `${idTipo}-error` : undefined}
            valor={tipo}
            onCambiar={(v) => {
              const nuevo = v as TipoEspacio;
              setTipo(nuevo);
              if (errorTipo) setErrorTipo(validarTipo(nuevo, elegidos));
            }}
            opciones={[
              { valor: 'AULA_TEORICA', etiqueta: 'Aula teórica' },
              { valor: 'LABORATORIO', etiqueta: 'Laboratorio' },
            ]}
          />
          {errorTipo && (
            <p id={`${idTipo}-error`} className="m-0 text-sm font-medium text-saie-danger">
              {errorTipo}
            </p>
          )}
        </div>
        <Desplegable
          etiqueta="Docente"
          className="min-w-0 [&_button]:min-w-0"
          valor={docenteId}
          onCambiar={setDocenteId}
          opciones={[
            { valor: '', etiqueta: 'Sin asignar' },
            ...docentes.map((d) => ({
              valor: d.id,
              etiqueta: `${formatearNombre(d.nombre)} (${d.codigoDocente})`,
            })),
          ]}
        />
      </div>

      <EditorHorarioSeccion
        idBase={`horario-${seccion.id}`}
        franjas={franjas}
        onCambiar={setFranjas}
        errores={erroresFranjas}
        deshabilitado={guardando}
        aviso={
          horarioCambiado
            ? 'Al guardar, la sección se vuelve a asignar con este horario.'
            : undefined
        }
      />

      {verSoftware && (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={`mb-1 p-0 ${CLASE_ETIQUETA}`}>Software requerido</legend>
          <p className={`${CLASE_AYUDA} mb-1`}>
            Solo se le asignará un laboratorio que tenga todo lo marcado.
          </p>
          {catalogo.length >= SOFTWARE_CON_BUSCADOR && (
            <input
              type="search"
              placeholder="Buscar software"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className={`${CLASE_CAMPO_FILTRO} mb-1`}
              aria-label="Buscar software del catálogo"
            />
          )}
          <ul className="m-0 list-none p-0">
            {filtrados.length === 0 && (
              <li className={CLASE_AYUDA}>No hay software que coincida.</li>
            )}
            {filtrados.map((s) => {
              const marcado = Boolean(elegidos[s.id]);
              const admiteMinima = admiteVersionMinima(s.version ?? '');
              return (
                <li key={s.id} className="flex min-h-11 flex-wrap items-center gap-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm text-saie-text">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-saie-primary sm:h-4 sm:w-4"
                      checked={marcado}
                      onChange={() => alternar(s.id)}
                    />
                    <span>
                      {s.nombre}
                      {s.version && <span className="text-saie-muted"> {s.version}</span>}
                    </span>
                  </label>
                  {marcado && (
                    <Desplegable
                      etiqueta={`Regla de versión para ${s.nombre}`}
                      etiquetaVisible={false}
                      className="w-60"
                      valor={elegidos[s.id]}
                      onCambiar={(v) =>
                        setElegidos((actual) => ({ ...actual, [s.id]: v as ComparacionVersion }))
                      }
                      // Spec 08 §3: “mínima” solo con versiones numéricas (3.11, 2024.1).
                      opciones={COMPARACIONES.filter(
                        (c) => c.valor !== 'MINIMA' || admiteMinima || elegidos[s.id] === 'MINIMA',
                      )}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {resumenVisible && (errorTipo || Object.keys(erroresFranjas).length > 0) && (
        <ResumenErrores
          errores={[
            ...(errorTipo
              ? [{ idCampo: idTipo, etiqueta: 'Tipo de espacio', mensaje: errorTipo }]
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

      <footer className={`${CLASE_PIE_MODAL} mt-auto! flex flex-wrap justify-end gap-2`}>
        <Boton variante="cancelar" tamano="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Boton>
        <Boton
          type="submit"
          tamano="sm"
          disabled={!hayCambios}
          cargando={guardando}
          textoCargando="Guardando…"
        >
          Guardar cambios
        </Boton>
      </footer>
    </form>
  );
};

export default FormularioSeccion;
