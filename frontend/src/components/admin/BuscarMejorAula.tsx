import React, { useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { buscarMejorAula } from '../../services/admin';
import type { ComparacionAsignacionDTO, EspacioComparadoDTO } from '../../types/admin';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';

/**
 * F-21: «Buscar una mejor aula». Corre el motor para la sección sin conservar su asignación y
 * muestra el antes y el después antes de aplicar. Sirve en cualquier momento del ciclo: a
 * diferencia de «Reorganizar con prioridad», no mueve ninguna otra sección.
 */

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «Aula 203 y Aula 204 · Antiguo, piso 2»: el pabellón y el piso una vez si se comparten. */
function nombrarEspacios(espacios: EspacioComparadoDTO[]): string {
  if (espacios.length === 0) return 'Sin aula';
  const mismoLugar = espacios.every(
    (e) => e.pabellon === espacios[0].pabellon && e.piso === espacios[0].piso,
  );
  if (mismoLugar) {
    const nombres = espacios.map((e) => e.identificador);
    const lista =
      nombres.length === 1
        ? nombres[0]
        : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
    return `${lista} · ${espacios[0].pabellon}, piso ${espacios[0].piso}`;
  }
  return espacios.map((e) => `${e.identificador} · ${e.pabellon}, piso ${e.piso}`).join(', ');
}

function detalle(espacios: EspacioComparadoDTO[], alumnos: number): string {
  const lugares = espacios.reduce((suma, e) => suma + e.capacidad, 0);
  return `${plural(espacios.length, 'espacio', 'espacios')}, ${lugares} lugares para ${alumnos} alumnos`;
}

export const BuscarMejorAula: React.FC<{
  seccionId: string;
  /** Se llama tras aplicar la propuesta, para recargar la sección. */
  onAplicado: (mensaje: string) => void;
}> = ({ seccionId, onAplicado }) => {
  const accion = useAccion();
  const [propuesta, setPropuesta] = useState<ComparacionAsignacionDTO | null>(null);

  const buscar = async () => {
    const r = await accion.ejecutar(() => buscarMejorAula(seccionId, true), {
      avisarError: true,
    });
    if (r?.ok) setPropuesta(r.valor.comparacion ?? null);
  };

  const aplicar = async () => {
    const r = await accion.ejecutar(() => buscarMejorAula(seccionId, false), {
      avisarError: true,
    });
    if (!r?.ok) return;
    const despues = r.valor.comparacion?.despues ?? [];
    setPropuesta(null);
    onAplicado(
      r.valor.comparacion?.mejora
        ? `Sección reasignada a ${nombrarEspacios(despues)}. Se avisó a los alumnos y al docente.`
        : 'La asignación actual ya es la mejor posible; no se cambió nada.',
    );
  };

  if (!propuesta) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Boton
          variante="secundario"
          tamano="sm"
          onClick={() => void buscar()}
          cargando={accion.cargando}
          textoCargando="Buscando…"
        >
          Buscar una mejor aula
        </Boton>
        <p className="m-0 text-sm text-saie-muted">
          Busca un aula con menos espacios para esta sección, sin mover a las demás. Verás el cambio
          antes de aplicarlo.
        </p>
      </div>
    );
  }

  if (!propuesta.mejora) {
    return (
      <Aviso tono="info">
        <div className="flex flex-col items-start gap-2">
          <p className="m-0">
            <strong>La asignación actual ya es la mejor posible.</strong> Hoy:{' '}
            {nombrarEspacios(propuesta.antes)} ({detalle(propuesta.antes, propuesta.alumnos)}).
          </p>
          <Boton variante="secundario" tamano="sm" onClick={() => setPropuesta(null)}>
            Cerrar
          </Boton>
        </div>
      </Aviso>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4 text-sm">
      <dl className="m-0 flex flex-col gap-2">
        <div>
          <dt className="font-semibold text-saie-muted">Hoy</dt>
          <dd className="m-0 text-saie-text">
            {nombrarEspacios(propuesta.antes)} ({detalle(propuesta.antes, propuesta.alumnos)})
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-saie-muted">Propuesta</dt>
          <dd className="m-0 text-saie-text">
            {nombrarEspacios(propuesta.despues)} ({detalle(propuesta.despues, propuesta.alumnos)})
          </dd>
        </div>
      </dl>
      <p className="m-0 text-saie-muted">
        Al aplicar, se avisa a los alumnos y al docente, y el cambio queda en el Historial.
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton
          variante="primario"
          tamano="sm"
          onClick={() => void aplicar()}
          cargando={accion.cargando}
          textoCargando="Aplicando…"
        >
          Aplicar
        </Boton>
        <Boton
          variante="secundario"
          tamano="sm"
          disabled={accion.cargando}
          onClick={() => setPropuesta(null)}
        >
          Cancelar
        </Boton>
      </div>
    </div>
  );
};

export default BuscarMejorAula;
