import React, { useEffect, useMemo, useState } from 'react';
import LayoutEstudiante from '../components/estudiante/LayoutEstudiante';
import { EstadoError } from '../components/ui/EstadoError';
import { EsqueletoCarga, EstadoVacio } from '../components/estudiante/ElementosHorario';
import GridHorarioSemanal from '../components/estudiante/GridHorarioSemanal';
import HorarioDia from '../components/estudiante/HorarioDia';
import ListaMisCursos from '../components/estudiante/ListaMisCursos';
import SelectorSegmentado from '../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../components/ui/idsPestanas';
import type { OpcionSegmentada } from '../components/ui/SelectorSegmentado';
import type { DiaSemana } from '../types/consulta';
import type { CursoMatriculadoDTO, HorarioSemanalDTO, VistaHorario } from '../types/horario';
import {
  asignarColoresCursos,
  diaDeFecha,
  ETIQUETA_DIA,
  diaLectivoInicial,
  fechaActual,
  minutosDeFecha,
  proximoDiaConClases,
  sesionesDeDia,
  todasLasSesiones,
} from '../utils/horario';

type SeccionPantalla = 'horario' | 'cursos';

/** Horario sin clases: se usa solo mientras llegan los datos reales del backend. */
const HORARIO_VACIO: HorarioSemanalDTO = { periodo: null, vista: 'semana', dias: {} };
const SIN_CURSOS: CursoMatriculadoDTO[] = [];

const OPCIONES_SECCION: OpcionSegmentada<SeccionPantalla>[] = [
  { valor: 'horario', etiqueta: 'Horario' },
  { valor: 'cursos', etiqueta: 'Mis cursos' },
];

const OPCIONES_VISTA: OpcionSegmentada<VistaHorario>[] = [
  { valor: 'dia', etiqueta: 'Día' },
  { valor: 'semana', etiqueta: 'Semana' },
];

const UN_MINUTO_MS = 60_000;

export interface HorarioMisCursosProps {
  /** Horario del alumno (GET /v1/estudiante/horario). Sin datos, se muestra vacío. */
  horario?: HorarioSemanalDTO;
  /** Cursos matriculados del periodo (GET /v1/estudiante/cursos). */
  cursos?: CursoMatriculadoDTO[];
  /** Fecha de referencia fija (útil en pruebas). Si no se indica, se usa la hora actual. */
  ahora?: Date;
  cargando?: boolean;
  /** Mensaje de error de carga; muestra el botón «Reintentar» si hay `onReintentar`. */
  error?: string | null;
  onReintentar?: () => void;
  /** AC-07: avisos que van arriba de la pantalla (cambios de aula). */
  avisos?: React.ReactNode;
}

/**
 * Pantalla «Mi horario y mis cursos» del alumno (Issue 3.16 / #145): horario alternable entre
 * día y semana, y lista de cursos matriculados con docente, horarios y próximo espacio.
 */
export const HorarioMisCursos: React.FC<HorarioMisCursosProps> = ({
  horario = HORARIO_VACIO,
  cursos = SIN_CURSOS,
  ahora,
  cargando = false,
  error = null,
  onReintentar,
  avisos = null,
}) => {
  const [referencia, setReferencia] = useState<Date>(ahora ?? fechaActual);
  const [seccion, setSeccion] = useState<SeccionPantalla>('horario');
  const [vista, setVista] = useState<VistaHorario>('dia');
  const [diaElegido, setDia] = useState<DiaSemana | null>(null);

  // Mantiene al día los estados «En curso / Próxima» (solo si no hay una fecha fija).
  useEffect(() => {
    if (ahora) return undefined;
    const temporizador = setInterval(() => setReferencia(fechaActual()), UN_MINUTO_MS);
    return () => clearInterval(temporizador);
  }, [ahora]);

  const colores = useMemo(
    () =>
      asignarColoresCursos([
        ...todasLasSesiones(horario).map((s) => s.codigoCurso),
        ...cursos.map((c) => c.codigoCurso),
      ]),
    [horario, cursos],
  );

  const hoy = diaDeFecha(referencia);
  const ahoraEnMinutos = minutosDeFecha(referencia);
  const hayHorario = todasLasSesiones(horario).length > 0;
  // Sin elegir un día, se abre en hoy; si hoy no hay clases, en el próximo que las tenga.
  const siguiente =
    sesionesDeDia(horario, hoy).length === 0 ? proximoDiaConClases(horario, hoy) : null;
  const dia = diaElegido ?? siguiente?.dia ?? diaLectivoInicial(referencia);

  const renderCuerpo = (): React.ReactNode => {
    if (cargando) return <EsqueletoCarga />;

    if (error) {
      return (
        <EstadoError
          mensaje={`No pudimos cargar tu información. ${error}`}
          onReintentar={onReintentar}
        />
      );
    }

    if (seccion === 'cursos') {
      return cursos.length === 0 ? (
        <EstadoVacio
          titulo="Aún no tienes cursos matriculados"
          descripcion="Cuando tu matrícula del periodo esté registrada, tus cursos aparecerán aquí."
        />
      ) : (
        <ListaMisCursos cursos={cursos} colores={colores} />
      );
    }

    if (!hayHorario) {
      return (
        <EstadoVacio
          titulo="Aún no tienes clases programadas"
          descripcion="Tu horario aparecerá aquí cuando se asignen los espacios de tus cursos."
        />
      );
    }

    return (
      <div className="flex flex-col gap-5">
        {vista === 'dia' && siguiente && diaElegido === null && (
          <p role="status" className="m-0 text-sm font-medium text-saie-text">
            Hoy no tienes clases; la próxima es el {ETIQUETA_DIA[siguiente.dia].toLowerCase()}.
          </p>
        )}
        {vista === 'dia' ? (
          <HorarioDia
            explicarBloque
            horario={horario}
            colores={colores}
            dia={dia}
            onCambiarDia={setDia}
            hoy={hoy}
            ahoraEnMinutos={ahoraEnMinutos}
          />
        ) : (
          <GridHorarioSemanal explicarBloque horario={horario} colores={colores} hoy={hoy} />
        )}
      </div>
    );
  };

  return (
    <LayoutEstudiante
      titulo="Mi horario y mis cursos"
      subtitulo={horario.periodo ? `Periodo ${horario.periodo}` : 'Periodo académico sin definir'}
    >
      {avisos}
      {/* La sección a la izquierda y, si hay horario, día o semana a la derecha: una sola fila. */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-saie-divider">
        <SelectorSegmentado
          subrayado
          className="border-b-0!"
          opciones={OPCIONES_SECCION}
          valor={seccion}
          onCambiar={setSeccion}
          etiquetaGrupo="Secciones de la pantalla"
          idBase="mis-cursos"
        />
        {seccion === 'horario' && hayHorario && !cargando && !error && (
          <SelectorSegmentado
            opciones={OPCIONES_VISTA}
            valor={vista}
            onCambiar={setVista}
            etiquetaGrupo="Tipo de vista del horario"
            className="mb-1.5"
          />
        )}
      </div>
      <section
        role="tabpanel"
        id={idPanelPestana('mis-cursos', seccion)}
        aria-labelledby={idPestana('mis-cursos', seccion)}
      >
        <h2 id="titulo-seccion" className="sr-only">
          {seccion === 'horario' ? 'Mi horario' : 'Mis cursos matriculados'}
        </h2>
        <div key={seccion} className="saie-fundido">
          {renderCuerpo()}
        </div>
      </section>
    </LayoutEstudiante>
  );
};

export default HorarioMisCursos;
