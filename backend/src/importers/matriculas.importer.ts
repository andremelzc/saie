import { ModoImportacion, PrismaClient, RolCuenta } from '@prisma/client';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { generarClaveInicial } from '../lib/claves';
import { codigoAlumnoSchema, correoInstitucionalSchema } from '../lib/formatosInstitucionales';
import { CredencialInicialDTO } from './docentes.importer';
import { periodoSchema } from '../lib/periodo';
import type { ProgresoImportacion } from '../types/importacion';
import { filaDeHoja } from '../lib/filaDeHoja';
import { anotar, modoDe, OpcionesImportador } from '../lib/registroCambios';

export const MatriculaSchema = z.object({
  // AC-08: mismos formatos que el alta manual.
  codigoAlumno: codigoAlumnoSchema,
  nombre: z.string().min(1, 'El nombre del alumno es requerido'),
  correo: correoInstitucionalSchema('Correo electrónico inválido'),
  movilidadReducida: z.boolean().default(false),
  codigoCurso: z.string().min(1, 'El código del curso es requerido'),
  codigoSeccion: z.string().min(1, 'El código de la sección es requerido'),
  periodo: periodoSchema,
  crearCuentaAcceso: z.boolean().default(true),
});

export type MatriculaInput = z.infer<typeof MatriculaSchema>;

export interface ResultadoImportacionMatriculas {
  alumnosProcesados: number;
  cuentasCreadas: number;
  matriculasProcesadas: number;
  /** Issue 1.17 (R35): matrículas que ya no figuran en el archivo de su sección (retiros). */
  matriculasRetiradas: number;
  errores: string[];
  clavesIniciales?: CredencialInicialDTO[];
}

/**
 * DA-01: en modo `AGREGAR` (por defecto) cada matrícula del archivo se crea o se actualiza y las
 * demás se conservan: un archivo con un alumno ya no deja a la sección con ese único alumno. En
 * modo `SINCRONIZAR` las matrículas de cada sección del archivo quedan exactamente como el archivo
 * (Issue 1.17).
 */
export async function importarMatriculas(
  datos: unknown[],
  prisma: PrismaClient,
  onProgreso?: ProgresoImportacion,
  opciones?: OpcionesImportador,
): Promise<ResultadoImportacionMatriculas> {
  // IM-05: un alumno ocupa una fila por sección; se cuenta una sola vez.
  const alumnos = new Set<string>();
  let cuentasCreadas = 0;
  let matriculasProcesadas = 0;
  // Issue 1.17: alumnos que el archivo indica para cada sección, para retirar a los demás.
  const enArchivo = new Map<string, Set<string>>();
  const errores: string[] = [];
  const clavesIniciales: CredencialInicialDTO[] = [];
  // DA-05: un alumno se anota una sola vez aunque ocupe varias filas.
  const alumnosAnotados = new Set<string>();

  for (let i = 0; i < datos.length; i++) {
    onProgreso?.(i, datos.length);
    const validacion = MatriculaSchema.safeParse(datos[i]);

    if (!validacion.success) {
      errores.push(
        `Fila ${filaDeHoja(i)}: ${validacion.error.issues.map((e) => e.message).join(', ')}`,
      );
      continue;
    }

    const {
      codigoAlumno,
      nombre,
      correo,
      movilidadReducida,
      codigoCurso,
      codigoSeccion,
      periodo,
      crearCuentaAcceso,
    } = validacion.data;

    try {
      // 1. Crear o actualizar cuenta si aplica (Issue 1.7)
      let cuentaId: string | undefined = undefined;
      // F-04: la credencial nueva recibe su sección más abajo, para la hoja por sección.
      let credencialNueva: CredencialInicialDTO | undefined;

      if (crearCuentaAcceso) {
        const usuarioLogin = codigoAlumno;
        const cuentaExistente = prisma.cuenta.findUnique
          ? await prisma.cuenta.findUnique({ where: { usuarioLogin } })
          : null;

        if (!cuentaExistente) {
          const claveInicial = generarClaveInicial();
          const claveInicialHash = await bcrypt.hash(claveInicial, 10);

          let cuenta;
          if (prisma.cuenta.create) {
            cuenta = await prisma.cuenta.create({
              data: {
                rol: RolCuenta.ALUMNO,
                usuarioLogin,
                claveHash: claveInicialHash,
                debeCambiarClave: true,
              },
            });
          } else {
            cuenta = await prisma.cuenta.upsert({
              where: { usuarioLogin },
              update: {},
              create: {
                rol: RolCuenta.ALUMNO,
                usuarioLogin,
                claveHash: claveInicialHash,
                debeCambiarClave: true,
              },
            });
          }
          cuentaId = cuenta.id;
          cuentasCreadas++;
          credencialNueva = {
            codigo: codigoAlumno,
            nombre,
            correo,
            rol: RolCuenta.ALUMNO,
            claveInicial,
          };
          clavesIniciales.push(credencialNueva);
        } else {
          cuentaId = cuentaExistente.id;
        }
      }

      // 2. Crear o actualizar Alumno
      const alumnoAntes = opciones?.registro
        ? await prisma.alumno.findUnique({ where: { codigo: codigoAlumno } })
        : null;
      const alumno = await prisma.alumno.upsert({
        where: { codigo: codigoAlumno },
        update: {
          nombre,
          correo,
          ...(cuentaId ? { cuentaId } : {}),
        },
        create: {
          codigo: codigoAlumno,
          nombre,
          correo,
          ...(cuentaId ? { cuentaId } : {}),
        },
      });
      alumnos.add(codigoAlumno);
      if (opciones?.registro && !alumnosAnotados.has(codigoAlumno)) {
        alumnosAnotados.add(codigoAlumno);
        const cuentaCreadaId = credencialNueva ? (cuentaId ?? null) : null;
        if (!alumnoAntes) {
          anotar(opciones, {
            e: 'alumno',
            a: 'crear',
            id: alumno.id,
            codigo: codigoAlumno,
            cuentaCreadaId,
          });
        } else if (
          alumnoAntes.nombre !== alumno.nombre ||
          alumnoAntes.correo !== alumno.correo ||
          alumnoAntes.cuentaId !== alumno.cuentaId
        ) {
          anotar(opciones, {
            e: 'alumno',
            a: 'actualizar',
            id: alumno.id,
            codigo: codigoAlumno,
            antes: {
              nombre: alumnoAntes.nombre,
              correo: alumnoAntes.correo,
              cuentaId: alumnoAntes.cuentaId,
            },
            despues: { nombre: alumno.nombre, correo: alumno.correo, cuentaId: alumno.cuentaId },
            cuentaCreadaId,
          });
        }
      }

      // Issue 3.59 (riesgo R11 de la auditoría): la importación nunca borra la movilidad reducida
      // aprobada del alumno. La matrícula la lleva si lo indica el CSV o su condición.
      const movilidadFinal = movilidadReducida || alumno.condicionAccesible === true;

      // 3. Buscar Sección
      const curso = await prisma.curso.findUnique({
        where: { codigo: codigoCurso },
      });

      if (!curso) {
        errores.push(`Fila ${filaDeHoja(i)}: No existe el curso ${codigoCurso}`);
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
          `Fila ${filaDeHoja(i)}: No existe la sección ${codigoSeccion} para el curso ${codigoCurso} en ${periodo}`,
        );
        continue;
      }
      if (credencialNueva) {
        credencialNueva.seccion = {
          codigoCurso: curso.codigo,
          nombreCurso: curso.nombre,
          codigoSeccion: seccion.codigoSeccion,
          tipoEspacioRequerido: seccion.tipoEspacioRequerido,
        };
      }

      // 4. Inserción o actualización idempotente de Matrícula (Issue 1.5)
      const claveMatricula = {
        alumnoId_seccionId: { alumnoId: alumno.id, seccionId: seccion.id },
      };
      const matriculaAntes = opciones?.registro
        ? await prisma.matricula.findUnique({ where: claveMatricula })
        : null;
      await prisma.matricula.upsert({
        where: claveMatricula,
        update: { movilidadReducida: movilidadFinal },
        create: {
          alumnoId: alumno.id,
          seccionId: seccion.id,
          movilidadReducida: movilidadFinal,
        },
      });
      if (opciones?.registro) {
        if (!matriculaAntes) {
          anotar(opciones, {
            e: 'matricula',
            a: 'crear',
            alumnoId: alumno.id,
            seccionId: seccion.id,
          });
        } else if (matriculaAntes.movilidadReducida !== movilidadFinal) {
          anotar(opciones, {
            e: 'matricula',
            a: 'actualizar',
            alumnoId: alumno.id,
            seccionId: seccion.id,
            antes: matriculaAntes.movilidadReducida,
            despues: movilidadFinal,
          });
        }
      }
      matriculasProcesadas++;
      const alumnosDeSeccion = enArchivo.get(seccion.id) ?? new Set<string>();
      alumnosDeSeccion.add(alumno.id);
      enArchivo.set(seccion.id, alumnosDeSeccion);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errores.push(
        `Fila ${filaDeHoja(i)} (${codigoAlumno} en ${codigoCurso}-${codigoSeccion}): ${msg}`,
      );
    }
  }

  // Issue 1.17: las matrículas de cada sección del archivo quedan exactamente como el archivo. Las
  // secciones que no aparecen no se tocan (se puede cargar por partes). Si alguna fila falló no se
  // retira a nadie: el archivo no se pudo leer completo.
  // DA-01: solo en modo SINCRONIZAR.
  let matriculasRetiradas = 0;
  if (errores.length === 0 && modoDe(opciones) === ModoImportacion.SINCRONIZAR) {
    for (const [seccionId, alumnoIds] of enArchivo) {
      const where = { seccionId, alumnoId: { notIn: [...alumnoIds] } };
      const retiradas = opciones?.registro ? await prisma.matricula.findMany({ where }) : [];
      const { count } = await prisma.matricula.deleteMany({ where });
      for (const m of retiradas) {
        anotar(opciones, {
          e: 'matricula',
          a: 'retirar',
          alumnoId: m.alumnoId,
          seccionId,
          movilidadReducida: m.movilidadReducida,
        });
      }
      matriculasRetiradas += count;
    }
  }
  onProgreso?.(datos.length, datos.length);

  return {
    alumnosProcesados: alumnos.size,
    cuentasCreadas,
    matriculasProcesadas,
    matriculasRetiradas,
    errores,
    clavesIniciales,
  };
}
