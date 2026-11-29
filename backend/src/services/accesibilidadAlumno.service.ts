import { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import { aFechaFin } from '../lib/fechaFinCondicion';
import { clasesAnteElPiso1 } from '../lib/clasesPiso1';
import {
  aEstadoAccesibilidadDTO,
  aFechaISO,
  declararAccesibilidad,
  DeclararAccesibilidadInput,
  EstadoPersonalAccesibilidadDTO,
  ultimaSolicitudAccesibilidad,
} from './accesibilidad.service';
import { obtenerPeriodoVigente } from './periodo.service';
import { INCLUIR_SECCION_CON_ASIGNACION } from '../lib/horario';

/**
 * ES-07: el bloque «Accesibilidad» del perfil del alumno. El alumno sale del token, así que solo
 * puede ver y pedir lo suyo.
 */

async function alumnoDeCuenta(cuentaId: string, prisma: Pick<PrismaClient, 'alumno'>) {
  const alumno = await prisma.alumno.findUnique({ where: { cuentaId } });
  if (!alumno) throw new HttpError(404, 'No hay un alumno asociado a esta cuenta');
  return alumno;
}

/** GET /api/v1/estudiante/accesibilidad — el pedido y, si está aprobado, dónde quedó cada clase. */
export async function obtenerAccesibilidadAlumno(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<EstadoPersonalAccesibilidadDTO> {
  const alumno = await alumnoDeCuenta(cuentaId, prisma);
  const solicitud = await ultimaSolicitudAccesibilidad(alumno.id, prisma);
  const periodo = alumno.condicionAccesible ? await obtenerPeriodoVigente(prisma) : null;
  const secciones = periodo
    ? await prisma.seccion.findMany({
        where: { periodo, activa: true, matriculas: { some: { alumnoId: alumno.id } } },
        include: INCLUIR_SECCION_CON_ASIGNACION,
      })
    : [];
  return {
    aprobada: alumno.condicionAccesible,
    vigenteHasta: aFechaISO(alumno.condicionAccesibleHasta),
    solicitud: solicitud ? aEstadoAccesibilidadDTO(solicitud) : null,
    clases: clasesAnteElPiso1(secciones),
  };
}

/**
 * PUT /api/v1/estudiante/accesibilidad — pedirlo crea una solicitud pendiente que Coordinación
 * aprueba (o actualiza la pendiente); retirarlo borra la pendiente y, si ya estaba aprobada, quita
 * la marca.
 */
export async function declararAccesibilidadAlumno(
  cuentaId: string,
  entrada: DeclararAccesibilidadInput,
  prisma: PrismaClient,
): Promise<EstadoPersonalAccesibilidadDTO> {
  const alumno = await alumnoDeCuenta(cuentaId, prisma);
  await prisma.$transaction((tx) =>
    declararAccesibilidad(
      alumno.id,
      entrada.declarado,
      alumno.condicionAccesible,
      tx,
      aFechaFin(entrada.fechaFin),
      entrada.comentario,
    ),
  );
  return obtenerAccesibilidadAlumno(cuentaId, prisma);
}
