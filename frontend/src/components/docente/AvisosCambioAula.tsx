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
import { formatearNombre, grupoYTipo } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';
import { Boton } from '../ui/Boton';

/**
 * Issue 7.18 (riesgo R24): avisa al docente y al alumno que una sección cambió de aula, para que
 * no vayan al aula anterior. Cada aviso ocupa una fila con el aula nueva; la anterior se despliega
 * y “Entendido” lo cierra.
 */
/**
 * Columnas de la rejilla según cuántos avisos hay, para que ninguna fila quede a medias: uno ocupa
 * todo el ancho; dos, mitad y mitad; cuatro, dos y dos; tres (o cinco y más), en tercios.
 */
function columnasDeCambios(cantidad: number): string {
  if (cantidad <= 1) return '';
  if (cantidad === 2 || cantidad === 4) return 'sm:grid-cols-2';
  return 'sm:grid-cols-2 lg:grid-cols-3';
}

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
    <section aria-labelledby="titulo-cambios-aula" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div>
          <h2 id="titulo-cambios-aula" className="m-0 text-lg font-bold text-saie-text">
            {titulo}
          </h2>
          <p className="m-0 text-sm text-saie-muted">
            Ve directo al aula nueva; la anterior ya no corresponde.
          </p>
        </div>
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
      {/*
        Una tarjeta por cambio, en rejilla a todo el ancho. Lo anterior y lo nuevo se ven a la vez
        (sin desplegar nada): primero el curso, luego de dónde a dónde.
      */}
      <ul className={`m-0 grid list-none gap-3 p-0 ${columnasDeCambios(pendientes.length)}`}>
        {pendientes.map((c) => (
          <li
            key={c.id}
            className="flex flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-4"
          >
            <div className="flex min-w-0 flex-col">
              <p className="m-0 text-base font-bold leading-6 text-saie-text">
                {formatearNombre(c.nombreCurso)}
              </p>
              <p className="m-0 text-sm text-saie-muted">
                {grupoYTipo(c)} · desde el {formatearFechaCorta(c.fecha)}
              </p>
            </div>
            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-xs font-bold uppercase tracking-wider text-saie-muted">Antes</dt>
              <dd className="m-0 text-saie-muted line-through decoration-saie-muted/60">
                {textoEspacios(c.espaciosAnteriores)}
              </dd>
              <dt className="text-xs font-bold uppercase tracking-wider text-saie-warning-strong">
                Ahora
              </dt>
              <dd className="m-0 font-semibold text-saie-text">
                {textoEspacios(c.espaciosNuevos)}
              </dd>
            </dl>
            <Boton
              variante="secundario"
              tamano="sm"
              claseContenedor="mt-auto self-start"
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
