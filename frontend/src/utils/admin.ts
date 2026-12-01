import type { ResultadoReubicacionDTO } from '../types/admin';
import type { DiaSemana, TipoEspacio } from '../types/consulta';
import { ETIQUETA_DIA, formatearRango } from './horario';
import { RUTAS } from '../config/rutas';
import type { RolCuenta } from '../types/auth';
import { ROL } from './diccionarios';
import { ICONOS } from '../components/ui/iconos';
import { formatearSeccion, grupoYTipo, formatearBloqueHorario } from './etiquetas';

export interface MotivoEscalamientoInfo {
  codigo: string | null;
  etiqueta: string;
  descripcion: string;
  accion: { etiqueta: string; to: string } | null;
}

const MOTIVOS_ESCALAMIENTO: Record<
  string,
  Omit<MotivoEscalamientoInfo, 'codigo' | 'descripcion'>
> = {
  SIN_HORARIOS_DEFINIDOS: {
    etiqueta: 'Sin horarios definidos',
    accion: { etiqueta: 'Cargar horario', to: `${RUTAS.cargaAdmin}#carga-horarios` },
  },
  SIN_ESPACIOS_DISPONIBLES: {
    etiqueta: 'Sin espacios del tipo requerido',
    accion: { etiqueta: 'Revisar espacios', to: RUTAS.espaciosAdmin },
  },
  CAPACIDAD_INSUFICIENTE: {
    etiqueta: 'Capacidad insuficiente',
    accion: { etiqueta: 'Revisar espacios', to: RUTAS.espaciosAdmin },
  },
  HORARIO_BLOQUEADO: {
    etiqueta: 'Horario ocupado',
    accion: { etiqueta: 'Revisar ocupación', to: RUTAS.espaciosAdmin },
  },
  SOFTWARE_FALTANTE: {
    etiqueta: 'Software faltante',
    accion: { etiqueta: 'Revisar laboratorios', to: RUTAS.espaciosAdmin },
  },
  CONTIGUEDAD_NO_ALCANZADA: {
    etiqueta: 'Sin bloque contiguo',
    accion: { etiqueta: 'Revisar espacios', to: RUTAS.espaciosAdmin },
  },
};

const MOTIVO_DESCONOCIDO = {
  etiqueta: 'Requiere revisión',
  accion: null,
} satisfies Omit<MotivoEscalamientoInfo, 'codigo' | 'descripcion'>;

/**
 * El backend guarda el motivo como `[CODIGO] descripción`. La UI muestra una etiqueta legible,
 * la descripción y una acción sugerida; el código queda solo como referencia de soporte.
 */
export function describirMotivoEscalamiento(
  motivo: string | null | undefined,
): MotivoEscalamientoInfo {
  const texto = motivo?.trim() ?? '';
  const coincidencia = texto.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/s);
  const codigo = coincidencia?.[1] ?? null;
  const descripcion = (coincidencia?.[2] ?? texto).trim();
  const definicion = (codigo && MOTIVOS_ESCALAMIENTO[codigo]) || MOTIVO_DESCONOCIDO;

  return {
    codigo,
    etiqueta: definicion.etiqueta,
    descripcion: descripcion || 'Sin motivo registrado.',
    accion: definicion.accion,
  };
}

const T_INICIO = ICONOS.inicio;
const T_ALERTA = ICONOS.alerta;
const T_CARGA = ICONOS.subir;
const T_ESPACIOS = ICONOS.edificio;
const T_LAB = ICONOS.monitor;
const T_SECCIONES = ICONOS.libro;
const T_AUDITORIA = ICONOS.portapapeles;
const T_REPORTE = ICONOS.documento;

/**
 * Pestañas del panel. La barra va abajo por debajo de `lg` y arriba desde `lg`; en ambos casos
 * mide el ancho disponible y manda a “Más” solo las que no caben (`BarraPestanas`), sin
 * depender de un ancho en píxeles. Las listas y tablas usan tarjetas por debajo de `lg`.
 */
export interface Pestana {
  to: string;
  etiqueta: string;
  trazo: string;
  /**
   * Pestaña secundaria: cuando la barra no cabe, es la primera que pasa al menú “Más” (de la
   * última a la primera); después siguen las principales, de la última a la primera.
   */
  secundaria?: boolean;
  /** Otras pantallas que viven dentro de esta entrada: también la marcan como actual. */
  tambien?: string[];
}

/**
 * Todos los destinos del rol, en el orden de la barra: primero los de uso diario; las secundarias
 * pasan a “Más” si no caben. Van sin cifras: cuánto hay pendiente lo dice el Inicio.
 */
export function pestanasDeRol(rol?: RolCuenta): Pestana[] {
  if (rol === 'JEFATURA_LABORATORIOS') {
    return [
      { to: RUTAS.inicioAdmin, etiqueta: 'Inicio', trazo: T_INICIO },
      // J-06: secciones sin software, incidencias y alertas en una sola entrada.
      { to: RUTAS.pendientesAdmin, etiqueta: 'Pendientes', trazo: T_ALERTA },
      // J-15 / C-12: el software y las PCs se editan desde cada laboratorio; el plano y el
      // “Salón no disponible” también viven aquí.
      {
        to: RUTAS.laboratoriosAdmin,
        etiqueta: 'Laboratorios',
        trazo: T_LAB,
        tambien: [RUTAS.mapaAdmin, RUTAS.cambioLaboratorio, RUTAS.moverClasesAdmin],
      },
      { to: RUTAS.softwareAdmin, etiqueta: 'Software', trazo: T_SECCIONES, secundaria: true },
      // J-36: el historial de asignaciones y cambios de los laboratorios.
      {
        to: RUTAS.auditoriaAdmin,
        etiqueta: 'Historial',
        trazo: T_AUDITORIA,
        secundaria: true,
        tambien: [RUTAS.actividadAdmin],
      },
    ];
  }
  return [
    { to: RUTAS.inicioAdmin, etiqueta: 'Inicio', trazo: T_INICIO },
    // Secciones sin aula y alertas de los espacios, en un solo lugar.
    { to: RUTAS.alertasAdmin, etiqueta: 'Alertas', trazo: T_ALERTA },
    // D-03: lo que piden las personas, en una sola entrada.
    { to: RUTAS.solicitudesAdmin, etiqueta: 'Solicitudes', trazo: ICONOS.portapapeles },
    { to: RUTAS.seccionesAdmin, etiqueta: 'Secciones', trazo: T_SECCIONES, secundaria: true },
    // El plano es otra vista de los espacios.
    {
      to: RUTAS.espaciosAdmin,
      etiqueta: 'Espacios',
      trazo: T_ESPACIOS,
      tambien: [RUTAS.mapaAdmin],
    },
    // E-01 / E-03: docentes y alumnos, con sus cuentas y sus altas.
    {
      to: RUTAS.datosAcademicosAdmin,
      etiqueta: 'Docentes y alumnos',
      trazo: ICONOS.graduacion,
      secundaria: true,
    },
    // §8.3: estado del periodo e importaciones; los periodos (Issue 4.64) se abren desde aquí.
    {
      to: RUTAS.cargaAdmin,
      etiqueta: 'Datos académicos',
      trazo: T_CARGA,
    },
    {
      to: RUTAS.reporteSalonesAdmin,
      etiqueta: 'Reportes',
      trazo: T_REPORTE,
      secundaria: true,
      tambien: [RUTAS.auditoriaAdmin, RUTAS.actividadAdmin],
    },
  ];
}

/**
 * Nombre legible del rol de la sesión (los cuatro roles, ver `utils/diccionarios.ts`). Sin sesión
 * se rotula como “Administrativo”, que es lo que ya mostraba el panel.
 */
export function etiquetaRol(rol?: RolCuenta): string {
  return rol ? ROL[rol] : 'Administrativo';
}

/** Para la cabecera en el teléfono, donde el nombre completo se cortaba (UI-06). */
export function etiquetaRolCorta(rol?: RolCuenta): string {
  if (rol === 'COORDINACION_ACADEMICA') return 'Coordinación';
  if (rol === 'JEFATURA_LABORATORIOS') return 'Jefatura';
  return etiquetaRol(rol);
}

/** T-01: el resultado de reubicar no trae el nombre del curso; código, grupo y tipo, sin “2-LAB”. */
const nombreSeccion = (s: { codigoCurso: string; codigoSeccion: string }) =>
  `${s.codigoCurso} · ${grupoYTipo(s)}`;

/**
 * Resumen del resultado de reubicar: cuántas secciones cambiaron de espacio y cuántas escalaron.
 * F-09: nombra las que quedaron sin aula y las que conservan su espacio por falta de alternativa.
 */
export function resumirReubicacion(r: ResultadoReubicacionDTO): string {
  const sinAula = r.sinAula ?? [];
  const conservadas = r.conservadas ?? [];
  const enRevision = r.secciones.filter((s) => s.estado === 'ESCALADA').length;
  const sinCambios = r.secciones.filter((s) => s.estado !== 'ESCALADA' && s.conservada).length;
  const reubicadas = r.secciones.length - enRevision - sinCambios;
  const partes = [
    `${reubicadas} ${reubicadas === 1 ? 'sección reubicada' : 'secciones reubicadas'}`,
  ];
  if (sinCambios > 0) partes.push(`${sinCambios} sin cambios (su aula sigue sirviendo)`);
  if (enRevision > 0) partes.push(`${enRevision} en revisión en el inicio`);
  const inicio = r.alertaResuelta ? 'Alerta resuelta' : 'La alerta sigue abierta';
  const frases = [`${inicio}: ${partes.join(', ')}.`];
  if (sinAula.length > 0)
    frases.push(`Quedaron sin aula: ${sinAula.map(nombreSeccion).join(', ')}.`);
  if (conservadas.length > 0) {
    frases.push(
      `Conservan su espacio por no tener alternativa: ${conservadas.map(nombreSeccion).join(', ')}.`,
    );
  }
  return frases.join(' ');
}

/**
 * Issue 2.25 (riesgo R7 de la auditoría): una sección sin horarios no es un problema de aulas
 * sino de datos incompletos. Se separa de las que sí esperan una decisión de Coordinación.
 */
export function separarDatosIncompletos<T extends { motivoEscalamiento: string | null }>(
  secciones: T[],
): { enRevision: T[]; datosIncompletos: T[] } {
  const enRevision: T[] = [];
  const datosIncompletos: T[] = [];
  for (const s of secciones) {
    const { codigo } = describirMotivoEscalamiento(s.motivoEscalamiento);
    (codigo === 'SIN_HORARIOS_DEFINIDOS' ? datosIncompletos : enRevision).push(s);
  }
  return { enRevision, datosIncompletos };
}

/**
 * Software que falta según el motivo `[SOFTWARE_FALTANTE] … requerido: [MySQL, Python >=3.10].`
 * Devuelve `[]` si el motivo es de otro tipo o no trae la lista.
 */
export function softwareFaltanteDeMotivo(motivo: string | null | undefined): string[] {
  const { codigo, descripcion } = describirMotivoEscalamiento(motivo);
  if (codigo !== 'SOFTWARE_FALTANTE') return [];
  const lista = descripcion.match(/\[([^\]]*)\]\.?\s*$/)?.[1] ?? '';
  return lista
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * El motivo de una escalada en pocas palabras, como en Alertas y sin el texto del motor:
 * “Falta software: MATLAB R2024a y Software Genérico” o “Capacidad insuficiente”.
 */
export function motivoBreve(motivo: string | null | undefined): string {
  const { codigo, etiqueta } = describirMotivoEscalamiento(motivo);
  if (codigo === 'SOFTWARE_FALTANTE') {
    const falta = softwareFaltanteDeMotivo(motivo);
    return falta.length > 0 ? `Falta software: ${unirConY(falta)}` : 'Falta software';
  }
  return etiqueta;
}

interface SeccionRotulable {
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: TipoEspacio;
}

/** Rótulo de una sección en el panel; el formato único está en `formatearSeccion` (T-01). */
export function rotuloSeccion(s: SeccionRotulable): string {
  return formatearSeccion(s);
}

/** Código técnico de la sección, como dato secundario: “202SW0503 · 2-LAB”. */
export function codigoSeccionCompleto(s: Pick<SeccionRotulable, 'codigoCurso' | 'codigoSeccion'>) {
  return `${s.codigoCurso} · ${s.codigoSeccion}`;
}

/** “Martes 11:00–13:00 · Jueves 11:00–13:00”: las franjas de una sección sin aula. */
export function textoHorarios(escalada: {
  seccion: { horarios?: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[] };
}): string {
  return (escalada.seccion.horarios ?? [])
    .map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin))
    .join(' · ');
}

/** “el lunes 17:00–19:00 y el jueves 10:00–12:00”. */
function textoFranjas(horarios: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[]) {
  return horarios
    .map(
      (h) =>
        `el ${ETIQUETA_DIA[h.diaSemana].toLowerCase()} ${formatearRango(h.horaInicio, h.horaFin)}`,
    )
    .join(' y ');
}

const unirConY = (partes: string[]) =>
  partes.length < 2
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;

/**
 * B-08: el motivo de una sección en revisión en una sola frase legible, sin el texto del motor, sin
 * corchetes ni el código interno: “Falta GNS3 y Wireshark en los laboratorios libres el sábado
 * 10:00–12:00”. Si el tipo es desconocido, devuelve la descripción del motor sin el código.
 */
export function fraseMotivoEscalamiento(escalada: {
  motivoEscalamiento: string | null;
  motivoTipo?: string | null;
  seccion: {
    alumnosMatriculados: number;
    tipoEspacioRequerido: TipoEspacio;
    softwareRequerido?: { nombre: string; version: string }[];
    horarios?: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
  };
}): string {
  const { codigo, descripcion } = describirMotivoEscalamiento(escalada.motivoEscalamiento);
  const tipo = escalada.motivoTipo ?? codigo;
  const horarios = escalada.seccion.horarios ?? [];
  const cuando = horarios.length > 0 ? textoFranjas(horarios) : 'a la hora de la sección';
  const n = escalada.seccion.alumnosMatriculados;
  const alumnos = `${n} ${n === 1 ? 'alumno' : 'alumnos'}`;
  const espacios =
    escalada.seccion.tipoEspacioRequerido === 'LABORATORIO' ? 'laboratorios' : 'aulas';
  const delMotivo = softwareFaltanteDeMotivo(escalada.motivoEscalamiento);
  const programas = unirConY(
    delMotivo.length > 0
      ? delMotivo
      : (escalada.seccion.softwareRequerido ?? []).map((s) => `${s.nombre} ${s.version}`.trim()),
  );
  switch (tipo) {
    case 'SOFTWARE_FALTANTE':
      // F-07: hay laboratorios con el software, pero no alcanzan.
      if (descripcion.startsWith('Solo ')) {
        return `Los laboratorios libres con ${programas || 'el software que pide'} no alcanzan para ${alumnos} ${cuando}: hace falta instalarlo en más laboratorios.`;
      }
      return `Falta ${programas || 'el software que pide la sección'} en los laboratorios libres ${cuando}.`;
    case 'CAPACIDAD_INSUFICIENTE':
      return `Ningún espacio libre ${cuando} alcanza para ${alumnos}.`;
    case 'HORARIO_BLOQUEADO':
      return `Todos los ${espacios} están ocupados ${cuando}.`;
    case 'CONTIGUEDAD_NO_ALCANZADA':
      return `Hay lugar libre ${cuando}, pero no en ${espacios} contiguos para ${alumnos}.`;
    case 'SIN_HORARIOS_DEFINIDOS':
      return 'La sección no tiene horario: cárgalo para que se le pueda asignar aula.';
    case 'SIN_ESPACIOS_DISPONIBLES':
      return `No hay ${espacios} registrados en el campus.`;
    default:
      return descripcion;
  }
}

/**
 * Acción concreta para una sección escalada por software faltante: qué falta, a qué hora debe
 * estar libre el laboratorio y para cuántos alumnos. `null` si el motivo es de otro tipo.
 */
export function accionSoftwareFaltante(escalada: {
  motivoEscalamiento: string | null;
  seccion: {
    alumnosMatriculados: number;
    horarios?: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[];
  };
}): string | null {
  if (describirMotivoEscalamiento(escalada.motivoEscalamiento).codigo !== 'SOFTWARE_FALTANTE') {
    return null;
  }
  const falta = softwareFaltanteDeMotivo(escalada.motivoEscalamiento);
  const programas =
    falta.length === 0
      ? 'el software que pide la sección'
      : falta.length === 1
        ? falta[0]
        : `${falta.slice(0, -1).join(', ')} y ${falta[falta.length - 1]}`;
  const pronombre = falta.length > 1 ? 'los' : 'lo';
  const horarios = escalada.seccion.horarios ?? [];
  const cuando = horarios.length > 0 ? textoFranjas(horarios) : 'a la hora de la sección';
  const alumnos = escalada.seccion.alumnosMatriculados;
  return (
    `Falta ${programas}. Pide a Jefatura que ${pronombre} instale en un laboratorio libre ` +
    `${cuando} (${alumnos} ${alumnos === 1 ? 'alumno' : 'alumnos'}) y luego pulsa Reintentar.`
  );
}

/** Texto de espera de una importación grande, con el avance cuando ya se conoce (Issue 1.19). */
export function textoAvanceImportacion(
  avance: { procesadas: number; total: number } | null,
): string {
  if (!avance || avance.total === 0) {
    return 'Importando. Puede tardar unos minutos; no cierres esta pantalla.';
  }
  return `Procesando ${avance.procesadas} de ${avance.total} filas. No cierres esta pantalla.`;
}
