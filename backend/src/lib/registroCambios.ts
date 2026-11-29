import { ComparacionVersion, ModoImportacion, TipoEspacio } from '@prisma/client';

/**
 * DA-05 (auditoría): cada importación guarda los cambios que aplicó, con el valor anterior, para
 * poder deshacerla. Los importadores van agregando entradas a medida que escriben; «Deshacer» las
 * recorre en orden inverso y solo revierte lo que sigue como lo dejó la importación.
 */

export interface SoftwareRequeridoGuardado {
  softwareId: string;
  comparacionVersion: ComparacionVersion;
}

export interface DatosCurso {
  nombre: string;
  ciclo: number | null;
  creditos: number | null;
}

export interface DatosSeccion {
  tipoEspacioRequerido: TipoEspacio;
  activa: boolean;
  software: SoftwareRequeridoGuardado[];
  /** DA-04: docente de la sección. Ausente en los lotes anteriores, que no lo cambiaban. */
  docenteId?: string | null;
}

export interface DatosAlumno {
  nombre: string;
  correo: string;
  cuentaId: string | null;
}

export interface DatosDocente {
  nombre: string;
  correoInstitucional: string;
  departamento: string;
  cuentaId: string | null;
}

export type CambioAplicado =
  | { e: 'curso'; a: 'crear'; id: string; codigo: string }
  | {
      e: 'curso';
      a: 'actualizar';
      id: string;
      codigo: string;
      antes: DatosCurso;
      despues: DatosCurso;
    }
  | { e: 'seccion'; a: 'crear'; id: string; clave: string }
  | {
      e: 'seccion';
      a: 'actualizar';
      id: string;
      clave: string;
      antes: DatosSeccion;
      despues: DatosSeccion;
    }
  | { e: 'seccion'; a: 'inactivar'; id: string; clave: string }
  | {
      e: 'horario';
      a: 'crear';
      id: string;
      seccionId: string;
      diaSemana: string;
      horaInicio: string;
      horaFin: string;
    }
  | { e: 'horario'; a: 'actualizar'; id: string; antes: string; despues: string }
  | {
      e: 'horario';
      a: 'retirar';
      seccionId: string;
      diaSemana: string;
      horaInicio: string;
      horaFin: string;
    }
  | { e: 'alumno'; a: 'crear'; id: string; codigo: string; cuentaCreadaId: string | null }
  | {
      e: 'alumno';
      a: 'actualizar';
      id: string;
      codigo: string;
      antes: DatosAlumno;
      despues: DatosAlumno;
      cuentaCreadaId: string | null;
    }
  | { e: 'matricula'; a: 'crear'; alumnoId: string; seccionId: string }
  | {
      e: 'matricula';
      a: 'actualizar';
      alumnoId: string;
      seccionId: string;
      antes: boolean;
      despues: boolean;
    }
  | {
      e: 'matricula';
      a: 'retirar';
      alumnoId: string;
      seccionId: string;
      movilidadReducida: boolean;
    }
  | { e: 'docente'; a: 'crear'; id: string; codigo: string; cuentaCreadaId: string | null }
  | {
      e: 'docente';
      a: 'actualizar';
      id: string;
      codigo: string;
      antes: DatosDocente;
      despues: DatosDocente;
      cuentaCreadaId: string | null;
    };

/** Opciones comunes de los importadores (DA-01 y DA-05). */
export interface OpcionesImportador {
  /** DA-01: por defecto `AGREGAR`, que nunca retira lo que no viene en el archivo. */
  modo?: ModoImportacion;
  /** Si se pasa, el importador agrega aquí cada cambio que aplica. */
  registro?: CambioAplicado[];
}

export function modoDe(opciones?: OpcionesImportador): ModoImportacion {
  return opciones?.modo ?? ModoImportacion.AGREGAR;
}

export function anotar(opciones: OpcionesImportador | undefined, cambio: CambioAplicado): void {
  opciones?.registro?.push(cambio);
}

/** Igualdad de dos listas de software requerido, sin importar el orden. */
export function mismoSoftware(
  a: SoftwareRequeridoGuardado[],
  b: SoftwareRequeridoGuardado[],
): boolean {
  if (a.length !== b.length) return false;
  const clave = (s: SoftwareRequeridoGuardado) => `${s.softwareId}|${s.comparacionVersion}`;
  const enA = new Set(a.map(clave));
  return b.every((s) => enA.has(clave(s)));
}

/**
 * Cifras de un lote a partir de sus cambios, con claves `entidad.accion`, como
 * `{ "seccion.crear": 2, "matricula.retirar": 1 }`. Es lo que muestra el historial.
 */
export function resumirCambios(cambios: CambioAplicado[]): Record<string, number> {
  const resumen: Record<string, number> = {};
  for (const c of cambios) {
    const clave = `${c.e}.${c.a}`;
    resumen[clave] = (resumen[clave] ?? 0) + 1;
  }
  return resumen;
}
