import { RolCuenta, TipoEspacio } from '@prisma/client';
import type { ReporteAsignacionesDTO, ReporteSeccionDTO } from '../types/auditoria';
import {
  aBuffer,
  anchoUtil,
  cerrarPaginas,
  COLOR,
  crearDocumento,
  dibujarCabecera,
  dibujarDatos,
  fechaHoraLima,
  FUENTE,
  INSTITUCION,
  limiteInferior,
  MARGEN,
  ROL_EMISOR,
} from '../lib/documentoPdf';
import { formatearEspacio, formatearEspacios } from '../lib/formatoEspacio';
import { formatearNombre, formatearSeccion } from '../lib/formatoNombre';
import { grupoDeSeccion } from '../lib/clasesAgrupadas';
import { nombreDia } from '../lib/horario';

/**
 * P-01 — GET /api/v1/admin/reporte.pdf[?periodo=]
 *
 * El Informe de salones como documento institucional: cabecera, bloque de datos, una tabla por
 * ciclo del plan de estudios (como el reporte del SUM) con bordes, “SIN AULA” en negrita y
 * “Página X de Y”. Si ningún curso tiene ciclo cargado, se agrupa por tipo de espacio.
 */

const TITULO = 'Cuadro de asignación de aulas';

type Alineacion = 'left' | 'center' | 'right';

interface Columna {
  titulo: string;
  ancho: number;
  alinear?: Alineacion;
}

interface Linea {
  texto: string;
  fuente?: string;
  tamano?: number;
  color?: string;
}

type Celda = Linea[];

interface GrupoTabla {
  titulo: string;
  detalle: string;
  filas: Celda[][];
}

const TAMANO = 8;
const RELLENO_X = 4;
const RELLENO_Y = 3;

function prepararLinea(doc: PDFKit.PDFDocument, linea: Linea): void {
  doc
    .font(linea.fuente ?? FUENTE.normal)
    .fontSize(linea.tamano ?? TAMANO)
    .fillColor(linea.color ?? COLOR.texto);
}

function altoCelda(doc: PDFKit.PDFDocument, celda: Celda, ancho: number): number {
  let alto = 0;
  for (const linea of celda) {
    prepararLinea(doc, linea);
    alto += doc.heightOfString(linea.texto, { width: ancho - RELLENO_X * 2 });
  }
  return alto + RELLENO_Y * 2;
}

function altoFila(doc: PDFKit.PDFDocument, columnas: Columna[], fila: Celda[]): number {
  return Math.max(...fila.map((celda, i) => altoCelda(doc, celda, columnas[i].ancho)));
}

function dibujarFila(
  doc: PDFKit.PDFDocument,
  columnas: Columna[],
  fila: Celda[],
  y: number,
  fondo?: string,
): number {
  const alto = altoFila(doc, columnas, fila);
  let x = MARGEN.lados;
  fila.forEach((celda, i) => {
    const { ancho, alinear = 'left' } = columnas[i];
    if (fondo) doc.rect(x, y, ancho, alto).fill(fondo);
    doc.rect(x, y, ancho, alto).lineWidth(0.5).strokeColor(COLOR.borde).stroke();
    let yTexto = y + RELLENO_Y;
    for (const linea of celda) {
      prepararLinea(doc, linea);
      doc.text(linea.texto, x + RELLENO_X, yTexto, {
        width: ancho - RELLENO_X * 2,
        align: alinear,
      });
      yTexto = doc.y;
    }
    x += ancho;
  });
  return y + alto;
}

function filaCabecera(columnas: Columna[]): Celda[] {
  return columnas.map((c) => [{ texto: c.titulo, fuente: FUENTE.negrita }]);
}

function dibujarTituloGrupo(doc: PDFKit.PDFDocument, grupo: GrupoTabla, y: number, sigue: boolean) {
  doc.font(FUENTE.negrita).fontSize(10).fillColor(COLOR.texto);
  doc.text(grupo.titulo, MARGEN.lados, y, { continued: true, lineBreak: false });
  doc
    .font(FUENTE.normal)
    .fontSize(9)
    .fillColor(COLOR.secundario)
    .text(sigue ? '  ·  continuación' : `  ·  ${grupo.detalle}`, { lineBreak: false });
  return y + 16;
}

/** Una tabla por grupo; si no cabe, sigue en la página siguiente repitiendo la cabecera. */
function dibujarGrupos(doc: PDFKit.PDFDocument, columnas: Columna[], grupos: GrupoTabla[]): void {
  const cabecera = filaCabecera(columnas);
  let y = doc.y;
  for (const grupo of grupos) {
    const altoCabecera = altoFila(doc, columnas, cabecera);
    const primera = grupo.filas[0] ? altoFila(doc, columnas, grupo.filas[0]) : 0;
    if (y + 16 + altoCabecera + primera > limiteInferior(doc)) {
      doc.addPage();
      y = MARGEN.arriba;
    }
    y = dibujarTituloGrupo(doc, grupo, y, false);
    y = dibujarFila(doc, columnas, cabecera, y, COLOR.cabeceraTabla);
    for (const fila of grupo.filas) {
      if (y + altoFila(doc, columnas, fila) > limiteInferior(doc)) {
        doc.addPage();
        y = dibujarTituloGrupo(doc, grupo, MARGEN.arriba, true);
        y = dibujarFila(doc, columnas, cabecera, y, COLOR.cabeceraTabla);
      }
      y = dibujarFila(doc, columnas, fila, y);
    }
    y += 14;
  }
  doc.y = y;
}

function plural(n: number, singular: string, plural = `${singular}s`): string {
  return `${n.toLocaleString('es-PE')} ${n === 1 ? singular : plural}`;
}

const ORDEN_TIPO: Record<string, number> = {
  [TipoEspacio.AULA_TEORICA]: 0,
  [TipoEspacio.LABORATORIO]: 1,
};

function compararSecciones(a: ReporteSeccionDTO, b: ReporteSeccionDTO): number {
  return (
    formatearNombre(a.nombreCurso).localeCompare(formatearNombre(b.nombreCurso), 'es') ||
    a.codigoCurso.localeCompare(b.codigoCurso, 'es') ||
    grupoDeSeccion(a.codigoSeccion).localeCompare(grupoDeSeccion(b.codigoSeccion), 'es', {
      numeric: true,
    }) ||
    (ORDEN_TIPO[a.tipoEspacioRequerido] ?? 0) - (ORDEN_TIPO[b.tipoEspacioRequerido] ?? 0)
  );
}

function celdasSeccion(s: ReporteSeccionDTO): Celda[] {
  const datoSecundario = [
    s.codigoCurso,
    ...(s.creditos != null ? [plural(s.creditos, 'crédito')] : []),
  ].join(' · ');
  const seccion: Celda = [
    { texto: formatearSeccion(s), fuente: FUENTE.media },
    { texto: datoSecundario, tamano: 7, color: COLOR.secundario },
  ];
  // A-10: el software solo se anota en los laboratorios.
  if (s.tipoEspacioRequerido === TipoEspacio.LABORATORIO && s.softwareRequerido.length > 0) {
    seccion.push({
      texto: `Software: ${s.softwareRequerido.join(', ')}`,
      tamano: 7,
      color: COLOR.secundario,
    });
  }
  return [
    seccion,
    [{ texto: s.docente ? formatearNombre(s.docente) : '—' }],
    [{ texto: String(s.alumnosMatriculados) }],
    s.aula
      ? [{ texto: formatearEspacio(s.aula) }]
      : [{ texto: 'SIN AULA', fuente: FUENTE.negrita }],
    // Una línea por franja, como las subfilas del reporte del SUM.
    [{ texto: s.horarios.length > 0 ? s.horarios.join('\n') : '—' }],
  ];
}

/** Un grupo del Informe (un ciclo o un tipo de espacio) con sus secciones ya ordenadas. */
export interface GrupoInforme {
  titulo: string;
  detalle: string;
  secciones: ReporteSeccionDTO[];
}

/**
 * Por ciclo; los cursos sin ciclo al final. Sin ningún ciclo cargado, por tipo de espacio. Lo usan
 * el PDF y el Excel (P-01), así los dos agrupan y ordenan igual.
 */
export function agruparInforme(secciones: ReporteSeccionDTO[]): GrupoInforme[] {
  const porCiclo = secciones.some((s) => s.ciclo != null);
  const grupos = new Map<
    string,
    { orden: number; titulo: string; secciones: ReporteSeccionDTO[] }
  >();
  for (const s of secciones) {
    let clave: string;
    let orden: number;
    let titulo: string;
    if (porCiclo) {
      clave = s.ciclo != null ? `ciclo-${s.ciclo}` : 'sin-ciclo';
      orden = s.ciclo ?? Number.MAX_SAFE_INTEGER;
      titulo = s.ciclo != null ? `CICLO ${s.ciclo}` : 'SIN CICLO REGISTRADO';
    } else {
      const lab = s.tipoEspacioRequerido === TipoEspacio.LABORATORIO;
      clave = lab ? 'lab' : 'teoria';
      orden = lab ? 1 : 0;
      titulo = lab ? 'LABORATORIOS' : 'AULAS TEÓRICAS';
    }
    const grupo = grupos.get(clave) ?? { orden, titulo, secciones: [] };
    grupo.secciones.push(s);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()]
    .sort((a, b) => a.orden - b.orden)
    .map((g) => {
      const sinAula = g.secciones.filter((s) => s.sinAula).length;
      return {
        titulo: g.titulo,
        detalle: [
          plural(g.secciones.length, 'sección', 'secciones'),
          ...(sinAula > 0 ? [`${sinAula} sin aula`] : []),
        ].join(' · '),
        secciones: [...g.secciones].sort(compararSecciones),
      };
    });
}

function agruparSecciones(secciones: ReporteSeccionDTO[]): GrupoTabla[] {
  return agruparInforme(secciones).map((g) => ({
    titulo: g.titulo,
    detalle: g.detalle,
    filas: g.secciones.map(celdasSeccion),
  }));
}

export function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${anio}`;
}

function gruposCambios(reporte: ReporteAsignacionesDTO): GrupoTabla[] {
  const cambios = reporte.cambiosPorFecha ?? [];
  if (cambios.length === 0) return [];
  return [
    {
      titulo: 'CAMBIOS DE UN SOLO DÍA',
      detalle: 'aprobados; el cuadro semanal no cambia',
      filas: cambios.map((c) => [
        [{ texto: `${nombreDia(c.diaSemana)} ${fechaCorta(c.fecha)}` }],
        [
          {
            texto: formatearSeccion({
              nombreCurso: c.nombreCurso,
              codigoSeccion: c.codigoSeccion,
              tipoEspacioRequerido: /-LAB$/i.test(c.codigoSeccion.trim())
                ? TipoEspacio.LABORATORIO
                : TipoEspacio.AULA_TEORICA,
            }),
            fuente: FUENTE.media,
          },
          { texto: c.codigoCurso, tamano: 7, color: COLOR.secundario },
        ],
        [{ texto: c.tipo === 'RECUPERACION' ? 'Recuperación' : 'Cambio de aula' }],
        [{ texto: `${c.horaInicio}–${c.horaFin}` }],
        c.espacios.length > 0 && !c.sinAula
          ? [{ texto: formatearEspacios(c.espacios) }]
          : [{ texto: 'SIN AULA', fuente: FUENTE.negrita }],
      ]),
    },
  ];
}

export async function generarPdfInformeSalones(
  reporte: ReporteAsignacionesDTO,
  emisor: RolCuenta,
): Promise<Buffer> {
  const doc = crearDocumento(`${TITULO} · Periodo ${reporte.periodo}`);
  const ancho = anchoUtil(doc);
  const { totales } = reporte;

  dibujarCabecera(doc, TITULO);
  dibujarDatos(doc, [
    ['Facultad', INSTITUCION.facultad.replace(/^Facultad de /, '')],
    ['Periodo académico', reporte.periodo],
    ['Generado por', ROL_EMISOR[emisor]],
    ['Fecha de emisión', `${fechaHoraLima(new Date(reporte.generadoEn))} (hora de Lima)`],
    [
      'Resumen',
      [
        plural(totales.secciones, 'sección', 'secciones'),
        `${totales.asignadas.toLocaleString('es-PE')} con aula`,
        `${totales.sinAula.toLocaleString('es-PE')} sin aula`,
        plural(totales.alumnos, 'alumno matriculado', 'alumnos matriculados'),
      ].join(' · '),
    ],
  ]);

  if (reporte.secciones.length === 0) {
    doc.font(FUENTE.normal).fontSize(10).fillColor(COLOR.texto);
    doc.text('El periodo no tiene secciones cargadas.', MARGEN.lados, doc.y, { width: ancho });
  } else {
    dibujarGrupos(
      doc,
      [
        { titulo: 'Sección', ancho: 190 },
        { titulo: 'Docente', ancho: 110 },
        { titulo: 'Alum.', ancho: 34, alinear: 'center' },
        { titulo: 'Aula', ancho: 86 },
        { titulo: 'Día y hora', ancho: ancho - 190 - 110 - 34 - 86 },
      ],
      agruparSecciones(reporte.secciones),
    );
  }

  const cambios = gruposCambios(reporte);
  if (cambios.length > 0) {
    dibujarGrupos(
      doc,
      [
        { titulo: 'Fecha', ancho: 95 },
        { titulo: 'Sección', ancho: 190 },
        { titulo: 'Tipo', ancho: 80 },
        { titulo: 'Hora', ancho: 64 },
        { titulo: 'Aula', ancho: ancho - 95 - 190 - 80 - 64 },
      ],
      cambios,
    );
  }

  cerrarPaginas(
    doc,
    `${TITULO} · Periodo ${reporte.periodo}`,
    'Documento generado por el SAIE. Los horarios están en hora de Lima.',
  );
  return aBuffer(doc);
}
