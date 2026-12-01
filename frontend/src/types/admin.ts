import type { ClasePublicaEnFechaDTO } from './clasesEnFecha';
import type { DiaSemana } from './consulta';
import type { RolCuenta } from './auth';
import { type CategoriaSoftware } from './solicitudesSoftware';

/** Contratos del panel administrativo (espejo de backend/src/types/*). */

/** Issue 3.59: ACCESIBILIDAD = una sección con movilidad reducida quedó fuera del piso 1. */
export type TipoAlerta = 'SOFTWARE' | 'CAPACIDAD' | 'ACCESIBILIDAD' | 'ESPACIO_DESHABILITADO';
export type EstadoAlerta = 'PENDIENTE' | 'RESUELTA';
export type TipoEspacio = 'AULA_TEORICA' | 'LABORATORIO';

export interface AsignacionAlertaDTO {
  asignacionId: string;
  /** Para pedir la instalación de lo que falta en su laboratorio (alerta de software). */
  seccionId?: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido?: TipoEspacio;
  /** Alerta de software: lo que la sección pide y el espacio no tiene. */
  faltantes?: { softwareId?: string; nombre: string; version: string }[];
  /** Alerta de capacidad: personas que admite su bloque y alumnos matriculados. */
  capacidad?: { admite: number; alumnos: number };
  /** Alerta de software: el pedido a Jefatura que sigue pendiente para instalarlo ahí. */
  pedidoInstalacion?: { id: string; creadoEn: string; fechaLimite: string | null };
}

/** GET /v1/admin/alertas (Issue 4.6). */
export interface AlertaDTO {
  id: string;
  tipo: TipoAlerta;
  estado: EstadoAlerta;
  motivo: string;
  /** ISO 8601. */
  fechaDeteccion: string;
  espacio: { id: string; identificador: string; pabellon: string; piso: number };
  asignacionesAfectadas: AsignacionAlertaDTO[];
}

export interface SoftwareResumenDTO {
  id: string;
  nombre: string;
  version: string;
}

export interface SoftwareDTO extends SoftwareResumenDTO {
  activo: boolean;
  categoria?: CategoriaSoftware;
}

export interface ListadoSoftwareDTO {
  items: SoftwareDTO[];
  total: number;
  page: number;
  limit: number;
}

/** Campos de un espacio que el backend permite editar según el rol (Issue 4.15). */
export type CampoEspacio =
  | 'identificador'
  | 'pabellon'
  | 'piso'
  | 'aforoNominal'
  | 'contiguos'
  | 'habilitado'
  | 'descripcionUso'
  | 'softwareIds'
  | 'pcsMalogradas';

/** GET /v1/admin/espacios (Issue 4.15). */
export interface EspacioAdminDTO {
  id: string;
  identificador: string;
  tipo: TipoEspacio;
  pabellon: string;
  piso: number;
  aforoNominal: number;
  softwareInstalado: SoftwareResumenDTO[] | null;
  pcsMalogradas: number | null;
  habilitado: boolean;
  /** C-07: `false` si no recibe clases (aforo nominal 0, como el Data center). */
  asignable?: boolean;
  descripcionUso: string | null;
  /** Ids de los espacios contiguos (siempre del mismo tipo). */
  contiguos: string[];
  camposEditables: CampoEspacio[];
}

/** Una asignación afectada por un cambio, con el detalle del problema. */
export interface AsignacionAfectadaDTO {
  asignacionId: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  detalle: string;
}

/** POST /v1/admin/laboratorios/:id/simular (J-16, J-17): el efecto del cambio, sin guardar. */
export interface SimulacionCambioLaboratorioDTO {
  aforoActual: number;
  aforoNuevo: number;
  pierdenSoftware: AsignacionAfectadaDTO[];
  sinLugar: AsignacionAfectadaDTO[];
  podrianAsignarse: {
    seccionId: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
  }[];
  demandaPorSoftware: Record<string, number>;
}

/** J-03: una sección en revisión que se volvió a intentar tras instalar. */
export interface ReasignacionTrasInstalarDTO {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  estado: EstadoAsignacion | 'PENDIENTE';
  espacios: string[];
  motivo: string | null;
}

/** PUT /v1/admin/laboratorios/:id (AC-05, J-03). */
export interface ResultadoCambioLaboratorioDTO {
  cambioRegistrado: boolean;
  alertas: { id: string; tipo: string }[];
  reasignadas: ReasignacionTrasInstalarDTO[];
}

/** Alerta que el backend genera al cambiar el aforo, el software o las PCs (Issue 4.15). */
export interface AlertaRegistradaDTO {
  id: string;
  tipo: TipoAlerta;
  espacioId: string;
  motivo: string;
  asignacionesAfectadas: number;
  /** `false` cuando se actualizó una alerta pendiente idéntica en lugar de crear otra. */
  creada: boolean;
}

/** PATCH /v1/admin/espacios/:id (Issue 4.15). */
export interface ResultadoEdicionEspacioDTO {
  espacio: EspacioAdminDTO;
  alertas: AlertaRegistradaDTO[];
}

/**
 * Campos enviados en el PATCH. Solo se incluyen los que cambian y el rol puede editar:
 * el backend rechaza con 403 cualquier campo fuera de `camposEditables`.
 */
export interface CambiosEspacio {
  identificador?: string;
  pabellon?: string;
  piso?: number;
  aforoNominal?: number;
  contiguos?: string[];
  habilitado?: boolean;
  /** `null` borra el rótulo. */
  descripcionUso?: string | null;
  softwareIds?: string[];
  pcsMalogradas?: number;
}

/**
 * Alta de un espacio (POST /v1/admin/espacios, solo Coordinación).
 * Un aula teórica no admite `softwareIds` ni `pcsMalogradas`.
 */
export interface NuevoEspacioDTO {
  identificador: string;
  tipo: TipoEspacio;
  pabellon: string;
  piso: number;
  aforoNominal: number;
  habilitado: boolean;
  contiguos: string[];
  descripcionUso?: string;
  softwareIds?: string[];
  pcsMalogradas?: number;
}

/** GET /v1/admin/secciones-escaladas (Issue 4.22). */
export interface SeccionEscaladaDTO {
  asignacionId: string;
  fechaEscalamiento: string;
  /** J-05: desde cuándo está sin aula. */
  esperaDesde?: string;
  motivoEscalamiento: string | null;
  /** B-08: el tipo de motivo, sin el texto crudo del motor. */
  motivoTipo?: string | null;
  /** Dónde estaba antes de pasar a revisión; ausente si nunca tuvo aula (C-14). */
  asignacionAnterior?: { identificador: string; pabellon: string; piso: number }[];
  /** B-01: el último pedido de instalación hecho a Jefatura para esta sección. */
  pedidoInstalacion?: PedidoDeSeccionDTO | null;
  /** Todos los pedidos vigentes, del más reciente al más antiguo (uno por laboratorio). */
  pedidosInstalacion?: PedidoDeSeccionDTO[];
  seccion: {
    id: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    periodo: string;
    docenteNombre: string | null;
    tipoEspacioRequerido: TipoEspacio;
    alumnosMatriculados: number;
    /** B-08: lo que pide la sección (el backend lo envía desde 4.22). */
    softwareRequerido?: { id: string; nombre: string; version: string }[];
    /** Franjas de la sección (el backend las envía desde 4.22; opcional para datos antiguos). */
    horarios?: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
  };
}

/** J-01: un laboratorio libre en todas las franjas de la sección. */
export interface LaboratorioCandidatoDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  aforoReal: number;
  alcanza: boolean;
  faltan: string[];
  faltanIds: string[];
}

/** J-01: un laboratorio con el software, pero ocupado a la hora de la sección. */
export interface LaboratorioOcupadoDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  aforoReal: number;
  ocupadoPor: {
    seccionId: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
  }[];
}

/** GET /v1/admin/secciones-escaladas/:id/candidatos (J-01, Coordinación §3.2). */
/** J-06 / J-23: cuánto tiene pendiente Jefatura (GET /v1/admin/pendientes/resumen). */
export interface ResumenPendientesDTO {
  seccionesSinSoftware: number;
  pedidosInstalacion: number;
  incidencias: number;
  incidenciasUrgentes: number;
  alertas: number;
  total: number;
}

/** D-06: solicitudes de personas que esperan a Coordinación, por tipo. */
export interface ResumenSolicitudesDTO {
  accesibilidad: number;
  tipoAula: number;
  software: number;
  clasesDia: number;
  total: number;
}

export type EstadoPedidoInstalacion = 'PENDIENTE' | 'ATENDIDO' | 'ANULADO';

/** B-01: resumen del último pedido de una sección en revisión. */
export interface PedidoDeSeccionDTO {
  id: string;
  estado: EstadoPedidoInstalacion;
  creadoEn: string;
  /** AAAA-MM-DD. */
  fechaLimite: string | null;
  espacio: { identificador: string; pabellon: string; piso: number };
}

/** B-01: pedido de Coordinación a Jefatura para instalar software en un laboratorio. */
export interface PedidoInstalacionDTO {
  id: string;
  estado: EstadoPedidoInstalacion;
  creadoEn: string;
  fechaLimite: string | null;
  fechaAtencion: string | null;
  nota: string | null;
  espacio: { id: string; identificador: string; pabellon: string; piso: number };
  seccion: {
    id: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    alumnosMatriculados: number;
    horarios: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
    enRevision: boolean;
  };
  software: { id: string; nombre: string; version: string; instalado: boolean }[];
}

export interface NuevoPedidoInstalacion {
  espacioId: string;
  softwareIds: string[];
  fechaLimite?: string;
  nota?: string;
}

export interface CandidatosSeccionDTO {
  seccionId: string;
  alumnosMatriculados: number;
  programas: string[];
  libres: LaboratorioCandidatoDTO[];
  ocupadosConSoftware: LaboratorioOcupadoDTO[];
  /**
   * El grupo que el motor aceptaría si todos tuvieran el software (uno que alcanza solo o varios
   * contiguos), o `null` si ni instalando hay dónde ponerla. No llega de un backend antiguo.
   */
  grupoSugerido?: { ids: string[]; lugares: number } | null;
}

export interface SeccionesEscaladasDTO {
  periodo: string | null;
  total: number;
  /** Secciones activas que todavía no tienen aula ni esperan revisión. */
  sinAsignar?: number;
  secciones: SeccionEscaladaDTO[];
}

/** Reglas duras que comprueba el verificador (Issue 2.17). */
export type ReglaVerificacion =
  | 'DOBLE_RESERVA'
  | 'CAPACIDAD_SUFICIENTE'
  | 'TIPO_HOMOGENEO'
  | 'BLOQUE_CONTIGUO'
  | 'SOFTWARE_COMPLETO'
  | 'ESCALADA_CON_MOTIVO'
  | 'UNA_VIGENTE_POR_SECCION'
  | 'SIN_CHOQUES_POR_FECHA';

export interface ViolacionVerificacionDTO {
  regla: ReglaVerificacion;
  asignacionId: string;
  seccionId: string;
  codigoSeccion: string;
  detalle: string;
}

export interface ResultadoReglaVerificacionDTO {
  regla: ReglaVerificacion;
  descripcion: string;
  revisadas: number;
  cumplen: number;
  violaciones: ViolacionVerificacionDTO[];
}

/** Issue 2.17: veredicto del verificador sobre las asignaciones de una corrida. */
export interface ResultadoVerificacionDTO {
  conforme: boolean;
  totalRevisadas: number;
  totalViolaciones: number;
  reglas: ResultadoReglaVerificacionDTO[];
}

/** Resultado por sección de una corrida (Issue 2.15). */
export interface ResultadoSeccionDTO {
  seccionId: string;
  codigoSeccion: string;
  estado: 'VIGENTE' | 'ESCALADA';
  espacioIds: string[];
  motivoEscalamiento: string | null;
  /** `true` si se conservó la asignación vigente porque los requerimientos no cambiaron. */
  conservada: boolean;
}

/** Estado de una importación en segundo plano (Issue 1.19). */
export interface TrabajoImportacionDTO {
  id: string;
  tipo: TipoImportacion;
  estado: 'EN_CURSO' | 'TERMINADO' | 'FALLIDO';
  procesadas: number;
  total: number;
  resultado?: ResultadoImportacionDTO;
  error?: string;
}

/** Respuesta de POST /v1/admin/alertas/:id/reubicar (Issue 2.22). */
export interface ResultadoReubicacionDTO {
  alertaId: string;
  alertaResuelta: boolean;
  secciones: (ResultadoSeccionDTO & { codigoCurso: string })[];
  /** F-09: no tenían alternativa y conservan su espacio actual. */
  conservadas?: SeccionNombradaDTO[];
  /** F-09: quedaron sin aula (lo eligió Coordinación, o se ocupó la alternativa). */
  sinAula?: SeccionNombradaDTO[];
}

/** F-09: una sección nombrada en el resultado de reubicar. */
export interface SeccionNombradaDTO {
  seccionId: string;
  codigoCurso: string;
  codigoSeccion: string;
}

/** F-09: una sección de la alerta tal como quedaría al reubicar. */
export interface SeccionSimuladaDTO extends SeccionNombradaDTO {
  /** Espacios que tiene hoy (“Lab 01 · Nuevo Pabellón”). */
  actual: string;
  /** Espacios que tendría; `null` si no hay alternativa. */
  propuesta: string | null;
  /** Por qué no hay alternativa, o `null`. */
  motivo: string | null;
}

/** GET /v1/admin/alertas/:id/reubicar/simulacion (F-09). */
export interface SimulacionReubicacionDTO {
  alertaId: string;
  secciones: SeccionSimuladaDTO[];
}

/** Respuesta de POST /v1/asignaciones/batch y /seccion/:id (Issue 2.15). */
/** GET /v1/asignaciones/reorganizacion (Issue 2.26): ventana al inicio del ciclo y simulación. */
export interface VistaPreviaReorganizacionDTO {
  disponible: boolean;
  /** Por qué no está disponible; `null` si lo está. */
  motivo: string | null;
  periodo: string | null;
  semanas: number;
  /** AAAA-MM-DD. */
  desde: string | null;
  hasta: string | null;
  /** Solo si está disponible: qué cambiaría al reorganizar. */
  simulacion: {
    totalEscaladas: number;
    escaladasConAula: number;
    cambianDeAula: number;
    pierdenAula: number;
  } | null;
}

/** GET /v1/admin/asignaciones/ultima (A-01 / F-10): la última corrida del periodo, o `null`. */
export interface UltimaCorridaDTO {
  corridaId: string;
  periodo: string;
  fecha: string;
  /** DEMANDA: la pidió Coordinación; TIEMPO: la tarea programada de cada noche. */
  origen: 'DEMANDA' | 'TIEMPO';
  /** `null` en corridas anteriores a A-01, que no guardaron su resumen. */
  totalSecciones: number | null;
  asignadas: number | null;
  mantenidas: number | null;
  escaladas: number | null;
  verificacion: ResultadoVerificacionDTO | null;
  conforme: boolean;
}

export interface ResumenAsignacionDTO {
  modo: 'seccion' | 'periodo';
  periodo: string | null;
  corridaId: string | null;
  totalSecciones: number;
  asignadas: number;
  mantenidas: number;
  escaladas: number;
  /** Issue 2.17: veredicto del verificador posterior a la corrida. */
  verificacion: ResultadoVerificacionDTO | null;
  resultados: ResultadoSeccionDTO[];
  /** F-21: el antes y el después de “Buscar una mejor aula”. */
  comparacion?: ComparacionAsignacionDTO;
}

/** F-21: un espacio de la comparación, con su capacidad real. */
export interface EspacioComparadoDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  capacidad: number;
}

export interface ComparacionAsignacionDTO {
  /** `true`: vista previa, no se guardó nada. */
  simulada: boolean;
  alumnos: number;
  antes: EspacioComparadoDTO[];
  despues: EspacioComparadoDTO[];
  /** `true` si la propuesta usa menos espacios que la asignación actual. */
  mejora: boolean;
}

export type TipoImportacion = 'cursos-secciones' | 'horarios' | 'matriculas' | 'docentes';

/** Última importación de un tipo de archivo, registrada en el servidor (Issue 4.54). */
export interface UltimaImportacionDTO {
  tipo: TipoImportacion;
  fecha: string;
  /** Persona que la cargó; `null` si la cuenta ya no existe. */
  cuenta: { id: string; nombre: string } | null;
  filasRecibidas: number;
  filasAceptadas: number;
  filasRechazadas: number;
  /** IM-06: RECHAZADA, la validación rechazó el archivo y no se guardó ninguna fila. */
  resultado: 'EXITOSA' | 'CON_ERRORES' | 'RECHAZADA';
}

/** GET /v1/admin/importaciones/ultima: `null` si ese tipo nunca se cargó. */
export type UltimasImportacionesDTO = Partial<Record<TipoImportacion, UltimaImportacionDTO | null>>;

/** POST /v1/import/:tipo (Issue 1.6). */
export interface ResultadoImportacionDTO {
  tipo: TipoImportacion;
  filasRecibidas: number;
  procesados: Record<string, number>;
  errores: string[];
  exitosa: boolean;
  /** Issue 1.16: “todo o nada”. `false` si el archivo tenía errores y no se guardó ninguna fila. */
  guardadas?: boolean;
  /** `true` si falló al escribir y las filas anteriores al error sí quedaron guardadas. */
  parcial?: boolean;
  /** Avisos que no impiden guardar, como un docente o alumno con dos clases a la vez. */
  advertencias?: string[];
  asignacion: {
    disparada: boolean;
    motivo: string | null;
    resumen: ResumenAsignacionDTO | null;
  } | null;
  /** F-04: credenciales de las cuentas nuevas. El servidor las entrega una sola vez. */
  clavesIniciales?: CredencialInicialDTO[];
  /** DA-01: modo con que se aplicó el archivo. */
  modo?: ModoImportacion;
  /** DA-05: id de la importación en el historial, para deshacerla. */
  loteId?: string | null;
}

/** F-04: credencial inicial de una cuenta creada al importar; los alumnos traen su sección. */
export interface CredencialInicialDTO {
  codigo: string;
  nombre: string;
  correo: string;
  rol: RolCuenta;
  claveInicial: string;
  seccion?: {
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    tipoEspacioRequerido: TipoEspacio;
  };
}

/**
 * POST /v1/import/:tipo/vista-previa (Issue 1.17): lo que la importación agregaría, quitaría o
 * inactivaría con el archivo, calculado sin escribir nada.
 */
export interface VistaPreviaImportacionDTO {
  tipo: TipoImportacion;
  filasRecibidas: number;
  /** Con errores la importación no guarda nada: no hay cambios que confirmar. */
  errores: string[];
  advertencias: string[];
  cambios: Record<string, number>;
  /** “Se quitarán 3 matrículas (alumnos que ya no figuran en su sección)”. */
  frases: string[];
  /** Qué se quita o se reemplaza, una línea por elemento. */
  retiros: string[];
  /** DA-01: modo con que se calculó. */
  modo?: ModoImportacion;
  /** §8.5: cada fila clasificada, con el antes → después de lo que cambia. */
  filas?: FilaVistaPreviaDTO[];
  /** §8.5: en modo `sincronizar`, lo que se retiraría (hay que confirmarlo). */
  seRetiran?: { clave: string; descripcion: string }[];
  conteos?: {
    nuevas: number;
    conCambios: number;
    sinCambios: number;
    conErrores: number;
    seRetiran: number;
  };
}

// ==========================================
// DATOS ACADÉMICOS: IMPORTACIÓN (DA-01, DA-05, §8 de Coordinación)
// ==========================================

/** DA-01: “agregar” no retira nada; “sincronizar” retira lo que no viene en el archivo. */
export type ModoImportacion = 'agregar' | 'sincronizar';
export type OrigenImportacion = 'csv' | 'xlsx' | 'texto' | 'json' | 'pdf';
export type EstadoFilaVistaPrevia = 'nueva' | 'con-cambios' | 'sin-cambios' | 'con-errores';

export interface FilaVistaPreviaDTO {
  /** Línea de la hoja enviada (la 1 es la cabecera). */
  fila: number;
  clave: string;
  estado: EstadoFilaVistaPrevia;
  cambios: { campo: string; antes: string | null; despues: string | null }[];
  errores?: string[];
  necesitaReasignacion?: boolean;
}

/** POST /v1/import/:tipo/tabla: el archivo como tabla, con la correspondencia propuesta. */
export interface TablaImportacionDTO {
  hojas: string[];
  hoja: string;
  encabezados: string[];
  filas: string[][];
  campos: { campo: string; etiqueta: string; requerido: boolean }[];
  /** `campo → encabezado`. */
  columnasSugeridas: Record<string, string>;
  columnasRecordadas: boolean;
}

/** DA-04: algo que el reporte del SUM no define y Coordinación debe confirmar. */
export interface AConfirmarPdfSumDTO {
  tema:
    | 'periodo'
    | 'laboratorio'
    | 'horario'
    | 'docente'
    | 'software'
    | 'matriculas'
    | 'aula'
    | 'alumnos'
    | 'seccion'
    | 'hojas'
    | 'sin-leer';
  titulo: string;
  detalle: string[];
}

/** DA-04: POST /v1/import/pdf-sum — el reporte del SUM como tres tablas del asistente. */
export interface LecturaPdfSumDTO {
  periodo: string | null;
  resumen: { cursos: number; grupos: number; secciones: number; franjas: number; docentes: number };
  tablas: Record<'docentes' | 'cursos-secciones' | 'horarios', TablaImportacionDTO>;
  aConfirmar: AConfirmarPdfSumDTO[];
}

/**
 * §8.6 A: POST /v1/import/pdf-matriculas — el reporte de alumnos matriculados como la tabla del
 * asistente de matrículas (cada alumno, en la teoría y en el laboratorio de su grupo).
 */
export interface LecturaPdfMatriculasDTO {
  periodo: string | null;
  resumen: { secciones: number; alumnos: number; alumnosNuevos: number; matriculas: number };
  tabla: TablaImportacionDTO;
  aConfirmar: AConfirmarPdfSumDTO[];
}

/**
 * Libro de carga: un Excel con una hoja por tabla (docentes, cursos y secciones, horarios y
 * matrículas), leído de una vez. Cada tabla se importa con el asistente de siempre, en orden.
 */
export interface LecturaLibroCargaDTO {
  /** El periodo de las filas, si es uno solo. */
  periodo: string | null;
  /** La hoja de la que salió cada tabla. */
  hojas: Partial<Record<TipoImportacion, string>>;
  tablas: Partial<Record<TipoImportacion, TablaImportacionDTO>>;
  aConfirmar: AConfirmarPdfSumDTO[];
}

/** Lo que se envía a la vista previa y a la importación desde el asistente. */
export interface EnvioImportacion {
  tabla: { encabezados: string[]; filas: string[][] };
  columnas: Record<string, string>;
  valoresFijos?: Record<string, string>;
  modo: ModoImportacion;
  origen: OrigenImportacion;
  nombreArchivo: string | null;
}

/** Un lote del historial de importaciones (DA-05). */
export interface LoteImportacionDTO {
  id: string;
  tipo: TipoImportacion;
  fecha: string;
  cuenta: { id: string; nombre: string } | null;
  resultado: 'EXITOSA' | 'CON_ERRORES' | 'RECHAZADA';
  filasRecibidas: number;
  filasAceptadas: number;
  filasRechazadas: number;
  cuentasCreadas: number;
  modo: ModoImportacion | null;
  origen: OrigenImportacion | null;
  nombreArchivo: string | null;
  periodo: string | null;
  /** Cifras por `entidad.accion`, como `{ "seccion.crear": 12 }`. */
  resumen: Record<string, number>;
  cantidadErrores: number;
  sePuedeDeshacer: boolean;
  motivoNoDeshacer: string | null;
  deshecho: { fecha: string; cuenta: { id: string; nombre: string } | null } | null;
}

export interface DetalleLoteImportacionDTO extends LoteImportacionDTO {
  errores: string[];
  deshacerOmitidos: string[];
}

export interface HistorialImportacionesDTO {
  lotes: LoteImportacionDTO[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface ResultadoDeshacerDTO {
  lote: LoteImportacionDTO;
  revertidos: Record<string, number>;
  omitidos: string[];
  requiereAsignacion: boolean;
}

export interface AvisoEstadoPeriodoDTO {
  clave:
    | 'sin-secciones'
    | 'sin-horario'
    | 'sin-docente'
    | 'sin-matriculas'
    | 'laboratorio-sin-software'
    | 'docentes-sin-cuenta';
  mensaje: string;
  cantidad: number;
  bloquea: boolean;
  filtro: { pestana: 'secciones' | 'docentes' | 'alumnos'; valor: string };
}

/** GET /v1/admin/periodo/estado (A-02): calculado sobre los datos, venga de donde venga. */
export interface EstadoPeriodoDTO {
  periodo: string | null;
  estadoPeriodo: string | null;
  conteos: {
    cursos: number;
    secciones: number;
    seccionesInactivas: number;
    seccionesSinHorario: number;
    seccionesSinDocente: number;
    seccionesSinMatriculas: number;
    laboratoriosSinSoftware: number;
    horarios: number;
    docentes: number;
    docentesSinCuenta: number;
    alumnos: number;
    matriculas: number;
  };
  datos: Record<TipoImportacion, { cargado: boolean; cantidad: number }>;
  avisos: AvisoEstadoPeriodoDTO[];
  ultimaImportacion: LoteImportacionDTO | null;
  listoParaAsignar: boolean;
}

// ==========================================
// GESTIÓN INDIVIDUAL DE SECCIONES (Issue 4.31)
// ==========================================

export type ComparacionVersion = 'CUALQUIERA' | 'EXACTA' | 'MINIMA';
export type EstadoAsignacion = 'VIGENTE' | 'ESCALADA' | 'HISTORICA';
export type TipoEventoAuditoria =
  | 'ASIGNACION'
  | 'ESCALAMIENTO'
  | 'ALERTA'
  | 'VERIFICACION'
  // Acciones de personas (Issue 4.58)
  | 'EDICION_ESPACIO'
  | 'EDICION_SECCION'
  | 'CAMBIO_LABORATORIO'
  // Issue 4.64: registro, activación y cierre de periodos
  | 'CAMBIO_PERIODO'
  // L-05: importaciones y decisiones de Coordinación
  | 'IMPORTACION'
  | 'IMPORTACION_DESHECHA'
  | 'DECISION_PISO_1'
  | 'DECISION_SOFTWARE'
  | 'DECISION_TIPO_AULA'
  | 'DECISION_CLASE_EN_FECHA'
  | 'DECISION_INSTALACION'
  | 'ASIGNACION_MANUAL';

/** Campos de una sección que el backend permite editar según el rol. */
export type CampoSeccion = 'tipoEspacioRequerido' | 'docenteId' | 'softwareRequerido' | 'horarios';

export interface SoftwareRequeridoSeccionDTO {
  id: string;
  nombre: string;
  version: string;
  comparacionVersion: ComparacionVersion;
}

export interface EspacioDeSeccionDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  tipo: TipoEspacio;
}

/** GET /v1/admin/secciones (Issue 4.31). */
export interface SeccionAdminDTO {
  id: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  tipoEspacioRequerido: TipoEspacio;
  /** DA-02: `false` si la sección está desactivada. Falta en respuestas antiguas. */
  activa?: boolean;
  docente: { id: string; codigoDocente: string; nombre: string } | null;
  alumnosMatriculados: number;
  horarios: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
  softwareRequerido: SoftwareRequeridoSeccionDTO[];
  asignacion: {
    id: string;
    estado: EstadoAsignacion;
    fechaAsignacion: string;
    corridaId: string | null;
    motivoEscalamiento: string | null;
    espacios: EspacioDeSeccionDTO[];
  } | null;
  camposEditables: CampoSeccion[];
}

/** B-04: estados de una sección para filtrar la lista. */
export type EstadoSeccion = 'CON_AULA' | 'EN_REVISION' | 'SIN_HORARIO' | 'SIN_ASIGNAR' | 'INACTIVA';

/** A-03: lo que le falta a una sección activa (filtro de Secciones). */
export type PendienteSeccion = 'SIN_DOCENTE' | 'SIN_MATRICULAS' | 'LABORATORIO_SIN_SOFTWARE';

export interface ListadoSeccionesDTO {
  items: SeccionAdminDTO[];
  total: number;
  /** B-04: cuántas hay en cada estado, con los demás filtros aplicados. */
  conteos?: Record<EstadoSeccion, number>;
  pagina: number;
  limite: number;
}

/** PATCH /v1/admin/secciones/:id (Issue 4.31). Solo se envían los campos que cambian. */
export interface CambiosSeccion {
  tipoEspacioRequerido?: TipoEspacio;
  docenteId?: string | null;
  softwareRequerido?: { softwareId: string; comparacionVersion: ComparacionVersion }[];
  /** Issue 4.62: reemplaza las franjas de la sección. Si cambian, la sección se reasigna. */
  horarios?: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
}

/** Issue 4.62: cómo quedó la sección al reasignarla con su horario nuevo. */
export interface ReasignacionSeccionDTO {
  estado: EstadoAsignacion;
  motivoEscalamiento: string | null;
  conservada: boolean;
  /** F-06: “El horario”, “El tipo de espacio” o “El horario y el tipo de espacio”. */
  cambio?: string;
  /** F-06: espacios en que quedó la sección (“Lab 05 · Nuevo Pabellón”). */
  espacios?: string[];
}

export interface ResultadoEdicionSeccionDTO {
  seccion: SeccionAdminDTO;
  alertas: { id: string; tipo: string; motivo: string }[];
  /** Issue 4.62: avisos que no impiden guardar (choque de docente, reasignación pendiente). */
  advertencias: string[];
  /** Issue 4.62: `null` si el horario no cambió. */
  reasignacion: ReasignacionSeccionDTO | null;
}

// ==========================================
// AUDITORÍA E HISTORIAL (Issue 4.32)
// ==========================================

export interface RegistroAuditoriaDTO {
  id: string;
  tipoEvento: TipoEventoAuditoria;
  detalle: string;
  fechaHora: string;
  asignacionId: string | null;
  alertaId: string | null;
  /** Persona que hizo la acción; ausente o `null` en los asientos del motor. */
  cuenta?: { id: string; nombre: string; rol?: RolCuenta } | null;
  /** L-05: corrida a la que pertenece el asiento; agrupa sus filas en un solo bloque. */
  corridaId?: string | null;
  seccion: {
    id: string;
    codigoCurso: string;
    codigoSeccion: string;
    nombreCurso: string;
  } | null;
}

export interface ListadoAuditoriaDTO {
  items: RegistroAuditoriaDTO[];
  total: number;
  pagina: number;
  limite: number;
}

export interface HistorialAsignacionDTO {
  id: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  periodo: string;
  estado: EstadoAsignacion;
  fechaAsignacion: string;
  corridaId: string | null;
  motivoEscalamiento: string | null;
  /** B-02: asignada a mano por Coordinación, con su motivo. */
  manual?: boolean;
  motivoManual?: string | null;
  espacios: { id: string; identificador: string; pabellon: string; piso: number }[];
}

/** L-05: veredicto de la comprobación de una corrida. */
export interface VeredictoCorridaDTO {
  conforme: boolean;
  incumplimientos: number;
}

export interface ListadoHistorialDTO {
  items: HistorialAsignacionDTO[];
  total: number;
  pagina: number;
  limite: number;
  /** L-05: por `corridaId`; ausente en respuestas de versiones anteriores del backend. */
  veredictos?: Record<string, VeredictoCorridaDTO>;
}

// ==========================================
// INFORME DE SALONES (Issue 4.33)
// ==========================================

export interface ReporteSeccionDTO {
  /** A-09: para enlazar la fila “Sin aula” con la sección. */
  seccionId?: string;
  codigoCurso: string;
  nombreCurso: string;
  /** A-09 / P-01: ciclo del plan de estudios y créditos del curso; `null` si no se cargaron. */
  ciclo?: number | null;
  creditos?: number | null;
  codigoSeccion: string;
  tipoEspacioRequerido: string;
  docente: string | null;
  aula: { identificador: string; pabellon: string; piso: number } | null;
  sinAula: boolean;
  horarios: string[];
  /** A-09: días en que se dicta (enum `DiaSemana`). */
  dias?: string[];
  alumnosMatriculados: number;
  softwareRequerido: string[];
}

/** GET /v1/admin/periodos (Issue 4.42): los periodos con secciones y el vigente. */
export interface PeriodosDTO {
  /** El periodo vigente, o `null` si todavía no hay secciones. */
  vigente: string | null;
  /** Del más reciente al más antiguo. */
  periodos: string[];
  /** Issue 4.64: cada periodo registrado con su estado, fechas y lo que tiene cargado. */
  registrados: PeriodoListadoDTO[];
}

/**
 * Issue 4.64 / F-01: ciclo de vida de un periodo. Solo uno puede estar vigente. “Concluido” es el
 * anterior al activar otro: solo consulta, pero se puede volver a activar mientras no se cierre.
 */
export type EstadoPeriodo = 'EN_PREPARACION' | 'VIGENTE' | 'CONCLUIDO' | 'CERRADO';

/** F-01: lo cargado en un periodo; se activa solo si tiene las tres cosas (`listo`). */
export interface PeriodoListadoDTO extends PeriodoDTO {
  conteos: { secciones: number; horarios: number; matriculas: number };
  listo: boolean;
}

export interface PeriodoDTO {
  codigo: string;
  /** `AAAA-MM-DD` o `null` si no se registró. */
  fechaInicio: string | null;
  fechaFin: string | null;
  estado: EstadoPeriodo;
}

export interface NuevoPeriodoDTO {
  codigo: string;
  fechaInicio?: string;
  fechaFin?: string;
}

export interface ReporteAsignacionesDTO {
  periodo: string;
  generadoEn: string;
  secciones: ReporteSeccionDTO[];
  /** DO-12: cambios de aula y recuperaciones aprobados. */
  cambiosPorFecha?: (ClasePublicaEnFechaDTO & {
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
  })[];
  totales: {
    secciones: number;
    asignadas: number;
    sinAula: number;
    aulasDistintas: number;
    alumnos: number;
  };
}

/** POST /v1/admin/alumnos (Issue 4.17). Los datos opcionales se omiten si están vacíos. */
export interface NuevoAlumnoDTO {
  codigo: string;
  nombre: string;
  correo: string;
  dni?: string;
  telefono?: string;
  direccion?: string;
  /** Fecha ISO `AAAA-MM-DD`. */
  fechaNacimiento?: string;
}

/** POST /v1/admin/docentes (Issue 4.18). */
export interface NuevoDocenteDTO {
  codigoDocente: string;
  nombre: string;
  correoInstitucional: string;
  departamento: string;
}

/** Cuenta creada por un alta individual (F-04): clave inicial aleatoria, se muestra una vez. */
export interface UsuarioCreadoDTO {
  id: string;
  codigo: string;
  nombre: string;
  rol: RolCuenta;
  claveInicial: string;
  debeCambiarClave: true;
}

/** POST /v1/admin/usuarios/restablecer-clave (Issue 4.26). La clave inicial se muestra una vez. */
export interface ClaveRestablecidaDTO {
  codigo: string;
  nombre: string;
  rol: RolCuenta;
  claveInicial: string;
  debeCambiarClave: true;
}

/** J-11: una clase semanal que se dicta en el laboratorio. */
export interface ClaseDelLaboratorioDTO {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  docente: string | null;
  alumnos: number;
}

export interface IncidenciaDelLaboratorioDTO {
  id: string;
  identificadorSeguimiento: string;
  tipo: 'EQUIPO_NO_OPERATIVO' | 'SOFTWARE_FALTANTE' | 'OTRO';
  prioridad: 'BAJA' | 'MEDIA' | 'ALTA';
  estado: 'PENDIENTE' | 'RESUELTA' | 'DESCARTADA';
  descripcion: string;
  fechaReporte: string;
  fechaCierre: string | null;
  comentarioCierre: string | null;
  docente: string;
}

/** J-11 — GET /v1/admin/laboratorios/:id. */
export interface DetalleLaboratorioDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  aforoNominal: number;
  pcsMalogradas: number | null;
  aforoReal: number;
  habilitado: boolean;
  asignable: boolean;
  periodo: string | null;
  software: { id: string; nombre: string; version: string; categoria: string }[];
  horario: ClaseDelLaboratorioDTO[];
  incidencias: IncidenciaDelLaboratorioDTO[];
  historial: {
    id: string;
    campo: 'SOFTWARE' | 'PCS_MALOGRADAS';
    valorAnterior: string | null;
    valorNuevo: string;
    fecha: string;
    quien: string;
  }[];
}

/** §8.6 C — respuesta de “Pegar lista” (POST /v1/admin/secciones/:id/matriculas/lote). */
export interface ListaMatriculasDTO {
  seccion: {
    id: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    periodo: string;
  };
  /** Alumnos que existen y no estaban matriculados. */
  seMatriculan: { codigo: string; nombre: string }[];
  yaEstaban: { codigo: string; nombre: string }[];
  /** Códigos válidos que no corresponden a ningún alumno. */
  noExisten: string[];
  /** Líneas que no traen un código de alumno. */
  invalidos: string[];
  /** `true` si se guardó; `false` en la vista previa. */
  guardado: boolean;
  /** Importación registrada, para deshacerla; `null` en la vista previa. */
  loteId: string | null;
}
