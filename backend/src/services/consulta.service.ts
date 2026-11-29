import { obtenerPeriodoVigente } from './periodo.service';
import { EstadoAsignacion, PrismaClient } from '@prisma/client';
import { marcarAccesibilidad } from '../lib/accesibilidad';
import { minutosHastaProximaSesion } from '../lib/horario';
import { isoDeFechaDb, isoEnLima, sumarDias, yaTermino } from '../lib/fechaClase';
import {
  aClasePublica,
  cargarClasesEnFecha,
  ClaseConDetalle,
  franjaDeClase,
} from './aulaEnFecha.service';
import {
  AsignacionConsultaItemDTO,
  ConsultaAlumnoResponseDTO,
  ConsultaCursoResponseDTO,
  EspacioAsignadoDTO,
  HorarioConsultaDTO,
  SeccionCursoConsultaDTO,
} from '../types/consulta';

/**
 * Ordena por cercanía temporal: primero la clase que se está dictando ahora mismo, después la
 * que empieza más tarde hoy, luego mañana, pasado mañana y así hasta completar la semana. Las
 * secciones sin horario quedan al final porque no se les puede situar en el tiempo.
 */
function ordenarPorProximidad<T extends { horarios: HorarioConsultaDTO[] }>(
  items: T[],
  ahora: Date,
  desempate: (a: T, b: T) => number,
): T[] {
  return [...items].sort((a, b) => {
    const esperaA = minutosHastaProximaSesion(a.horarios, ahora);
    const esperaB = minutosHastaProximaSesion(b.horarios, ahora);
    if (esperaA !== esperaB) return esperaA - esperaB;
    return desempate(a, b);
  });
}

interface SeccionConAsignacion {
  horarios: { diaSemana: HorarioConsultaDTO['diaSemana']; horaInicio: string; horaFin: string }[];
  asignaciones: {
    estado: EstadoAsignacion;
    motivoEscalamiento: string | null;
    espacios: {
      espacio: {
        id: string;
        identificador: string;
        tipo: EspacioAsignadoDTO['tipo'];
        pabellon: string;
        piso: number;
        distanciaAscensor: number | null;
      };
    }[];
  }[];
}

/**
 * Campos del DTO que comparten la consulta por alumno y la consulta por curso: horarios, espacios
 * de la asignación vigente, estado y motivo de escalamiento. Se calculan en un solo lugar para que
 * ambas vistas muestren exactamente la misma información.
 */
function resumirSeccion(seccion: SeccionConAsignacion) {
  const asignacion = seccion.asignaciones[0];

  const horarios: HorarioConsultaDTO[] = seccion.horarios.map((h) => ({
    diaSemana: h.diaSemana,
    horaInicio: h.horaInicio,
    horaFin: h.horaFin,
  }));

  const espacios: EspacioAsignadoDTO[] = (asignacion?.espacios ?? []).map(({ espacio }) => ({
    id: espacio.id,
    identificador: espacio.identificador,
    tipo: espacio.tipo,
    pabellon: espacio.pabellon,
    piso: espacio.piso,
    ...marcarAccesibilidad({
      piso: espacio.piso,
      distanciaAscensor: espacio.distanciaAscensor,
    }),
  }));

  return {
    horarios,
    espacios,
    estadoAsignacion: (asignacion?.estado as 'VIGENTE' | 'ESCALADA') ?? 'PENDIENTE',
    motivoEscalamiento: asignacion?.motivoEscalamiento ?? null,
  };
}

/**
 * Issue 3.37 — La consulta pública solo expone el nombre de pila. Acepta «Nombre Apellido» y
 * «Apellido, Nombre»; si el nombre viene vacío devuelve una cadena vacía.
 */
export function soloNombreDePila(nombreCompleto: string): string {
  const limpio = nombreCompleto.trim();
  const tras = limpio.includes(',') ? limpio.slice(limpio.indexOf(',') + 1) : limpio;
  return tras.trim().split(/\s+/)[0] ?? '';
}

/** DO-12: las clases de un solo día aprobadas de los próximos 7 días que aún no terminaron. */
async function clasesProximas(seccionIds: string[], prisma: PrismaClient, ahora: Date) {
  const hoy = isoEnLima(ahora);
  const clases = await cargarClasesEnFecha(prisma, {
    desde: hoy,
    hasta: sumarDias(hoy, 6),
    seccionIds,
  });
  return clases.filter((c) => !yaTermino(isoDeFechaDb(c.fecha), franjaDeClase(c).horaFin, ahora));
}

function cambiosDe(seccionId: string, clases: ClaseConDetalle[]) {
  const suyas = clases.filter((c) => c.seccionId === seccionId).map(aClasePublica);
  return suyas.length > 0 ? { cambios: suyas } : {};
}

export async function obtenerAsignacionPorAlumno(
  codigoAlumno: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ConsultaAlumnoResponseDTO | null> {
  // 1. Buscar alumno con sus matrículas, secciones, horarios y asignaciones.
  // Issue 3.63 (riesgo R37 de la auditoría): la consulta es pública, así que no se lee la ficha
  // médica. Solo se trae lo que la respuesta muestra.
  // Issue 4.64 (R52, R37): solo se muestran las matrículas del periodo vigente.
  const periodoVigente = await obtenerPeriodoVigente(prisma);
  const alumno = await prisma.alumno.findUnique({
    where: { codigo: codigoAlumno },
    include: {
      matriculas: {
        where: { seccion: { periodo: periodoVigente ?? '', activa: true } },
        include: {
          seccion: {
            include: {
              curso: true,
              docente: true,
              horarios: true,
              asignaciones: {
                where: {
                  estado: {
                    in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA],
                  },
                },
                orderBy: { fechaAsignacion: 'desc' },
                take: 1,
                include: {
                  espacios: {
                    include: {
                      espacio: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!alumno) {
    return null;
  }

  const clases = await clasesProximas(
    alumno.matriculas.map((m) => m.seccion.id),
    prisma,
    ahora,
  );

  const asignacionesItems: AsignacionConsultaItemDTO[] = alumno.matriculas.map((mat) => {
    const seccion = mat.seccion;
    const asignacionVigente = seccion.asignaciones[0];

    return {
      asignacionId: asignacionVigente?.id,
      codigoCurso: seccion.curso.codigo,
      nombreCurso: seccion.curso.nombre,
      codigoSeccion: seccion.codigoSeccion,
      periodo: seccion.periodo,
      docenteNombre: seccion.docente ? seccion.docente.nombre : null,
      ...resumirSeccion(seccion),
      ...cambiosDe(seccion.id, clases),
    };
  });

  return {
    alumno: {
      codigo: alumno.codigo,
      nombre: soloNombreDePila(alumno.nombre),
    },
    asignaciones: ordenarPorProximidad(
      asignacionesItems,
      ahora,
      (a, b) =>
        a.codigoCurso.localeCompare(b.codigoCurso) ||
        a.codigoSeccion.localeCompare(b.codigoSeccion),
    ),
  };
}

export async function obtenerAsignacionPorCurso(
  codigoCurso: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ConsultaCursoResponseDTO | null> {
  // Buscar el curso con todas sus secciones
  const curso = await prisma.curso.findUnique({
    where: { codigo: codigoCurso },
    include: {
      secciones: {
        include: {
          docente: true,
          horarios: true,
          asignaciones: {
            where: {
              estado: {
                in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA],
              },
            },
            orderBy: { fechaAsignacion: 'desc' },
            take: 1,
            include: {
              espacios: {
                include: {
                  espacio: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!curso) {
    return null;
  }

  const clases = await clasesProximas(
    curso.secciones.map((s) => s.id),
    prisma,
    ahora,
  );

  const seccionesDTO: SeccionCursoConsultaDTO[] = curso.secciones.map((seccion) => ({
    seccionId: seccion.id,
    codigoSeccion: seccion.codigoSeccion,
    periodo: seccion.periodo,
    docenteNombre: seccion.docente ? seccion.docente.nombre : null,
    ...resumirSeccion(seccion),
    ...cambiosDe(seccion.id, clases),
  }));

  return {
    curso: {
      codigo: curso.codigo,
      nombre: curso.nombre,
    },
    secciones: ordenarPorProximidad(seccionesDTO, ahora, (a, b) =>
      a.codigoSeccion.localeCompare(b.codigoSeccion),
    ),
  };
}
