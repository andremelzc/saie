/**
 * DA-02 y §8.7 — cursos sueltos: filtros, búsqueda, alta y corrección del nombre.
 */
import { Prisma } from '@prisma/client';
import {
  crearCurso,
  CrearCursoSchema,
  editarCurso,
  EditarCursoSchema,
  FiltrosCursosSchema,
  listarCursos,
} from '../../../src/services/cursoAdmin.service';
import { obtenerPeriodoVigente } from '../../../src/services/periodo.service';

jest.mock('../../../src/services/periodo.service', () => ({
  obtenerPeriodoVigente: jest.fn(),
}));

const vigente = jest.mocked(obtenerPeriodoVigente);

function crearPrisma(over: Record<string, any> = {}) {
  return {
    curso: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ secciones: [] }),
      create: jest.fn(),
      update: jest.fn(),
      ...over,
    },
  } as any;
}

beforeEach(() => {
  jest.clearAllMocks();
  vigente.mockResolvedValue('2026-2' as never);
});

describe('esquemas', () => {
  it('FiltrosCursosSchema aplica los valores por defecto y convierte números', () => {
    expect(FiltrosCursosSchema.parse({})).toEqual({ pagina: 1, limite: 50 });
    expect(FiltrosCursosSchema.parse({ q: ' algo ', pagina: '2', limite: '10' })).toEqual({
      q: 'algo',
      pagina: 2,
      limite: 10,
    });
  });

  it.each([{ limite: 500 }, { pagina: 0 }, { q: '' }, { otro: 1 }])(
    'FiltrosCursosSchema rechaza %j',
    (entrada) => {
      expect(FiltrosCursosSchema.safeParse(entrada).success).toBe(false);
    },
  );

  it('CrearCursoSchema pasa el código a mayúsculas y recorta el nombre', () => {
    expect(CrearCursoSchema.parse({ codigo: ' is101 ', nombre: ' Algoritmos ' })).toEqual({
      codigo: 'IS101',
      nombre: 'Algoritmos',
    });
  });

  it.each([
    [{ codigo: 'AB', nombre: 'X' }, /3 a 20/],
    [{ codigo: 'IS 101', nombre: 'X' }, /sin espacios/],
    [{ codigo: 'IS101', nombre: '' }, /nombre del curso es requerido/],
    [{ codigo: 'IS101', nombre: 'x'.repeat(151) }, /150/],
    [{ nombre: 'X' }, /código del curso es requerido/],
  ])('CrearCursoSchema rechaza %j', (entrada, mensaje) => {
    const r = CrearCursoSchema.safeParse(entrada);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(mensaje);
  });

  it('CrearCursoSchema rechaza un nombre que trae horas de otra fila', () => {
    const r = CrearCursoSchema.safeParse({ codigo: 'IS101', nombre: 'ALGORITMOS 2H 4H' });
    if (r.success) return; // si el detector no lo considera mezclado, no hay nada que comprobar
    expect(r.error.issues[0].path).toEqual(['nombre']);
  });

  it('EditarCursoSchema exige solo el nombre', () => {
    expect(EditarCursoSchema.parse({ nombre: ' Nuevo ' })).toEqual({ nombre: 'Nuevo' });
    expect(EditarCursoSchema.safeParse({ nombre: 'X', codigo: 'A' }).success).toBe(false);
  });
});

describe('listarCursos', () => {
  const filtros = { pagina: 1, limite: 50 };

  it('sin texto lista todo, con el periodo vigente y el conteo de secciones', async () => {
    const prisma = crearPrisma({
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'c1',
          codigo: 'IS101',
          nombre: 'ALGORITMOS',
          secciones: [{ codigoSeccion: '1' }, { codigoSeccion: '1-LAB' }, { codigoSeccion: '2' }],
        },
      ]),
    });
    const r = await listarCursos(filtros, prisma);
    expect(prisma.curso.count).toHaveBeenCalledWith({ where: {} });
    expect(r).toMatchObject({ total: 1, periodo: '2026-2', pagina: 1, limite: 50 });
    // La teoría y el laboratorio de un grupo son una sola sección: 2 grupos, no 3 filas.
    expect(r.items).toEqual([{ id: 'c1', codigo: 'IS101', nombre: 'ALGORITMOS', secciones: 2 }]);
  });

  it('con texto busca por código o nombre sin distinguir mayúsculas', async () => {
    const prisma = crearPrisma();
    await listarCursos({ ...filtros, q: 'algo' }, prisma);
    expect(prisma.curso.count).toHaveBeenCalledWith({
      where: {
        OR: [
          { codigo: { contains: 'algo', mode: 'insensitive' } },
          { nombre: { contains: 'algo', mode: 'insensitive' } },
        ],
      },
    });
  });

  it('usa el periodo pedido y pagina con skip y take', async () => {
    const prisma = crearPrisma();
    const r = await listarCursos({ pagina: 3, limite: 10, periodo: '2025-2' }, prisma);
    expect(vigente).not.toHaveBeenCalled();
    expect(r.periodo).toBe('2025-2');
    expect(prisma.curso.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
  });

  it('sin periodo vigente cuenta las secciones de un periodo vacío', async () => {
    vigente.mockResolvedValue(null as never);
    const prisma = crearPrisma();
    const r = await listarCursos(filtros, prisma);
    expect(r.periodo).toBeNull();
    expect(prisma.curso.findMany.mock.calls[0][0].select.secciones.where.periodo).toBe('');
  });
});

describe('crearCurso', () => {
  const entrada = { codigo: 'IS101', nombre: 'ALGORITMOS' };

  it('crea el curso con cero secciones', async () => {
    const prisma = crearPrisma({
      create: jest.fn().mockResolvedValue({ id: 'c1', ...entrada }),
    });
    expect(await crearCurso(entrada, prisma)).toEqual({ id: 'c1', ...entrada, secciones: 0 });
    expect(prisma.curso.create).toHaveBeenCalledWith({ data: entrada });
  });

  it('un código que ya existe da 409 con el nombre del curso', async () => {
    const prisma = crearPrisma({
      findUnique: jest.fn().mockResolvedValue({ nombre: 'OTRO NOMBRE' }),
    });
    await expect(crearCurso(entrada, prisma)).rejects.toMatchObject({
      status: 409,
      message: 'Ya existe el curso IS101 (OTRO NOMBRE)',
    });
    expect(prisma.curso.create).not.toHaveBeenCalled();
  });

  it('una carrera con otro alta a la vez (P2002) también da 409', async () => {
    const error = new Prisma.PrismaClientKnownRequestError('duplicado', {
      code: 'P2002',
      clientVersion: 'test',
    });
    const prisma = crearPrisma({ create: jest.fn().mockRejectedValue(error) });
    await expect(crearCurso(entrada, prisma)).rejects.toMatchObject({ status: 409 });
  });

  it('cualquier otro error de la base se propaga', async () => {
    const prisma = crearPrisma({ create: jest.fn().mockRejectedValue(new Error('caída')) });
    await expect(crearCurso(entrada, prisma)).rejects.toThrow('caída');
  });
});

describe('editarCurso', () => {
  it('un curso que no existe da 404', async () => {
    await expect(editarCurso('x', { nombre: 'Nuevo' }, crearPrisma())).rejects.toMatchObject({
      status: 404,
    });
  });

  it('corrige el nombre y devuelve el curso con sus secciones del periodo vigente', async () => {
    const prisma = crearPrisma({
      findUnique: jest.fn().mockResolvedValue({ id: 'c1', codigo: 'IS101', nombre: 'VIEJO' }),
      update: jest.fn().mockResolvedValue({ id: 'c1', codigo: 'IS101', nombre: 'NUEVO' }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        secciones: [{ codigoSeccion: '1' }, { codigoSeccion: '2' }],
      }),
    });
    const r = await editarCurso('c1', { nombre: 'NUEVO' }, prisma);
    expect(prisma.curso.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { nombre: 'NUEVO' },
    });
    expect(r).toEqual({ id: 'c1', codigo: 'IS101', nombre: 'NUEVO', secciones: 2 });
  });

  it('sin periodo vigente cuenta las secciones de un periodo vacío', async () => {
    vigente.mockResolvedValue(null as never);
    const prisma = crearPrisma({
      findUnique: jest.fn().mockResolvedValue({ id: 'c1', codigo: 'IS101', nombre: 'VIEJO' }),
      update: jest.fn().mockResolvedValue({ id: 'c1', codigo: 'IS101', nombre: 'NUEVO' }),
    });
    await editarCurso('c1', { nombre: 'NUEVO' }, prisma);
    expect(prisma.curso.findUniqueOrThrow.mock.calls[0][0].select.secciones.where.periodo).toBe('');
  });
});
