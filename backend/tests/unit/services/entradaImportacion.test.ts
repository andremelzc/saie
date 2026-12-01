import ExcelJS from 'exceljs';
import {
  completarMatriculas,
  leerContexto,
  leerEnvio,
  leerTablaTexto,
  leerXlsx,
  prepararTablaXlsx,
} from '../../../src/services/entradaImportacion.service';

async function xlsx(hojas: Record<string, unknown[][]>): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  for (const [nombre, filas] of Object.entries(hojas)) {
    const hoja = libro.addWorksheet(nombre);
    filas.forEach((f) => hoja.addRow(f));
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}

describe('leerContexto', () => {
  it('usa agregar y json por defecto', () => {
    expect(leerContexto([], {})).toEqual({
      modo: 'agregar',
      origen: 'json',
      nombreArchivo: null,
      columnas: null,
    });
  });

  it('un cuerpo de texto es csv y toma modo y archivo de la consulta', () => {
    expect(leerContexto('a,b', { modo: 'SINCRONIZAR', nombreArchivo: ' x.csv ' })).toMatchObject({
      modo: 'sincronizar',
      origen: 'csv',
      nombreArchivo: 'x.csv',
    });
  });

  it('un cuerpo con tabla es origen texto; el cuerpo prevalece sobre la consulta', () => {
    const c = leerContexto({ tabla: {}, modo: 'agregar' }, { modo: 'sincronizar' });
    expect(c.origen).toBe('texto');
    expect(c.modo).toBe('agregar');
  });

  it('solo conserva columnas con texto cuando el origen es xlsx', () => {
    const cuerpo = { origen: 'xlsx', columnas: { codigo: 'Cod', nombre: '', x: 3 } };
    expect(leerContexto(cuerpo, {}).columnas).toEqual({ codigo: 'Cod' });
    expect(leerContexto({ ...cuerpo, origen: 'csv' }, {}).columnas).toBeNull();
    expect(leerContexto({ origen: 'xlsx', columnas: [] }, {}).columnas).toBeNull();
  });

  it('400 con modo u origen inválidos', () => {
    expect(() => leerContexto({ modo: 'borrar' }, {})).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => leerContexto({ origen: 'word' }, {})).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });
});

describe('completarMatriculas', () => {
  it('devuelve las mismas filas si ninguna está incompleta, sin consultar', async () => {
    const prisma = { alumno: { findMany: jest.fn() }, periodo: { findFirst: jest.fn() } } as any;
    const filas = [{ nombre: 'A', correo: 'a@u.edu', periodo: '2026-2' }];
    expect(await completarMatriculas(filas, prisma)).toBe(filas);
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
  });

  it('completa nombre, correo y periodo vigente desde la base', async () => {
    const prisma = {
      alumno: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ codigo: '20200001', nombre: 'Ana', correo: 'ana@u.edu' }]),
      },
      periodo: { findFirst: jest.fn().mockResolvedValue({ codigo: '2026-2' }) },
    } as any;
    const filas = [
      { codigoAlumno: '20200001', codigoCurso: 'C1' },
      { codigoAlumno: '99999999' },
      null,
      'texto',
    ];
    const r = (await completarMatriculas(filas, prisma)) as any[];
    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { codigo: { in: ['20200001', '99999999'] } } }),
    );
    expect(r[0]).toMatchObject({ nombre: 'Ana', correo: 'ana@u.edu', periodo: '2026-2' });
    // Sin alumno en la base el campo queda vacío para que el validador lo señale.
    expect(r[1]).toMatchObject({ nombre: '', correo: '', periodo: '2026-2' });
    expect(r[2]).toBeNull();
    expect(r[3]).toBe('texto');
  });

  it('no busca alumnos ni periodo si solo falta lo que no requiere consulta', async () => {
    const prisma = {
      alumno: { findMany: jest.fn() },
      periodo: { findFirst: jest.fn().mockResolvedValue(null) },
    } as any;
    const r = (await completarMatriculas(
      [{ nombre: 'A', correo: 'a@u.edu', periodo: '' }],
      prisma,
    )) as any[];
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
    expect(r[0].periodo).toBe('');
  });
});

describe('leerEnvio', () => {
  it('lee contexto y filas; completa solo las matrículas', async () => {
    const prisma = {
      alumno: { findMany: jest.fn().mockResolvedValue([]) },
      periodo: { findFirst: jest.fn().mockResolvedValue({ codigo: '2026-2' }) },
    } as any;
    const filas = [{ codigoAlumno: '20200001' }];
    const r = await leerEnvio('matriculas', filas, {}, prisma);
    expect(r.contexto.origen).toBe('json');
    expect((r.filas as any[])[0].periodo).toBe('2026-2');
    const d = await leerEnvio('docentes', [{ codigo: 'D1' }], {}, prisma);
    expect(d.filas).toEqual([{ codigo: 'D1' }]);
  });

  it('400 si el cuerpo no se reconoce', async () => {
    await expect(leerEnvio('docentes', 5, {}, {} as any)).rejects.toMatchObject({ status: 400 });
  });
});

describe('leerXlsx', () => {
  it('lee la primera hoja con datos, encabezados únicos y celdas como texto', async () => {
    const buf = await xlsx({
      Vacia: [],
      Datos: [
        ['Código', '', 'Código'],
        ['1', new Date(Date.UTC(2026, 2, 5)), new Date(Date.UTC(1899, 11, 30, 8, 5))],
        [],
        [null, null, null],
        [{ formula: '1+1', result: 2 }, { richText: [{ text: 'hola ' }, { text: 'mundo' }] }, 'x'],
      ],
    });
    const r = await leerXlsx(buf);
    expect(r.hojas).toEqual(['Vacia', 'Datos']);
    expect(r.hoja).toBe('Datos');
    expect(r.encabezados).toEqual(['Código', 'Columna 2', 'Código (2)']);
    expect(r.filas).toEqual([
      ['1', '2026-03-05', '08:05'],
      ['2', 'hola mundo', 'x'],
    ]);
  });

  it('usa la hoja pedida y 400 si no existe', async () => {
    const buf = await xlsx({ A: [['a'], ['1']], B: [['b'], ['2']] });
    expect((await leerXlsx(buf, 'B')).filas).toEqual([['2']]);
    await expect(leerXlsx(buf, 'Z')).rejects.toMatchObject({ status: 400 });
  });

  it('una hoja sin filas devuelve encabezados vacíos', async () => {
    const r = await leerXlsx(await xlsx({ Sola: [] }));
    expect(r).toEqual({ hojas: ['Sola'], hoja: 'Sola', encabezados: [], filas: [] });
  });

  it('400 si el archivo no es un xlsx o no tiene hojas', async () => {
    await expect(leerXlsx(Buffer.from('no es excel'))).rejects.toMatchObject({ status: 400 });
    const libro = new ExcelJS.Workbook();
    const vacio = Buffer.from(await libro.xlsx.writeBuffer());
    await expect(leerXlsx(vacio)).rejects.toMatchObject({ status: 400 });
  });
});

describe('leerTablaTexto', () => {
  it('detecta coma, punto y coma y tabulador, quita BOM y rellena columnas', () => {
    expect(leerTablaTexto('﻿a,b\n1,2\n3').filas).toEqual([
      ['1', '2'],
      ['3', ''],
    ]);
    expect(leerTablaTexto('a;b\n1;2').encabezados).toEqual(['a', 'b']);
    expect(leerTablaTexto('a\tb\n1\t2').filas).toEqual([['1', '2']]);
  });

  it('nombra encabezados vacíos y repetidos', () => {
    expect(leerTablaTexto('a,,a\n1,2,3').encabezados).toEqual(['a', 'Columna 2', 'a (2)']);
  });

  it('un texto sin datos devuelve una tabla vacía', () => {
    expect(leerTablaTexto('\n\n')).toEqual({ hojas: [], hoja: '', encabezados: [], filas: [] });
    expect(leerTablaTexto(',,\n')).toEqual({ hojas: [], hoja: '', encabezados: [], filas: [] });
  });

  it('400 con un CSV mal formado', () => {
    expect(() => leerTablaTexto('a,b\n"1,2\n')).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('prepararTablaXlsx', () => {
  it('para texto sugiere columnas por nombre y no consulta las guardadas', async () => {
    const prisma = { mapeoColumnasImportacion: { findUnique: jest.fn() } } as any;
    const r = await prepararTablaXlsx('docentes', 'codigo,nombre\nD1,Luis', undefined, prisma);
    expect(prisma.mapeoColumnasImportacion.findUnique).not.toHaveBeenCalled();
    expect(r.encabezados).toEqual(['codigo', 'nombre']);
    expect(r.columnasRecordadas).toBe(false);
    expect(r.campos.length).toBeGreaterThan(0);
    expect(r.campos[0]).toEqual({
      campo: expect.any(String),
      etiqueta: expect.any(String),
      requerido: expect.any(Boolean),
    });
    expect(r.columnasSugeridas.codigoDocente).toBe('codigo');
  });

  it('para Excel usa la correspondencia guardada si sus encabezados siguen en el archivo', async () => {
    const prisma = {
      mapeoColumnasImportacion: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ columnas: { codigoDocente: 'Clave', nombre: 'Ya no' } }),
      },
    } as any;
    const buf = await xlsx({
      H: [
        ['Clave', 'Otro'],
        ['D1', 'Luis'],
      ],
    });
    const r = await prepararTablaXlsx('docentes', buf, undefined, prisma);
    expect(r.columnasRecordadas).toBe(true);
    expect(r.columnasSugeridas).toEqual({ codigoDocente: 'Clave' });
    expect(r.filas).toEqual([['D1', 'Luis']]);
  });

  it('para Excel sin correspondencia guardada sugiere por nombre', async () => {
    const prisma = {
      mapeoColumnasImportacion: { findUnique: jest.fn().mockResolvedValue(null) },
    } as any;
    const buf = await xlsx({
      H: [
        ['codigo', 'nombre'],
        ['D1', 'Luis'],
      ],
    });
    const r = await prepararTablaXlsx('docentes', buf, 'H', prisma);
    expect(r.columnasRecordadas).toBe(false);
    expect(r.columnasSugeridas.codigoDocente).toBe('codigo');
  });
});
