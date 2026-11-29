import type { RolCuenta } from '../types/auth';

/** Rutas de la aplicación relacionadas con sesión y áreas privadas. */
export const RUTAS = {
  consulta: '/consulta',
  loginAlumno: '/login/alumno',
  loginDocente: '/login/docente',
  loginAdmin: '/login/admin',
  /** Cambio de la clave inicial, común a los cuatro roles (Issues 4.21 y 4.45). */
  cambiarClave: '/cambiar-clave',
  inicioAlumno: '/estudiante',
  horarioAlumno: '/estudiante/horario',
  mapaAlumno: '/estudiante/mapa',
  rutaAlumno: '/estudiante/ruta',
  perfilAlumno: '/estudiante/perfil',
  telegramAlumno: '/estudiante/telegram',
  ayudaAlumno: '/estudiante/ayuda',
  configuracionAlumno: '/estudiante/configuracion',
  inicioDocente: '/docente',
  horarioDocente: '/docente/horario',
  espaciosDocente: '/docente/espacios',
  solicitudesDocente: '/docente/solicitudes',
  incidenciasDocente: '/docente/incidencias',
  solicitudesSoftwareDocente: '/docente/solicitudes-software',
  inicioAdmin: '/admin',
  alertasAdmin: '/admin/alertas',
  cargaAdmin: '/admin/carga',
  periodosAdmin: '/admin/periodos',
  espaciosAdmin: '/admin/espacios',
  seccionesAdmin: '/admin/secciones',
  auditoriaAdmin: '/admin/auditoria',
  reporteSalonesAdmin: '/admin/reporte',
  cambioLaboratorio: '/admin/laboratorio',
  proximamenteAdmin: '/admin/proximamente',
  mapaAdmin: '/admin/mapa',
  laboratoriosAdmin: '/admin/laboratorios',
  altaAlumnoAdmin: '/admin/alumnos/nuevo',
  altaDocenteAdmin: '/admin/docentes/nuevo',
  clavesAdmin: '/admin/claves',
  /** E-01 / E-03: docentes y alumnos, con su cuenta, sus altas y su detalle. */
  datosAcademicosAdmin: '/admin/datos-academicos',
  softwareAdmin: '/admin/software',
  solicitudesSoftwareAdmin: '/admin/solicitudes-software',
  incidenciasAdmin: '/admin/incidencias',
  accesibilidadAdmin: '/admin/accesibilidad',
  solicitudesLaboratorioAdmin: '/admin/dictar-en-laboratorio',
  moverClasesAdmin: '/admin/mover-clases',
  /** J-06: lo que Jefatura tiene por atender, en tres pestañas. */
  pendientesAdmin: '/admin/pendientes',
  /** D-03: las solicitudes de las personas que resuelve Coordinación, por tipo. */
  solicitudesAdmin: '/admin/solicitudes',
} as const;

/** Parámetros de `/admin/secciones` que abren una sección ya buscada y en edición. */
export const PARAMS_SECCIONES = {
  buscar: 'buscar',
  seccion: 'seccion',
  editar: 'editar',
  /** B-04: estado de la sección (`EN_REVISION`…), para que otras pantallas enlacen al filtro. */
  estado: 'estado',
  /** A-03: lo que le falta a la sección (`SIN_DOCENTE`…), desde el estado del periodo. */
  pendiente: 'pendiente',
} as const;

export const VALOR_EDITAR_HORARIO = 'horario';

/** Parámetros de `/admin/datos-academicos`: pestaña, persona abierta y alta en curso. */
export const PARAMS_DATOS = {
  pestana: 'pestana',
  persona: 'persona',
  nuevo: 'nuevo',
  /** A-03: estado de la cuenta (`SIN_CUENTA`…), para enlazar a la lista ya filtrada. */
  cuenta: 'cuenta',
} as const;

export type PestanaDatos = 'docentes' | 'alumnos';

/** Enlace a la lista de docentes o alumnos, con la persona abierta o el alta en curso. */
export function rutaDatosAcademicos(
  pestana: PestanaDatos,
  opciones: { persona?: string; nuevo?: boolean; cuenta?: string } = {},
): string {
  const params = new URLSearchParams({ [PARAMS_DATOS.pestana]: pestana });
  if (opciones.cuenta) params.set(PARAMS_DATOS.cuenta, opciones.cuenta);
  if (opciones.persona) params.set(PARAMS_DATOS.persona, opciones.persona);
  if (opciones.nuevo) params.set(PARAMS_DATOS.nuevo, '1');
  return `${RUTAS.datosAcademicosAdmin}?${params.toString()}`;
}

/**
 * Enlace que abre una sección en Secciones con el editor ya abierto, para completar su horario
 * sin pasar por la carga masiva de CSV. La búsqueda por código de curso deja la sección en la
 * primera página del listado.
 */
export function rutaEditarHorarioSeccion(codigoCurso: string, seccionId: string): string {
  const params = new URLSearchParams({
    [PARAMS_SECCIONES.buscar]: codigoCurso,
    [PARAMS_SECCIONES.seccion]: seccionId,
    [PARAMS_SECCIONES.editar]: VALOR_EDITAR_HORARIO,
  });
  return `${RUTAS.seccionesAdmin}?${params.toString()}`;
}

export const ROLES_ADMIN: RolCuenta[] = ['COORDINACION_ACADEMICA', 'JEFATURA_LABORATORIOS'];

/** Pantalla de login que corresponde a cada rol. */
export function rutaLoginDeRol(rol?: RolCuenta | null): string {
  if (rol === 'DOCENTE') return RUTAS.loginDocente;
  if (rol === 'COORDINACION_ACADEMICA' || rol === 'JEFATURA_LABORATORIOS') {
    return RUTAS.loginAdmin;
  }
  return RUTAS.loginAlumno;
}

/** Área privada de inicio de cada rol. */
export function rutaInicioDeRol(rol: RolCuenta): string {
  if (rol === 'DOCENTE') return RUTAS.inicioDocente;
  if (rol === 'COORDINACION_ACADEMICA' || rol === 'JEFATURA_LABORATORIOS') {
    return RUTAS.inicioAdmin;
  }
  return RUTAS.inicioAlumno;
}

/**
 * Destino tras iniciar sesión: el área del rol, o la pantalla de cambio de clave mientras la
 * cuenta deba cambiar la inicial (Issue 4.45).
 */
export function rutaDestinoTrasLogin(sesion: {
  rol: RolCuenta;
  debeCambiarClave?: boolean;
}): string {
  if (sesion.debeCambiarClave) return RUTAS.cambiarClave;
  return rutaInicioDeRol(sesion.rol);
}

/** Parámetros del Historial para llegar con una sección ya elegida (C-14). */
export const PARAMS_HISTORIAL = { seccionId: 'seccionId', nombre: 'seccion' } as const;

/** El Historial filtrado por una sección. */
export function rutaHistorialSeccion(seccionId: string, nombre: string): string {
  const params = new URLSearchParams({
    [PARAMS_HISTORIAL.seccionId]: seccionId,
    [PARAMS_HISTORIAL.nombre]: nombre,
  });
  return `${RUTAS.auditoriaAdmin}?${params.toString()}`;
}
