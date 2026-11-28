/** Contrato del perfil del alumno (backend/src/types/portal.ts y alumno.service.ts, Issue 3.12). */

import type { EstadoAccesibilidadDTO } from './accesibilidad';

export const TIPOS_SANGRE = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export interface DatosAlumnoDTO {
  codigo: string;
  nombre: string;
  correo: string;
  dni: string | null;
  /** Formato AAAA-MM-DD. */
  fechaNacimiento: string | null;
  telefono: string | null;
  direccion: string | null;
}

export interface FichaMedicaDTO {
  tipoSangre: string | null;
  alergias: string | null;
  condicionEspecial: string | null;
  contactoEmergencia: string | null;
  /**
   * El alumno declaró que tiene una condición que le impide subir a pisos superiores o usar
   * escaleras. Describe un requisito de acceso al espacio, no un diagnóstico.
   */
  condicionAccesible: boolean;
  /** Issue 3.61 (R16): último día de la condición aprobada (`AAAA-MM-DD`); `null` = no vence. */
  condicionAccesibleHasta?: string | null;
}

export interface PerfilAlumnoDTO {
  alumno: DatosAlumnoDTO;
  /** `null` si el alumno todavía no registró su ficha médica. */
  fichaMedica: FichaMedicaDTO | null;
  /**
   * Issue 3.60: la declaración de accesibilidad más reciente. `condicionAccesible` solo es
   * `true` cuando Coordinación la aprobó; mientras tanto está `PENDIENTE`.
   */
  accesibilidad?: EstadoAccesibilidadDTO | null;
}

/** Issue 3.28: estado de la vinculación del alumno con el bot de Telegram. */
export interface EstadoTelegramDTO {
  /** `true` si el alumno tiene una vinculación activa con el bot. */
  vinculado: boolean;
  /** ISO 8601 o `null`. */
  fechaVinculacion: string | null;
  /** ISO 8601 o `null`. */
  fechaBaja: string | null;
  /** Usuario del bot para `https://t.me/<usuario>`; `null` si no está configurado. */
  botUsername: string | null;
}

/** Cuerpo de PATCH /v1/estudiante/perfil: solo se envía lo que se modificó. */
export interface CambiosPerfil {
  datosPersonales?: Pick<DatosAlumnoDTO, 'dni' | 'fechaNacimiento' | 'telefono' | 'direccion'>;
  fichaMedica?: FichaMedicaDTO;
}

/** ES-05: código de un solo uso para vincular Telegram. */
export interface CodigoTelegramDTO {
  codigo: string;
  /** ISO; el código vence a los 10 minutos. */
  venceEn: string;
  /** Enlace `t.me` que abre el bot con el código, o `null` si no está configurado. */
  enlace: string | null;
}
