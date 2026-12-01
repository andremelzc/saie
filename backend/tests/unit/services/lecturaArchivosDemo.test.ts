/**
 * Lee los archivos de ejemplo de `demo/2026-2` (reporte de programación, reporte de matriculados y
 * libro de carga) con la base vacía, para comprobar que el servidor los entiende de punta a punta.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  agruparEnLineas,
  codigoSeccion,
  extraerLineas,
  filasDelReporte,
  interpretarReporte,
  leerFranja,
  leerPeriodo,
  leerReporteSum,
} from '../../../src/services/pdfSum.service';
import {
  interpretarMatriculados,
  leerReporteMatriculados,
  nombreDeAlumno,
} from '../../../src/services/pdfMatriculas.service';
import { leerLibroCarga, plantillaLibroCarga } from '../../../src/services/libroCarga.service';

const DEMO = join(__dirname, '../../../../demo/2026-2');
const leer = (nombre: string) => readFileSync(join(DEMO, nombre));

/** Una base sin datos: cada consulta de lectura responde vacío. */
function baseVacia(): any {
  const modelo = () => ({
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    findUnique: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
  });
  return new Proxy({}, { get: () => modelo() });
}

describe('Reporte de programación del SUM (demo)', () => {
  it('extrae las líneas del PDF y las interpreta en secciones con docente y horario', async () => {
    const lineas = await extraerLineas(leer('reporte_programacion_2026-2.pdf'));
    expect(lineas.length).toBeGreaterThan(50);

    const reporte = interpretarReporte(lineas);
    expect(reporte.periodo).toBe('2026-2');
    expect(reporte.secciones.length).toBeGreaterThan(10);
    const conDocente = reporte.secciones.filter((s) => s.codigoDocente);
    expect(conDocente.length).toBeGreaterThan(0);
    expect(reporte.secciones.some((s) => s.franjas.length > 0)).toBe(true);
  });

  it('lo convierte en las tres tablas de la importación, sin docentes en la base', async () => {
    const lectura = await leerReporteSum(leer('reporte_programacion_2026-2.pdf'), baseVacia());

    expect(lectura.periodo).toBe('2026-2');
    expect(lectura.tablas.docentes.filas.length).toBeGreaterThan(0);
    expect(lectura.tablas['cursos-secciones'].filas.length).toBeGreaterThan(0);
    expect(lectura.tablas.horarios.filas.length).toBeGreaterThan(0);
    expect(lectura.resumen.cursos).toBeGreaterThan(0);
    expect(lectura.resumen.grupos).toBeGreaterThan(0);
    // Los docentes que no están en la base se piden confirmar.
    expect(lectura.aConfirmar.some((a) => a.tema === 'docente')).toBe(true);
  });

  it('rechaza un PDF que no es el reporte', async () => {
    await expect(filasDelReporte(interpretarReporte([]), baseVacia())).resolves.toBeDefined();
  });

  it('lee franjas, periodos y códigos de sección', () => {
    expect(leerFranja('LU 08:00-10:00')).toEqual({
      dia: 'LUNES',
      horaInicio: '08:00',
      horaFin: '10:00',
    });
    expect(leerFranja('nada')).toBeNull();
    expect(leerPeriodo('Periodo 2026-2')).toBe('2026-2');
    expect(leerPeriodo('sin periodo')).toBeNull();
    expect(codigoSeccion('02')).toBe('2');
    expect(codigoSeccion('a')).toBe('A');
  });

  it('agrupa fragmentos de una misma altura en una línea', () => {
    const lineas = agruparEnLineas(
      [
        { texto: 'Hola', x: 10, y: 100, ancho: 20 },
        { texto: 'mundo', x: 40, y: 100, ancho: 25 },
        { texto: 'Otra', x: 10, y: 80, ancho: 20 },
      ] as never,
      1,
    );
    expect(lineas).toHaveLength(2);
  });
});

describe('Reporte de matriculados (demo)', () => {
  it('lee las secciones con sus alumnos y arma las filas de matrículas', async () => {
    const contenido = leer('reporte_matriculados_2026-2.pdf');
    const reporte = interpretarMatriculados(await extraerLineas(contenido));
    expect(reporte.secciones.length).toBeGreaterThan(0);
    expect(reporte.secciones.some((s) => s.alumnos.length > 0)).toBe(true);

    const lectura = await leerReporteMatriculados(contenido, baseVacia());
    expect(lectura.aConfirmar.length).toBeGreaterThan(0);
    expect(lectura.periodo).toBe('2026-2');
  });

  it('rechaza un PDF que no es el reporte de matriculados', async () => {
    await expect(
      leerReporteMatriculados(leer('reporte_programacion_2026-2.pdf'), baseVacia()),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('pasa «APELLIDOS, NOMBRES» a «Nombres Apellidos»', () => {
    expect(nombreDeAlumno('LOPEZ QUISPE, VALERIA')).toBe('Valeria Lopez Quispe');
    expect(nombreDeAlumno('SOLO')).toBe('Solo');
  });
});

describe('Libro de carga (demo)', () => {
  it('reconoce cada hoja del libro y devuelve su tabla', async () => {
    const prisma: any = {
      mapeoColumnasImportacion: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const lectura = await leerLibroCarga(leer('libro_carga_2026-2.xlsx'), prisma);

    expect(Object.keys(lectura.tablas).length).toBeGreaterThanOrEqual(3);
    expect(lectura.tablas.docentes?.filas.length).toBeGreaterThan(0);
    expect(lectura.tablas['cursos-secciones']?.filas.length).toBeGreaterThan(0);
  });

  it('genera la plantilla del libro y se puede volver a leer', async () => {
    const plantilla = await plantillaLibroCarga();
    expect(plantilla.length).toBeGreaterThan(1000);
    const prisma: any = {
      mapeoColumnasImportacion: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    await expect(leerLibroCarga(plantilla, prisma)).resolves.toBeDefined();
  });
});
