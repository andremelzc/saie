/**
 * Genera un libro de carga de EJEMPLO (Excel, una hoja por tabla) a partir del reporte de
 * programación y del reporte de matriculados: las mismas filas que el asistente importaría de esos
 * PDF, en la plantilla del libro de carga. Sirve para probar la importación por Excel con datos que
 * cuadran entre sí.
 *
 * Lee la base local (solo lectura) para completar lo que los PDF no traen: el correo y el
 * departamento de los docentes y el software de los laboratorios. Sin base, quedan vacíos.
 *
 * Uso (desde backend/):
 *   DATABASE_URL=<base local> npx tsx scripts/generarLibroCarga.ts \
 *     ../demo/2026-2/reporte_programacion_2026-2.pdf \
 *     ../demo/2026-2/reporte_matriculados_2026-2.pdf \
 *     ../demo/2026-2/libro_carga_2026-2.xlsx
 */
import { readFileSync } from 'fs';
import ExcelJS from 'exceljs';
import { PrismaClient } from '@prisma/client';
import { extraerLineas, filasDelReporte, interpretarReporte } from '../src/services/pdfSum.service';
import {
  filasDeMatriculados,
  interpretarMatriculados,
} from '../src/services/pdfMatriculas.service';
import { HOJA_DE, ORDEN_LIBRO, plantillaLibroCarga } from '../src/services/libroCarga.service';
import type { TablaImportacionDTO, TipoImportacion } from '../src/types/importacion';

const [, , programacion, matriculados, salida] = process.argv;
if (!programacion || !matriculados || !salida) {
  console.error(
    'Uso: tsx scripts/generarLibroCarga.ts <programación.pdf> <matriculados.pdf> <salida.xlsx>',
  );
  process.exit(1);
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const sum = await filasDelReporte(
      interpretarReporte(await extraerLineas(readFileSync(programacion))),
      prisma,
    );
    const mat = await filasDeMatriculados(
      interpretarMatriculados(await extraerLineas(readFileSync(matriculados))),
      prisma,
    );
    const tablas: Record<TipoImportacion, TablaImportacionDTO> = {
      ...sum.tablas,
      matriculas: mat.tabla,
    };

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load((await plantillaLibroCarga()) as unknown as ExcelJS.Buffer);
    for (const tipo of ORDEN_LIBRO) {
      const hoja = libro.getWorksheet(HOJA_DE[tipo])!;
      // Fuera las filas de ejemplo; las columnas son las de la plantilla, en su orden.
      // (De una en una: `spliceRows` con varias deja filas cuando la hoja viene de un archivo.)
      while (hoja.rowCount > 1) hoja.spliceRows(hoja.rowCount, 1);
      const encabezados = (hoja.getRow(1).values as unknown[]).slice(1).map(String);
      const tabla = tablas[tipo];
      for (const fila of tabla.filas) {
        hoja.addRow(
          encabezados.map((e) => {
            const i = tabla.encabezados.indexOf(e);
            return i >= 0 ? fila[i] : '';
          }),
        );
      }
    }
    await libro.xlsx.writeFile(salida);
    console.log(
      ORDEN_LIBRO.map((t) => `${HOJA_DE[t]}: ${tablas[t].filas.length}`).join(' · '),
      `→ ${salida}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
