import React, { useMemo, useState } from 'react';
import GridHorarioSemanal from '../estudiante/GridHorarioSemanal';
import HorarioDia from '../estudiante/HorarioDia';
import SelectorSegmentado from '../ui/SelectorSegmentado';
import type { OpcionSegmentada } from '../ui/SelectorSegmentado';
import type { DiaSemana, EspacioAsignadoDTO } from '../../types/consulta';
import type { HorarioSemanalDTO, SesionDTO, VistaHorario } from '../../types/horario';
import {
  ETIQUETA_DIA,
  asignarColoresCursos,
  diaDeFecha,
  diaLectivoInicial,
  fechaActual,
  minutosDeFecha,
  proximoDiaConClases,
  sesionesDeDia,
  todasLasSesiones,
} from '../../utils/horario';

const OPCIONES_VISTA: OpcionSegmentada<VistaHorario>[] = [
  { valor: 'dia', etiqueta: 'Día' },
  { valor: 'semana', etiqueta: 'Semana' },
];

export interface HorarioConsultaProps {
  horario: HorarioSemanalDTO;
  /** Título del resultado (“Tus clases” o el nombre del curso). */
  titulo: string;
  /** Una línea de contexto bajo el título (código, cantidad de clases). */
  resumen: string;
  /** Abre el mapa hasta la clase (o hasta uno de sus espacios). */
  onComoLlegar: (sesion: SesionDTO, espacio?: EspacioAsignadoDTO) => void;
  /** Fecha de referencia fija (útil en pruebas). */
  ahora?: Date;
}

/**
 * El resultado de la consulta pública como horario, igual que en el portal del alumno: por día
 * (abre en hoy o en el próximo día con clases) o por semana. Cada clase dice cuándo, dónde y con
 * quién, y “Cómo llegar” abre el mapa sin salir de la página.
 */
export const HorarioConsulta: React.FC<HorarioConsultaProps> = ({
  horario,
  titulo,
  resumen,
  onComoLlegar,
  ahora,
}) => {
  const [referencia] = useState<Date>(() => ahora ?? fechaActual());
  const [vista, setVista] = useState<VistaHorario>('dia');
  const [diaElegido, setDia] = useState<DiaSemana | null>(null);

  const colores = useMemo(
    () => asignarColoresCursos(todasLasSesiones(horario).map((s) => s.codigoCurso)),
    [horario],
  );
  const hoy = diaDeFecha(referencia);
  const siguiente =
    sesionesDeDia(horario, hoy).length === 0 ? proximoDiaConClases(horario, hoy) : null;
  const dia = diaElegido ?? siguiente?.dia ?? diaLectivoInicial(referencia);

  return (
    <section aria-labelledby="titulo-resultado" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="titulo-resultado"
            className="m-0 font-serif text-xl font-bold break-words text-saie-text"
            tabIndex={-1}
          >
            {titulo}
          </h2>
          <p role="status" className="m-0 mt-1 text-sm text-saie-muted">
            {resumen}
          </p>
        </div>
        <SelectorSegmentado
          opciones={OPCIONES_VISTA}
          valor={vista}
          onCambiar={setVista}
          etiquetaGrupo="Tipo de vista del horario"
        />
      </div>
      <div key={vista} className="saie-fundido flex flex-col gap-4">
        {vista === 'dia' && siguiente && diaElegido === null && (
          <p className="m-0 text-sm font-medium text-saie-text">
            Hoy no hay clases; la próxima es el {ETIQUETA_DIA[siguiente.dia].toLowerCase()}.
          </p>
        )}
        {vista === 'dia' ? (
          <HorarioDia
            explicarBloque
            onComoLlegar={onComoLlegar}
            horario={horario}
            colores={colores}
            dia={dia}
            onCambiarDia={setDia}
            hoy={hoy}
            ahoraEnMinutos={minutosDeFecha(referencia)}
          />
        ) : (
          <GridHorarioSemanal
            explicarBloque
            onComoLlegar={(s) => onComoLlegar(s)}
            horario={horario}
            colores={colores}
            hoy={hoy}
          />
        )}
      </div>
    </section>
  );
};

export default HorarioConsulta;
