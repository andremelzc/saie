import React from 'react';
import type { DiaSemana } from '../../types/consulta';
import type { HorarioSemanalDTO } from '../../types/horario';
import {
  ABREVIATURA_DIA,
  DIAS_LECTIVOS,
  ETIQUETA_DIA,
  PALETA_CURSOS,
  agruparClases,
  estadoDeClase,
  etiquetaTipoClase,
  formatearHora,
  progresoClase,
  sesionesDeDia,
} from '../../utils/horario';
import type { ColorCurso } from '../../utils/horario';
import {
  BadgeEstadoClase,
  BarraProgresoClase,
  EstadoVacio,
  UbicacionEspacios,
} from './ElementosHorario';
import { Boton } from '../ui/Boton';
import { formatearNombre } from '../../utils/etiquetas';

export interface HorarioDiaProps {
  horario: HorarioSemanalDTO;
  colores: Record<string, ColorCurso>;
  /** Día mostrado. */
  dia: DiaSemana;
  onCambiarDia: (dia: DiaSemana) => void;
  /** Día actual (para el botón «Hoy» y el estado de cada clase). */
  hoy: DiaSemana;
  /** Hora actual en minutos desde las 00:00. */
  ahoraEnMinutos: number;
  /** ES-02: en el portal del alumno, un bloque dice «siéntate en cualquiera». */
  explicarBloque?: boolean;
  /** DO-05: en el portal del docente no se repite su propio nombre en cada clase. */
  mostrarDocente?: boolean;
  className?: string;
}

function etiquetaBotonDia(dia: DiaSemana, esHoy: boolean, cantidad: number): string {
  const partes: string[] = [ETIQUETA_DIA[dia]];
  if (esHoy) partes.push('hoy');
  partes.push(cantidad === 1 ? '1 clase' : `${cantidad} clases`);
  return partes.join(', ');
}

/**
 * Vista diaria: tira de días (lunes a sábado) y clases del día elegido en orden cronológico,
 * con la hora exacta, el docente y la ubicación (Guía de diseño 2.3). Issue 3.62: la teoría y el
 * laboratorio de un mismo curso y grupo van juntos, cada clase rotulada con su tipo.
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
          const cantidad = (horario.dias[d] ?? []).length;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={activo}
              aria-label={etiquetaBotonDia(d, esHoy, cantidad)}
              onClick={() => onCambiarDia(d)}
              className={`flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border text-sm transition-all duration-200 ${
                activo
                  ? 'scale-105 border-saie-primary bg-saie-primary font-bold text-white shadow-md'
                  : 'border-saie-divider bg-white font-medium text-saie-text hover:-translate-y-0.5 hover:bg-saie-primary/5'
              }`}
            >
              <span aria-hidden="true">{ABREVIATURA_DIA[d]}</span>
              {esHoy && (
                <span aria-hidden="true" className="text-xs font-medium">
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
          titulo={
            esDiaActual
              ? 'Hoy no tienes clases programadas'
              : `No tienes clases el ${ETIQUETA_DIA[dia].toLowerCase()}`
          }
          descripcion="Elige otro día de la tira superior para ver tus clases."
        />
      ) : (
        <ol key={dia} className="saie-stagger m-0 flex list-none flex-col gap-3 p-0">
          {agruparClases(sesiones).map((grupo) => {
            const color = colores[grupo.codigoCurso] ?? PALETA_CURSOS[0];
            const destacadaEnGrupo = destacada !== undefined && grupo.clases.includes(destacada);
            return (
              <li
                key={`${grupo.codigoCurso}-${grupo.grupo}`}
                className={`flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4 ${
                  destacadaEnGrupo ? 'ring-2 ring-saie-primary' : ''
                }`}
              >
                <div className="flex flex-col gap-0.5">
                  <h4 className="m-0 flex items-center gap-2 text-base font-bold text-saie-text">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color.borde }}
                    />
                    {formatearNombre(grupo.nombreCurso)}
                  </h4>
                  <p className="m-0 text-sm text-saie-muted">
                    {`${grupo.codigoCurso} · Grupo ${grupo.grupo}`}
                  </p>
                </div>
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {grupo.clases.map((sesion) => {
                    const estadoClase = esDiaActual ? estadoDeClase(sesion, ahoraEnMinutos) : null;
                    return (
                      <li
                        key={`${sesion.seccionId}-${sesion.horaInicio}`}
                        className={`flex gap-3 rounded-lg bg-saie-canvas p-3 ${
                          estadoClase === 'EN_CURSO' ? 'saie-respira' : ''
                        }`}
                      >
                        <div className="w-14 shrink-0 text-center">
                          <p className="m-0 text-base font-bold text-saie-text">
                            {formatearHora(sesion.horaInicio)}
                          </p>
                          <p className="m-0 text-sm text-saie-muted">
                            {formatearHora(sesion.horaFin)}
                          </p>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h5 className="m-0 text-sm font-bold text-saie-text">
                              {etiquetaTipoClase(sesion.tipoEspacioRequerido)}
                            </h5>
                            {estadoClase && <BadgeEstadoClase estado={estadoClase} />}
                          </div>
                          {mostrarDocente && (
                            <p className="m-0 text-sm text-saie-text">
                              {`Docente: ${sesion.docenteNombre ? formatearNombre(sesion.docenteNombre) : 'Por asignar'}`}
                            </p>
                          )}
                          <UbicacionEspacios
                            espacios={sesion.espacios}
                            cambio={sesion.cambioEnFecha}
                            estado={sesion.estadoAsignacion}
                            explicarBloque={explicarBloque}
                          />
                          {estadoClase === 'EN_CURSO' && (
                            <BarraProgresoClase valor={progresoClase(sesion, ahoraEnMinutos)} />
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
