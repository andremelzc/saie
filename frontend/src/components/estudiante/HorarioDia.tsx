import React from 'react';
import type { DiaSemana, EspacioAsignadoDTO } from '../../types/consulta';
import { Link } from 'react-router-dom';
import type { HorarioSemanalDTO, SesionDTO } from '../../types/horario';
import { Icono } from '../ui/Icono';
import {
  ABREVIATURA_DIA,
  DIAS_LECTIVOS,
  ETIQUETA_DIA,
  PALETA_CURSOS,
  agruparClases,
  clasesDelDia,
  estadoAMostrar,
  estadoDeClase,
  etiquetaTipoClase,
  formatearHora,
  sesionesDeDia,
  textoClases,
} from '../../utils/horario';
import type { ColorCurso } from '../../utils/horario';
import { BadgeEstadoClase, EstadoVacio, UbicacionClase } from './ElementosHorario';
import MarcaCambio from '../clases/MarcaCambio';
import { EstadoAsignacion } from '../ui/EstadoAsignacion';
import { Boton } from '../ui/Boton';
import { ICONOS } from '../ui/iconos';
import { formatearNombre } from '../../utils/etiquetas';

export interface HorarioDiaProps {
  horario: HorarioSemanalDTO;
  colores: Record<string, ColorCurso>;
  /** Día mostrado. */
  dia: DiaSemana;
  onCambiarDia: (dia: DiaSemana) => void;
  /** Día actual (para el botón “Hoy” y el estado de cada clase). */
  hoy: DiaSemana;
  /** Hora actual en minutos desde las 00:00. */
  ahoraEnMinutos: number;
  /** ES-02: en el portal del alumno, un bloque dice “siéntate en cualquiera”. */
  explicarBloque?: boolean;
  /** DO-05: en el portal del docente no se repite su propio nombre en cada clase. */
  mostrarDocente?: boolean;
  /** En el portal del alumno: la ruta hasta la clase (o hasta uno de sus espacios). */
  enlaceRuta?: (sesion: SesionDTO, espacio?: string) => string;
  /** En la consulta pública: “Cómo llegar” abre el mapa aquí mismo (no hay portal al que ir). */
  onComoLlegar?: (sesion: SesionDTO, espacio?: EspacioAsignadoDTO) => void;
  className?: string;
}

/**
 * Vista diaria: tira de días (lunes a sábado) y clases del día elegido en orden cronológico,
 * con la hora exacta, el docente y la ubicación (Guía de diseño 2.3). Issue 3.62: la teoría y el
 * laboratorio de un mismo curso y grupo son una sola clase con dos partes.
 */
export const HorarioDia: React.FC<HorarioDiaProps> = ({
  horario,
  colores,
  dia,
  onCambiarDia,
  hoy,
  ahoraEnMinutos,
  explicarBloque = false,
  mostrarDocente = true,
  enlaceRuta,
  onComoLlegar,
  className = '',
}) => {
  const sesiones = sesionesDeDia(horario, dia);
  const esDiaActual = dia === hoy;
  // El curso con la clase en curso, o la próxima si ninguna ha empezado, se resalta (solo hoy).
  const destacada = esDiaActual
    ? sesiones.find((s) => estadoDeClase(s, ahoraEnMinutos) !== 'FINALIZADA')
    : undefined;

  return (
    <div className={`flex flex-col gap-4 ${className}`}>
      <fieldset className="m-0 grid min-w-0 grid-cols-6 gap-1.5 border-0 p-0">
        <legend className="sr-only">Seleccionar día de la semana</legend>
        {DIAS_LECTIVOS.map((d) => {
          const activo = d === dia;
          const esHoy = d === hoy;
          const cantidad = clasesDelDia(horario, d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={activo}
              aria-label={`${ETIQUETA_DIA[d]}${esHoy ? ', hoy' : ''}, ${textoClases(cantidad).toLowerCase()}`}
              onClick={() => onCambiarDia(d)}
              className={`flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border text-sm transition-colors duration-200 ${
                activo
                  ? 'border-saie-primary bg-saie-primary font-bold text-white'
                  : 'border-saie-divider bg-white font-medium text-saie-text hover:bg-saie-primary/5'
              }`}
            >
              <span aria-hidden="true">{ABREVIATURA_DIA[d]}</span>
              {esHoy && (
                <span
                  aria-hidden="true"
                  className={`text-xs font-medium ${activo ? 'text-white/85' : 'text-saie-primary'}`}
                >
                  Hoy
                </span>
              )}
            </button>
          );
        })}
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 key={dia} className="saie-fundido m-0 text-2xl font-bold text-saie-text">
          {ETIQUETA_DIA[dia]}
        </h3>
        {!esDiaActual && hoy !== 'DOMINGO' && (
          <Boton variante="secundario" tamano="sm" onClick={() => onCambiarDia(hoy)}>
            Ir a hoy
          </Boton>
        )}
      </div>

      {sesiones.length === 0 ? (
        <EstadoVacio
          icono={ICONOS.caritaFeliz}
          titulo={
            esDiaActual
              ? 'Hoy no tienes clases'
              : `El ${ETIQUETA_DIA[dia].toLowerCase()} no tienes clases`
          }
          descripcion="Día libre. Elige otro día arriba para ver tus clases."
        />
      ) : (
        <ol key={dia} className="saie-stagger m-0 flex list-none flex-col gap-4 p-0">
          {agruparClases(sesiones).map((grupo) => {
            const color = colores[grupo.codigoCurso] ?? PALETA_CURSOS[0];
            const destacadaEnGrupo = destacada !== undefined && grupo.clases.includes(destacada);
            return (
              <li
                key={`${grupo.codigoCurso}-${grupo.grupo}`}
                className={`flex flex-col gap-4 rounded-2xl border bg-white p-5 ${
                  destacadaEnGrupo
                    ? 'border-saie-primary ring-1 ring-saie-primary'
                    : 'border-saie-divider'
                }`}
              >
                <div className="flex flex-col gap-0.5">
                  <h4 className="m-0 flex items-center gap-2.5 text-lg font-bold leading-7 text-saie-text">
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: color.borde }}
                    />
                    {formatearNombre(grupo.nombreCurso)}
                  </h4>
                  <p className="m-0 pl-5.5 text-sm text-saie-muted">
                    {`Grupo ${grupo.grupo} · ${grupo.codigoCurso}`}
                  </p>
                </div>
                <ul className="m-0 flex list-none flex-col divide-y divide-saie-divider p-0">
                  {grupo.clases.map((sesion) => {
                    const estadoClase = esDiaActual ? estadoDeClase(sesion, ahoraEnMinutos) : null;
                    const estadoAula = estadoAMostrar(
                      sesion.estadoAsignacion,
                      sesion.espacios.length,
                    );
                    return (
                      <li
                        key={`${sesion.seccionId}-${sesion.horaInicio}`}
                        className={`grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4 py-4 first:pt-0 last:pb-0 ${
                          estadoClase === 'FINALIZADA' ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="text-lg font-bold tabular-nums leading-7 text-saie-text">
                            {formatearHora(sesion.horaInicio)}
                          </span>
                          <span className="text-sm tabular-nums text-saie-muted">
                            {formatearHora(sesion.horaFin)}
                          </span>
                        </div>
                        <div className="flex min-w-0 flex-col gap-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h5 className="m-0 text-base font-semibold text-saie-text">
                              {etiquetaTipoClase(sesion.tipoEspacioRequerido)}
                            </h5>
                            {estadoClase && <BadgeEstadoClase estado={estadoClase} />}
                          </div>
                          <UbicacionClase
                            espacios={sesion.espacios}
                            notaBloque={explicarBloque}
                            enlace={
                              enlaceRuta ? (e) => enlaceRuta(sesion, e.identificador) : undefined
                            }
                            alElegir={onComoLlegar ? (e) => onComoLlegar(sesion, e) : undefined}
                          />
                          {!enlaceRuta && onComoLlegar && sesion.espacios.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onComoLlegar(sesion)}
                              className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
                            >
                              <Icono trazo={ICONOS.ruta} className="h-4 w-4" />
                              {sesion.espacios.length > 1
                                ? 'Cómo llegar al más cercano'
                                : 'Cómo llegar'}
                            </button>
                          )}
                          {enlaceRuta && sesion.espacios.length > 0 && (
                            <Link
                              to={enlaceRuta(sesion)}
                              className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
                            >
                              <Icono trazo={ICONOS.ruta} className="h-4 w-4" />
                              {sesion.espacios.length > 1
                                ? 'Cómo llegar al más cercano'
                                : 'Cómo llegar'}
                            </Link>
                          )}
                          <MarcaCambio cambio={sesion.cambioEnFecha} className="self-start" />
                          {estadoAula && (
                            <span className="self-start">
                              <EstadoAsignacion estado={estadoAula} audiencia="portal" />
                            </span>
                          )}
                          {mostrarDocente && (
                            <p className="m-0 text-sm text-saie-muted">
                              {'Docente: '}
                              <span className="text-saie-text">
                                {sesion.docenteNombre
                                  ? formatearNombre(sesion.docenteNombre)
                                  : 'Por asignar'}
                              </span>
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

export default HorarioDia;
