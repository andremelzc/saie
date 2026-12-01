import { ENLACE_PLANOS } from '../components/mapa2d/ocupacionReal';
import type { RutaReferencia, TramoRuta } from '../components/ruta/tipos';
import type { DiaSemana, EspacioAsignadoDTO, ResultadoConsulta } from '../types/consulta';
import type { ClasePublicaEnFechaDTO } from '../types/clasesEnFecha';
import type { HorarioSemanalDTO, SesionDTO } from '../types/horario';
import { nombreEspacio } from './etiquetas';
import { aMinutos } from './horario';

/** Lo que la consulta trae de cada sección, sea por alumno o por curso. */
interface SeccionConsultada {
  id: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  docenteNombre?: string | null;
  horarios: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
  espacios: EspacioAsignadoDTO[];
  estadoAsignacion: SesionDTO['estadoAsignacion'];
  cambios?: ClasePublicaEnFechaDTO[];
}

function seccionesDe(resultado: ResultadoConsulta): SeccionConsultada[] {
  if (resultado.tipo === 'ALUMNO') {
    return resultado.datos.asignaciones.map((a) => ({
      ...a,
      id: a.asignacionId ?? `${a.codigoCurso}-${a.codigoSeccion}`,
    }));
  }
  const { curso, secciones } = resultado.datos;
  return secciones.map((s) => ({
    ...s,
    id: s.seccionId,
    codigoCurso: curso.codigo,
    nombreCurso: curso.nombre,
  }));
}

/** Teoría o laboratorio: lo dice el espacio asignado o, sin espacio, el código de la sección. */
const tipoDeSeccion = (s: SeccionConsultada): SesionDTO['tipoEspacioRequerido'] =>
  s.espacios[0]?.tipo ?? (/-LAB$/i.test(s.codigoSeccion) ? 'LABORATORIO' : 'AULA_TEORICA');

/**
 * El resultado de la consulta como un horario semanal, el mismo que ve el alumno en su portal:
 * cada franja de cada sección es una sesión. Un cambio de aula cercano (DO-12) se aplica a la
 * sesión de ese día y hora; una recuperación es una sesión más, marcada como tal.
 */
export function horarioDeConsulta(resultado: ResultadoConsulta): HorarioSemanalDTO {
  const dias: Partial<Record<DiaSemana, SesionDTO[]>> = {};
  const agregar = (s: SesionDTO) => {
    (dias[s.diaSemana] ??= []).push(s);
  };
  const secciones = seccionesDe(resultado);

  for (const s of secciones) {
    const base = {
      seccionId: s.id,
      codigoCurso: s.codigoCurso,
      nombreCurso: s.nombreCurso,
      codigoSeccion: s.codigoSeccion,
      tipoEspacioRequerido: tipoDeSeccion(s),
      docenteNombre: s.docenteNombre ?? null,
      estadoAsignacion: s.estadoAsignacion,
    };
    // El cambio más próximo de cada franja (vienen ordenados por fecha).
    const cambios = [...(s.cambios ?? [])].sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const h of s.horarios) {
      const cambio = cambios.find(
        (c) => c.tipo === 'CAMBIO' && c.diaSemana === h.diaSemana && c.horaInicio === h.horaInicio,
      );
      agregar({
        ...base,
        ...h,
        espacios: cambio && !cambio.sinAula ? cambio.espacios : s.espacios,
        cambioEnFecha: cambio
          ? {
              id: `${s.id}-${cambio.fecha}`,
              fecha: cambio.fecha,
              tipo: 'CAMBIO',
              sinAula: cambio.sinAula,
              espaciosHabituales: s.espacios,
            }
          : undefined,
      });
    }
    for (const r of cambios.filter((c) => c.tipo === 'RECUPERACION')) {
      agregar({
        ...base,
        diaSemana: r.diaSemana,
        horaInicio: r.horaInicio,
        horaFin: r.horaFin,
        espacios: r.espacios,
        cambioEnFecha: {
          id: `${s.id}-${r.fecha}`,
          fecha: r.fecha,
          tipo: 'RECUPERACION',
          sinAula: r.sinAula,
          espaciosHabituales: [],
        },
      });
    }
  }

  for (const lista of Object.values(dias)) {
    lista?.sort((a, b) => aMinutos(a.horaInicio) - aMinutos(b.horaInicio));
  }
  return { periodo: secciones[0]?.periodo ?? null, vista: 'semana', dias };
}

/**
 * La ruta hasta uno o varios espacios, armada en el navegador: la consulta pública no tiene la
 * ruta del servidor (es del portal). Con varios espacios (un bloque) se va al más cercano. Si el
 * plano no dibuja ninguno, la ruta dice que no está disponible.
 */
export function rutaAEspacios(espacios: EspacioAsignadoDTO[]): RutaReferencia {
  const destinos: TramoRuta[] = espacios.flatMap((e) => {
    const figura = ENLACE_PLANOS.idDeEspacio(e.pabellon, e.identificador);
    if (!figura) return [];
    const nombre = nombreEspacio(e.identificador);
    return [
      {
        orden: 1,
        tipo: 'ESPACIO_ASIGNADO' as const,
        titulo: `Llegas a ${nombre}`,
        descripcion: `${nombre} · ${e.pabellon}, piso ${e.piso}.`,
        tiempoEstimadoSegundos: 0,
        esAccesible: true,
        espacioId: figura,
        identificador: e.identificador,
        tipoEspacio: e.tipo,
        pabellon: e.pabellon,
        piso: e.piso,
      },
    ];
  });
  const [primero] = destinos;
  if (!primero) {
    return {
      estado: 'RUTA_NO_DISPONIBLE',
      mensaje: 'Este espacio aún no aparece en el plano.',
      tiempoEstimadoTotalSegundos: 0,
      tramos: [],
      movilidadReducida: false,
    };
  }
  return {
    estado: 'DISPONIBLE',
    pabellon: primero.pabellon,
    pisoDestino: primero.piso,
    tiempoEstimadoTotalSegundos: 0,
    movilidadReducida: false,
    tramos: [
      {
        ...primero,
        alternativas:
          destinos.length > 1
            ? destinos.map((d) => ({
                espacioId: d.espacioId,
                identificador: d.identificador,
                pabellon: d.pabellon,
                titulo: d.titulo,
                descripcion: d.descripcion,
              }))
            : undefined,
      },
    ],
  };
}
