import { PrismaClient, RolCuenta, TipoEspacio } from '@prisma/client';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { generarClaveInicial } from '../lib/claves';
import { codigoDocenteSchema, correoInstitucionalSchema } from '../lib/formatosInstitucionales';
import { filaDeHoja } from '../lib/filaDeHoja';
import { anotar, OpcionesImportador } from '../lib/registroCambios';

export const DocenteSchema = z.object({
  // AC-08: mismos formatos que el alta manual.
  codigoDocente: codigoDocenteSchema,
  nombre: z.string().min(1, 'El nombre del docente es requerido'),
  correoInstitucional: correoInstitucionalSchema('Correo institucional inválido'),
  departamento: z.string().min(1, 'El departamento académico es requerido'),
});

export type DocenteInput = z.infer<typeof DocenteSchema>;

/** F-04: la sección con la que se agrupa la hoja de credenciales para imprimir. */
export interface SeccionDeCredencialDTO {
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: TipoEspacio;
}

export interface CredencialInicialDTO {
  codigo: string;
  nombre: string;
  correo: string;
  rol: RolCuenta;
  claveInicial: string;
  /** Solo alumnos: la primera sección en la que se matriculó en este archivo. */
  seccion?: SeccionDeCredencialDTO;
}

export interface ResultadoImportacionDocentes {
  docentesProcesados: number;
  cuentasCreadas: number;
  errores: string[];
  clavesIniciales?: CredencialInicialDTO[];
}

/**
 * Los docentes nunca se retiran al importar: el modo (DA-01) no cambia nada aquí. Desactivar un
 * acceso es una acción individual (E-04).
 */
export async function importarDocentes(
  datos: unknown[],
  prisma: PrismaClient,
  opciones?: OpcionesImportador,
): Promise<ResultadoImportacionDocentes> {
  let docentesProcesados = 0;
  let cuentasCreadas = 0;
  const errores: string[] = [];
  const clavesIniciales: CredencialInicialDTO[] = [];

  for (let i = 0; i < datos.length; i++) {
    const validacion = DocenteSchema.safeParse(datos[i]);

    if (!validacion.success) {
      errores.push(
        `Fila ${filaDeHoja(i)}: ${validacion.error.issues.map((e) => e.message).join(', ')}`,
      );
      continue;
    }

    const { codigoDocente, nombre, correoInstitucional, departamento } = validacion.data;

    try {
      // 1. Crear o actualizar cuenta de acceso (Rol DOCENTE)
      const usuarioLogin = codigoDocente;
      const cuentaExistente = prisma.cuenta.findUnique
        ? await prisma.cuenta.findUnique({ where: { usuarioLogin } })
        : null;

      let cuenta;
      if (!cuentaExistente) {
        const claveInicial = generarClaveInicial();
        const claveInicialHash = await bcrypt.hash(claveInicial, 10);

        if (prisma.cuenta.create) {
          cuenta = await prisma.cuenta.create({
            data: {
              rol: RolCuenta.DOCENTE,
              usuarioLogin,
              claveHash: claveInicialHash,
              debeCambiarClave: true,
            },
          });
        } else {
          // Retrocompatibilidad con mocks que solo definen upsert
          cuenta = await prisma.cuenta.upsert({
            where: { usuarioLogin },
            update: {},
            create: {
              rol: RolCuenta.DOCENTE,
              usuarioLogin,
              claveHash: claveInicialHash,
              debeCambiarClave: true,
            },
          });
        }
        cuentasCreadas++;
        clavesIniciales.push({
          codigo: codigoDocente,
          nombre,
          correo: correoInstitucional,
          rol: RolCuenta.DOCENTE,
          claveInicial,
        });
      } else {
        cuenta = cuentaExistente;
      }

      // 2. Crear o actualizar Docente vinculado a la cuenta
      const antes = opciones?.registro
        ? await prisma.docente.findUnique({ where: { codigoDocente } })
        : null;
      const docente = await prisma.docente.upsert({
        where: { codigoDocente },
        update: {
          nombre,
          correoInstitucional,
          departamento,
          cuentaId: cuenta.id,
        },
        create: {
          codigoDocente,
          nombre,
          correoInstitucional,
          departamento,
          cuentaId: cuenta.id,
        },
      });
      if (opciones?.registro) {
        const cuentaCreadaId = cuentaExistente ? null : cuenta.id;
        if (!antes) {
          anotar(opciones, {
            e: 'docente',
            a: 'crear',
            id: docente.id,
            codigo: codigoDocente,
            cuentaCreadaId,
          });
        } else if (
          antes.nombre !== nombre ||
          antes.correoInstitucional !== correoInstitucional ||
          antes.departamento !== departamento ||
          antes.cuentaId !== cuenta.id
        ) {
          anotar(opciones, {
            e: 'docente',
            a: 'actualizar',
            id: docente.id,
            codigo: codigoDocente,
            antes: {
              nombre: antes.nombre,
              correoInstitucional: antes.correoInstitucional,
              departamento: antes.departamento,
              cuentaId: antes.cuentaId,
            },
            despues: { nombre, correoInstitucional, departamento, cuentaId: cuenta.id },
            cuentaCreadaId,
          });
        }
      }
      docentesProcesados++;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errores.push(`Fila ${filaDeHoja(i)} (${codigoDocente}): ${msg}`);
    }
  }

  return { docentesProcesados, cuentasCreadas, errores, clavesIniciales };
}
