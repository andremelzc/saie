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
  /** Issue 4.64: los periodos son una sección de “Datos académicos”. */
  periodosAdmin: '/admin/carga#periodos',
  espaciosAdmin: '/admin/espacios',
  seccionesAdmin: '/admin/secciones',
  auditoriaAdmin: '/admin/auditoria',
  /** El registro de actividad, la otra pestaña del historial. */
  actividadAdmin: '/admin/actividad',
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
  incidenciasAdmin: '/admin/incidencias',
  moverClasesAdmin: '/admin/mover-clases',
  /** J-06: lo que Jefatura tiene por atender, en tres pestañas. */
  pendientesAdmin: '/admin/pendientes',
  /** D-03: las solicitudes de las personas que resuelve Coordinación, por tipo. */
  solicitudesAdmin: '/admin/solicitudes',
} as const;

/** Parámetros de `/admin/alertas` (“Alertas”): la fila que se abre desplegada. */
/** `?nuevo=1` abre el alta de la pantalla: lo usan los accesos directos del Inicio. */
export const PARAM_NUEVO = 'nuevo';

export const PARAMS_PROBLEMAS = { seccion: 'seccion', alerta: 'alerta' } as const;

export function rutaProblema(tipo: keyof typeof PARAMS_PROBLEMAS, id: string): string {
  return `${RUTAS.alertasAdmin}?${PARAMS_PROBLEMAS[tipo]}=${encodeURIComponent(id)}`;
}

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

/** Parámetros de la pantalla “Mapa y ruta” del alumno. */
export const PARAMS_RUTA = { curso: 'curso', seccion: 'seccion', espacio: 'espacio' } as const;

/**
 * Enlace a la ruta hacia una clase (curso y sección), ya elegida como destino. Si la sección usa
 * varios espacios, `espacio` (su identificador) dice a cuál de ellos se va.
 */
export function enlaceRutaAClase(
  codigoCurso: string,
  codigoSeccion: string,
  espacio?: string,
): string {
  const params = new URLSearchParams({
    [PARAMS_RUTA.curso]: codigoCurso,
    [PARAMS_RUTA.seccion]: codigoSeccion,
  });
  if (espacio) params.set(PARAMS_RUTA.espacio, espacio);
  return `${RUTAS.mapaAlumno}?${params.toString()}`;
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

/** Parámetro del horario que lo abre en un día (“Tu semana” del Inicio lleva a ese día). */
export const PARAM_DIA = 'dia';

/** El horario abierto en un día: `/estudiante/horario?dia=MARTES`. */
export const enlaceAlDia = (rutaHorario: string, dia: string): string =>
  `${rutaHorario}?${new URLSearchParams({ [PARAM_DIA]: dia }).toString()}`;
