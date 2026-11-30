import api from './api';
import type { MapaOcupacionEntrada } from '../components/mapa2d/enlacePlano';
import type { Franja } from '../components/mapa2d/franja';
import type {
  AlertaOcupacionDTO,
  AsignacionOcupacionDTO,
  EstadoOcupacionEspacio,
  MapaOcupacionDTO,
} from '../types/mapa';
import type { CierreIncidenciaDTO, FiltrosIncidencias, IncidenciaAdminDTO } from '../types/docente';
import type {
  AlertaDTO,
  NuevoPedidoInstalacion,
  PedidoInstalacionDTO,
  ClaveRestablecidaDTO,
  CambiosEspacio,
  CambiosSeccion,
  EspacioAdminDTO,
  ListadoAuditoriaDTO,
  ListadoHistorialDTO,
  ListadoSeccionesDTO,
  ListadoSoftwareDTO,
  ResultadoReubicacionDTO,
  SimulacionReubicacionDTO,
  CandidatosSeccionDTO,
  DetalleLaboratorioDTO,
  EstadoSeccion,
  PendienteSeccion,
  ResultadoCambioLaboratorioDTO,
  SimulacionCambioLaboratorioDTO,
  UltimaCorridaDTO,
  TrabajoImportacionDTO,
  UltimasImportacionesDTO,
  NuevoPeriodoDTO,
  PeriodoDTO,
  NuevoAlumnoDTO,
  NuevoDocenteDTO,
  NuevoEspacioDTO,
  PeriodosDTO,
  ReporteAsignacionesDTO,
  ResultadoEdicionEspacioDTO,
  ResultadoEdicionSeccionDTO,
  ResultadoImportacionDTO,
  VistaPreviaReorganizacionDTO,
  VistaPreviaImportacionDTO,
  ResumenAsignacionDTO,
  SeccionesEscaladasDTO,
  TipoEspacio,
  TipoImportacion,
  UsuarioCreadoDTO,
  TipoEventoAuditoria,
  EstadoAsignacion,
} from '../types/admin';

/**
 * Cliente del panel administrativo. El rol (Coordinación / Jefatura) lo determina el token;
 * el backend ya filtra a Jefatura por los laboratorios bajo su responsabilidad (Issue 4.8).
 */

interface Respuesta<T> {
  success: boolean;
  data: T;
}

/** GET /v1/admin/mapa-ocupacion — estado completo de cada espacio de un piso de un pabellón (Issue 4.12). */
export async function obtenerMapaOcupacionAdmin(
  pabellon: string,
  piso: number,
  franja: Franja | null,
): Promise<MapaOcupacionEntrada> {
  const { data } = await api.get<Respuesta<MapaOcupacionEntrada>>('/v1/admin/mapa-ocupacion', {
    params: { pabellon, piso, ...(franja ?? {}) },
  });
  return data.data;
}

/** GET /v1/admin/alertas — ordenadas de la más reciente a la más antigua (Issue 4.10). */
export async function obtenerAlertas(): Promise<AlertaDTO[]> {
  const { data } = await api.get<Respuesta<AlertaDTO[]>>('/v1/admin/alertas');
  return ordenarAlertasPorFecha(data.data);
}

export function ordenarAlertasPorFecha(alertas: AlertaDTO[]): AlertaDTO[] {
  return [...alertas].sort(
    (a, b) => new Date(b.fechaDeteccion).getTime() - new Date(a.fechaDeteccion).getTime(),
  );
}

/** PATCH /v1/admin/alertas/:id/resolver (Issue 4.7). */
export async function resolverAlerta(id: string): Promise<void> {
  await api.patch(`/v1/admin/alertas/${encodeURIComponent(id)}/resolver`);
}

/**
 * GET /v1/admin/alertas/:id/reubicar/simulacion (F-09): qué pasaría con cada sección al
 * reubicar, sin guardar nada. Corre el motor una vez por sección, así que puede tardar.
 */
export async function simularReubicacionAlerta(id: string): Promise<SimulacionReubicacionDTO> {
  const { data } = await api.get<Respuesta<SimulacionReubicacionDTO>>(
    `/v1/admin/alertas/${encodeURIComponent(id)}/reubicar/simulacion`,
    { timeout: 60000 },
  );
  return data.data;
}

/**
 * POST /v1/admin/alertas/:id/reubicar (Issue 2.22 / F-09): reasigna las secciones afectadas por la
 * alerta. Las que no tienen alternativa conservan su espacio, salvo las de `dejarSinAula`. La
 * alerta se cierra sola si ya no afecta a nadie.
 */
export async function reubicarSeccionesAlerta(
  id: string,
  dejarSinAula?: string[],
): Promise<ResultadoReubicacionDTO> {
  const { data } = await api.post<Respuesta<ResultadoReubicacionDTO>>(
    `/v1/admin/alertas/${encodeURIComponent(id)}/reubicar`,
    dejarSinAula && dejarSinAula.length > 0 ? { dejarSinAula } : {},
    { timeout: 60000 },
  );
  return data.data;
}

/** GET /v1/admin/secciones-escaladas/:id/candidatos (J-01): laboratorios que podrían recibirla. */
export async function obtenerCandidatosSeccion(seccionId: string): Promise<CandidatosSeccionDTO> {
  const { data } = await api.get<Respuesta<CandidatosSeccionDTO>>(
    `/v1/admin/secciones-escaladas/${encodeURIComponent(seccionId)}/candidatos`,
  );
  return data.data;
}

/** B-01 — POST /v1/admin/secciones-escaladas/:id/pedido-instalacion (Coordinación). */
export async function crearPedidoInstalacion(
  seccionId: string,
  pedido: NuevoPedidoInstalacion,
): Promise<PedidoInstalacionDTO> {
  const { data } = await api.post<Respuesta<PedidoInstalacionDTO>>(
    `/v1/admin/secciones-escaladas/${encodeURIComponent(seccionId)}/pedido-instalacion`,
    pedido,
  );
  return data.data;
}

/** B-01 — GET /v1/admin/pedidos-instalacion: los pendientes (Jefatura, solo de sus laboratorios). */
export async function obtenerPedidosInstalacion(): Promise<PedidoInstalacionDTO[]> {
  const { data } = await api.get<Respuesta<PedidoInstalacionDTO[]>>(
    '/v1/admin/pedidos-instalacion',
  );
  return data.data;
}

/** B-01 — PATCH /v1/admin/pedidos-instalacion/:id/anular. */
export async function anularPedidoInstalacion(id: string): Promise<void> {
  await api.patch(`/v1/admin/pedidos-instalacion/${encodeURIComponent(id)}/anular`);
}

/** GET /v1/admin/laboratorios/:id (J-11): horario, software, PCs, incidencias e historial. */
export async function obtenerDetalleLaboratorio(id: string): Promise<DetalleLaboratorioDTO> {
  const { data } = await api.get<Respuesta<DetalleLaboratorioDTO>>(
    `/v1/admin/laboratorios/${encodeURIComponent(id)}`,
  );
  return data.data;
}

/** GET /v1/admin/secciones-escaladas (Issue 4.22). */
export async function obtenerEscaladas(): Promise<SeccionesEscaladasDTO> {
  const { data } = await api.get<Respuesta<SeccionesEscaladasDTO>>('/v1/admin/secciones-escaladas');
  return data.data;
}

/** POST /v1/asignaciones/batch - corrida del periodo vigente (Issue 2.15). */
/** GET /v1/asignaciones/reorganizacion (Issue 2.26): si se puede reorganizar y qué cambiaría. */
export async function obtenerReorganizacion(): Promise<VistaPreviaReorganizacionDTO> {
  const { data } = await api.get<Respuesta<VistaPreviaReorganizacionDTO>>(
    '/v1/asignaciones/reorganizacion',
    { timeout: 60000 },
  );
  return data.data;
}

/** POST /v1/asignaciones/reorganizacion (Issue 2.26): escaladas primero; 409 fuera de la ventana. */
export async function ejecutarReorganizacion(): Promise<ResumenAsignacionDTO> {
  const { data } = await api.post<Respuesta<ResumenAsignacionDTO>>(
    '/v1/asignaciones/reorganizacion',
    {},
    { timeout: 60000 },
  );
  return data.data;
}

/**
 * GET /v1/admin/asignaciones/ultima (A-01 / F-10): la última corrida del periodo vigente, también
 * la automática de cada noche; `null` si el periodo nunca se asignó.
 */
export async function obtenerUltimaCorrida(): Promise<UltimaCorridaDTO | null> {
  const { data } = await api.get<Respuesta<UltimaCorridaDTO | null>>(
    '/v1/admin/asignaciones/ultima',
  );
  return data.data;
}

export async function ejecutarCorrida(): Promise<ResumenAsignacionDTO> {
  const { data } = await api.post<Respuesta<ResumenAsignacionDTO>>(
    '/v1/asignaciones/batch',
    {},
    {
      timeout: 60000,
    },
  );
  return data.data;
}

/** POST /v1/asignaciones/seccion/:id - reintenta una sección escalada (Issue 2.15). */
export async function reintentarSeccion(seccionId: string): Promise<ResumenAsignacionDTO> {
  const { data } = await api.post<Respuesta<ResumenAsignacionDTO>>(
    `/v1/asignaciones/seccion/${encodeURIComponent(seccionId)}`,
    {},
    { timeout: 30000 },
  );
  return data.data;
}

/** B-02: un espacio libre en todas las franjas de la sección, para fijarlo a mano. */
export interface OpcionManualDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  tipo: 'AULA_TEORICA' | 'LABORATORIO';
  aforoReal: number;
  faltan: string[];
  actual: boolean;
}

export interface OpcionesManualDTO {
  seccionId: string;
  alumnosMatriculados: number;
  tipoEspacioRequerido: 'AULA_TEORICA' | 'LABORATORIO';
  opciones: OpcionManualDTO[];
}

/** B-02 — GET /v1/asignaciones/seccion/:id/manual/opciones */
export async function obtenerOpcionesManual(seccionId: string): Promise<OpcionesManualDTO> {
  const { data } = await api.get<Respuesta<OpcionesManualDTO>>(
    `/v1/asignaciones/seccion/${encodeURIComponent(seccionId)}/manual/opciones`,
  );
  return data.data;
}

/** B-02 — POST /v1/asignaciones/seccion/:id/manual: fija los espacios con un motivo. */
export async function asignarSeccionAMano(
  seccionId: string,
  cuerpo: { espacioIds: string[]; motivo: string; confirmar?: boolean },
): Promise<{ asignacionId: string; avisos: string[] }> {
  const { data } = await api.post<Respuesta<{ asignacionId: string; avisos: string[] }>>(
    `/v1/asignaciones/seccion/${encodeURIComponent(seccionId)}/manual`,
    cuerpo,
  );
  return data.data;
}

/**
 * POST /v1/asignaciones/seccion/:id con `conservar: false` (F-21, «Buscar una mejor aula»). Con
 * `simular` devuelve la propuesta sin guardar; sin él, la aplica.
 */
export async function buscarMejorAula(
  seccionId: string,
  simular: boolean,
): Promise<ResumenAsignacionDTO> {
  const { data } = await api.post<Respuesta<ResumenAsignacionDTO>>(
    `/v1/asignaciones/seccion/${encodeURIComponent(seccionId)}`,
    { conservar: false, simular },
    { timeout: 30000 },
  );
  return data.data;
}

/**
 * GET /v1/admin/importaciones/ultima (Issues 4.54 y 4.55): la última carga de cada tipo de
 * archivo según el servidor, igual para cualquier navegador y persona de Coordinación.
 */
export async function obtenerUltimasImportaciones(): Promise<UltimasImportacionesDTO> {
  const { data } = await api.get<Respuesta<UltimasImportacionesDTO>>(
    '/v1/admin/importaciones/ultima',
  );
  return data.data;
}

/** Espera entre consultas del avance de una importación (Issue 1.19). */
export const INTERVALO_AVANCE_MS = 1500;

/**
 * Importa el CSV en segundo plano (Issue 1.19): el servidor responde enseguida con un trabajo y
 * aquí se consulta su avance hasta que termina, sin límite de espera de pantalla. `onProgreso`
 * recibe las filas procesadas y el total («2300 de 4470»).
 */
export async function importarCsv(
  tipo: TipoImportacion,
  contenidoCsv: string,
  onProgreso?: (procesadas: number, total: number) => void,
  /** IM-04: `false` para cargar el archivo sin asignar el periodo todavía. */
  asignar = true,
): Promise<ResultadoImportacionDTO> {
  const { data } = await api.post<Respuesta<TrabajoImportacionDTO>>(
    `/v1/import/${tipo}/trabajos`,
    contenidoCsv,
    {
      headers: { 'Content-Type': 'text/csv' },
      timeout: 60000,
      ...(asignar ? {} : { params: { asignar: 'false' } }),
    },
  );
  let trabajo = data.data;
  onProgreso?.(trabajo.procesadas, trabajo.total);

  while (trabajo.estado === 'EN_CURSO') {
    await new Promise((resolver) => setTimeout(resolver, INTERVALO_AVANCE_MS));
    const consulta = await api.get<Respuesta<TrabajoImportacionDTO>>(
      `/v1/import/trabajos/${encodeURIComponent(trabajo.id)}`,
    );
    trabajo = consulta.data.data;
    onProgreso?.(trabajo.procesadas, trabajo.total);
  }

  if (trabajo.estado === 'FALLIDO' || !trabajo.resultado) {
    throw new Error(
      trabajo.error ?? 'La importación falló. Revisa el archivo e inténtalo de nuevo.',
    );
  }
  return trabajo.resultado;
}

/** POST /v1/import/:tipo/vista-previa (Issue 1.17): los cambios que haría el archivo, sin guardar. */
export async function obtenerVistaPreviaImportacion(
  tipo: TipoImportacion,
  contenidoCsv: string,
): Promise<VistaPreviaImportacionDTO> {
  const { data } = await api.post<Respuesta<VistaPreviaImportacionDTO>>(
    `/v1/import/${tipo}/vista-previa`,
    contenidoCsv,
    { headers: { 'Content-Type': 'text/csv' }, timeout: 60000 },
  );
  return data.data;
}

/** Tamaño de página de GET /v1/admin/espacios: el máximo que admite el backend. */
const ESPACIOS_POR_PAGINA = 200;

/**
 * GET /v1/admin/espacios[?tipo=] (Issue 4.15). El endpoint pagina, así que se recorren las
 * páginas hasta la última: las pantallas necesitan el inventario completo para listar,
 * contar y resolver nombres.
 */
export async function obtenerEspacios(tipo?: TipoEspacio): Promise<EspacioAdminDTO[]> {
  const espacios: EspacioAdminDTO[] = [];
  for (let pagina = 1; ; pagina += 1) {
    const { data } = await api.get<Respuesta<EspacioAdminDTO[]>>('/v1/admin/espacios', {
      params: { ...(tipo && { tipo }), pagina, limite: ESPACIOS_POR_PAGINA },
    });
    espacios.push(...data.data);
    if (data.data.length < ESPACIOS_POR_PAGINA) return espacios;
  }
}

/** GET /v1/admin/espacios/:id (Issue 4.15). */
export async function obtenerEspacio(id: string): Promise<EspacioAdminDTO> {
  const { data } = await api.get<Respuesta<EspacioAdminDTO>>(
    `/v1/admin/espacios/${encodeURIComponent(id)}`,
  );
  return data.data;
}

/**
 * POST /v1/admin/espacios (Issue 4.15, solo Coordinación Académica).
 * Un aula teórica no se envía con software ni PCs; el backend lo rechaza con 400.
 */
export async function crearEspacio(campos: NuevoEspacioDTO): Promise<EspacioAdminDTO> {
  const { data } = await api.post<Respuesta<EspacioAdminDTO>>('/v1/admin/espacios', campos);
  return data.data;
}

/**
 * PATCH /v1/admin/espacios/:id (Issue 4.15).
 * Solo se envían los campos que cambian: el backend rechaza con 403 cualquier campo
 * fuera de `camposEditables` del rol, y exige al menos un campo modificado.
 */
export async function editarEspacio(
  id: string,
  cambios: CambiosEspacio,
): Promise<ResultadoEdicionEspacioDTO> {
  const { data } = await api.patch<Respuesta<ResultadoEdicionEspacioDTO>>(
    `/v1/admin/espacios/${encodeURIComponent(id)}`,
    cambios,
  );
  return data.data;
}

export const obtenerLaboratorios = (): Promise<EspacioAdminDTO[]> => obtenerEspacios('LABORATORIO');

/** GET /v1/admin/software?activo=true — catálogo activo (Issue 4.28). */
export async function obtenerCatalogoActivo(): Promise<ListadoSoftwareDTO> {
  const { data } = await api.get<Respuesta<ListadoSoftwareDTO>>('/v1/admin/software', {
    params: { activo: 'true', limit: 100 },
  });
  return data.data;
}

/** POST /v1/admin/laboratorios/:id/software (Issue 4.1). */
export async function registrarSoftware(laboratorioId: string, softwareIds: string[]) {
  const { data } = await api.post<Respuesta<unknown>>(
    `/v1/admin/laboratorios/${encodeURIComponent(laboratorioId)}/software`,
    { softwareIds },
  );
  return data.data;
}

/** POST /v1/admin/laboratorios/:id/pcs-malogradas (Issue 4.2). */
export async function registrarPcsMalogradas(laboratorioId: string, pcsMalogradas: number) {
  const { data } = await api.post<Respuesta<unknown>>(
    `/v1/admin/laboratorios/${encodeURIComponent(laboratorioId)}/pcs-malogradas`,
    { pcsMalogradas },
  );
  return data.data;
}

/** Lo que se cambia en un laboratorio; lo que no viene, queda como está. */
export interface CambioLaboratorio {
  softwareIds?: string[];
  pcsMalogradas?: number;
  /** J-08: incidencias del laboratorio que se cierran con este cambio, en la misma transacción. */
  cerrarIncidencias?: { ids: string[]; comentario: string };
}

/**
 * PUT /v1/admin/laboratorios/:id (AC-05 / J-03): guarda software y PCs juntos (o nada) y reasigna
 * las secciones en revisión que el laboratorio ahora cubre; por eso puede tardar.
 */
export async function guardarCambioLaboratorio(
  laboratorioId: string,
  cambio: CambioLaboratorio,
): Promise<ResultadoCambioLaboratorioDTO> {
  const { data } = await api.put<Respuesta<ResultadoCambioLaboratorioDTO>>(
    `/v1/admin/laboratorios/${encodeURIComponent(laboratorioId)}`,
    cambio,
    { timeout: 60000 },
  );
  return data.data;
}

/** POST /v1/admin/laboratorios/:id/simular (J-16 / J-17): el efecto del cambio, sin guardar. */
export async function simularCambioLaboratorio(
  laboratorioId: string,
  cambio: CambioLaboratorio,
): Promise<SimulacionCambioLaboratorioDTO> {
  const { data } = await api.post<Respuesta<SimulacionCambioLaboratorioDTO>>(
    `/v1/admin/laboratorios/${encodeURIComponent(laboratorioId)}/simular`,
    cambio,
  );
  return data.data;
}

// ==========================================
// GESTIÓN INDIVIDUAL DE SECCIONES (Issue 4.31)
// ==========================================

export interface FiltrosSecciones {
  periodo?: string;
  q?: string;
  tipo?: TipoEspacio;
  /** B-04. */
  estado?: EstadoSeccion;
  /** A-03. */
  pendiente?: PendienteSeccion;
  pagina?: number;
  limite?: number;
}

/** GET /v1/admin/secciones[?periodo=&q=&tipo=] (Issue 4.31). */
export async function obtenerSecciones(
  filtros: FiltrosSecciones = {},
): Promise<ListadoSeccionesDTO> {
  const { data } = await api.get<Respuesta<ListadoSeccionesDTO>>('/v1/admin/secciones', {
    params: filtros,
  });
  return data.data;
}

/** PATCH /v1/admin/secciones/:id (Issue 4.31). Solo Coordinación Académica. */
export async function editarSeccion(
  id: string,
  cambios: CambiosSeccion,
): Promise<ResultadoEdicionSeccionDTO> {
  const { data } = await api.patch<Respuesta<ResultadoEdicionSeccionDTO>>(
    `/v1/admin/secciones/${encodeURIComponent(id)}`,
    cambios,
  );
  return data.data;
}

export interface DocenteParaAsignarDTO {
  id: string;
  codigoDocente: string;
  nombre: string;
  departamento: string;
  /** §8.4: secciones que dicta en el periodo vigente, para elegir con su carga a la vista. */
  seccionesQueDicta?: number;
}

/**
 * GET /v1/admin/docentes (Issue 4.31): listado mínimo para asignar docente a una sección. DA-02:
 * con `q`, busca por código o nombre (la lista sin búsqueda se corta en 50).
 */
export async function obtenerDocentes(q?: string): Promise<DocenteParaAsignarDTO[]> {
  const { data } = q
    ? await api.get<Respuesta<DocenteParaAsignarDTO[]>>('/v1/admin/docentes', { params: { q } })
    : await api.get<Respuesta<DocenteParaAsignarDTO[]>>('/v1/admin/docentes');
  return data.data;
}

// ==========================================
// AUDITORÍA E HISTORIAL (Issue 4.32)
// ==========================================

export interface FiltrosAuditoria {
  tipo?: TipoEventoAuditoria;
  /** Varios tipos separados por coma; si viene `tipo`, manda `tipo`. */
  tipos?: string;
  desde?: string;
  hasta?: string;
  pagina?: number;
  limite?: number;
}

/** GET /v1/admin/auditoria[?tipo=&desde=&hasta=] (Issue 4.32). */
export async function obtenerAuditoria(
  filtros: FiltrosAuditoria = {},
): Promise<ListadoAuditoriaDTO> {
  const { data } = await api.get<Respuesta<ListadoAuditoriaDTO>>('/v1/admin/auditoria', {
    params: filtros,
  });
  return data.data;
}

export interface FiltrosHistorial {
  seccionId?: string;
  periodo?: string;
  estado?: EstadoAsignacion;
  pagina?: number;
  limite?: number;
}

/** GET /v1/admin/asignaciones/historial[?seccionId=&periodo=&estado=] (Issue 4.32). */
export async function obtenerHistorial(
  filtros: FiltrosHistorial = {},
): Promise<ListadoHistorialDTO> {
  const { data } = await api.get<Respuesta<ListadoHistorialDTO>>(
    '/v1/admin/asignaciones/historial',
    {
      params: filtros,
    },
  );
  return data.data;
}

/** POST /v1/admin/periodos (Issue 4.64): registra un periodo en preparación. */
export async function registrarPeriodo(entrada: NuevoPeriodoDTO): Promise<PeriodoDTO> {
  const { data } = await api.post<Respuesta<PeriodoDTO>>('/v1/admin/periodos', entrada);
  return data.data;
}

/** POST /v1/admin/periodos/:codigo/activar (F-01): activa este; el vigente queda concluido. */
export async function activarPeriodo(codigo: string): Promise<PeriodoDTO> {
  const { data } = await api.post<Respuesta<PeriodoDTO>>(
    `/v1/admin/periodos/${encodeURIComponent(codigo)}/activar`,
    {},
  );
  return data.data;
}

/**
 * POST /v1/admin/periodos/:codigo/cerrar (F-01): el periodo pasa a solo consulta, sin vuelta
 * atrás. `confirmacion` es el código que la persona escribió.
 */
export async function cerrarPeriodo(codigo: string, confirmacion: string): Promise<PeriodoDTO> {
  const { data } = await api.post<Respuesta<PeriodoDTO>>(
    `/v1/admin/periodos/${encodeURIComponent(codigo)}/cerrar`,
    { confirmacion },
  );
  return data.data;
}

/** GET /v1/admin/periodos (Issue 4.42): alimenta el selector de periodo del panel. */
export async function obtenerPeriodos(): Promise<PeriodosDTO> {
  const { data } = await api.get<Respuesta<PeriodosDTO>>('/v1/admin/periodos');
  return data.data;
}

/** GET /v1/admin/reporte/asignaciones[?periodo=] (Issue 4.33). */
export async function obtenerReporteAsignaciones(
  periodo?: string,
): Promise<ReporteAsignacionesDTO> {
  const { data } = await api.get<Respuesta<ReporteAsignacionesDTO>>(
    '/v1/admin/reporte/asignaciones',
    {
      params: periodo ? { periodo } : undefined,
    },
  );
  return data.data;
}

/**
 * GET /v1/admin/reporte.pdf[?periodo=] (P-01): el Informe de salones como documento institucional,
 * generado en el servidor. Llega como `Blob` porque se pide con el token.
 */
export async function descargarInformePdf(periodo?: string): Promise<Blob> {
  const { data } = await api.get<Blob>('/v1/admin/reporte.pdf', {
    params: periodo ? { periodo } : undefined,
    responseType: 'blob',
  });
  return data;
}

/** GET /v1/admin/reporte.xlsx[?periodo=] (P-01): el mismo Informe en Excel, agrupado por ciclo. */
export async function descargarInformeExcel(periodo?: string): Promise<Blob> {
  const { data } = await api.get<Blob>('/v1/admin/reporte.xlsx', {
    params: periodo ? { periodo } : undefined,
    responseType: 'blob',
  });
  return data;
}

/** POST /v1/admin/alumnos (Issue 4.17, solo Coordinación). 409 si el código ya existe. */
export async function crearAlumno(campos: NuevoAlumnoDTO): Promise<UsuarioCreadoDTO> {
  const { data } = await api.post<Respuesta<UsuarioCreadoDTO>>('/v1/admin/alumnos', campos);
  return data.data;
}

/** POST /v1/admin/docentes (Issue 4.18, solo Coordinación). 409 si el código ya existe. */
export async function crearDocente(campos: NuevoDocenteDTO): Promise<UsuarioCreadoDTO> {
  const { data } = await api.post<Respuesta<UsuarioCreadoDTO>>('/v1/admin/docentes', campos);
  return data.data;
}

/**
 * POST /v1/admin/usuarios/restablecer-clave (Issue 4.26, solo Coordinación). `usuario` es el
 * código o el correo. La respuesta trae la clave inicial una sola vez: no se guarda ni se
 * vuelve a pedir.
 */
export async function restablecerClave(usuario: string): Promise<ClaveRestablecidaDTO> {
  const { data } = await api.post<Respuesta<ClaveRestablecidaDTO>>(
    '/v1/admin/usuarios/restablecer-clave',
    { usuario },
  );
  return data.data;
}

/**
 * GET /v1/admin/incidencias[?estado=&prioridad=] (Issue 7.6). Por defecto el backend devuelve
 * las pendientes; Jefatura solo ve las de los laboratorios a su cargo.
 */
export async function obtenerIncidencias(
  filtros: FiltrosIncidencias = {},
): Promise<IncidenciaAdminDTO[]> {
  const { data } = await api.get<Respuesta<IncidenciaAdminDTO[]>>('/v1/admin/incidencias', {
    params: filtros,
  });
  return data.data;
}

/** PATCH /v1/admin/incidencias/:id/resolver (Issue 7.6): resuelve o descarta con un comentario. */
export async function cerrarIncidencia(
  id: string,
  cierre: CierreIncidenciaDTO,
): Promise<IncidenciaAdminDTO> {
  const { data } = await api.patch<Respuesta<IncidenciaAdminDTO>>(
    `/v1/admin/incidencias/${encodeURIComponent(id)}/resolver`,
    cierre,
  );
  return data.data;
}

/**
 * GET /v1/admin/mapa-ocupacion con el contrato completo del panel (Issue 4.12): estado, capacidad
 * real, la sección que ocupa el espacio y sus alertas. Sin franja, el momento actual.
 */
async function obtenerMapaOcupacionCompleto(
  pabellon: string,
  piso: number,
): Promise<MapaOcupacionDTO> {
  const { data } = await api.get<Respuesta<MapaOcupacionDTO>>('/v1/admin/mapa-ocupacion', {
    params: { pabellon, piso },
  });
  return data.data;
}

/** Clave de caché compartida por el inicio de Jefatura y el listado de laboratorios. */
export const CLAVE_LABORATORIOS_ESTADO = 'laboratorios-estado';

/** Un laboratorio con su estado en este momento (Issue 4.16). */
export interface LaboratorioConEstadoDTO extends EspacioAdminDTO {
  /** `null` si el mapa no devolvió el espacio. */
  estado: EstadoOcupacionEspacio | null;
  capacidadReal: number;
  asignacion: AsignacionOcupacionDTO | null;
  alertas: AlertaOcupacionDTO[];
}

/**
 * Laboratorios visibles para la sesión (Jefatura: los suyos) con su estado ahora: se cruza
 * GET /admin/espacios con el mapa de ocupación de cada pabellón y piso donde hay un laboratorio.
 */
export async function obtenerLaboratoriosConEstado(): Promise<LaboratorioConEstadoDTO[]> {
  const espacios = await obtenerEspacios();
  const laboratorios = espacios.filter((e) => e.tipo === 'LABORATORIO');
  const combinaciones = [
    ...new Map(laboratorios.map((l) => [`${l.pabellon}|${l.piso}`, l])).values(),
  ].map((l) => ({ pabellon: l.pabellon, piso: l.piso }));
  const mapas = await Promise.all(
    combinaciones.map((c) => obtenerMapaOcupacionCompleto(c.pabellon, c.piso)),
  );
  const porId = new Map(mapas.flatMap((m) => m.espacios).map((e) => [e.id, e]));
  return laboratorios.map((lab) => {
    const o = porId.get(lab.id);
    return {
      ...lab,
      estado: o?.estado ?? null,
      capacidadReal: o?.capacidadReal ?? Math.max(0, lab.aforoNominal - (lab.pcsMalogradas ?? 0)),
      asignacion: o?.asignacion ?? null,
      alertas: o?.alertas ?? [],
    };
  });
}

/**
 * GET /v1/admin/incidencias/:id/imagen (Issue 7.19): la foto de la incidencia. Se pide con el
 * token, por eso llega como `Blob` y no se puede enlazar directo en un `<img>`.
 */
export async function obtenerImagenIncidencia(id: string): Promise<Blob> {
  const { data } = await api.get<Blob>(`/v1/admin/incidencias/${encodeURIComponent(id)}/imagen`, {
    responseType: 'blob',
  });
  return data;
}
