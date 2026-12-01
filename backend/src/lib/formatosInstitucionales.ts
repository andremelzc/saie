import { z } from 'zod';

/**
 * AC-08 / IM-07: formatos de los códigos y del correo institucional de la UNMSM. Los usan el alta
 * manual y la importación, para que ambos caminos acepten y rechacen lo mismo.
 *
 * - Alumno: código de matrícula de 8 dígitos (ej. 20200001).
 * - Docente: de 6 a 8 caracteres, dígitos con a lo sumo una letra (ej. 024287, 02099E, 0A1234).
 * - Correo: del dominio @unmsm.edu.pe, guardado en minúsculas.
 */

export const DOMINIO_INSTITUCIONAL = '@unmsm.edu.pe';

const PATRON_CODIGO_ALUMNO = /^\d{8}$/;
const PATRON_CODIGO_DOCENTE = /^(?=[A-Z0-9]{6,8}$)\d*[A-Z]?\d*$/;

export const AYUDA_CODIGO_ALUMNO = 'El código del alumno debe tener 8 dígitos (ej. 20200001)';
export const AYUDA_CODIGO_DOCENTE =
  'El código del docente debe tener de 6 a 8 caracteres: dígitos y, como mucho, una letra (ej. 024287 o 02099E)';
export const AYUDA_CORREO_INSTITUCIONAL = `El correo debe ser institucional (${DOMINIO_INSTITUCIONAL})`;

export const esCodigoAlumno = (codigo: string): boolean => PATRON_CODIGO_ALUMNO.test(codigo);
export const esCodigoDocente = (codigo: string): boolean =>
  PATRON_CODIGO_DOCENTE.test(codigo.toUpperCase());

/** Código de alumno: sin espacios alrededor, 8 dígitos. */
export const codigoAlumnoSchema = z
  .string({ error: 'El código del alumno es requerido' })
  .trim()
  .min(1, 'El código del alumno es requerido')
  .refine(esCodigoAlumno, AYUDA_CODIGO_ALUMNO);

/** Código de docente: sin espacios alrededor y en mayúsculas. */
export const codigoDocenteSchema = z
  .string({ error: 'El código del docente es requerido' })
  .trim()
  .min(1, 'El código del docente es requerido')
  .transform((c) => c.toUpperCase())
  .refine(esCodigoDocente, AYUDA_CODIGO_DOCENTE);

/** Correo institucional en minúsculas: dos alumnos no pueden diferir solo en mayúsculas. */
export function correoInstitucionalSchema(mensajeInvalido: string) {
  return z
    .string({ error: mensajeInvalido })
    .trim()
    .toLowerCase()
    .email(mensajeInvalido)
    .refine((c) => c.endsWith(DOMINIO_INSTITUCIONAL), AYUDA_CORREO_INSTITUCIONAL);
}
