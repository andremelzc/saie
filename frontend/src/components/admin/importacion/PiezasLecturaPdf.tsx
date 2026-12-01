import React, { useState } from 'react';
import { TablaDatos, CabeceraTabla } from '../../ui/TablaDatos';
import { plural } from '../../../utils/texto';
import { TEMAS_INFORMATIVOS } from '../../../utils/importacion';
import type { AConfirmarPdfSumDTO } from '../../../types/admin';

/**
 * Piezas comunes de los asistentes que leen un PDF del SUM (programación y matriculados): la lista
 * “A confirmar”.
 */

/** Cuántos casos se ven antes de “Ver todos”. */
const CASOS_VISIBLES = 4;

/** Filas de una tabla de alumnos antes de “Ver todos”. */
const FILAS_TABLA = 8;

export const ListaAConfirmar: React.FC<{ aConfirmar: AConfirmarPdfSumDTO[] }> = ({
  aConfirmar,
}) => {
  const revisar = aConfirmar.filter((a) => !TEMAS_INFORMATIVOS.has(a.tema));
  const informativos = aConfirmar.filter((a) => TEMAS_INFORMATIVOS.has(a.tema));
  return (
    <div className="flex flex-col gap-5">
      {revisar.length > 0 && (
        <GrupoAConfirmar titulo="Revisa antes de importar" puntos={revisar} tono="advertencia" />
      )}
      {informativos.length > 0 && (
        <GrupoAConfirmar titulo="Para que lo sepas" puntos={informativos} tono="neutro" />
      )}
    </div>
  );
};

const GrupoAConfirmar: React.FC<{
  titulo: string;
  puntos: AConfirmarPdfSumDTO[];
  tono: 'advertencia' | 'neutro';
}> = ({ titulo, puntos, tono }) => (
  <section className="flex flex-col gap-2">
    <h3 className="m-0 text-pequeno font-semibold tracking-wide text-saie-muted uppercase">
      {titulo}
    </h3>
    <ul className="m-0 flex list-none flex-col divide-y divide-saie-divider rounded-xl border border-saie-divider bg-white p-0">
      {puntos.map((a) => (
        <PuntoAConfirmar key={`${a.tema}-${a.titulo}`} punto={a} tono={tono} />
      ))}
    </ul>
  </section>
);

/**
 * Un punto: qué pasa y, debajo, lo que provoca (el texto tras los dos puntos del título), con sus
 * casos. Los primeros se ven; el resto, con “Ver todos”, sin una lista con su propio desplazamiento.
 */
const PuntoAConfirmar: React.FC<{ punto: AConfirmarPdfSumDTO; tono: 'advertencia' | 'neutro' }> = ({
  punto,
  tono,
}) => {
  const [todos, setTodos] = useState(false);
  const corte = punto.titulo.indexOf(': ');
  const que = corte >= 0 ? punto.titulo.slice(0, corte) : punto.titulo;
  const efecto = corte >= 0 ? punto.titulo.slice(corte + 2) : null;
  // Un solo caso que es una explicación (no una sección), va como texto.
  const explicacion = punto.detalle.length === 1 && TEMAS_INFORMATIVOS.has(punto.tema);
  // Las listas de alumnos (“Nombre (código)”) se leen mejor como tabla.
  const alumnos =
    punto.tema === 'alumnos' && !explicacion
      ? punto.detalle.map((d) => /^(.*) \(([^()]+)\)$/.exec(d))
      : [];
  const comoTabla = alumnos.length > 0 && alumnos.every(Boolean);
  const cuantos = comoTabla ? FILAS_TABLA : CASOS_VISIBLES;
  const visibles = todos ? punto.detalle : punto.detalle.slice(0, cuantos);
  return (
    <li className="flex gap-3 px-4 py-3">
      <span
        aria-hidden="true"
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
          tono === 'advertencia' ? 'bg-saie-warning-strong' : 'bg-saie-muted/50'
        }`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3 font-semibold text-saie-text">
          <span>{que.charAt(0).toUpperCase() + que.slice(1)}</span>
          {!explicacion && (
            <span className="text-pequeno font-normal text-saie-muted tabular-nums">
              {plural(punto.detalle.length, 'caso', 'casos')}
            </span>
          )}
        </p>
        {efecto && (
          <p className="m-0 text-pequeno text-saie-muted">
            {efecto.charAt(0).toUpperCase() + efecto.slice(1)}.
          </p>
        )}
        {explicacion ? (
          <p className="m-0 text-cuerpo text-saie-text">{punto.detalle[0]}</p>
        ) : (
          <>
            {comoTabla ? (
              // Sin desplazamiento propio: ya se desplaza el modal.
              <TablaDatos etiqueta={que} className="mt-1 lg:max-h-none! lg:overflow-y-visible!">
                <CabeceraTabla compacta columnas={['Código', 'Alumno']} />
                <tbody>
                  {alumnos.slice(0, visibles.length).map((m) => (
                    <tr key={m![2]} className="border-t border-saie-divider">
                      <td className="px-3 py-1.5 text-saie-muted tabular-nums">{m![2]}</td>
                      <td className="px-3 py-1.5 text-saie-text">{m![1]}</td>
                    </tr>
                  ))}
                </tbody>
              </TablaDatos>
            ) : (
              <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-cuerpo text-saie-text">
                {visibles.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
            {punto.detalle.length > cuantos && (
              <button
                type="button"
                onClick={() => setTodos((v) => !v)}
                aria-expanded={todos}
                className="self-start text-pequeno font-semibold text-saie-primary underline-offset-2 hover:underline"
              >
                {todos ? 'Ver menos' : `Ver los ${punto.detalle.length}`}
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
};

export interface PasoLectura {
  titulo: string;
  estado: 'actual' | 'hecho' | 'omitido' | 'pendiente';
}

/**
 * Los pasos de una importación de varias tablas (reporte del SUM o libro de carga): primero se
 * revisa lo leído y luego cada tabla por separado, así que desde la primera pantalla se ve que
 * nada se guarda de golpe.
 */
export const PasosLectura: React.FC<{ pasos: PasoLectura[]; etiqueta: string }> = ({
  pasos,
  etiqueta,
}) => (
  <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={etiqueta}>
    {pasos.map((p, i) => (
      <li
        key={p.titulo}
        aria-current={p.estado === 'actual' ? 'step' : undefined}
        className={`rounded-full px-3 py-1 text-pequeno ${
          p.estado === 'actual'
            ? 'bg-saie-primary text-white'
            : p.estado === 'pendiente' || p.estado === 'omitido'
              ? 'bg-saie-canvas text-saie-muted'
              : 'bg-saie-success-soft text-saie-success-strong'
        }`}
      >
        {i + 1}. {p.titulo}
        {p.estado === 'omitido' ? ' (omitido)' : ''}
      </li>
    ))}
  </ol>
);
