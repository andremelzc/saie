import { PrismaClient } from '@prisma/client';
import { HttpError } from '../lib/http';
import { CambioAulaDocenteDTO } from '../types/portal';
import { cambiosDeAulaDocente } from './docente.service';
import { obtenerPeriodoVigente } from './periodo.service';

/**
 * AC-07: el alumno ve en el portal el mismo aviso de “Cambio de aula” que el docente (Issue 7.18),
 * sobre las secciones en las que está matriculado. El alumno sale del token.
 */
export async function listarCambiosAulaAlumno(
  cuentaId: string,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<CambioAulaDocenteDTO[]> {
  const alumno = await prisma.alumno.findUnique({ where: { cuentaId } });
  if (!alumno) throw new HttpError(404, 'No hay un alumno asociado a esta cuenta');
  const periodo = await obtenerPeriodoVigente(prisma);
  if (!periodo) return [];
  const secciones = await prisma.seccion.findMany({
    where: { periodo, activa: true, matriculas: { some: { alumnoId: alumno.id } } },
    include: { curso: true },
  });
  return cambiosDeAulaDocente(secciones, prisma, ahora);
}
