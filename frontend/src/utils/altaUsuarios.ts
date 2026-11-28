import type { NuevoAlumnoDTO, NuevoDocenteDTO } from '../types/admin';

/** Longitud máxima de los textos que acepta el backend (Issues 4.17 y 4.18). */
export const MAXIMO_TEXTO = 200;
export const MAXIMO_CODIGO = 20;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** AC-08: mismos formatos que valida el backend (`lib/formatosInstitucionales.ts`). */
export const DOMINIO_INSTITUCIONAL = '@unmsm.edu.pe';
const CODIGO_ALUMNO = /^\d{8}$/;
const CODIGO_DOCENTE = /^(?=[A-Z0-9]{6,8}$)\d*[A-Z]?\d*$/;
export const AYUDA_CODIGO_ALUMNO = '8 dígitos, por ejemplo 20200001. Será su usuario de acceso.';
export const AYUDA_CODIGO_DOCENTE =
  'De 6 a 8 caracteres: dígitos y, como mucho, una letra (por ejemplo 024287 o 02099E). Será su usuario de acceso.';
export const AYUDA_CORREO = `Correo institucional ${DOMINIO_INSTITUCIONAL}.`;

export interface FormularioAlumno {
  codigo: string;
  nombre: string;
  correo: string;
  dni: string;
  telefono: string;
  direccion: string;
  fechaNacimiento: string;
}

export interface FormularioDocente {
  codigoDocente: string;
  nombre: string;
  correoInstitucional: string;
  departamento: string;
}

export const ALUMNO_VACIO: FormularioAlumno = {
  codigo: '',
  nombre: '',
  correo: '',
  dni: '',
  telefono: '',
  direccion: '',
  fechaNacimiento: '',
};

export const DOCENTE_VACIO: FormularioDocente = {
  codigoDocente: '',
  nombre: '',
  correoInstitucional: '',
  departamento: '',
};

type Errores<T> = Partial<Record<keyof T, string>>;

function textoObligatorio(
  valor: string,
  nombre: string,
  maximo = MAXIMO_TEXTO,
): string | undefined {
  const limpio = valor.trim();
  if (limpio === '') return `${nombre} es obligatorio.`;
  if (limpio.length > maximo) return `${nombre} no puede superar los ${maximo} caracteres.`;
  return undefined;
}

function correoValido(valor: string, nombre: string): string | undefined {
  const limpio = valor.trim().toLowerCase();
  if (limpio === '') return `${nombre} es obligatorio.`;
  if (!CORREO.test(limpio))
    return `${nombre} no tiene un formato válido (usuario${DOMINIO_INSTITUCIONAL}).`;
  if (!limpio.endsWith(DOMINIO_INSTITUCIONAL))
    return `${nombre} debe ser institucional (${DOMINIO_INSTITUCIONAL}).`;
  if (limpio.length > MAXIMO_TEXTO) return `${nombre} es demasiado largo.`;
  return undefined;
}

function codigoValido(
  valor: string,
  nombre: string,
  patron: RegExp,
  formato: string,
): string | undefined {
  const limpio = valor.trim().toUpperCase();
  if (limpio === '') return `${nombre} es obligatorio.`;
  return patron.test(limpio) ? undefined : `${nombre} debe tener ${formato}.`;
}

function textoOpcional(valor: string, nombre: string): string | undefined {
  return valor.trim().length > MAXIMO_TEXTO
    ? `${nombre} no puede superar los ${MAXIMO_TEXTO} caracteres.`
    : undefined;
}

/** Hoy en formato `AAAA-MM-DD`, en la zona horaria local (no la UTC de `toISOString`). */
export function hoyIso(ahora: Date = new Date()): string {
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

function sinErrores<T>(errores: Errores<T>): Errores<T> {
  return Object.fromEntries(Object.entries(errores).filter(([, v]) => v)) as Errores<T>;
}

export function validarAlumno(
  f: FormularioAlumno,
  hoy: string = hoyIso(),
): Errores<FormularioAlumno> {
  return sinErrores<FormularioAlumno>({
    codigo: codigoValido(f.codigo, 'El código del alumno', CODIGO_ALUMNO, '8 dígitos'),
    nombre: textoObligatorio(f.nombre, 'El nombre'),
    correo: correoValido(f.correo, 'El correo'),
    dni: textoOpcional(f.dni, 'El DNI'),
    telefono: textoOpcional(f.telefono, 'El teléfono'),
    direccion: textoOpcional(f.direccion, 'La dirección'),
    fechaNacimiento:
      f.fechaNacimiento !== '' && f.fechaNacimiento > hoy
        ? 'La fecha de nacimiento no puede ser futura.'
        : undefined,
  });
}

export function validarDocente(f: FormularioDocente): Errores<FormularioDocente> {
  return sinErrores<FormularioDocente>({
    codigoDocente: codigoValido(
      f.codigoDocente,
      'El código del docente',
      CODIGO_DOCENTE,
      'de 6 a 8 caracteres: dígitos y como mucho una letra',
    ),
    nombre: textoObligatorio(f.nombre, 'El nombre'),
    correoInstitucional: correoValido(f.correoInstitucional, 'El correo institucional'),
    departamento: textoObligatorio(f.departamento, 'El departamento'),
  });
}

/** Cuerpo del alta de un alumno: textos recortados y sin los opcionales vacíos. */
export function cuerpoAlumno(f: FormularioAlumno): NuevoAlumnoDTO {
  const cuerpo: NuevoAlumnoDTO = {
    codigo: f.codigo.trim(),
    nombre: f.nombre.trim(),
    correo: f.correo.trim().toLowerCase(),
  };
  if (f.dni.trim()) cuerpo.dni = f.dni.trim();
  if (f.telefono.trim()) cuerpo.telefono = f.telefono.trim();
  if (f.direccion.trim()) cuerpo.direccion = f.direccion.trim();
  if (f.fechaNacimiento) cuerpo.fechaNacimiento = f.fechaNacimiento;
  return cuerpo;
}

export function cuerpoDocente(f: FormularioDocente): NuevoDocenteDTO {
  return {
    codigoDocente: f.codigoDocente.trim().toUpperCase(),
    nombre: f.nombre.trim(),
    correoInstitucional: f.correoInstitucional.trim().toLowerCase(),
    departamento: f.departamento.trim(),
  };
}
