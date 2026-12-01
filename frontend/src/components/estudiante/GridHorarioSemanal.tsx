import React, { useState } from 'react';
import type { DiaSemana } from '../../types/consulta';
import type { HorarioSemanalDTO, SesionDTO } from '../../types/horario';
import {
  ALTO_HORA_PX,
  DIAS_LECTIVOS,
  ETIQUETA_DIA,
  PALETA_CURSOS,
  etiquetaTipoClase,
  fechaActual,
  formatearRango,
  grupoDeSeccion,
  horasDeRango,
  posicionBloque,
  rangoDeHorario,
  resumenUbicacion,
  rotuloClase,
  sesionesDeDia,
} from '../../utils/horario';
import type { ColorCurso } from '../../utils/horario';
import { Modal } from '../ui/Modal';
import { BotonEnlace } from '../ui/BotonEnlace';
import { Boton } from '../ui/Boton';
import { EstadoAsignacion } from '../ui/EstadoAsignacion';
import { UbicacionClase } from './ElementosHorario';
import { formatearNombre } from '../../utils/etiquetas';
import MarcaCambio from '../clases/MarcaCambio';
import { fechasDeLaSemana, textoDeFecha } from '../../utils/clasesEnFecha';

export interface GridHorarioSemanalProps {
  horario: HorarioSemanalDTO;
  /** Color de cada curso, por código (ver `asignarColoresCursos`). */
  colores: Record<string, ColorCurso>;
  /** Día actual, para resaltar su columna. */
  hoy?: DiaSemana;
  /** ES-02: en el portal del alumno, el detalle de un bloque dice “siéntate en cualquiera”. */
  explicarBloque?: boolean;
  /** En el portal del alumno, el detalle ofrece “Cómo llegar” con este enlace. */
  enlaceRuta?: (sesion: SesionDTO) => string;
  /** En la consulta pública: “Cómo llegar” abre el mapa en la misma página. */
  onComoLlegar?: (sesion: SesionDTO) => void;
  className?: string;
}

const COLUMNAS = 'grid grid-cols-[3.5rem_repeat(6,minmax(7rem,1fr))]';
/** Alto mínimo de un bloque: una clase corta no pierde su código ni su hora. */
const ALTO_MINIMO_BLOQUE_PX = 48;

function etiquetaHora(hora: number): string {
  return `${String(hora).padStart(2, '0')}:00`;
}

const CLASE_ROTULO = 'm-0 text-xs font-bold uppercase tracking-wider text-saie-muted';

/**
 * Todos los datos de una clase, en el modal que abre su bloque, de lo que más importa a lo que
 * menos: cuándo y qué parte es, dónde, quién la dicta. Si la clase tiene otra parte ese día (la
 * teoría de este laboratorio), se menciona: es la misma clase.
 */
const DetalleSesion: React.FC<{
  sesion: SesionDTO;
  otrasPartes: SesionDTO[];
  explicarBloque: boolean;
  enlaceRuta?: (sesion: SesionDTO) => string;
  onComoLlegar?: (sesion: SesionDTO) => void;
}> = ({ sesion, otrasPartes, explicarBloque, enlaceRuta, onComoLlegar }) => (
  <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="rounded-full bg-saie-primary/10 px-2.5 py-1 text-sm font-semibold text-saie-primary">
        {etiquetaTipoClase(sesion.tipoEspacioRequerido)}
      </span>
      <p className="m-0 text-lg font-bold text-saie-text">
        {ETIQUETA_DIA[sesion.diaSemana]} ·{' '}
        <span className="tabular-nums">{formatearRango(sesion.horaInicio, sesion.horaFin)}</span>
      </p>
    </div>

    <section className="flex flex-col gap-2">
      <h3 className={CLASE_ROTULO}>Dónde</h3>
      <UbicacionClase espacios={sesion.espacios} notaBloque={explicarBloque} />
      <MarcaCambio cambio={sesion.cambioEnFecha} className="self-start" />
      <span className="self-start">
        <EstadoAsignacion
          estado={sesion.estadoAsignacion}
          cantidadEspacios={sesion.espacios.length}
          audiencia="portal"
        />
      </span>
    </section>

    <section className="flex flex-col gap-1">
      <h3 className={CLASE_ROTULO}>Docente</h3>
      <p className="m-0 text-base text-saie-text">
        {sesion.docenteNombre ? formatearNombre(sesion.docenteNombre) : 'Por asignar'}
      </p>
    </section>

    {otrasPartes.length > 0 && (
      <section className="flex flex-col gap-1">
        <h3 className={CLASE_ROTULO}>También ese día</h3>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {otrasPartes.map((s) => (
            <li key={`${s.seccionId}-${s.horaInicio}`} className="text-sm text-saie-text">
              <span className="font-semibold">{etiquetaTipoClase(s.tipoEspacioRequerido)}</span>{' '}
              <span className="tabular-nums">{formatearRango(s.horaInicio, s.horaFin)}</span>
              <span className="text-saie-muted"> · {resumenUbicacion(s.espacios)}</span>
            </li>
          ))}
        </ul>
      </section>
    )}

    {enlaceRuta && sesion.espacios.length > 0 && (
      <BotonEnlace to={enlaceRuta(sesion)} variante="primario" tamano="sm" className="self-start">
        Cómo llegar
      </BotonEnlace>
    )}
    {!enlaceRuta && onComoLlegar && sesion.espacios.length > 0 && (
      <Boton
        variante="primario"
        tamano="sm"
        claseContenedor="self-start"
        onClick={() => onComoLlegar(sesion)}
      >
        Cómo llegar
      </Boton>
    )}
  </div>
);

/**
 * Grilla semanal de lunes a sábado (Guía de diseño 2.3). Issue 3.39: el rango de horas se ajusta
 * a las clases, cada bloque tiene un alto mínimo y es un botón que abre su detalle completo
 * (curso, grupo y tipo de clase, docente, aula y hora) en un drawer, y la región con desplazamiento horizontal
 * se alcanza con el teclado.
 */
export const GridHorarioSemanal: React.FC<GridHorarioSemanalProps> = ({
  horario,
  colores,
  hoy,
  explicarBloque = false,
  enlaceRuta,
  onComoLlegar,
  className = '',
}) => {
  const [abierta, setAbierta] = useState<SesionDTO | null>(null);
  const rango = rangoDeHorario(horario);
  const horas = horasDeRango(rango);
  const altoTotal = horas.length * ALTO_HORA_PX;
  // DO-12: cada columna es la próxima vez que llega ese día, contando desde hoy.
  const fechas = fechasDeLaSemana(fechaActual());

  return (
    <>
      <section
        role="region"
        tabIndex={0}
        aria-label="Horario semanal de lunes a sábado"
        className={`overflow-x-auto rounded-xl border border-saie-divider bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-saie-primary ${className}`}
      >
        <div className="min-w-[48rem]">
          <div className={`${COLUMNAS} border-b border-saie-divider bg-saie-canvas`}>
            <div aria-hidden="true" />
            {DIAS_LECTIVOS.map((dia) => {
              const esHoy = dia === hoy;
              return (
                <div
                  key={dia}
                  className={`px-2 py-3 text-center text-sm ${
                    esHoy
                      ? 'border-b-4 border-saie-primary font-bold text-saie-primary'
                      : 'font-medium text-saie-text'
                  }`}
                >
                  <span>{ETIQUETA_DIA[dia]}</span>
                  <span className="block text-xs font-normal text-saie-muted">
                    {textoDeFecha(fechas[dia]).replace(/^\S+ /, '')}
                  </span>
                  {esHoy && <span className="block text-sm font-medium">Hoy</span>}
                </div>
              );
            })}
          </div>

          <div className={COLUMNAS}>
            <div aria-hidden="true" className="relative" style={{ height: altoTotal }}>
              {horas.map((hora, i) => (
                <span
                  key={hora}
                  className="absolute right-2 text-xs text-saie-muted"
                  style={{ top: i * ALTO_HORA_PX + 4 }}
                >
                  {etiquetaHora(hora)}
                </span>
              ))}
            </div>

            {DIAS_LECTIVOS.map((dia) => (
              <section
                key={dia}
                aria-label={ETIQUETA_DIA[dia]}
                className={`relative border-l border-saie-divider ${
                  dia === hoy ? 'bg-saie-primary/5' : ''
                }`}
                style={{ height: altoTotal }}
              >
                {horas.map((hora, i) => (
                  <div
                    key={hora}
                    aria-hidden="true"
                    className="absolute inset-x-0 border-t border-saie-divider"
                    style={{ top: i * ALTO_HORA_PX }}
                  />
                ))}

                <ul className="absolute inset-0 m-0 list-none p-0">
                  {sesionesDeDia(horario, dia).map((sesion) => {
                    const { top, height } = posicionBloque(
                      sesion.horaInicio,
                      sesion.horaFin,
                      rango,
                    );
                    const color = colores[sesion.codigoCurso] ?? PALETA_CURSOS[0];
                    return (
                      <li
                        key={`${sesion.seccionId}-${sesion.horaInicio}`}
                        className="absolute inset-x-1"
                        style={{
                          top: `${top}%`,
                          height: `calc(${height}% - 2px)`,
                          minHeight: ALTO_MINIMO_BLOQUE_PX,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setAbierta(sesion)}
                          className="flex h-full w-full flex-col overflow-hidden rounded-lg border px-2 py-1 text-left text-saie-text hover:brightness-95 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-saie-primary"
                          style={{
                            backgroundColor: color.fondo,
                            borderColor: color.borde,
                          }}
                        >
                          <span className="block truncate text-sm font-bold leading-5">
                            {`${sesion.codigoCurso} · ${etiquetaTipoClase(sesion.tipoEspacioRequerido)}`}
                          </span>
                          <span className="block truncate text-xs leading-4">
                            {formatearRango(sesion.horaInicio, sesion.horaFin)}
                          </span>
                          <span className="block truncate text-xs leading-4 text-saie-muted">
                            {resumenUbicacion(sesion.espacios)}
                          </span>
                          {sesion.cambioEnFecha && (
                            <span className="block truncate text-xs font-bold leading-4 text-saie-primary">
                              {sesion.cambioEnFecha.tipo === 'RECUPERACION'
                                ? 'Recuperación'
                                : 'Solo este día'}
                            </span>
                          )}
                          <span className="sr-only">
                            {`: ${formatearNombre(sesion.nombreCurso)}, ${rotuloClase(sesion)}. Ver detalle de la clase`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </section>

      <Modal
        abierto={abierta !== null}
        onCerrar={() => setAbierta(null)}
        titulo={abierta ? formatearNombre(abierta.nombreCurso) : ''}
        subtitulo={
          abierta
            ? `Grupo ${grupoDeSeccion(abierta.codigoSeccion)} · ${abierta.codigoCurso}`
            : undefined
        }
        tamano="corto"
      >
        {abierta && (
          <DetalleSesion
            sesion={abierta}
            otrasPartes={sesionesDeDia(horario, abierta.diaSemana).filter(
              (s) =>
                s !== abierta &&
                s.codigoCurso === abierta.codigoCurso &&
                grupoDeSeccion(s.codigoSeccion) === grupoDeSeccion(abierta.codigoSeccion),
            )}
            explicarBloque={explicarBloque}
            enlaceRuta={enlaceRuta}
            onComoLlegar={
              onComoLlegar
                ? (s) => {
                    setAbierta(null);
                    onComoLlegar(s);
                  }
                : undefined
            }
          />
        )}
      </Modal>
    </>
  );
};

export default GridHorarioSemanal;
