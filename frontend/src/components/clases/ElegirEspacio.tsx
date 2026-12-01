import React, { useState } from 'react';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { Campo } from '../ui/Campo';
import { CLASE_CAMPO_TEXTO } from '../ui/campos';
import { Desplegable } from '../ui/Desplegable';
import { useAccion } from '../../hooks/useAccion';
import { buscarOpcionesDeClase, crearClaseEnFecha } from '../../services/clasesEnFecha';
import type { AmbitoClases } from '../../services/clasesEnFecha';
import type { FranjaPedida, OpcionesClaseEnFechaDTO } from '../../types/clasesEnFecha';
import type { TipoEspacio } from '../../types/consulta';
import { lugarDe } from '../../utils/clasesEnFecha';
import { plural } from '../../utils/texto';

const MIN_MOTIVO = 5;

export interface ElegirEspacioProps {
  ambito: AmbitoClases;
  /** La clase y la fecha ya completas. Al cambiar, el padre vuelve a montar este paso (`key`). */
  franja: FranjaPedida;
  tipoInicial: TipoEspacio;
  onCreada: () => void;
}

/**
 * DO-12: segundo paso de una clase de un solo día. Busca los espacios libres a esa hora (del que
 * mejor se ajusta al que menos), avisa los choques de una recuperación y reserva el elegido.
 */
export const ElegirEspacio: React.FC<ElegirEspacioProps> = ({
  ambito,
  franja,
  tipoInicial,
  onCreada,
}) => {
  const [tipo, setTipo] = useState<TipoEspacio>(tipoInicial);
  const [resultado, setResultado] = useState<OpcionesClaseEnFechaDTO | null>(null);
  const [elegida, setElegida] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const busqueda = useAccion();
  const envio = useAccion();
  const opcion = resultado?.opciones.find((o) => o.espacioIds.join() === elegida);
  const directo = ambito === 'admin';

  async function buscar() {
    setError(null);
    setElegida('');
    const r = await busqueda.ejecutar(() => buscarOpcionesDeClase(ambito, { ...franja, tipo }), {
      avisarError: false,
    });
    if (r?.ok) setResultado(r.valor);
    else if (r) setError(r.error);
  }

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!opcion) return setError('Elige un espacio.');
    if (motivo.trim().length < MIN_MOTIVO) {
      return setError('Explica el motivo (al menos 5 caracteres).');
    }
    setError(null);
    const r = await envio.ejecutar(
      () =>
        crearClaseEnFecha(ambito, {
          ...franja,
          espacioIds: opcion.espacioIds,
          motivo: motivo.trim(),
        }),
      {
        exito: directo
          ? 'Cambio aplicado. Se avisará a los alumnos.'
          : 'Espacio reservado. Coordinación revisará tu pedido.',
        avisarError: false,
      },
    );
    if (r?.ok) onCreada();
    else if (r) setError(r.error);
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Desplegable
          etiqueta="Tipo de espacio"
          valor={tipo}
          onCambiar={(v) => {
            setTipo(v as TipoEspacio);
            setResultado(null);
            setElegida('');
          }}
          opciones={[
            { valor: 'AULA_TEORICA', etiqueta: 'Aula teórica' },
            { valor: 'LABORATORIO', etiqueta: 'Laboratorio' },
          ]}
        />
        <Boton
          type="button"
          variante="secundario"
          tamano="sm"
          onClick={buscar}
          cargando={busqueda.cargando}
          textoCargando="Buscando…"
        >
          Ver espacios libres
        </Boton>
      </div>

      {resultado?.docenteOcupado && (
        <Aviso tono="error">
          El docente tiene clase a esa hora ({resultado.docenteOcupado}): elige otra hora.
        </Aviso>
      )}
      {resultado && resultado.alumnosConOtraClase > 0 && (
        <Aviso tono="advertencia">
          {resultado.alumnosConOtraClase} de {plural(resultado.alumnos, 'alumno', 'alumnos')} tienen
          otra clase a esa hora.
        </Aviso>
      )}
      {resultado && !resultado.docenteOcupado && (
        <>
          {resultado.urgente && !directo && (
            <Aviso tono="advertencia">
              La clase empieza en menos de 2 horas: el pedido se marcará como urgente.
            </Aviso>
          )}
          {resultado.opciones.length === 0 ? (
            <Aviso tono="info">
              No hay espacios libres de ese tipo que sirvan para esta clase a esa hora.
            </Aviso>
          ) : (
            <fieldset className="m-0 flex max-h-72 flex-col gap-1 overflow-y-auto border-0 p-0">
              <legend className="mb-1 p-0 text-sm font-semibold">
                Espacios libres para {plural(resultado.alumnos, 'alumno', 'alumnos')}
              </legend>
              {resultado.opciones.map((o) => {
                const valor = o.espacioIds.join();
                return (
                  <label
                    key={valor}
                    className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      elegida === valor
                        ? 'border-saie-primary bg-saie-primary/5'
                        : 'border-saie-divider bg-white hover:border-saie-primary/60'
                    }`}
                  >
                    <input
                      type="radio"
                      className="h-4 w-4 shrink-0"
                      name="espacio-de-clase"
                      value={valor}
                      checked={elegida === valor}
                      onChange={() => setElegida(valor)}
                    />
                    <span>
                      <strong className="font-semibold">{lugarDe(o.espacios)}</strong>
                      <span className="block text-saie-muted">
                        {o.capacidad} lugares{o.holgado ? ' · mucho más grande que el grupo' : ''}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}
          {resultado.opciones.length > 0 && (
            <>
              <Campo etiqueta="Motivo" ayuda="Por ejemplo: examen práctico en las PCs.">
                <textarea
                  value={motivo}
                  maxLength={300}
                  rows={2}
                  onChange={(e) => setMotivo(e.target.value)}
                  className={CLASE_CAMPO_TEXTO}
                />
              </Campo>
              <Boton
                type="submit"
                claseContenedor="self-start"
                cargando={envio.cargando}
                textoCargando="Enviando…"
              >
                {directo ? 'Aplicar el cambio' : 'Reservar y enviar'}
              </Boton>
            </>
          )}
        </>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
    </form>
  );
};

export default ElegirEspacio;
