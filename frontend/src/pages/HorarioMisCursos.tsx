import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ICONOS } from '../components/ui/iconos';
import { Icono } from '../components/ui/Icono';
import LayoutEstudiante from '../components/estudiante/LayoutEstudiante';
import { EstadoError } from '../components/ui/EstadoError';
import { EsqueletoCarga, EstadoVacio } from '../components/estudiante/ElementosHorario';
import GridHorarioSemanal from '../components/estudiante/GridHorarioSemanal';
import HorarioDia from '../components/estudiante/HorarioDia';
import SelectorSegmentado from '../components/ui/SelectorSegmentado';
import type { OpcionSegmentada } from '../components/ui/SelectorSegmentado';
import { PARAM_DIA, enlaceRutaAClase } from '../config/rutas';
import type { DiaSemana } from '../types/consulta';
import type { HorarioSemanalDTO, SesionDTO, VistaHorario } from '../types/horario';
import {
  DIAS_LECTIVOS,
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

/** Horario sin clases: se usa solo mientras llegan los datos reales del backend. */
const HORARIO_VACIO: HorarioSemanalDTO = { periodo: null, vista: 'semana', dias: {} };

const OPCIONES_VISTA: OpcionSegmentada<VistaHorario>[] = [
  { valor: 'dia', etiqueta: 'Día' },
  { valor: 'semana', etiqueta: 'Semana' },
];

const UN_MINUTO_MS = 60_000;

const enlaceRuta = (s: SesionDTO, espacio?: string) =>
  enlaceRutaAClase(s.codigoCurso, s.codigoSeccion, espacio);

export interface HorarioMisCursosProps {
  /** Horario del alumno (GET /v1/estudiante/horario). Sin datos, se muestra vacío. */
  horario?: HorarioSemanalDTO;
  /** Fecha de referencia fija (útil en pruebas). Si no se indica, se usa la hora actual. */
  ahora?: Date;
  cargando?: boolean;
  /** Mensaje de error de carga; muestra el botón “Reintentar” si hay `onReintentar`. */
  error?: string | null;
  onReintentar?: () => void;
  /** AC-07: avisos que van arriba de la pantalla (cambios de aula). */
  avisos?: React.ReactNode;
}

/**
 * Pantalla “Mi horario” del alumno (Issue 3.16 / #145): el horario por día o por semana. Cada
 * clase dice cuándo, dónde y con quién; la lista aparte de “Mis cursos” repetía lo mismo en otro
 * formato y se quitó.
 */
export const HorarioMisCursos: React.FC<HorarioMisCursosProps> = ({
  horario = HORARIO_VACIO,
  ahora,
  cargando = false,
  error = null,
  onReintentar,
  avisos = null,
}) => {
  const [referencia, setReferencia] = useState<Date>(ahora ?? fechaActual);
  // “Tu semana” del Inicio abre el horario en el día que se tocó (?dia=MARTES).
  const [params] = useSearchParams();
  const delParametro = params.get(PARAM_DIA);
  const diaDelEnlace = DIAS_LECTIVOS.find((d) => d === delParametro) ?? null;
  const [vista, setVista] = useState<VistaHorario>('dia');
  const [diaElegido, setDia] = useState<DiaSemana | null>(diaDelEnlace);

  // Mantiene al día los estados “En curso / Próxima” (solo si no hay una fecha fija).
  useEffect(() => {
    if (ahora) return undefined;
    const temporizador = setInterval(() => setReferencia(fechaActual()), UN_MINUTO_MS);
    return () => clearInterval(temporizador);
  }, [ahora]);

  const colores = useMemo(
    () => asignarColoresCursos(todasLasSesiones(horario).map((s) => s.codigoCurso)),
    [horario],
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
          mensaje={`No pudimos cargar tu horario. ${error}`}
          onReintentar={onReintentar}
        />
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
          <p
            role="status"
            className="m-0 flex items-center gap-2 text-sm font-medium text-saie-text"
          >
            <Icono trazo={ICONOS.caritaFeliz} className="h-5 w-5 shrink-0 text-saie-primary" />
            Hoy no tienes clases; la próxima es el {ETIQUETA_DIA[siguiente.dia].toLowerCase()}.
          </p>
        )}
        {vista === 'dia' ? (
          <HorarioDia
            explicarBloque
            enlaceRuta={enlaceRuta}
            horario={horario}
            colores={colores}
            dia={dia}
            onCambiarDia={setDia}
            hoy={hoy}
            ahoraEnMinutos={ahoraEnMinutos}
          />
        ) : (
          <GridHorarioSemanal
            explicarBloque
            enlaceRuta={enlaceRuta}
            horario={horario}
            colores={colores}
            hoy={hoy}
          />
        )}
      </div>
    );
  };

  return (
    <LayoutEstudiante
      titulo="Mi horario"
      subtitulo={horario.periodo ? `Periodo ${horario.periodo}` : 'Periodo académico sin definir'}
      extra={
        hayHorario && !cargando && !error ? (
          <SelectorSegmentado
            opciones={OPCIONES_VISTA}
            valor={vista}
            onCambiar={setVista}
            etiquetaGrupo="Tipo de vista del horario"
          />
        ) : undefined
      }
    >
      {avisos}
      <section aria-labelledby="titulo-horario">
        <h2 id="titulo-horario" className="sr-only">
          {vista === 'dia' ? 'Mi horario del día' : 'Mi horario de la semana'}
        </h2>
        <div key={vista} className="saie-fundido">
          {renderCuerpo()}
        </div>
      </section>
    </LayoutEstudiante>
  );
};

export default HorarioMisCursos;
