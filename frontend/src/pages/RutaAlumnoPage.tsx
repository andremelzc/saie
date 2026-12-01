import React, { useCallback } from 'react';
import LayoutEstudiante from '../components/estudiante/LayoutEstudiante';
import { ENLACE_PLANOS } from '../components/mapa2d/ocupacionReal';
import { rutaConIdsDePlano } from '../components/mapa2d/enlacePlano';
import { PLANOS_SVG } from '../components/mapa2d/planos';
import PantallaMapa from '../components/ruta/PantallaMapa';
import { useCarga } from '../hooks/useCarga';
import { obtenerAccesibilidadAlumno } from '../services/accesibilidad';
import { obtenerCursos, obtenerRuta } from '../services/estudiante';
import type { CursoMatriculadoDTO } from '../types/horario';

/**
 * Pantalla “Mapa” del alumno (Issues 3.18 a 3.20): la ruta a sus clases la da el servidor
 * (`GET /api/v1/estudiante/ruta/:asignacionId`, con el tiempo de caminata); el resto está en
 * `PantallaMapa`, la misma del docente.
 */
export const RutaAlumnoPage: React.FC = () => {
  const cursos = useCarga(obtenerCursos, { clave: 'cursos-para-ruta' });
  const accesibilidad = useCarga(obtenerAccesibilidadAlumno, { clave: 'alumno:accesibilidad' });
  const pedirRuta = useCallback(
    (c: CursoMatriculadoDTO) =>
      obtenerRuta(c.asignacionId as string).then((r) =>
        rutaConIdsDePlano(r, ENLACE_PLANOS, PLANOS_SVG),
      ),
    [],
  );
  return (
    <LayoutEstudiante
      titulo="Mapa"
      subtitulo="Busca tu clase o cualquier lugar de la facultad y te mostramos cómo llegar."
    >
      <PantallaMapa
        cursos={cursos.datos?.cursos ?? null}
        errorCursos={cursos.error}
        onReintentarCursos={cursos.recargar}
        pedirRuta={pedirRuta}
        movilidadReducida={accesibilidad.datos?.aprobada === true}
      />
    </LayoutEstudiante>
  );
};

export default RutaAlumnoPage;
