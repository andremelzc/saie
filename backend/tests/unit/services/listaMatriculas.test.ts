import {
  leerCodigos,
  ListaMatriculasSchema,
  matricularLista,
} from '../../../src/services/listaMatriculas.service';
import {
  iniciarTrabajoImportacion,
  obtenerTrabajoImportacion,
} from '../../../src/services/trabajosImportacion';

jest.mock('../../../src/services/trabajosImportacion', () => ({
  iniciarTrabajoImportacion: jest.fn(),
  obtenerTrabajoImportacion: jest.fn(),
}));

const iniciar = iniciarTrabajoImportacion as jest.Mock;
const obtener = obtenerTrabajoImportacion as jest.Mock;

const SECCION = {
  id: 'sec-1',
  codigoSeccion: '1',
  periodo: '2026-2',
  activa: true,
  curso: { codigo: 'INF101', nombre: 'Programación' },
  matriculas: [{ alumno: { codigo: '20200001', nombre: 'Ana Ya' } }],
};

function crearPrisma(seccion: unknown = SECCION, alumnos: unknown[] = []) {
  return {
    seccion: { findUnique: jest.fn().mockResolvedValue(seccion) },
    alumno: { findMany: jest.fn().mockResolvedValue(alumnos) },
  } as any;
}

function entrada(parcial: Record<string, unknown> = {}) {
  return ListaMatriculasSchema.parse({ codigos: '20200001', ...parcial });
}

beforeEach(() => {
  iniciar.mockReset();
  obtener.mockReset();
});

describe('leerCodigos', () => {
  it('toma el primer código de 8 dígitos por línea y conserva el orden sin repetidos', () => {
    const r = leerCodigos('20200001\r\n  20200002  \n\n20200001\nsin codigo\n123456789');
    expect(r.codigos).toEqual(['20200001', '20200002']);
    expect(r.invalidos).toEqual(['sin codigo', '123456789']);
  });

  it('lee varios códigos de una misma línea y acepta arreglos', () => {
    expect(leerCodigos('20200001, 20200002\t20200003').codigos).toEqual([
      '20200001',
      '20200002',
      '20200003',
    ]);
    expect(leerCodigos(['20200005', ' ', 'x'.repeat(100)])).toEqual({
      codigos: ['20200005'],
      invalidos: ['x'.repeat(80)],
    });
  });
});

describe('matricularLista', () => {
  it('404 si la sección no existe', async () => {
    await expect(matricularLista(crearPrisma(null), 'x', entrada(), null)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('409 si la sección está inactiva', async () => {
    const prisma = crearPrisma({ ...SECCION, activa: false });
    await expect(matricularLista(prisma, 'sec-1', entrada(), null)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('400 si no hay ningún código ni línea', async () => {
    const prisma = crearPrisma();
    await expect(
      matricularLista(prisma, 'sec-1', entrada({ codigos: '  \n ' }), null),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('sin códigos válidos pero con líneas inválidas no consulta alumnos', async () => {
    const prisma = crearPrisma();
    const r = await matricularLista(prisma, 'sec-1', entrada({ codigos: 'hola' }), null);
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
    expect(r).toMatchObject({ invalidos: ['hola'], seMatriculan: [], guardado: false });
  });

  it('clasifica en se matriculan, ya estaban y no existen sin guardar', async () => {
    const prisma = crearPrisma(SECCION, [
      { codigo: '20200002', nombre: 'Beto', correo: 'beto@u.edu' },
    ]);
    const r = await matricularLista(
      prisma,
      'sec-1',
      entrada({ codigos: '20200001\n20200002\n20200003' }),
      'c1',
    );
    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { codigo: { in: ['20200001', '20200002', '20200003'] } } }),
    );
    expect(r.seccion).toEqual({
      id: 'sec-1',
      codigoCurso: 'INF101',
      nombreCurso: 'Programación',
      codigoSeccion: '1',
      periodo: '2026-2',
    });
    expect(r.seMatriculan).toEqual([{ codigo: '20200002', nombre: 'Beto' }]);
    expect(r.yaEstaban).toEqual([{ codigo: '20200001', nombre: 'Ana Ya' }]);
    expect(r.noExisten).toEqual(['20200003']);
    expect(r.guardado).toBe(false);
    expect(r.loteId).toBeNull();
    expect(iniciar).not.toHaveBeenCalled();
  });

  it('confirmar sin nadie que matricular no inicia la importación', async () => {
    const r = await matricularLista(crearPrisma(), 'sec-1', entrada({ confirmar: true }), null);
    expect(r.guardado).toBe(false);
    expect(iniciar).not.toHaveBeenCalled();
  });

  it('con confirmar importa en modo agregar, incluye a los nuevos y devuelve el lote', async () => {
    const prisma = crearPrisma(SECCION, [
      { codigo: '20200002', nombre: 'Beto', correo: 'beto@u.edu' },
    ]);
    iniciar.mockReturnValue({ terminado: Promise.resolve({ id: 't1' }) });
    obtener.mockReturnValue({
      estado: 'TERMINADO',
      resultado: { exitosa: true, errores: [], loteId: 'lote-9', clavesIniciales: [{ a: 1 }] },
    });
    const r = await matricularLista(
      prisma,
      'sec-1',
      entrada({
        codigos: '20200002',
        confirmar: true,
        nuevos: [{ codigo: '20200010', nombre: 'Nuevo N', correo: 'nuevo@unmsm.edu.pe' }],
      }),
      'c1',
    );
    const [tipo, filas, db, cuenta, asignar, contexto] = iniciar.mock.calls[0];
    expect(tipo).toBe('matriculas');
    expect(db).toBe(prisma);
    expect(cuenta).toBe('c1');
    expect(asignar).toBe(false);
    expect(contexto).toEqual({ modo: 'agregar', origen: 'texto', nombreArchivo: null });
    expect(filas).toEqual([
      {
        codigoAlumno: '20200002',
        nombre: 'Beto',
        correo: 'beto@u.edu',
        codigoCurso: 'INF101',
        codigoSeccion: '1',
        periodo: '2026-2',
      },
      expect.objectContaining({ codigoAlumno: '20200010', nombre: 'Nuevo N' }),
    ]);
    expect(obtener).toHaveBeenCalledWith('t1', 'c1');
    expect(r).toMatchObject({
      guardado: true,
      loteId: 'lote-9',
      clavesIniciales: [{ a: 1 }],
    });
    expect(r.seMatriculan).toHaveLength(2);
  });

  it('loteId es null y no hay claves si el resultado no las trae', async () => {
    const prisma = crearPrisma(SECCION, [{ codigo: '20200002', nombre: 'B', correo: 'b@u.edu' }]);
    iniciar.mockReturnValue({ terminado: Promise.resolve({ id: 't1' }) });
    obtener.mockReturnValue({ estado: 'TERMINADO', resultado: { exitosa: true, errores: [] } });
    const r = await matricularLista(
      prisma,
      'sec-1',
      entrada({ confirmar: true, codigos: '20200002' }),
      null,
    );
    expect(r.loteId).toBeNull();
    expect(r).not.toHaveProperty('clavesIniciales');
  });

  it('500 si el trabajo falló, con su mensaje o uno por defecto', async () => {
    const prisma = crearPrisma(SECCION, [{ codigo: '20200002', nombre: 'B', correo: 'b@u.edu' }]);
    const entradaOk = entrada({ confirmar: true, codigos: '20200002' });
    iniciar.mockReturnValue({ terminado: Promise.resolve({ id: 't1' }) });
    obtener.mockReturnValueOnce({ estado: 'FALLIDO', error: 'Se cayó' });
    await expect(matricularLista(prisma, 'sec-1', entradaOk, null)).rejects.toMatchObject({
      status: 500,
      message: 'Se cayó',
    });
    obtener.mockReturnValueOnce({ estado: 'TERMINADO' });
    await expect(matricularLista(prisma, 'sec-1', entradaOk, null)).rejects.toMatchObject({
      status: 500,
      message: 'No se pudo matricular',
    });
  });

  it('422 si la importación no fue exitosa', async () => {
    const prisma = crearPrisma(SECCION, [{ codigo: '20200002', nombre: 'B', correo: 'b@u.edu' }]);
    iniciar.mockReturnValue({ terminado: Promise.resolve({ id: 't1' }) });
    obtener.mockReturnValue({
      estado: 'TERMINADO',
      resultado: { exitosa: false, errores: ['mal'] },
    });
    await expect(
      matricularLista(prisma, 'sec-1', entrada({ confirmar: true, codigos: '20200002' }), null),
    ).rejects.toMatchObject({ status: 422 });
  });
});

describe('ListaMatriculasSchema', () => {
  it('rechaza campos desconocidos y por defecto no confirma', () => {
    expect(ListaMatriculasSchema.safeParse({ codigos: 'x', otro: 1 }).success).toBe(false);
    const ok = ListaMatriculasSchema.parse({ codigos: ['20200001'] });
    expect(ok.confirmar).toBe(false);
    expect(ok.nuevos).toEqual([]);
  });
});
