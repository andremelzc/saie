import { DiaSemana, ModoImportacion, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { periodoSchema } from '../lib/periodo';
import type { ProgresoImportacion } from '../types/importacion';
import { nombreDia } from '../lib/horario';
import { filaDeHoja } from '../lib/filaDeHoja';
import { anotar, modoDe, OpcionesImportador } from '../lib/registroCambios';

export const HorarioSchema = z.object({
  codigoCurso: z.string().min(1, 'El código del curso es requerido'),
  codigoSeccion: z.string().min(1, 'El código de la sección es requerido'),
  periodo: periodoSchema,
  diaSemana: z.enum(
    [
      DiaSemana.LUNES,
      DiaSemana.MARTES,
      DiaSemana.MIERCOLES,
      DiaSemana.JUEVES,
      DiaSemana.VIERNES,
      DiaSemana.SABADO,
      DiaSemana.DOMINGO,
    ],
    { error: 'El día debe ser LUNES, MARTES, MIERCOLES, JUEVES, VIERNES, SABADO o DOMINGO' },
  ),
  horaInicio: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora de inicio debe ser formato HH:mm (24h)'),
  horaFin: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora de fin debe ser formato HH:mm (24h)'),
});

export type HorarioInput = z.infer<typeof HorarioSchema>;

export interface ResultadoImportacionHorarios {
  horariosProcesados: number;
  /** Issue 1.17 (R35): franjas que ya no figuran en el archivo de su sección. */
  horariosRetirados: number;
  errores: string[];
}

/**
 * DA-01: en modo `AGREGAR` (por defecto) cada franja del archivo se crea o se actualiza y las demás
 * franjas de la sección se conservan. En modo `SINCRONIZAR` el horario de cada sección del archivo
 * queda exactamente como el archivo (Issue 1.17).
 */
export async function importarHorarios(
  datos: unknown[],
  prisma: PrismaClient,
  onProgreso?: ProgresoImportacion,
  opciones?: OpcionesImportador,
): Promise<ResultadoImportacionHorarios> {
  let horariosProcesados = 0;
  // Issue 1.17: franjas (día + hora de inicio) que el archivo indica para cada sección.
  const enArchivo = new Map<string, { diaSemana: DiaSemana; horaInicio: string }[]>();
  const errores: string[] = [];

  for (let i = 0; i < datos.length; i++) {
    onProgreso?.(i, datos.length);
    const validacion = HorarioSchema.safeParse(datos[i]);

    if (!validacion.success) {
      errores.push(
        `Fila ${filaDeHoja(i)}: ${validacion.error.issues.map((e) => e.message).join(', ')}`,
      );
      continue;
    }

    const { codigoCurso, codigoSeccion, periodo, diaSemana, horaInicio, horaFin } = validacion.data;

    // Validación lógica de horas
    if (horaInicio >= horaFin) {
      errores.push(
        `Fila ${filaDeHoja(i)}: La hora de inicio (${horaInicio}) debe ser menor a la hora de fin (${horaFin})`,
      );
      continue;
    }

    try {
      // 1. Buscar la sección correspondiente
      const curso = await prisma.curso.findUnique({
        where: { codigo: codigoCurso },
      });

      if (!curso) {
        errores.push(`Fila ${filaDeHoja(i)}: No existe el curso con código ${codigoCurso}`);
        continue;
      }

      const seccion = await prisma.seccion.findUnique({
        where: {
          cursoId_codigoSeccion_periodo: {
            cursoId: curso.id,
            codigoSeccion,
            periodo,
          },
        },
      });

      if (!seccion) {
        errores.push(
          `Fila ${filaDeHoja(i)}: No existe la sección ${codigoSeccion} para el curso ${codigoCurso} en el periodo ${periodo}`,
        );
        continue;
      }

      // 2. Inserción o actualización idempotente de Horario
      const claveFranja = {
        seccionId_diaSemana_horaInicio: { seccionId: seccion.id, diaSemana, horaInicio },
      };
      const registrar = opciones?.registro !== undefined;
      const antes = registrar ? await prisma.horario.findUnique({ where: claveFranja }) : null;
      const horario = await prisma.horario.upsert({
        where: claveFranja,
        update: { horaFin },
        create: {
          seccionId: seccion.id,
          diaSemana,
          horaInicio,
          horaFin,
        },
      });

      if (!registrar) {
        // Sin registro no hay nada que anotar.
      } else if (!antes) {
        anotar(opciones, {
          e: 'horario',
          a: 'crear',
          id: horario.id,
          seccionId: seccion.id,
          diaSemana,
          horaInicio,
          horaFin,
        });
      } else if (antes.horaFin !== horaFin) {
        anotar(opciones, {
          e: 'horario',
          a: 'actualizar',
          id: horario.id,
          antes: antes.horaFin,
          despues: horaFin,
        });
      }

      horariosProcesados++;
      const franjas = enArchivo.get(seccion.id) ?? [];
      franjas.push({ diaSemana, horaInicio });
      enArchivo.set(seccion.id, franjas);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errores.push(
        `Fila ${filaDeHoja(i)} (${codigoCurso}-${codigoSeccion} ${nombreDia(diaSemana)} ${horaInicio}): ${msg}`,
      );
    }
  }

  // Issue 1.17: el horario de cada sección del archivo queda exactamente como el archivo, así un
  // cambio de hora reemplaza la franja vieja en lugar de sumarse. Las secciones que no aparecen no
  // se tocan. Si alguna fila falló no se retira nada.
  // DA-01: solo en modo SINCRONIZAR.
  let horariosRetirados = 0;
  if (errores.length === 0 && modoDe(opciones) === ModoImportacion.SINCRONIZAR) {
    for (const [seccionId, franjas] of enArchivo) {
      const where = { seccionId, NOT: { OR: franjas } };
      const retiradas = opciones?.registro ? await prisma.horario.findMany({ where }) : [];
      const { count } = await prisma.horario.deleteMany({ where });
      for (const h of retiradas) {
        anotar(opciones, {
          e: 'horario',
          a: 'retirar',
          seccionId,
          diaSemana: h.diaSemana,
          horaInicio: h.horaInicio,
          horaFin: h.horaFin,
        });
      }
      horariosRetirados += count;
    }
  }
  onProgreso?.(datos.length, datos.length);

  return { horariosProcesados, horariosRetirados, errores };
}
