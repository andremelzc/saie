import type { HorarioSemanalDTO, SesionDTO } from '../types/horario';
import type {
  FranjaFusionDTO,
  SentidoFusion,
  SolicitudLaboratorioDTO,
} from '../types/fusionLaboratorio';
import { DIAS_LECTIVOS, agruparClases, aMinutos, todasLasSesiones } from './horario';
import { formatearBloqueHorario } from './etiquetas';

/**
 * Issue 7.17 y DO-11 — cambiar el tipo de aula de un grupo: qué secciones del docente se pueden
 * juntar y cómo se muestran las franjas.
 */

/** Un grupo en el que el docente dicta la teoría y el laboratorio. */
export interface GrupoCambiable {
  seccionTeoriaId: string;
  seccionLaboratorioId: string;
  codigoCurso: string;
  nombreCurso: string;
  grupo: string;
  franjasTeoria: FranjaFusionDTO[];
  franjasLaboratorio: FranjaFusionDTO[];
}

const ORDEN_DIAS = [...DIAS_LECTIVOS, 'DOMINGO'];

function ordenarFranjas(franjas: FranjaFusionDTO[]): FranjaFusionDTO[] {
  return [...franjas].sort(
    (a, b) =>
      ORDEN_DIAS.indexOf(a.diaSemana) - ORDEN_DIAS.indexOf(b.diaSemana) ||
      aMinutos(a.horaInicio) - aMinutos(b.horaInicio),
  );
}

const aFranja = (s: SesionDTO): FranjaFusionDTO => ({
  diaSemana: s.diaSemana,
  horaInicio: s.horaInicio,
  horaFin: s.horaFin,
});

/**
 * Grupos del horario del docente con teoría y laboratorio (p. ej. `2` y `2-LAB`): son los únicos
 * en los que tiene sentido pedir dictar todo en un solo tipo de aula.
 */
export function gruposCambiables(horario: HorarioSemanalDTO): GrupoCambiable[] {
  return agruparClases(todasLasSesiones(horario))
    .map((g) => {
      const teoria = g.clases.filter((c) => c.tipoEspacioRequerido === 'AULA_TEORICA');
      const laboratorio = g.clases.filter((c) => c.tipoEspacioRequerido === 'LABORATORIO');
      if (teoria.length === 0 || laboratorio.length === 0) return null;
      return {
        seccionTeoriaId: teoria[0].seccionId,
        seccionLaboratorioId: laboratorio[0].seccionId,
        codigoCurso: g.codigoCurso,
        nombreCurso: g.nombreCurso,
        grupo: g.grupo,
        franjasTeoria: ordenarFranjas(teoria.map(aFranja)),
        franjasLaboratorio: ordenarFranjas(laboratorio.map(aFranja)),
      };
    })
    .filter((c): c is GrupoCambiable => c !== null)
    .sort((a, b) => a.codigoCurso.localeCompare(b.codigoCurso) || a.grupo.localeCompare(b.grupo));
}

/** Cómo se nombra cada sentido en las pantallas. */
export const PEDIDO_SENTIDO: Record<SentidoFusion, string> = {
  A_LABORATORIO: 'Todo en laboratorio',
  A_TEORIA: 'Todo en aula teórica',
};

/** «Jueves 18:00 – 20:00, Jueves 20:00 – 22:00». */
export function textoFranjas(franjas: FranjaFusionDTO[]): string {
  if (franjas.length === 0) return 'sin horario';
  return ordenarFranjas(franjas)
    .map((f) => formatearBloqueHorario(f.diaSemana, f.horaInicio, f.horaFin))
    .join(', ');
}

/** «202SW0805 · Grupo 2»: cómo se nombra el curso y grupo de una solicitud. */
export function tituloSolicitudLaboratorio(s: SolicitudLaboratorioDTO): string {
  return `${s.curso.codigo} · Grupo ${s.grupo}`;
}

/** El grupo ya tiene una solicitud pendiente (por cualquiera de sus secciones): no cabe otra. */
export function tienePendiente(seccionTeoriaId: string, solicitudes: SolicitudLaboratorioDTO[]) {
  return solicitudes.some(
    (s) => s.estado === 'PENDIENTE' && s.seccionTeoria.id === seccionTeoriaId,
  );
}

/** La sección que se retira (origen) y la que queda con todo (destino). */
export function seccionesDeSolicitud(s: SolicitudLaboratorioDTO) {
  return s.sentido === 'A_TEORIA'
    ? { origen: s.seccionLaboratorio, destino: s.seccionTeoria }
    : { origen: s.seccionTeoria, destino: s.seccionLaboratorio };
}
