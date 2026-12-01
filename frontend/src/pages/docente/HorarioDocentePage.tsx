import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ICONOS } from '../../components/ui/iconos';
import { Icono } from '../../components/ui/Icono';
import PaginaDocente from '../../components/docente/PaginaDocente';
import AvisosCambioAula from '../../components/docente/AvisosCambioAula';
import { PARAM_DIA, RUTAS } from '../../config/rutas';
import GridHorarioSemanal from '../../components/estudiante/GridHorarioSemanal';
import HorarioDia from '../../components/estudiante/HorarioDia';
import SelectorSegmentado from '../../components/ui/SelectorSegmentado';
import type { OpcionSegmentada } from '../../components/ui/SelectorSegmentado';
import { EsqueletoCarga, EstadoVacio } from '../../components/estudiante/ElementosHorario';
import { EstadoError } from '../../components/ui/EstadoError';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_HORARIO_DOCENTE, obtenerHorarioDocente } from '../../services/docente';
import type { DiaSemana, EspacioAsignadoDTO } from '../../types/consulta';
import type { SesionDTO, VistaHorario } from '../../types/horario';
import {
  DIAS_LECTIVOS,
  asignarColoresCursos,
  diaDeFecha,
  diaLectivoInicial,
  ETIQUETA_DIA,
  proximoDiaConClases,
  sesionesDeDia,
  fechaActual,
  minutosDeFecha,
  todasLasSesiones,
} from '../../utils/horario';
import { formatearNombre } from '../../utils/etiquetas';

// El mapa (planos y cálculo de la ruta) se carga solo si se pide “Cómo llegar”.
const MapaConsulta = lazy(() => import('../../components/consulta/MapaConsulta'));

const OPCIONES_VISTA: OpcionSegmentada<VistaHorario>[] = [
  { valor: 'dia', etiqueta: 'Día' },
  { valor: 'semana', etiqueta: 'Semana' },
];

const UN_MINUTO_MS = 60_000;

/**
 * Horario del docente (Issue 7.8), conectado a GET /docente/horario (Issue 7.12). Es la misma
 * pantalla que “Mi horario” del alumno: por día o por semana, y “Cómo llegar” abre el mapa. La
 * lista aparte de asignaciones repetía lo mismo y se quitó.
 */
export const HorarioDocentePage: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorarioDocente, {
    clave: CLAVE_HORARIO_DOCENTE,
  });
  const [referencia, setReferencia] = useState<Date>(ahora ?? fechaActual);
  // “Tu semana” del Inicio abre el horario en el día que se tocó (?dia=MARTES).
  const [params] = useSearchParams();
  const delParametro = params.get(PARAM_DIA);
  const diaDelEnlace = DIAS_LECTIVOS.find((d) => d === delParametro) ?? null;
  const [vista, setVista] = useState<VistaHorario>('dia');
  // DO-05: mientras no elija otro, se muestra hoy o, si hoy no hay clases, el próximo día con ellas.
  const [diaElegido, setDia] = useState<DiaSemana | null>(diaDelEnlace);
  const [mapa, setMapa] = useState<{ titulo: string; espacios: EspacioAsignadoDTO[] } | null>(null);

  useEffect(() => {
    if (ahora) return undefined;
    const temporizador = setInterval(() => setReferencia(fechaActual()), UN_MINUTO_MS);
    return () => clearInterval(temporizador);
  }, [ahora]);

  const colores = useMemo(
    () => (datos ? asignarColoresCursos(todasLasSesiones(datos).map((s) => s.codigoCurso)) : {}),
    [datos],
  );
  const hayHorario = datos ? todasLasSesiones(datos).length > 0 : false;
  const abrirMapa = (s: SesionDTO, espacio?: EspacioAsignadoDTO) =>
    setMapa({
      titulo: `Cómo llegar · ${formatearNombre(s.nombreCurso)}`,
      espacios: espacio ? [espacio] : s.espacios,
    });

  const renderCuerpo = (): React.ReactNode => {
    if (cargando && !datos) return <EsqueletoCarga texto="Cargando tu horario…" />;
    if (error) {
      return (
        <EstadoError mensaje={`No pudimos cargar tu horario. ${error}`} onReintentar={recargar} />
      );
    }
    if (!datos) return null;
    if (!hayHorario) {
      return (
        <EstadoVacio
          titulo="Aún no tienes clases programadas"
          descripcion="Tu horario aparecerá aquí cuando tus secciones tengan horario y aula."
        />
      );
    }

    const hoy = diaDeFecha(referencia);
    const siguiente =
      sesionesDeDia(datos, hoy).length === 0 ? proximoDiaConClases(datos, hoy) : null;
    const dia = diaElegido ?? siguiente?.dia ?? diaLectivoInicial(referencia);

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
            mostrarDocente={false}
            onComoLlegar={abrirMapa}
            horario={datos}
            colores={colores}
            dia={dia}
            onCambiarDia={setDia}
            hoy={hoy}
            ahoraEnMinutos={minutosDeFecha(referencia)}
          />
        ) : (
          <GridHorarioSemanal
            onComoLlegar={(s) => abrirMapa(s)}
            horario={datos}
            colores={colores}
            hoy={hoy}
          />
        )}
      </div>
    );
  };

  return (
    <PaginaDocente
      titulo="Mi horario"
      descripcion={datos?.periodo ? `Periodo ${datos.periodo}` : 'Periodo académico sin definir'}
      acciones={
        hayHorario && !error ? (
          <SelectorSegmentado
            opciones={OPCIONES_VISTA}
            valor={vista}
            onCambiar={setVista}
            etiquetaGrupo="Tipo de vista del horario"
          />
        ) : undefined
      }
    >
      {datos && (
        <AvisosCambioAula cambios={datos.cambiosDeAula ?? []} enlaceResumen={RUTAS.inicioDocente} />
      )}
      <section aria-labelledby="titulo-horario">
        <h2 id="titulo-horario" className="sr-only">
          {vista === 'dia' ? 'Mi horario del día' : 'Mi horario de la semana'}
        </h2>
        <div key={vista} className="saie-fundido">
          {renderCuerpo()}
        </div>
      </section>

      {mapa && (
        <Suspense fallback={null}>
          <MapaConsulta
            titulo={mapa.titulo}
            espacios={mapa.espacios}
            onCerrar={() => setMapa(null)}
          />
        </Suspense>
      )}
    </PaginaDocente>
  );
};

export default HorarioDocentePage;
