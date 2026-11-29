import PDFDocument from 'pdfkit';
import { RolCuenta } from '@prisma/client';

/**
 * P-01 (§9.2 de Coordinación): plantilla común de los documentos que exporta el SAIE. Cabecera
 * institucional, bloque de datos «Etiqueta : valor» y pie con «Página X de Y». Se genera en el
 * servidor para que el documento se vea igual en cualquier equipo. Blanco y negro, una sola
 * familia (Inter) y sin datos personales: solo el rol que lo generó.
 */

export const INSTITUCION = {
  universidad: 'UNIVERSIDAD NACIONAL MAYOR DE SAN MARCOS',
  facultad: 'Facultad de Ingeniería de Sistemas e Informática',
  sistema: 'Sistema de Asignación Inteligente de Espacios',
} as const;

export const ROL_EMISOR: Record<RolCuenta, string> = {
  [RolCuenta.COORDINACION_ACADEMICA]: 'Coordinación Académica',
  [RolCuenta.JEFATURA_LABORATORIOS]: 'Jefatura de Laboratorios',
  [RolCuenta.DOCENTE]: 'Docente',
  [RolCuenta.ALUMNO]: 'Alumno',
};

/** Nombres de las fuentes registradas en el documento. */
export const FUENTE = {
  normal: 'saie-normal',
  media: 'saie-media',
  negrita: 'saie-negrita',
} as const;

export const COLOR = {
  texto: '#000000',
  secundario: '#444444',
  borde: '#000000',
  cabeceraTabla: '#E3E3E3',
} as const;

/** A4 vertical, en puntos. El margen inferior deja sitio al pie. */
export const MARGEN = { arriba: 40, lados: 40, abajo: 54 } as const;

function rutaInter(peso: 400 | 600 | 700): string | null {
  try {
    return require.resolve(`@fontsource/inter/files/inter-latin-${peso}-normal.woff`);
  } catch {
    return null;
  }
}

/** Crea el documento con Inter registrada (o Helvetica, si el paquete de la fuente faltara). */
export function crearDocumento(titulo: string): PDFKit.PDFDocument {
  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: MARGEN.arriba,
      bottom: MARGEN.abajo,
      left: MARGEN.lados,
      right: MARGEN.lados,
    },
    bufferPages: true,
    info: { Title: titulo, Author: 'SAIE', Creator: INSTITUCION.sistema },
    lang: 'es-PE',
  });
  const normal = rutaInter(400);
  const media = rutaInter(600);
  const negrita = rutaInter(700);
  doc.registerFont(FUENTE.normal, normal ?? 'Helvetica');
  doc.registerFont(FUENTE.media, media ?? 'Helvetica-Bold');
  doc.registerFont(FUENTE.negrita, negrita ?? 'Helvetica-Bold');
  doc.font(FUENTE.normal).fillColor(COLOR.texto);
  return doc;
}

/** Ancho útil de la página. */
export function anchoUtil(doc: PDFKit.PDFDocument): number {
  return doc.page.width - MARGEN.lados * 2;
}

/** Última coordenada Y en la que todavía cabe contenido. */
export function limiteInferior(doc: PDFKit.PDFDocument): number {
  return doc.page.height - MARGEN.abajo;
}

/**
 * Cabecera de la primera página. Sin escudo: no hay un archivo oficial del escudo en el
 * repositorio, así que la cabecera es solo texto.
 */
export function dibujarCabecera(doc: PDFKit.PDFDocument, titulo: string): void {
  const x = MARGEN.lados;
  const ancho = anchoUtil(doc);
  const y = MARGEN.arriba;
  doc.font(FUENTE.negrita).fontSize(10).fillColor(COLOR.texto);
  doc.text(INSTITUCION.universidad, x, y, { width: ancho - 60, lineBreak: false });
  doc.font(FUENTE.normal).fontSize(9);
  doc.text(INSTITUCION.facultad, x, y + 14, { width: ancho - 60, lineBreak: false });
  doc.fillColor(COLOR.secundario);
  doc.text(INSTITUCION.sistema, x, y + 26, { width: ancho - 60, lineBreak: false });
  doc.font(FUENTE.negrita).fontSize(12).fillColor(COLOR.texto);
  doc.text('SAIE', x + ancho - 60, y, { width: 60, align: 'right', lineBreak: false });
  const yLinea = y + 44;
  doc
    .moveTo(x, yLinea)
    .lineTo(x + ancho, yLinea)
    .lineWidth(0.75)
    .strokeColor(COLOR.borde)
    .stroke();
  doc.font(FUENTE.negrita).fontSize(14).fillColor(COLOR.texto);
  doc.text(titulo.toLocaleUpperCase('es'), x, yLinea + 16, { width: ancho, align: 'center' });
  doc.y = yLinea + 44;
}

/** Bloque «Etiqueta : valor», como el del reporte del SUM. */
export function dibujarDatos(doc: PDFKit.PDFDocument, datos: [string, string][]): void {
  const x = MARGEN.lados;
  const anchoEtiqueta = 120;
  const anchoValor = anchoUtil(doc) - anchoEtiqueta - 10;
  let y = doc.y;
  doc.fontSize(9).fillColor(COLOR.texto);
  for (const [etiqueta, valor] of datos) {
    doc.font(FUENTE.media).text(etiqueta, x, y, { width: anchoEtiqueta, lineBreak: false });
    doc.font(FUENTE.normal).text(':', x + anchoEtiqueta, y, { lineBreak: false });
    doc.text(valor, x + anchoEtiqueta + 10, y, { width: anchoValor });
    y = Math.max(doc.y, y + 13);
  }
  doc.y = y + 10;
}

/**
 * Al cerrar el documento: en las páginas 2 en adelante, una línea de referencia arriba; en
 * todas, el pie con el texto común y «Página X de Y».
 */
export function cerrarPaginas(doc: PDFKit.PDFDocument, referencia: string, pie: string): void {
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    const x = MARGEN.lados;
    const ancho = anchoUtil(doc);
    // El pie va por debajo del margen inferior: sin esto, PDFKit abriría otra página.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    if (i > start) {
      doc.font(FUENTE.normal).fontSize(8).fillColor(COLOR.secundario);
      doc.text(referencia, x, MARGEN.arriba - 22, { width: ancho, lineBreak: false });
    }
    const yPie = doc.page.height - MARGEN.abajo + 16;
    doc
      .moveTo(x, yPie - 6)
      .lineTo(x + ancho, yPie - 6)
      .lineWidth(0.5)
      .strokeColor(COLOR.borde)
      .stroke();
    doc.font(FUENTE.normal).fontSize(8).fillColor(COLOR.texto);
    doc.text(pie, x, yPie, { width: ancho - 90, lineBreak: false });
    doc.text(`Página ${i - start + 1} de ${count}`, x + ancho - 90, yPie, {
      width: 90,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = margenInferior;
  }
}

/** Termina el documento y devuelve sus bytes. */
export function aBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = [];
    doc.on('data', (parte: Buffer) => partes.push(parte));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    doc.end();
  });
}

/** «29/11/2026 09:37» en hora de Lima. */
export function fechaHoraLima(fecha: Date): string {
  const partes = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(fecha);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('day')}/${valor('month')}/${valor('year')} ${valor('hour')}:${valor('minute')}`;
}
