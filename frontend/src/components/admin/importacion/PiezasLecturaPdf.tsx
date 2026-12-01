import React, { useState } from 'react';
import { TablaDatos, CabeceraTabla } from '../../ui/TablaDatos';
import { plural } from '../../../utils/texto';
import { TIPO_ESPACIO } from '../../../utils/diccionarios';
import { etiquetaDia } from '../../../utils/etiquetas';
import { TEMAS_INFORMATIVOS } from '../../../utils/importacion';
import type { AConfirmarPdfSumDTO, TablaImportacionDTO } from '../../../types/admin';

/**
 * Piezas comunes de los asistentes que leen un PDF del SUM (programación y matriculados): la lista
 * “A confirmar” y la tabla con lo leído.
 */

const FILAS_VISIBLES = 100;

/** Cuántos casos se ven antes de “Ver todos”. */
const CASOS_VISIBLES = 4;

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
  const visibles = todos ? punto.detalle : punto.detalle.slice(0, CASOS_VISIBLES);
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
            <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-cuerpo text-saie-text">
              {visibles.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            {punto.detalle.length > CASOS_VISIBLES && (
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

/** Las filas leídas de un PDF, como las importará el asistente. */
export const VistaTabla: React.FC<{ tabla: TablaImportacionDTO; etiqueta: string }> = ({
  tabla: t,
  etiqueta,
}) => {
  // Los valores del sistema se muestran con su nombre (“Aula teórica”, “Miércoles”).
  const columnaTipo = t.encabezados.indexOf(t.columnasSugeridas.tipoEspacioRequerido ?? '');
  const columnaDia = t.encabezados.indexOf(t.columnasSugeridas.diaSemana ?? '');
  const mostrar = (v: string, j: number) =>
    j === columnaTipo ? (TIPO_ESPACIO[v] ?? v) : j === columnaDia ? etiquetaDia(v) : v;
  return (
    <>
      {/* Sin desplazamiento propio: ya se desplaza el modal. */}
      <TablaDatos etiqueta={etiqueta} className="lg:max-h-none! lg:overflow-y-visible!">
        <CabeceraTabla compacta columnas={t.encabezados} />
        <tbody>
          {t.filas.slice(0, FILAS_VISIBLES).map((fila, i) => (
            <tr key={i} className="border-t border-saie-divider">
              {fila.map((v, j) => (
                <td key={j} className="px-3 py-2">
                  {v ? mostrar(v, j) : <span className="text-saie-muted">—</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TablaDatos>
      {t.filas.length > FILAS_VISIBLES && (
        <p className="m-0 mt-2 text-pequeno text-saie-muted">
          Se muestran las primeras {FILAS_VISIBLES} de {t.filas.length}.
        </p>
      )}
    </>
  );
};
