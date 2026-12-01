import { longitudMaxima, patron, validarCampo } from './validacion';
import type { CambiosPerfil, DatosAlumnoDTO, PerfilAlumnoDTO } from '../types/perfil';

/** Valores de un formulario: siempre texto; el vacío equivale a “sin dato” (null en el backend). */
export type ValoresFormulario = Record<string, string>;
export type ErroresFormulario = Record<string, string>;

export { formatearFechaCivil as formatearFecha } from './fechas';

/** Iniciales para el avatar: primera letra de las dos primeras palabras del nombre. */
export function iniciales(nombre: string): string {
  const letras = nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((palabra) => palabra[0]?.toUpperCase() ?? '');
  return letras.join('') || '?';
}

const aTexto = (valor: string | null | undefined): string => valor ?? '';

/** Texto de un campo → valor para el backend (recortado; vacío → null). */
export const aValorOpcional = (valor: string | undefined): string | null => {
  const limpio = (valor ?? '').trim();
  return limpio === '' ? null : limpio;
};

export function valoresDatosPersonales(alumno: DatosAlumnoDTO): ValoresFormulario {
  return {
    dni: aTexto(alumno.dni),
    fechaNacimiento: aTexto(alumno.fechaNacimiento),
    telefono: aTexto(alumno.telefono),
    direccion: aTexto(alumno.direccion),
  };
}

/** Misma regla que el backend: AAAA-MM-DD real, desde 1900 y no posterior a hoy. */
export function esFechaNacimientoValida(valor: string, hoy: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return (
    !Number.isNaN(fecha.getTime()) &&
    fecha.toISOString().startsWith(valor) &&
    fecha.getUTCFullYear() >= 1900 &&
    fecha.getTime() <= hoy.getTime()
  );
}

const LIMITES_TEXTO = { direccion: 200 } as const;

function validarLongitud(valor: string, maximo: number, errores: ErroresFormulario, clave: string) {
  const error = validarCampo(valor, [longitudMaxima(maximo)]);
  if (error) errores[clave] = error;
}

/** Reglas compartidas (Issue 3.41): las usa el formulario al salir de cada campo y al guardar. */
const REGLA_DNI = patron(/^\d{8}$/, 'El DNI debe tener 8 dígitos.');
const REGLA_TELEFONO = patron(
  /^\+?\d{7,15}$/,
  'El teléfono debe tener entre 7 y 15 dígitos, sin espacios ni guiones.',
);

/**
 * Valida los datos personales con las mismas reglas que el backend. El DNI es obligatorio (la
 * consulta pública lo pide); los demás son opcionales.
 */
export function validarDatosPersonales(
  valores: ValoresFormulario,
  hoy: Date = new Date(),
): ErroresFormulario {
  const errores: ErroresFormulario = {};
  const dni = (valores.dni ?? '').trim();
  const fecha = (valores.fechaNacimiento ?? '').trim();
  const telefono = (valores.telefono ?? '').trim();

  const errorDni = dni ? validarCampo(dni, [REGLA_DNI]) : 'Escribe tu DNI.';
  if (errorDni) errores.dni = errorDni;
  if (fecha && !esFechaNacimientoValida(fecha, hoy)) {
    errores.fechaNacimiento = 'Ingresa una fecha de nacimiento válida.';
  }
  const errorTelefono = validarCampo(telefono, [REGLA_TELEFONO]);
  if (errorTelefono) errores.telefono = errorTelefono;
  validarLongitud(valores.direccion ?? '', LIMITES_TEXTO.direccion, errores, 'direccion');
  return errores;
}

/** “Hoy” en la hora local como `AAAA-MM-DD`. */
function hoyISO(hoy: Date): string {
  const mes = String(hoy.getMonth() + 1).padStart(2, '0');
  const dia = String(hoy.getDate()).padStart(2, '0');
  return `${hoy.getFullYear()}-${mes}-${dia}`;
}

/**
 * Issue 3.61 (R16): la fecha de fin de una condición temporal es opcional; si se escribe, debe ser
 * una fecha real que no haya pasado.
 */
export function validarFechaFinCondicion(valor: string, hoy: Date = new Date()): string | null {
  const fecha = valor.trim();
  if (!fecha) return null;
  const real =
    /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
    new Date(`${fecha}T00:00:00.000Z`).toISOString().startsWith(fecha);
  if (!real) return 'Ingresa una fecha válida.';
  return fecha < hoyISO(hoy) ? 'La fecha de fin no puede ser un día que ya pasó.' : null;
}

export function cambiosDatosPersonales(valores: ValoresFormulario): CambiosPerfil {
  return {
    datosPersonales: {
      // El DNI no se puede borrar: si viniera vacío, no se envía (la validación ya lo exige).
      ...((valores.dni ?? '').trim() ? { dni: (valores.dni ?? '').trim() } : {}),
      fechaNacimiento: aValorOpcional(valores.fechaNacimiento),
      telefono: aValorOpcional(valores.telefono),
      direccion: aValorOpcional(valores.direccion),
    },
  };
}

/** Aplica los cambios a un perfil (lo que haría el backend); se usa con los datos de ejemplo. */
export function aplicarCambios(perfil: PerfilAlumnoDTO, cambios: CambiosPerfil): PerfilAlumnoDTO {
  return { alumno: { ...perfil.alumno, ...cambios.datosPersonales } };
}
