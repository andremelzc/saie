import React from 'react';
import { SelectorHora } from '../ui/fechas/SelectorHora';
import type { DiaSemana } from '../../types/consulta';
import { ETIQUETA_DIA } from '../../utils/horario';
import { DIAS_FRANJA, idCampoFranja, nuevaFranja } from '../../utils/franjasSeccion';
import type { FranjaEditable } from '../../utils/franjasSeccion';
import { Boton } from '../ui/Boton';
import { CLASE_AYUDA, CLASE_ETIQUETA } from '../ui/campos';
import { Desplegable } from '../ui/Desplegable';

export interface EditorHorarioSeccionProps {
  /** Prefijo de los ids de los campos (uno por sección). */
  idBase: string;
  franjas: FranjaEditable[];
  onCambiar: (franjas: FranjaEditable[]) => void;
  /** Error de cada franja, por su clave (ver `validarFranjas`). */
  errores: Record<string, string>;
  deshabilitado?: boolean;
  /** Consecuencia de guardar el horario, solo cuando importa. */
  aviso?: string;
}

/**
 * Issue 4.62 — editor del horario de una sección: una fila por franja (día, inicio y fin), con
 * “Agregar franja” y “Quitar”. Los errores se muestran debajo de cada fila.
 */
export const EditorHorarioSeccion: React.FC<EditorHorarioSeccionProps> = ({
  idBase,
  franjas,
  onCambiar,
  errores,
  deshabilitado = false,
  aviso,
}) => {
  const actualizar = (clave: string, cambio: Partial<FranjaEditable>) =>
    onCambiar(franjas.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)));

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className={CLASE_ETIQUETA}>Horario</legend>
      {aviso && <p className={CLASE_AYUDA}>{aviso}</p>}

      {franjas.length === 0 ? (
        <p className="m-0 rounded-xl border border-dashed border-saie-divider p-3 text-sm text-saie-muted">
          Sin franjas: la sección no tendrá clases ni aula hasta que agregues una.
        </p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {franjas.map((f, i) => {
            const numero = i + 1;
            const error = errores[f.clave];
            const idError = `${idBase}-${f.clave}-error`;
            const descripcion = error ? idError : undefined;
            return (
              <li key={f.clave} className="flex flex-col gap-1">
                <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
                  <div className="flex min-w-0 flex-col gap-1 text-sm">
                    <span aria-hidden="true" className="font-medium text-saie-muted">
                      Día
                    </span>
                    <Desplegable
                      id={idCampoFranja(idBase, f.clave)}
                      etiqueta={`Día de la franja ${numero}`}
                      etiquetaVisible={false}
                      className="[&_button]:min-w-0"
                      invalido={Boolean(error)}
                      descritoPor={descripcion}
                      deshabilitado={deshabilitado}
                      valor={f.diaSemana}
                      onCambiar={(v) => actualizar(f.clave, { diaSemana: v as DiaSemana })}
                      opciones={DIAS_FRANJA.map((d) => ({ valor: d, etiqueta: ETIQUETA_DIA[d] }))}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 text-sm">
                    <span aria-hidden="true" className="font-medium text-saie-muted">
                      Inicio
                    </span>
                    <SelectorHora
                      etiqueta={`Hora de inicio de la franja ${numero}`}
                      etiquetaVisible={false}
                      valor={f.horaInicio}
                      onCambiar={(v) => actualizar(f.clave, { horaInicio: v })}
                      invalido={Boolean(error)}
                      descritoPor={descripcion}
                      deshabilitado={deshabilitado}
                      compacto
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 text-sm">
                    <span aria-hidden="true" className="font-medium text-saie-muted">
                      Fin
                    </span>
                    <SelectorHora
                      etiqueta={`Hora de fin de la franja ${numero}`}
                      etiquetaVisible={false}
                      valor={f.horaFin}
                      onCambiar={(v) => actualizar(f.clave, { horaFin: v })}
                      invalido={Boolean(error)}
                      descritoPor={descripcion}
                      deshabilitado={deshabilitado}
                      compacto
                    />
                  </div>
                  <Boton
                    variante="cancelar"
                    tamano="sm"
                    onClick={() => onCambiar(franjas.filter((x) => x.clave !== f.clave))}
                    disabled={deshabilitado}
                    aria-label={`Quitar la franja ${numero}`}
                  >
                    Quitar
                  </Boton>
                </div>
                {error && (
                  <p id={idError} className="m-0 text-sm font-medium text-saie-danger">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div>
        <Boton
          variante="secundario"
          tamano="sm"
          onClick={() => onCambiar([...franjas, nuevaFranja(franjas)])}
          disabled={deshabilitado}
        >
          Agregar franja
        </Boton>
      </div>
    </fieldset>
  );
};

export default EditorHorarioSeccion;
