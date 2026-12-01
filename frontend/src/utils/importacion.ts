import type { AConfirmarPdfSumDTO } from '../types/admin';
import { PARAMS_SECCIONES, RUTAS, rutaDatosAcademicos } from '../config/rutas';
import type {
  AvisoEstadoPeriodoDTO,
  LoteImportacionDTO,
  ModoImportacion,
  OrigenImportacion,
  TipoImportacion,
} from '../types/admin';
import { plural } from './texto';

/**
 * Textos de “Datos académicos” (DA-01, DA-05, A-02, §8 de Coordinación): nombres de cada tipo de
 * carga, del modo y del origen, y el resumen de un lote del historial.
 */

/** Tipos de carga en el orden del menú “Importar ▾”: de la más frecuente a la menos (§8.3). */
export const TIPOS_CARGA: {
  tipo: TipoImportacion;
  titulo: string;
  descripcion: string;
}[] = [
  { tipo: 'matriculas', titulo: 'Matrículas', descripcion: 'Alumnos matriculados por sección.' },
  {
    tipo: 'cursos-secciones',
    titulo: 'Cursos y secciones',
    descripcion: 'Cursos del periodo, sus secciones y el tipo de aula.',
  },
  { tipo: 'horarios', titulo: 'Horarios', descripcion: 'Día y hora de cada sección.' },
  { tipo: 'docentes', titulo: 'Docentes', descripcion: 'Docentes y sus cuentas de acceso.' },
];

export function tituloTipoCarga(tipo: TipoImportacion): string {
  return TIPOS_CARGA.find((t) => t.tipo === tipo)?.titulo ?? tipo;
}

export const ETIQUETA_MODO: Record<ModoImportacion, string> = {
  agregar: 'Agregar y actualizar',
  sincronizar: 'Sincronizar con el archivo',
};

export const ETIQUETA_ORIGEN: Record<OrigenImportacion, string> = {
  csv: 'CSV',
  xlsx: 'Excel',
  texto: 'Lista pegada',
  json: 'Sistema',
  pdf: 'Reporte del SUM (PDF)',
};

/**
 * Resumen de un lote: “12 nuevas · 3 actualizadas · 2 retiradas”, o los errores si no se guardó.
 * Las cifras salen de los cambios aplicados (`entidad.accion`).
 */
export function resumirLote(lote: LoteImportacionDTO): string {
  if (lote.resultado === 'RECHAZADA') {
    return `No se guardó nada · ${plural(lote.cantidadErrores, 'error', 'errores')}`;
  }
  let nuevas = 0;
  let actualizadas = 0;
  let retiradas = 0;
  for (const [clave, n] of Object.entries(lote.resumen)) {
    const accion = clave.split('.')[1];
    if (accion === 'crear') nuevas += n;
    else if (accion === 'actualizar') actualizadas += n;
    else retiradas += n;
  }
  const partes = [
    nuevas > 0 ? plural(nuevas, 'nueva', 'nuevas') : null,
    actualizadas > 0 ? plural(actualizadas, 'actualizada', 'actualizadas') : null,
    retiradas > 0 ? plural(retiradas, 'retirada', 'retiradas') : null,
    lote.cantidadErrores > 0 ? plural(lote.cantidadErrores, 'error', 'errores') : null,
  ].filter((p): p is string => p !== null);
  if (partes.length > 0) return partes.join(' · ');
  return lote.modo === null ? plural(lote.filasAceptadas, 'fila', 'filas') : 'Sin cambios';
}

/** A-03: filtros de Secciones que no son un estado sino lo que le falta a la sección. */
const PENDIENTES_SECCION = new Set(['SIN_DOCENTE', 'SIN_MATRICULAS', 'LABORATORIO_SIN_SOFTWARE']);

/** A-03 / A-05: adónde lleva cada aviso del estado del periodo: a su lista ya filtrada. */
export function enlaceDeAviso(aviso: AvisoEstadoPeriodoDTO): string | null {
  const { pestana, valor } = aviso.filtro;
  if (pestana === 'docentes' || pestana === 'alumnos') {
    return rutaDatosAcademicos(pestana, valor && valor !== 'TODOS' ? { cuenta: valor } : {});
  }
  if (valor === 'SIN_HORARIO')
    return `${RUTAS.seccionesAdmin}?${PARAMS_SECCIONES.estado}=SIN_HORARIO`;
  if (PENDIENTES_SECCION.has(valor)) {
    return `${RUTAS.seccionesAdmin}?${PARAMS_SECCIONES.pendiente}=${valor}`;
  }
  return RUTAS.seccionesAdmin;
}

/** Descarga los errores de una importación como CSV (“fila,error”). */
export function descargarErroresCsv(nombre: string, errores: string[]): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const filas = errores.map((error) => {
    const fila = /^Fila (\d+)/.exec(error)?.[1] ?? '';
    return `"${fila}","${error.replaceAll('"', '""')}"`;
  });
  const contenido = ['fila,error', ...filas].join('\n');
  const blob = new Blob([String.fromCharCode(0xfeff) + contenido], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `errores-${nombre}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Revocar en el siguiente ciclo: algunos navegadores cancelan la descarga si se revoca antes.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * DA-04 / §8.6 A, “A confirmar” de los PDF del SUM: lo que solo informa (no hay nada que
 * decidir); el resto conviene revisarlo antes de importar.
 */
export const TEMAS_INFORMATIVOS = new Set<AConfirmarPdfSumDTO['tema']>([
  'matriculas',
  'aula',
  'alumnos',
  'hojas',
]);

/** Los casos que conviene revisar (sin contar los informativos): el número de la pestaña. */
export const casosPorRevisar = (aConfirmar: AConfirmarPdfSumDTO[]) =>
  aConfirmar
    .filter((a) => !TEMAS_INFORMATIVOS.has(a.tema))
    .reduce((n, a) => n + a.detalle.length, 0);
