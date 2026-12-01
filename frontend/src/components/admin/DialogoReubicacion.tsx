import React, { useEffect, useId, useState } from 'react';
import type { SeccionSimuladaDTO, SimulacionReubicacionDTO } from '../../types/admin';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { grupoYTipo, nombreEspacio } from '../../utils/etiquetas';

/** Cuántas secciones con alternativa se listan antes de plegar el resto. */
const MAX_CON_ALTERNATIVA = 5;

export interface DialogoReubicacionProps {
  abierto: boolean;
  alertaId: string;
  /** “Lab 01 · Nuevo Pabellón”: el espacio de la alerta. */
  espacio: string;
  /** F-09: simula la reubicación. Sin ella, el diálogo solo explica qué va a pasar. */
  simular?: (alertaId: string) => Promise<SimulacionReubicacionDTO>;
  /** `dejarSinAula` solo se pasa si hubo simulación. */
  onConfirmar: (dejarSinAula?: string[]) => void;
  onCancelar: () => void;
}

type Estado =
  | { fase: 'cargando' }
  | { fase: 'lista'; secciones: SeccionSimuladaDTO[] }
  | { fase: 'sin-simulacion' };

// T-01: la simulación no trae el nombre del curso; al menos el grupo y el tipo, nunca “2-LAB”.
const nombre = (s: SeccionSimuladaDTO) => `${s.codigoCurso} · ${grupoYTipo(s)}`;

/**
 * “Aula 305 - Laboratorio 02 · Antiguo Pabellón, Aula 306 - …” → “Lab 02 (Aula 305), Lab 03 (Aula
 * 306)”: el servidor manda el nombre completo de cada espacio; aquí basta el corto.
 */
function lugaresCortos(texto: string | null | undefined): string {
  if (!texto) return 'sin aula';
  return texto
    .split(/,\s*(?=Aula|Lab|Laboratorio)/i)
    .map((parte) => nombreEspacio(parte.split(' · ')[0].trim()))
    .join(', ');
}

/**
 * F-09: antes de reubicar, muestra qué pasará con cada sección de la alerta: a dónde va cada una y
 * cuáles no tienen alternativa. Para estas, Coordinación elige entre conservar el espacio actual
 * (por defecto) o dejarlas sin aula. Así ninguna sección pierde su aula sin que nadie lo decida.
 */
export const DialogoReubicacion: React.FC<DialogoReubicacionProps> = (props) =>
  // Se monta al abrir: cada apertura simula de nuevo y empieza sin secciones marcadas.
  props.abierto ? <DialogoAbierto {...props} /> : null;

const DialogoAbierto: React.FC<DialogoReubicacionProps> = ({
  alertaId,
  espacio,
  simular,
  onConfirmar,
  onCancelar,
}) => {
  const idBase = useId();
  const [estado, setEstado] = useState<Estado>(
    simular ? { fase: 'cargando' } : { fase: 'sin-simulacion' },
  );
  const [dejarSinAula, setDejarSinAula] = useState<Set<string>>(new Set());
  const [verTodas, setVerTodas] = useState(false);

  useEffect(() => {
    if (!simular) return;
    let vigente = true;
    simular(alertaId)
      .then((r) => {
        if (!vigente) return;
        // Si la simulación no responde como se espera, se confirma sin ella (el servidor
        // conserva igual el espacio de las secciones sin alternativa).
        setEstado(
          Array.isArray(r?.secciones)
            ? { fase: 'lista', secciones: r.secciones }
            : { fase: 'sin-simulacion' },
        );
      })
      .catch(() => {
        if (vigente) setEstado({ fase: 'sin-simulacion' });
      });
    return () => {
      vigente = false;
    };
  }, [alertaId, simular]);

  const alternar = (seccionId: string, marcada: boolean) =>
    setDejarSinAula((prev) => {
      const siguiente = new Set(prev);
      if (marcada) siguiente.add(seccionId);
      else siguiente.delete(seccionId);
      return siguiente;
    });

  let descripcion: React.ReactNode;
  if (estado.fase === 'cargando') {
    // Mientras calcula no se confirma: primero se ve a dónde iría cada sección.
    descripcion = <p className="m-0">Calculando a dónde iría cada sección…</p>;
  } else if (estado.fase === 'sin-simulacion') {
    descripcion = (
      <p className="m-0">
        Se volverá a asignar cada sección afectada en {espacio}. Las que no encuentren otro espacio
        conservarán el actual, y la alerta se cerrará cuando ya no afecte a ninguna.
      </p>
    );
  } else {
    const conAlternativa = estado.secciones.filter((s) => s.propuesta);
    const sinAlternativa = estado.secciones.filter((s) => !s.propuesta);
    const visibles = verTodas ? conAlternativa : conAlternativa.slice(0, MAX_CON_ALTERNATIVA);
    descripcion = (
      <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
        <p className="m-0">
          {conAlternativa.length === 1
            ? '1 sección cambia de espacio'
            : `${conAlternativa.length} secciones cambian de espacio`}
          {sinAlternativa.length > 0 &&
            `; ${sinAlternativa.length} no ${sinAlternativa.length === 1 ? 'tiene' : 'tienen'} alternativa`}
          .
        </p>
        {conAlternativa.length > 0 && (
          <ul className="m-0 list-none divide-y divide-saie-divider rounded-lg border border-saie-divider p-0">
            {visibles.map((s) => (
              // La sección y, debajo, de dónde a dónde va.
              <li key={s.seccionId} className="flex flex-col px-3 py-2">
                <span className="font-semibold text-saie-text">{nombre(s)}</span>
                <span className="text-saie-muted">
                  {lugaresCortos(s.actual)} <span aria-hidden="true">→</span>
                  <span className="sr-only">pasa a</span>{' '}
                  <span className="font-semibold text-saie-text">{lugaresCortos(s.propuesta)}</span>
                </span>
              </li>
            ))}
            {conAlternativa.length > visibles.length && (
              <li>
                <button
                  type="button"
                  className="min-h-9 cursor-pointer text-sm font-semibold text-saie-primary underline hover:decoration-2 pointer-coarse:min-h-11"
                  onClick={() => setVerTodas(true)}
                >
                  Ver {conAlternativa.length - visibles.length} más
                </button>
              </li>
            )}
          </ul>
        )}
        {sinAlternativa.length > 0 && (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 p-0 font-semibold">
              Sin alternativa: conservan su espacio actual, aunque no alcance
            </legend>
            {sinAlternativa.map((s) => {
              const id = `${idBase}-${s.seccionId}`;
              return (
                <div key={s.seccionId} className="rounded-lg bg-saie-canvas p-2">
                  <p className="m-0">
                    <span className="font-semibold">{nombre(s)}</span>
                    {s.actual && ` · sigue en ${lugaresCortos(s.actual)}`}
                  </p>
                  {s.motivo && <p className="m-0 text-saie-muted">{s.motivo}</p>}
                  <label
                    htmlFor={id}
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
                  >
                    <input
                      id={id}
                      type="checkbox"
                      className="h-6 w-6 shrink-0 accent-saie-primary"
                      checked={dejarSinAula.has(s.seccionId)}
                      onChange={(e) => alternar(s.seccionId, e.target.checked)}
                    />
                    <span>Dejarla sin aula (queda en revisión en el inicio)</span>
                  </label>
                </div>
              );
            })}
          </fieldset>
        )}
      </div>
    );
  }

  return (
    <DialogoConfirmacion
      abierto
      titulo="¿Reubicar las secciones afectadas?"
      descripcion={descripcion}
      textoConfirmar="Sí, reubicar"
      // Mientras calcula, todavía no se sabe a dónde irá cada sección.
      confirmarDeshabilitado={estado.fase === 'cargando'}
      onConfirmar={() => (estado.fase === 'lista' ? onConfirmar([...dejarSinAula]) : onConfirmar())}
      onCancelar={onCancelar}
    />
  );
};

export default DialogoReubicacion;
