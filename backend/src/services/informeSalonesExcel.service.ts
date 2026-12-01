import ExcelJS from 'exceljs';
import { RolCuenta, TipoEspacio } from '@prisma/client';
import type { ReporteAsignacionesDTO, ReporteSeccionDTO } from '../types/auditoria';
import { fechaHoraLima, INSTITUCION, ROL_EMISOR } from '../lib/documentoPdf';
import { formatearEspacio, formatearEspacios } from '../lib/formatoEspacio';
import { formatearNombre, formatearSeccion } from '../lib/formatoNombre';
import { nombreDia } from '../lib/horario';
import { agruparInforme, fechaCorta } from './informeSalonesPdf.service';

/**
 * P-01 — GET /api/v1/admin/reporte.xlsx[?periodo=]
 *
 * El Informe de salones en Excel, con los mismos datos, columnas y agrupación que el PDF
 * (`informeSalonesPdf.service.ts`): un bloque por ciclo (o por tipo de espacio si ningún curso
 * tiene ciclo), con la sección, el docente, los alumnos, el aula y el día y hora. Para poder
 * ordenar y filtrar en la hoja, el código del curso, los créditos y el software van en columnas
 * propias en lugar de debajo del nombre, y cada franja en una línea de la misma celda.
 */

const TITULO = 'Cuadro de asignación de aulas';

const COLUMNAS: { titulo: string; ancho: number }[] = [
  { titulo: 'Sección', ancho: 42 },
  { titulo: 'Código del curso', ancho: 16 },
  { titulo: 'Créditos', ancho: 10 },
  { titulo: 'Docente', ancho: 30 },
  { titulo: 'Alumnos', ancho: 10 },
  { titulo: 'Aula', ancho: 30 },
  { titulo: 'Día y hora', ancho: 28 },
  { titulo: 'Software', ancho: 40 },
];

const COLUMNAS_CAMBIOS = ['Fecha', 'Sección', 'Código del curso', 'Tipo', 'Hora', 'Aula'];

const BORDE: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  right: { style: 'thin', color: { argb: 'FFBFBFBF' } },
};
const FONDO_CABECERA: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFEDEDED' },
};

function filaSeccion(s: ReporteSeccionDTO): (string | number | null)[] {
  return [
    formatearSeccion(s),
    s.codigoCurso,
    s.creditos,
    s.docente ? formatearNombre(s.docente) : '—',
    s.alumnosMatriculados,
    s.aula ? formatearEspacio(s.aula) : 'SIN AULA',
    s.horarios.length > 0 ? s.horarios.join('\n') : '—',
    // A-10: el software solo se anota en los laboratorios.
    s.tipoEspacioRequerido === TipoEspacio.LABORATORIO ? s.softwareRequerido.join(', ') : '',
  ];
}

function cabeceraTabla(hoja: ExcelJS.Worksheet, titulos: string[]): void {
  const fila = hoja.addRow(titulos);
  fila.font = { bold: true };
  fila.eachCell((c) => {
    c.fill = FONDO_CABECERA;
    c.border = BORDE;
  });
}

function tituloGrupo(hoja: ExcelJS.Worksheet, texto: string, columnas: number): void {
  hoja.addRow([]);
  const fila = hoja.addRow([texto]);
  fila.font = { bold: true, size: 12 };
  hoja.mergeCells(fila.number, 1, fila.number, columnas);
}

function filaDeDatos(hoja: ExcelJS.Worksheet, valores: (string | number | null)[]): ExcelJS.Row {
  const fila = hoja.addRow(valores);
  fila.alignment = { vertical: 'top', wrapText: true };
  fila.eachCell({ includeEmpty: true }, (c) => {
    c.border = BORDE;
  });
  return fila;
}

export async function generarExcelInformeSalones(
  reporte: ReporteAsignacionesDTO,
  emisor: RolCuenta,
): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'SAIE';
  libro.created = new Date(reporte.generadoEn);
  const hoja = libro.addWorksheet('Cuadro de aulas', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  hoja.columns = COLUMNAS.map((c) => ({ width: c.ancho }));

  const { totales } = reporte;
  const titulo = hoja.addRow([`${TITULO} · Periodo ${reporte.periodo}`]);
  titulo.font = { bold: true, size: 14 };
  hoja.mergeCells(titulo.number, 1, titulo.number, COLUMNAS.length);
  for (const [dato, valor] of [
    ['Facultad', INSTITUCION.facultad.replace(/^Facultad de /, '')],
    ['Periodo académico', reporte.periodo],
    ['Generado por', ROL_EMISOR[emisor]],
    ['Fecha de emisión', `${fechaHoraLima(new Date(reporte.generadoEn))} (hora de Lima)`],
    [
      'Resumen',
      `${totales.secciones} secciones · ${totales.asignadas} con aula · ${totales.sinAula} sin aula · ${totales.alumnos} alumnos matriculados`,
    ],
  ]) {
    const fila = hoja.addRow([dato, valor]);
    fila.getCell(1).font = { bold: true };
    hoja.mergeCells(fila.number, 2, fila.number, COLUMNAS.length);
  }

  if (reporte.secciones.length === 0) {
    hoja.addRow([]);
    hoja.addRow(['El periodo no tiene secciones cargadas.']);
  }
  for (const grupo of agruparInforme(reporte.secciones)) {
    tituloGrupo(hoja, `${grupo.titulo} · ${grupo.detalle}`, COLUMNAS.length);
    cabeceraTabla(
      hoja,
      COLUMNAS.map((c) => c.titulo),
    );
    for (const s of grupo.secciones) {
      const fila = filaDeDatos(hoja, filaSeccion(s));
      // “SIN AULA” en negrita, como en el PDF: se lee también en blanco y negro.
      if (!s.aula) fila.getCell(6).font = { bold: true };
    }
  }

  const cambios = reporte.cambiosPorFecha ?? [];
  if (cambios.length > 0) {
    const hojaCambios = libro.addWorksheet('Cambios de un solo día');
    hojaCambios.columns = [14, 42, 16, 16, 14, 30].map((width) => ({ width }));
    const t = hojaCambios.addRow([
      'CAMBIOS DE UN SOLO DÍA · aprobados; el cuadro semanal no cambia',
    ]);
    t.font = { bold: true, size: 12 };
    hojaCambios.mergeCells(t.number, 1, t.number, COLUMNAS_CAMBIOS.length);
    cabeceraTabla(hojaCambios, COLUMNAS_CAMBIOS);
    for (const c of cambios) {
      const sinAula = c.espacios.length === 0 || c.sinAula;
      const fila = filaDeDatos(hojaCambios, [
        `${nombreDia(c.diaSemana)} ${fechaCorta(c.fecha)}`,
        formatearSeccion({
          nombreCurso: c.nombreCurso,
          codigoSeccion: c.codigoSeccion,
          tipoEspacioRequerido: /-LAB$/i.test(c.codigoSeccion.trim())
            ? TipoEspacio.LABORATORIO
            : TipoEspacio.AULA_TEORICA,
        }),
        c.codigoCurso,
        c.tipo === 'RECUPERACION' ? 'Recuperación' : 'Cambio de aula',
        `${c.horaInicio}–${c.horaFin}`,
        sinAula ? 'SIN AULA' : formatearEspacios(c.espacios),
      ]);
      if (sinAula) fila.getCell(6).font = { bold: true };
    }
  }

  return Buffer.from(await libro.xlsx.writeBuffer());
}
