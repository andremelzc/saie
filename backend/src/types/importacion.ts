import type { CredencialInicialDTO } from '../importers/docentes.importer';
import { CuentaConNombreDTO } from '../lib/nombresCuenta';
import { ResumenAsignacionDTO } from './asignacionDemanda';

/** Flujos de carga independientes de datos maestros (Issues 1.3, 1.4, 1.5 y 1.8). */
export const TIPOS_IMPORTACION = [
  'cursos-secciones',
  'horarios',
  'matriculas',
  'docentes',
] as const;

export type TipoImportacion = (typeof TIPOS_IMPORTACION)[number];

/** Resultado de la asignación que se dispara al terminar una importación exitosa (Issue 1.6). */
export interface AsignacionEncadenadaDTO {
  disparada: boolean;
  /** Por qué no se disparó; `null` si se disparó. */
  motivo: string | null;
  resumen: ResumenAsignacionDTO | null;
}

/** Avance de una importación: filas leídas hasta ahora y total (Issue 1.19). */
export type ProgresoImportacion = (procesadas: number, total: number) => void;

export interface ResultadoImportacionDTO {
  tipo: TipoImportacion;
  filasRecibidas: number;
  /** Contadores propios de cada importador (por ejemplo `seccionesProcesadas`). */
  procesados: Record<string, number>;
  /** Una entrada por fila rechazada, con su número de fila y el motivo. */
  errores: string[];
  /** `true` si ninguna fila fue rechazada. */
  exitosa: boolean;
  /**
   * Issue 1.16: la importación es “todo o nada”. `true` si se guardaron las filas; `false` si el
   * archivo tenía al menos un error y no se guardó ninguna.
   */
  guardadas: boolean;
  /** `true` si falló al escribir y las filas anteriores al error sí quedaron guardadas. */
  parcial?: boolean;
  /** Avisos que no impiden guardar, como un docente o alumno con dos clases a la vez (R36). */
  advertencias?: string[];
  /** `null` si la importación no encadena asignación (docentes) o tuvo filas rechazadas. */
  asignacion: AsignacionEncadenadaDTO | null;
  /**
   * F-04: claves iniciales de las cuentas nuevas de esta importación. Se entregan una sola vez
   * (ver `obtenerTrabajoImportacion`); los alumnos traen su sección para la hoja por sección.
   */
  clavesIniciales?: CredencialInicialDTO[];
  /** DA-01: modo con que se aplicó el archivo. */
  modo?: ModoImportacionDTO;
  /** DA-05: id de la importación en el historial, para deshacerla; `null` si no se registró. */
  loteId?: string | null;
}

/**
 * Issue 1.17 (R35): lo que la importación cambiaría, calculado sin escribir nada. Coordinación lo
 * revisa antes de confirmar. Cada contador es lo que el importador hará con el mismo archivo.
 */
export interface VistaPreviaImportacionDTO {
  tipo: TipoImportacion;
  filasRecibidas: number;
  /** Si hay errores, la importación no guardaría nada (Issue 1.16): no hay nada que confirmar. */
  errores: string[];
  advertencias: string[];
  /** Por ejemplo `{ matriculasNuevas: 12, matriculasRetiradas: 3 }`. */
  cambios: Record<string, number>;
  /** Los mismos cambios en frases (“Se quitarán 3 matrículas (retiros)”), en orden de lectura. */
  frases: string[];
  /** Detalle de lo que se quita o se reemplaza, para que Coordinación lo pueda revisar. */
  retiros: string[];
  /** DA-01: modo con que se calculó la vista previa. */
  modo?: ModoImportacionDTO;
  /** §8.5: cada fila clasificada, con el antes → después de lo que cambia. */
  filas?: FilaVistaPreviaDTO[];
  /** §8.5: solo en modo `sincronizar`, lo que se retiraría (hay que confirmarlo). */
  seRetiran?: RetiroVistaPreviaDTO[];
  conteos?: ConteosVistaPreviaDTO;
}

/** Última importación de un tipo de archivo (Issue 4.54). */
export interface UltimaImportacionDTO {
  tipo: TipoImportacion;
  fecha: string;
  /** Persona que la cargó; `null` si la cuenta ya no existe. */
  cuenta: CuentaConNombreDTO | null;
  filasRecibidas: number;
  filasAceptadas: number;
  filasRechazadas: number;
  /** IM-06: RECHAZADA = no se guardó nada; CON_ERRORES = falló a medias. */
  resultado: 'EXITOSA' | 'CON_ERRORES' | 'RECHAZADA';
}

/** La última importación de cada tipo; `null` si ese tipo nunca se cargó. */
export type UltimasImportacionesDTO = Record<TipoImportacion, UltimaImportacionDTO | null>;

// ---------------------------------------------------------------------------------------------
// DA-01 / DA-05 / §8 de Coordinación: modos, lotes, deshacer, Excel, “Pegar lista” y estado.
// ---------------------------------------------------------------------------------------------

/**
 * DA-01: `agregar` (por defecto) crea o actualiza lo que viene y deja como está lo que no viene;
 * `sincronizar` además retira lo que no viene (secciones de cada curso, franjas y matrículas de
 * cada sección del archivo).
 */
export const MODOS_IMPORTACION = ['agregar', 'sincronizar'] as const;
export type ModoImportacionDTO = (typeof MODOS_IMPORTACION)[number];

/** De dónde salieron las filas. */
export const ORIGENES_IMPORTACION = ['csv', 'xlsx', 'texto', 'json', 'pdf'] as const;
export type OrigenImportacionDTO = (typeof ORIGENES_IMPORTACION)[number];

/** Datos del envío que no son filas: cómo aplicarlas y de dónde vienen. */
export interface ContextoImportacion {
  modo: ModoImportacionDTO;
  origen: OrigenImportacionDTO;
  nombreArchivo: string | null;
  /** §8.6 B: correspondencia de columnas usada; se recuerda si la importación se guardó. */
  columnas?: Record<string, string> | null;
}

/** Estado de una fila en la vista previa (§8.5, paso 2). */
export type EstadoFilaVistaPrevia = 'nueva' | 'con-cambios' | 'sin-cambios' | 'con-errores';

export interface CambioCampoDTO {
  /** Nombre legible del dato: “Tipo de aula”, “Hora de fin”, “Créditos”… */
  campo: string;
  antes: string | null;
  despues: string | null;
}

export interface FilaVistaPreviaDTO {
  /** Línea de la hoja (la 1 es la cabecera, IM-02). */
  fila: number;
  /** Qué es la fila, legible: “202SW0303 sec. 1 (2026-2)”, “20200001 en 202SW0303 sec. 1”. */
  clave: string;
  estado: EstadoFilaVistaPrevia;
  /** Antes → después de cada dato que cambia; vacío en filas nuevas o sin cambios. */
  cambios: CambioCampoDTO[];
  /** Solo en filas con errores. */
  errores?: string[];
  /** La sección tiene aula y este cambio puede obligar a reasignarla (§8.5). */
  necesitaReasignacion?: boolean;
}

/** Lo que se retiraría en modo `sincronizar`, para confirmarlo uno por uno (§8.5). */
export interface RetiroVistaPreviaDTO {
  clave: string;
  descripcion: string;
}

export interface ConteosVistaPreviaDTO {
  nuevas: number;
  conCambios: number;
  sinCambios: number;
  conErrores: number;
  seRetiran: number;
}

/** Un lote del historial de importaciones (DA-05). */
export interface LoteImportacionDTO {
  /** Id de la importación; es el que usa `POST /admin/importaciones/:id/deshacer`. */
  id: string;
  tipo: TipoImportacion;
  fecha: string;
  cuenta: CuentaConNombreDTO | null;
  resultado: 'EXITOSA' | 'CON_ERRORES' | 'RECHAZADA';
  filasRecibidas: number;
  filasAceptadas: number;
  filasRechazadas: number;
  cuentasCreadas: number;
  /** `null` en importaciones anteriores al historial (sin detalle de lote). */
  modo: ModoImportacionDTO | null;
  origen: OrigenImportacionDTO | null;
  nombreArchivo: string | null;
  periodo: string | null;
  /** Cifras por `entidad.accion`, como `{ "seccion.crear": 12, "matricula.retirar": 3 }`. */
  resumen: Record<string, number>;
  cantidadErrores: number;
  /** `true` si se puede deshacer ahora; si no, `motivoNoDeshacer` dice por qué. */
  sePuedeDeshacer: boolean;
  motivoNoDeshacer: string | null;
  deshecho: { fecha: string; cuenta: CuentaConNombreDTO | null } | null;
}

export interface DetalleLoteImportacionDTO extends LoteImportacionDTO {
  /** Una entrada por fila rechazada (“Fila 3: …”), para “Ver errores” y “Descargar errores”. */
  errores: string[];
  /** Lo que “Deshacer” no pudo revertir porque cambió después (solo si ya se deshizo). */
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
  /** Cambios revertidos, por `entidad.accion` del lote original. */
  revertidos: Record<string, number>;
  /** Lo que no se revirtió, con el motivo (por ejemplo, un dato que cambió después). */
  omitidos: string[];
  /** Secciones reactivadas o cambiadas: conviene volver a asignar aulas. */
  requiereAsignacion: boolean;
}

/** §8.6 B: un Excel leído, tal como llega, para elegir qué columna es cada campo. */
export interface TablaImportacionDTO {
  hojas: string[];
  hoja: string;
  encabezados: string[];
  /** Todas las filas de datos, como texto, en el orden de `encabezados`. */
  filas: string[][];
  /** Campos que espera el tipo de importación, con su nombre legible y si es obligatorio. */
  campos: { campo: string; etiqueta: string; requerido: boolean }[];
  /** Correspondencia propuesta (`campo → encabezado`): la guardada o una por nombre parecido. */
  columnasSugeridas: Record<string, string>;
  /** `true` si `columnasSugeridas` es la que se guardó en una importación anterior. */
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
  /** Una línea por sección, docente o dato afectado. */
  detalle: string[];
}

/**
 * DA-04: el reporte de programación del SUM leído. Cada tabla se importa con el asistente de
 * siempre, en orden: docentes, cursos y secciones, horarios.
 */
export interface LecturaPdfSumDTO {
  /** `null` si el reporte no lo dice: el asistente lo pide. */
  periodo: string | null;
  resumen: { cursos: number; grupos: number; secciones: number; franjas: number; docentes: number };
  tablas: Record<'docentes' | 'cursos-secciones' | 'horarios', TablaImportacionDTO>;
  aConfirmar: AConfirmarPdfSumDTO[];
}

/**
 * §8.6 A: el reporte de alumnos matriculados leído. Se importa con el asistente de matrículas, ya
 * con las columnas emparejadas. Cada alumno va en la teoría y en el laboratorio de su grupo.
 */
export interface LecturaPdfMatriculasDTO {
  /** `null` si el reporte no lo dice: el asistente lo pide. */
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

/** §8.6 C: resultado de “Pegar lista” de códigos en una sección. */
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
  /** Códigos con formato válido que no corresponden a ningún alumno (se pueden crear). */
  noExisten: string[];
  /** Textos que no tienen el formato de un código de alumno. */
  invalidos: string[];
  /** `true` si se guardó; `false` en la vista previa. */
  guardado: boolean;
  /** Id de la importación registrada, para deshacerla; `null` en la vista previa. */
  loteId: string | null;
  clavesIniciales?: CredencialInicialDTO[];
}

/** A-02 / A-03 / A-05: un aviso del estado del periodo, con el filtro que lleva a resolverlo. */
export interface AvisoEstadoPeriodoDTO {
  clave:
    | 'sin-secciones'
    | 'sin-horario'
    | 'sin-docente'
    | 'sin-matriculas'
    | 'laboratorio-sin-software'
    | 'docentes-sin-cuenta';
  /** “3 secciones sin horario”. */
  mensaje: string;
  cantidad: number;
  /** `true` si impide asignar aulas. */
  bloquea: boolean;
  /** Filtro de la lista de Secciones, Docentes o Alumnos que muestra lo que falta. */
  filtro: { pestana: 'secciones' | 'docentes' | 'alumnos'; valor: string };
}

/** A-02: el estado del periodo calculado sobre los datos, venga de donde venga. */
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
  /** Por tipo: si hay datos en la base (no si hubo un CSV), como pide A-02. */
  datos: Record<TipoImportacion, { cargado: boolean; cantidad: number }>;
  avisos: AvisoEstadoPeriodoDTO[];
  ultimaImportacion: LoteImportacionDTO | null;
  /** A-05: `true` si no falta nada para asignar aulas. */
  listoParaAsignar: boolean;
}
