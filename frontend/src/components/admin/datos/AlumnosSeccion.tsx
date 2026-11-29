import React, { useCallback, useEffect, useId, useState } from 'react';
import { useAccion } from '../../../hooks/useAccion';
import { useCarga } from '../../../hooks/useCarga';
import { matricular, obtenerMatriculados, retirar } from '../../../services/datosAcademicos';
import type { AlumnoMatriculadoDTO } from '../../../types/datosAcademicos';
import { formatearNombre } from '../../../utils/etiquetas';
import { AvisoError } from '../LayoutAdmin';
import { Aviso } from '../../ui/Aviso';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO, CLASE_ETIQUETA } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { PegarLista } from './PegarLista';

/** Cuánto dura el aviso con «Deshacer» tras retirar a un alumno (§8.4). */
const SEGUNDOS_DESHACER = 10;

export interface AlumnosSeccionProps {
  seccionId: string;
  /** Una sección desactivada no admite matrículas nuevas. */
  activa: boolean;
  /** Se matriculó o retiró a alguien: el listado de secciones vuelve a contar los alumnos. */
  onCambio: () => void;
}

/**
 * DA-03: los alumnos de la sección, con «Matricular» por código y «Retirar», que se puede deshacer
 * durante unos segundos. Las advertencias (el aula ya no alcanza, un alumno que necesita el piso
 * 1) quedan a la vista: la sección no se reasigna sola.
 */
export const AlumnosSeccion: React.FC<AlumnosSeccionProps> = ({ seccionId, activa, onCambio }) => {
  const cargar = useCallback(() => obtenerMatriculados(seccionId), [seccionId]);
  const { datos, cargando, error, recargar } = useCarga(cargar);
  const accion = useAccion();
  const [codigo, setCodigo] = useState('');
  const [abiertoMatricular, setAbiertoMatricular] = useState(false);
  const [abiertoPegar, setAbiertoPegar] = useState(false);
  const [advertencias, setAdvertencias] = useState<string[]>([]);
  const [retirado, setRetirado] = useState<AlumnoMatriculadoDTO | null>(null);
  const [porRetirar, setPorRetirar] = useState<AlumnoMatriculadoDTO | null>(null);
  const idCodigo = useId();

  // El aviso con «Deshacer» se va solo pasado un rato.
  useEffect(() => {
    if (!retirado) return;
    const t = window.setTimeout(() => setRetirado(null), SEGUNDOS_DESHACER * 1000);
    return () => window.clearTimeout(t);
  }, [retirado]);

  const trasCambio = (avisos: string[]) => {
    setAdvertencias(avisos);
    recargar();
    onCambio();
  };

  const matricularCodigo = async (valor: string, mensaje?: string) => {
    const limpio = valor.trim();
    if (!/^\d{8}$/.test(limpio)) {
      accion.limpiarError();
      setAdvertencias([]);
      return 'El código del alumno tiene 8 dígitos (ej. 20200001).';
    }
    const r = await accion.ejecutar(() => matricular(seccionId, limpio), {
      exito: (v) => mensaje ?? `Se matriculó a ${formatearNombre(v.alumno.nombre)}.`,
      avisarError: false,
    });
    if (r?.ok) {
      trasCambio(r.valor.advertencias);
      return null;
    }
    return r && !r.ok ? r.error : null;
  };

  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = await matricularCodigo(codigo);
    setErrorCodigo(error);
    if (!error) setCodigo('');
  };

  const retirarAlumno = async (a: AlumnoMatriculadoDTO) => {
    const r = await accion.ejecutar(() => retirar(seccionId, a.alumnoId));
    setPorRetirar(null);
    if (r?.ok) {
      setRetirado(a);
      trasCambio([]);
    }
  };

  const deshacer = async () => {
    if (!retirado) return;
    const alumno = retirado;
    setRetirado(null);
    await matricularCodigo(
      alumno.codigo,
      `${formatearNombre(alumno.nombre)} vuelve a estar matriculado.`,
    );
  };

  const alumnos = datos ?? [];

  return (
    <section
      aria-labelledby="titulo-alumnos-seccion"
      className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="titulo-alumnos-seccion" className="m-0 text-h3 text-saie-text">
          Alumnos{datos ? ` (${alumnos.length})` : ''}
        </h3>
        {activa && (
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="secundario"
              tamano="sm"
              aria-expanded={abiertoMatricular}
              onClick={() => setAbiertoMatricular((v) => !v)}
            >
              Matricular
            </Boton>
            <Boton
              variante="secundario"
              tamano="sm"
              aria-expanded={abiertoPegar}
              onClick={() => setAbiertoPegar((v) => !v)}
            >
              Pegar lista
            </Boton>
          </div>
        )}
      </div>

      {!activa && (
        <p className={CLASE_AYUDA}>La sección está desactivada: no admite matrículas nuevas.</p>
      )}

      {activa && abiertoPegar && (
        <PegarLista
          seccionId={seccionId}
          onCambio={() => trasCambio([])}
          onCerrar={() => setAbiertoPegar(false)}
        />
      )}

      {activa && abiertoMatricular && (
        <form
          onSubmit={(e) => void enviar(e)}
          noValidate
          className="flex flex-col gap-2 rounded-lg bg-saie-canvas p-3"
        >
          <label htmlFor={idCodigo} className={CLASE_ETIQUETA}>
            Código del alumno
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={idCodigo}
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value);
                setErrorCodigo(null);
              }}
              aria-invalid={errorCodigo ? true : undefined}
              aria-describedby={`${idCodigo}-ayuda`}
              placeholder="20200001"
              className={`${CLASE_CAMPO} max-w-48`}
            />
            <Boton
              type="submit"
              tamano="sm"
              cargando={accion.cargando}
              textoCargando="Matriculando…"
            >
              Matricular
            </Boton>
          </div>
          <p
            id={`${idCodigo}-ayuda`}
            className={errorCodigo ? 'm-0 text-sm text-saie-danger-strong' : CLASE_AYUDA}
          >
            {errorCodigo ??
              'Si el alumno aún no existe, créalo primero en Docentes y alumnos › Alumnos.'}
          </p>
        </form>
      )}

      {retirado && (
        <Aviso tono="info" className="flex flex-wrap items-center justify-between gap-2">
          <span>Se retiró a {formatearNombre(retirado.nombre)}.</span>
          <Boton variante="secundario" tamano="sm" onClick={() => void deshacer()}>
            Deshacer
          </Boton>
        </Aviso>
      )}

      {advertencias.length > 0 && (
        <Aviso tono="advertencia">
          <p className="m-0 font-semibold">Revisa el aula de la sección:</p>
          <ul className="m-0 mt-1 flex list-disc flex-col gap-1 pl-5">
            {advertencias.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {cargando && !datos ? (
        <EsqueletoCarga texto="Cargando alumnos…" />
      ) : alumnos.length === 0 ? (
        <p className={CLASE_AYUDA}>Aún no hay alumnos matriculados.</p>
      ) : (
        <ul className="m-0 flex max-h-96 list-none flex-col overflow-y-auto p-0">
          {alumnos.map((a) => (
            <li
              key={a.alumnoId}
              className="flex items-center justify-between gap-2 border-b border-saie-divider py-2 last:border-b-0"
            >
              <span className="flex min-w-0 flex-col text-sm">
                <span className="font-medium text-saie-text">
                  {formatearNombre(a.nombre)}
                  {a.movilidadReducida && (
                    <BadgeEstado tono="info" tamano="sm" className="ml-2">
                      Piso 1
                    </BadgeEstado>
                  )}
                </span>
                <span className="saie-codigo text-xs text-saie-muted">{a.codigo}</span>
              </span>
              <Boton
                variante="fantasma"
                tamano="sm"
                onClick={() => setPorRetirar(a)}
                disabled={accion.cargando}
                aria-label={`Retirar a ${formatearNombre(a.nombre)}`}
              >
                Retirar
              </Boton>
            </li>
          ))}
        </ul>
      )}

      <DialogoConfirmacion
        abierto={porRetirar !== null}
        titulo="¿Retirar de la sección?"
        descripcion={
          porRetirar && (
            <>
              <strong>
                {formatearNombre(porRetirar.nombre)} ({porRetirar.codigo})
              </strong>{' '}
              dejará de estar matriculado en esta sección. Podrás deshacerlo durante{' '}
              {SEGUNDOS_DESHACER} segundos.
            </>
          )
        }
        textoConfirmar="Retirar"
        variante="peligro"
        cargando={accion.cargando}
        textoCargando="Retirando…"
        onConfirmar={() => porRetirar && void retirarAlumno(porRetirar)}
        onCancelar={() => setPorRetirar(null)}
      />
    </section>
  );
};

export default AlumnosSeccion;
