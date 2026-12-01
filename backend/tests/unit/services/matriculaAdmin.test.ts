/**
 * DA-03 — matricular y retirar a un alumno desde la sección, y listar los matriculados.
 */
import { RolCuenta } from '@prisma/client';
import {
  listarMatriculados,
  MatricularSchema,
  matricularAlumno,
  retirarAlumno,
} from '../../../src/services/matriculaAdmin.service';
import { HttpError } from '../../../src/lib/http';
import { asegurarPeriodoEscribible } from '../../../src/services/periodo.service';
import { registrarAccionDePersona } from '../../../src/services/auditoriaAcciones.service';

jest.mock('../../../src/services/periodo.service', () => ({
  asegurarPeriodoEscribible: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../src/services/auditoriaAcciones.service', () => ({
  registrarAccionDePersona: jest.fn().mockResolvedValue(undefined),
}));

const AUTH: any = { sub: 'coord-1', rol: RolCuenta.COORDINACION_ACADEMICA };

const espacio = (o: Record<string, unknown> = {}) => ({
  id: 'e1',
  piso: 1,
  aforoNominal: 40,
  pcsMalogradas: 0,
  tipo: 'AULA_TEORICA',
  ...o,
});

const seccionDb = (o: Record<string, unknown> = {}) => ({
  id: 's1',
  codigoSeccion: '1',
  periodo: '2026-2',
  activa: true,
  curso: { codigo: 'IS101' },
  _count: { matriculas: 10 },
  asignaciones: [],
  ...o,
});

const alumnoDb = (o: Record<string, unknown> = {}) => ({
  id: 'a1',
  codigo: '20200001',
  nombre: 'PEREZ GARCIA, ANA',
  correo: 'ana@unmsm.edu.pe',
  condicionAccesible: false,
  cuenta: { activa: true, debeCambiarClave: false },
  ...o,
});

function crearPrisma(over: Record<string, any> = {}) {
  const tx = {
    matricula: { create: jest.fn().mockResolvedValue({}), delete: jest.fn().mockResolvedValue({}) },
  };
  const prisma: any = {
    seccion: { findUnique: jest.fn().mockResolvedValue(seccionDb()) },
    alumno: { findUnique: jest.fn().mockResolvedValue(alumnoDb()) },
    matricula: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
    ...over,
  };
  return { prisma, tx };
}

beforeEach(() => jest.clearAllMocks());

describe('MatricularSchema', () => {
  it('acepta un código de 8 dígitos y lo recorta', () => {
    expect(MatricularSchema.parse({ codigo: ' 20200001 ' })).toEqual({ codigo: '20200001' });
  });

  it.each([
    [{ codigo: '' }, /Indica el código/],
    [{}, /Indica el código/],
    [{ codigo: '1234' }, /8 dígitos/],
    [{ codigo: '20200001', otro: 1 }, /./],
  ])('rechaza %j', (entrada, mensaje) => {
    const r = MatricularSchema.safeParse(entrada);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(mensaje);
  });
});

describe('matricularAlumno', () => {
  it('matricula, registra la auditoría y devuelve el total sin advertencias', async () => {
    const { prisma, tx } = crearPrisma();
    const r = await matricularAlumno('s1', { codigo: '20200001' }, AUTH, prisma);

    expect(asegurarPeriodoEscribible).toHaveBeenCalledWith(prisma, '2026-2');
    expect(tx.matricula.create).toHaveBeenCalledWith({
      data: { alumnoId: 'a1', seccionId: 's1', movilidadReducida: false },
    });
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        cuentaId: 'coord-1',
        seccionId: 's1',
        descripcion: 'Alumno 20200001 matriculado en IS101-1',
        cambios: [{ campo: 'alumnosMatriculados', anterior: 10, nuevo: 11 }],
      }),
    );
    expect(r).toMatchObject({
      seccionId: 's1',
      alumnosMatriculados: 11,
      advertencias: [],
      alumno: { alumnoId: 'a1', codigo: '20200001', movilidadReducida: false },
    });
  });

  it('una sección que no existe da 404', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue(null);
    await expect(matricularAlumno('x', { codigo: '20200001' }, AUTH, prisma)).rejects.toMatchObject(
      { status: 404 },
    );
  });

  it('una sección desactivada da 409', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue(seccionDb({ activa: false }));
    await expect(matricularAlumno('s1', { codigo: '20200001' }, AUTH, prisma)).rejects.toThrow(
      /desactivada/,
    );
  });

  it('un alumno que no existe da 404 y pide crearlo', async () => {
    const { prisma } = crearPrisma();
    prisma.alumno.findUnique.mockResolvedValue(null);
    const error = await matricularAlumno('s1', { codigo: '20200009' }, AUTH, prisma).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(404);
    expect(error.message).toMatch(/Nuevo alumno/);
  });

  it('un alumno ya matriculado da 409 y no escribe', async () => {
    const { prisma, tx } = crearPrisma();
    prisma.matricula.findUnique.mockResolvedValue({ id: 'm1' });
    await expect(matricularAlumno('s1', { codigo: '20200001' }, AUTH, prisma)).rejects.toThrow(
      /ya está matriculado/,
    );
    expect(tx.matricula.create).not.toHaveBeenCalled();
  });

  it('avisa si el aula asignada ya no alcanza', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue(
      seccionDb({
        _count: { matriculas: 40 },
        asignaciones: [{ espacios: [{ espacio: espacio({ aforoNominal: 40 }) }] }],
      }),
    );
    const r = await matricularAlumno('s1', { codigo: '20200001' }, AUTH, prisma);
    expect(r.advertencias).toHaveLength(1);
    expect(r.advertencias[0]).toMatch(/41 alumnos y su aula admite 40/);
  });

  it('avisa si un alumno con movilidad reducida queda fuera del piso 1', async () => {
    const { prisma, tx } = crearPrisma();
    prisma.alumno.findUnique.mockResolvedValue(alumnoDb({ condicionAccesible: true }));
    prisma.seccion.findUnique.mockResolvedValue(
      seccionDb({ asignaciones: [{ espacios: [{ espacio: espacio({ piso: 3 }) }] }] }),
    );
    const r = await matricularAlumno('s1', { codigo: '20200001' }, AUTH, prisma);
    expect(tx.matricula.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ movilidadReducida: true }),
    });
    expect(r.alumno.movilidadReducida).toBe(true);
    expect(r.advertencias).toEqual([
      'PEREZ GARCIA, ANA necesita clases en el piso 1 y la sección no está en el piso 1: conviene reasignarla',
    ]);
  });

  it('sin aula vigente o con la asignación vacía no avisa nada', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue(seccionDb({ asignaciones: [{ espacios: [] }] }));
    const r = await matricularAlumno('s1', { codigo: '20200001' }, AUTH, prisma);
    expect(r.advertencias).toEqual([]);
  });
});

describe('retirarAlumno', () => {
  const matriculaDb = { id: 'm1', alumno: alumnoDb() };

  it('retira la matrícula, registra la auditoría y devuelve al alumno', async () => {
    const { prisma, tx } = crearPrisma();
    prisma.matricula.findUnique.mockResolvedValue(matriculaDb);
    const r = await retirarAlumno('s1', 'a1', AUTH, prisma);

    expect(tx.matricula.delete).toHaveBeenCalledWith({ where: { id: 'm1' } });
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        descripcion: 'Alumno 20200001 retirado de IS101-1',
        cambios: [{ campo: 'alumnosMatriculados', anterior: 10, nuevo: 9 }],
      }),
    );
    expect(r).toMatchObject({
      seccionId: 's1',
      alumnosMatriculados: 9,
      advertencias: [],
      alumno: { alumnoId: 'a1', codigo: '20200001' },
    });
  });

  it('un alumno que no está en la sección da 404', async () => {
    const { prisma } = crearPrisma();
    await expect(retirarAlumno('s1', 'a1', AUTH, prisma)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('una sección que no existe da 404', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue(null);
    await expect(retirarAlumno('x', 'a1', AUTH, prisma)).rejects.toThrow(/no existe/);
  });
});

describe('listarMatriculados', () => {
  it('devuelve a los alumnos de la sección con el estado de su cuenta', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue({ id: 's1' });
    prisma.matricula.findMany.mockResolvedValue([
      { alumno: alumnoDb() },
      { alumno: alumnoDb({ id: 'a2', codigo: '20200002', cuenta: null }) },
    ]);
    const r = await listarMatriculados('s1', prisma);
    expect(r.map((a) => a.codigo)).toEqual(['20200001', '20200002']);
    expect(r[0]).toHaveProperty('estadoCuenta');
    expect(prisma.matricula.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { seccionId: 's1' } }),
    );
  });

  it('una sección que no existe da 404', async () => {
    const { prisma } = crearPrisma();
    prisma.seccion.findUnique.mockResolvedValue(null);
    await expect(listarMatriculados('x', prisma)).rejects.toMatchObject({ status: 404 });
  });
});
