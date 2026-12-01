import React, { useCallback, useEffect, useState } from 'react';
import LayoutEstudiante from '../components/estudiante/LayoutEstudiante';
import AvisosAulaAlumno from '../components/estudiante/AvisosAulaAlumno';
import TableroInicio from '../components/estudiante/TableroInicio';
import type { ComoLlegar } from '../components/estudiante/TableroInicio';
import { RUTAS, enlaceRutaAClase } from '../config/rutas';
import { obtenerHorario, obtenerPerfil } from '../services/estudiante';
import { useCarga } from '../hooks/useCarga';
import { mensajeDeError } from '../services/estudiante';
import type { HorarioSemanalDTO } from '../types/horario';
import { fechaLarga } from '../utils/fechas';
import { fechaActual, saludoSegunHora } from '../utils/horario';
import { primerNombre } from '../utils/etiquetas';

const UN_MINUTO_MS = 60_000;

/** Las fichas y el botón “Cómo llegar” llevan al Mapa, con la clase (y el espacio) elegidos. */
const COMO_LLEGAR: ComoLlegar = {
  enlace: (s, espacio) => enlaceRutaAClase(s.codigoCurso, s.codigoSeccion, espacio),
};

/**
 * Issue 3.29 — inicio del área del estudiante: la clase en curso o la próxima (con dónde es y
 * cómo llegar), el resto del día, la semana de un vistazo y los cambios de aula. El tablero es el
 * mismo del docente (`TableroInicio`).
 */
export const InicioEstudiante: React.FC = () => {
  const [horario, setHorario] = useState<HorarioSemanalDTO | null>(null);
  const [cargandoHorario, setCargandoHorario] = useState(true);
  const [errorHorario, setErrorHorario] = useState<string | null>(null);
  const [ahora, setAhora] = useState<Date>(fechaActual);
  // El nombre es un añadido: si el perfil no carga, el saludo va sin nombre.
  const perfil = useCarga(obtenerPerfil, { clave: 'alumno:perfil-saludo' });

  /**
   * Encadena la respuesta del horario a los estados de la pantalla. Los cambios de estado
   * ocurren al resolverse la petición, nunca de forma síncrona.
   */
  const aplicarHorario = useCallback((peticion: Promise<HorarioSemanalDTO>) => {
    peticion
      .then((h) => {
        setHorario(h);
        setErrorHorario(null);
      })
      .catch((e: unknown) => {
        setHorario(null);
        setErrorHorario(mensajeDeError(e));
      })
      .finally(() => {
        setCargandoHorario(false);
      });
  }, []);

  useEffect(() => {
    let activo = true;
    obtenerHorario()
      .then((h) => {
        if (activo) setHorario(h);
      })
      .catch((e: unknown) => {
        if (activo) setErrorHorario(mensajeDeError(e));
      })
      .finally(() => {
        if (activo) setCargandoHorario(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  /** Vuelve a pedir el horario tras un fallo. */
  const reintentarHorario = () => {
    setCargandoHorario(true);
    setErrorHorario(null);
    aplicarHorario(obtenerHorario());
  };

  // Mantiene al día “Empieza en…” y los estados de las clases.
  useEffect(() => {
    const temporizador = setInterval(() => setAhora(fechaActual()), UN_MINUTO_MS);
    return () => clearInterval(temporizador);
  }, []);

  const nombre = primerNombre(perfil.datos?.alumno.nombre);
  const periodo = horario?.periodo ? ` · Periodo lectivo ${horario.periodo}` : '';

  return (
    <LayoutEstudiante
      titulo={`${saludoSegunHora(ahora)}${nombre ? `, ${nombre}` : ''}`}
      subtitulo={`${fechaLarga(ahora).replace(/^./, (c) => c.toUpperCase())}${periodo}`}
    >
      <TableroInicio
        horario={horario}
        cargando={cargandoHorario}
        error={errorHorario}
        onReintentar={reintentarHorario}
        ahora={ahora}
        rutaHorario={RUTAS.horarioAlumno}
        comoLlegar={COMO_LLEGAR}
      />

      {/* Los cambios de aula, a todo el ancho bajo la clase y la semana. */}
      <AvisosAulaAlumno />
    </LayoutEstudiante>
  );
};

export default InicioEstudiante;
