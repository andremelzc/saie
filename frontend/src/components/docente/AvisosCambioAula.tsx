import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CambioAulaDocenteDTO } from '../../types/docente';
import {
  avisosPendientes,
  guardarAvisoVisto,
  leerAvisosVistos,
  textoEspacios,
  tituloCambio,
} from '../../utils/avisosCambioAula';
import { formatearFechaCorta } from '../../utils/fechas';
import { plural } from '../../utils/texto';
import { Boton } from '../ui/Boton';

/**
 * Issue 7.18 (riesgo R24): avisa al docente y al alumno que una sección cambió de aula, para que
 * no vayan al aula anterior. Cada aviso ocupa una fila con el aula nueva; la anterior se despliega
 * y «Entendido» lo cierra.
 */
export const AvisosCambioAula: React.FC<{
  cambios: CambioAulaDocenteDTO[];
  /** Ruta de la portada: fuera de ella basta una línea que lleve a los avisos. */
  enlaceResumen?: string;
}> = ({ cambios, enlaceResumen }) => {
  const [vistos, setVistos] = useState<string[]>(leerAvisosVistos);
  const pendientes = avisosPendientes(cambios, vistos);
  if (pendientes.length === 0) return null;
  const titulo = pendientes.length === 1 ? 'Cambio de aula' : 'Cambios de aula';

  if (enlaceResumen) {
    return (
      <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-saie-warning-strong/30 bg-saie-warning-soft px-4 py-2.5 text-sm text-saie-warning-strong">
        <span className="font-semibold">
          {plural(pendientes.length, 'cambio de aula', 'cambios de aula')} sin revisar.
        </span>
        <Link
          to={enlaceResumen}
          className="font-semibold text-saie-primary underline underline-offset-2 hover:decoration-2"
        >
          Ver en Inicio
        </Link>
      </p>
    );
  }

  return (
    <section aria-labelledby="titulo-cambios-aula" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="titulo-cambios-aula" className="m-0 text-sm font-bold text-saie-text">
          {titulo}
        </h2>
        {pendientes.length > 1 && (
          <Boton
            variante="fantasma"
            tamano="sm"
            onClick={() => pendientes.forEach((c) => setVistos(guardarAvisoVisto(c.id)))}
          >
            Marcar todos como vistos
          </Boton>
        )}
      </div>
      <ul className="m-0 list-none divide-y divide-saie-divider overflow-hidden rounded-xl border border-saie-warning-strong/30 bg-white p-0">
        {pendientes.map((c) => (
          <li
            key={c.id}
            className="flex flex-col gap-2 border-l-4 border-l-saie-warning-strong px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
          >
            <div className="flex min-w-0 flex-col gap-0.5 text-sm">
              <p className="m-0 font-semibold text-saie-text">{tituloCambio(c)}</p>
              <p className="m-0 text-saie-text">
                <span className="font-semibold text-saie-warning-strong">Ahora:</span>{' '}
                {textoEspacios(c.espaciosNuevos)}
              </p>
              <details className="text-saie-muted">
                <summary className="w-fit cursor-pointer text-xs underline-offset-2 hover:underline pointer-coarse:py-2">
                  Ver el aula anterior
                </summary>
                <p className="m-0 mt-1">
                  <span className="font-semibold">Antes:</span>{' '}
                  {textoEspacios(c.espaciosAnteriores)}
                </p>
                <p className="m-0 text-xs">Cambio del {formatearFechaCorta(c.fecha)}</p>
              </details>
            </div>
            <Boton
              variante="secundario"
              tamano="sm"
              claseContenedor="shrink-0 self-start sm:self-center"
              onClick={() => setVistos(guardarAvisoVisto(c.id))}
              aria-label={`Entendido: ${tituloCambio(c)}`}
            >
              Entendido
            </Boton>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default AvisosCambioAula;
