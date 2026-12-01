/** Contrato del perfil del alumno (backend/src/types/portal.ts y alumno.service.ts, Issue 3.12). */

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

export interface PerfilAlumnoDTO {
  alumno: DatosAlumnoDTO;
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
  /** El DNI no se puede borrar: se omite si no cambia de valor vacío. */
  datosPersonales?: Pick<DatosAlumnoDTO, 'fechaNacimiento' | 'telefono' | 'direccion'> & {
    dni?: string;
  };
}

/** ES-05: código de un solo uso para vincular Telegram. */
export interface CodigoTelegramDTO {
  codigo: string;
  /** ISO; el código vence a los 10 minutos. */
  venceEn: string;
  /** Enlace `t.me` que abre el bot con el código, o `null` si no está configurado. */
  enlace: string | null;
}
