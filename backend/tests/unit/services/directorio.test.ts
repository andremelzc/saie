/**
 * Directorio de docentes y alumnos (E-01, E-03, E-04): listado con estados de cuenta, detalle,
 * corrección de datos y baja o reactivación del acceso.
 */
import { RolCuenta } from '@prisma/client';
import {
  desactivarAcceso,
  editarAlumno,
  editarDocente,
  estadoDeCuenta,
  FiltrosDirectorioSchema,
  listarDirectorioAlumnos,
  listarDirectorioDocentes,
  obtenerAlumnoDetalle,
  obtenerDocenteDetalle,
  reactivarAcceso,
} from '../../../src/services/directorio.service';
import { HttpError } from '../../../src/lib/http';

const AUTH: any = { sub: 'coord-1', rol: RolCuenta.COORDINACION_ACADEMICA };

const cuenta = (o: Record<string, unknown> = {}) => ({
  id: 'c1',
  rol: RolCuenta.DOCENTE,
  usuarioLogin: 'D001',
  fechaCreacion: new Date('2026-08-01T10:00:00Z'),
  debeCambiarClave: false,
  activa: true,
  fechaBaja: null,
  motivoBaja: null,
  ...o,
});

const horario = { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' };
const seccionDb = (o: Record<string, unknown> = {}) => ({
  id: 's1',
  codigoSeccion: '1',
  periodo: '2026-2',
  tipoEspacioRequerido: 'AULA_TEORICA',
  activa: true,
  cursoId: 'cur-1',
  curso: { codigo: 'IS101', nombre: 'ALGORITMOS' },
  horarios: [horario],
  docente: { nombre: 'Dra. García' },
  ...o,
});

function prismaMock(): any {
  return {
    periodo: { findFirst: jest.fn().mockResolvedValue({ codigo: '2026-2' }) },
    docente: {
      count: jest.fn().mockResolvedValue(3),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    alumno: {
      count: jest.fn().mockResolvedValue(2),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
    cuenta: { update: jest.fn() },
  };
}

const filtros = (o = {}) => FiltrosDirectorioSchema.parse(o);

describe('estadoDeCuenta', () => {
  it('distingue sin cuenta, desactivada, con clave por cambiar y activa', () => {
    expect(estadoDeCuenta(null)).toBe('SIN_CUENTA');
    expect(estadoDeCuenta({ activa: false, debeCambiarClave: false })).toBe('DESACTIVADA');
    expect(estadoDeCuenta({ activa: true, debeCambiarClave: true })).toBe('DEBE_CAMBIAR_CLAVE');
    expect(estadoDeCuenta({ activa: true, debeCambiarClave: false })).toBe('ACTIVA');
  });
});

describe('Directorio de docentes', () => {
  it('lista con las cifras por estado de cuenta y cuenta una sección por grupo', async () => {
    const prisma = prismaMock();
    prisma.docente.findMany.mockResolvedValue([
      {
        id: 'd1',
        codigoDocente: 'D001',
        nombre: 'Dra. García',
        correoInstitucional: 'g@unmsm.edu.pe',
        departamento: 'Software',
        condicionAccesible: false,
        cuenta: cuenta(),
        // Teoría y laboratorio del mismo grupo son una sola sección.
        secciones: [
          { cursoId: 'cur-1', codigoSeccion: '1' },
          { cursoId: 'cur-1', codigoSeccion: '1-LAB' },
        ],
      },
    ]);

    const r = await listarDirectorioDocentes(filtros({ q: 'gar' }), prisma);

    expect(r.periodo).toBe('2026-2');
    expect(r.total).toBe(3);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({
      codigo: 'D001',
      seccionesQueDicta: 1,
      estadoCuenta: 'ACTIVA',
    });
    expect(Object.keys(r.conteos).sort()).toEqual([
      'ACTIVA',
      'DEBE_CAMBIAR_CLAVE',
      'DESACTIVADA',
      'SIN_CUENTA',
    ]);
    // La búsqueda se pasa a la consulta.
    expect(prisma.docente.findMany.mock.calls[0][0].where.OR).toBeDefined();
  });

  it('filtra por estado de cuenta y por periodo', async () => {
    const prisma = prismaMock();
    prisma.docente.findMany.mockResolvedValue([]);
    const r = await listarDirectorioDocentes(
      filtros({ estadoCuenta: 'DESACTIVADA', periodo: '2026-1', pagina: 2, limite: 10 }),
      prisma,
    );
    expect(r.periodo).toBe('2026-1');
    expect(r.pagina).toBe(2);
    expect(prisma.docente.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 10 });
    expect(prisma.periodo.findFirst).not.toHaveBeenCalled();
  });

  it('el detalle trae sus secciones ordenadas y los datos de accesibilidad', async () => {
    const prisma = prismaMock();
    prisma.docente.findUnique.mockResolvedValue({
      id: 'd1',
      codigoDocente: 'D001',
      nombre: 'Dra. García',
      correoInstitucional: 'g@unmsm.edu.pe',
      departamento: 'Software',
      condicionAccesible: true,
      condicionAccesibleHasta: new Date('2026-12-15T00:00:00Z'),
      cuenta: cuenta({ debeCambiarClave: true }),
      secciones: [
        seccionDb({ id: 's2', codigoSeccion: '2', curso: { codigo: 'IS202', nombre: 'BASES' } }),
        seccionDb(),
      ],
    });

    const d = await obtenerDocenteDetalle('d1', undefined, prisma);

    expect(d.rol).toBe(RolCuenta.DOCENTE);
    expect(d.secciones.map((s) => s.codigoCurso)).toEqual(['IS101', 'IS202']);
    expect(d.estadoCuenta).toBe('DEBE_CAMBIAR_CLAVE');
    expect(d.accesibilidad).toEqual({
      condicionAccesible: true,
      condicionAccesibleHasta: '2026-12-15',
    });
    expect(d.cuenta.usuarioLogin).toBe('D001');
  });

  it('el detalle de un docente sin cuenta lo dice, y uno inexistente da 404', async () => {
    const prisma = prismaMock();
    prisma.docente.findUnique.mockResolvedValueOnce({
      id: 'd2',
      codigoDocente: 'D002',
      nombre: 'Mg. Torres',
      correoInstitucional: 't@unmsm.edu.pe',
      departamento: 'Software',
      condicionAccesible: false,
      condicionAccesibleHasta: null,
      cuenta: null,
      secciones: [],
    });
    const d = await obtenerDocenteDetalle('d2', '2026-1', prisma);
    expect(d.estadoCuenta).toBe('SIN_CUENTA');
    expect(d.cuenta.usuarioLogin).toBeNull();

    prisma.docente.findUnique.mockResolvedValue(null);
    await expect(obtenerDocenteDetalle('x', undefined, prisma)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('corrige los datos y devuelve el detalle; si no existe, 404', async () => {
    const prisma = prismaMock();
    prisma.docente.findUnique.mockResolvedValueOnce({ id: 'd1' }).mockResolvedValueOnce({
      id: 'd1',
      codigoDocente: 'D001',
      nombre: 'Dra. García Pérez',
      correoInstitucional: 'g@unmsm.edu.pe',
      departamento: 'Software',
      condicionAccesible: false,
      condicionAccesibleHasta: null,
      cuenta: cuenta(),
      secciones: [],
    });
    const d = await editarDocente('d1', { nombre: 'Dra. García Pérez' }, prisma);
    expect(prisma.docente.update).toHaveBeenCalledWith({
      where: { id: 'd1' },
      data: { nombre: 'Dra. García Pérez' },
    });
    expect(d.nombre).toBe('Dra. García Pérez');

    prisma.docente.findUnique.mockResolvedValue(null);
    await expect(editarDocente('x', { nombre: 'A' }, prisma)).rejects.toBeInstanceOf(HttpError);
  });
});

describe('Directorio de alumnos', () => {
  it('lista con las secciones matriculadas y la movilidad reducida', async () => {
    const prisma = prismaMock();
    prisma.alumno.findMany.mockResolvedValue([
      {
        id: 'a1',
        codigo: '20200001',
        nombre: 'Valeria López',
        correo: 'v@unmsm.edu.pe',
        condicionAccesible: true,
        cuenta: null,
        matriculas: [
          { seccion: { cursoId: 'cur-1', codigoSeccion: '1' } },
          { seccion: { cursoId: 'cur-2', codigoSeccion: '2' } },
        ],
      },
    ]);
    const r = await listarDirectorioAlumnos(
      filtros({ q: '2020', estadoCuenta: 'SIN_CUENTA' }),
      prisma,
    );
    expect(r.items[0]).toMatchObject({
      codigo: '20200001',
      seccionesMatriculadas: 2,
      movilidadReducida: true,
      estadoCuenta: 'SIN_CUENTA',
    });
    expect(r.total).toBe(2);
  });

  it('el detalle trae las matrículas con su docente', async () => {
    const prisma = prismaMock();
    prisma.alumno.findUnique.mockResolvedValue({
      id: 'a1',
      codigo: '20200001',
      nombre: 'Valeria López',
      correo: 'v@unmsm.edu.pe',
      condicionAccesible: false,
      condicionAccesibleHasta: null,
      cuenta: cuenta({ rol: RolCuenta.ALUMNO }),
      matriculas: [
        { seccion: seccionDb() },
        { seccion: seccionDb({ docente: null, id: 's9', codigoSeccion: '9' }) },
      ],
    });
    const a = await obtenerAlumnoDetalle('a1', undefined, prisma);
    expect(a.rol).toBe(RolCuenta.ALUMNO);
    expect(a.matriculas.map((m) => m.docente)).toEqual(['Dra. García', null]);

    prisma.alumno.findUnique.mockResolvedValue(null);
    await expect(obtenerAlumnoDetalle('x', undefined, prisma)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('no deja repetir el correo de otro alumno', async () => {
    const prisma = prismaMock();
    prisma.alumno.findUnique.mockResolvedValue({ id: 'a1' });
    prisma.alumno.findFirst.mockResolvedValue({ codigo: '20200002', nombre: 'Otro' });
    await expect(
      editarAlumno('a1', { correo: 'otro@unmsm.edu.pe' } as never, prisma),
    ).rejects.toMatchObject({ status: 409 });
    expect(prisma.alumno.update).not.toHaveBeenCalled();
  });

  it('corrige el nombre y devuelve el detalle; si no existe, 404', async () => {
    const prisma = prismaMock();
    prisma.alumno.findUnique.mockResolvedValueOnce({ id: 'a1' }).mockResolvedValueOnce({
      id: 'a1',
      codigo: '20200001',
      nombre: 'Valeria López Q.',
      correo: 'v@unmsm.edu.pe',
      condicionAccesible: false,
      condicionAccesibleHasta: null,
      cuenta: null,
      matriculas: [],
    });
    const a = await editarAlumno('a1', { nombre: 'Valeria López Q.' } as never, prisma);
    expect(a.nombre).toBe('Valeria López Q.');

    prisma.alumno.findUnique.mockResolvedValue(null);
    await expect(editarAlumno('x', {} as never, prisma)).rejects.toMatchObject({ status: 404 });
  });
});

describe('Acceso de las cuentas (E-04)', () => {
  const docente = (c: unknown) => ({
    id: 'd1',
    codigoDocente: 'D001',
    nombre: 'Dra. García',
    cuenta: c,
  });

  it('desactiva el acceso guardando quién y por qué', async () => {
    const prisma = prismaMock();
    prisma.docente.findUnique.mockResolvedValue(docente(cuenta()));
    prisma.cuenta.update.mockResolvedValue(cuenta({ activa: false, motivoBaja: 'Renuncia' }));

    const r = await desactivarAcceso('docente', 'd1', { motivo: 'Renuncia' }, AUTH, prisma);

    expect(prisma.cuenta.update.mock.calls[0][0].data).toMatchObject({
      activa: false,
      motivoBaja: 'Renuncia',
      bajaPorId: 'coord-1',
    });
    expect(r.cuenta.estado).toBe('DESACTIVADA');
  });

  it('rechaza desactivar lo ya desactivado, sin cuenta o de Coordinación', async () => {
    const prisma = prismaMock();
    prisma.docente.findUnique.mockResolvedValue(docente(cuenta({ activa: false })));
    await expect(
      desactivarAcceso('docente', 'd1', { motivo: 'x' }, AUTH, prisma),
    ).rejects.toMatchObject({ status: 409 });

    prisma.docente.findUnique.mockResolvedValue(docente(null));
    await expect(
      desactivarAcceso('docente', 'd1', { motivo: 'x' }, AUTH, prisma),
    ).rejects.toMatchObject({ status: 422 });

    prisma.docente.findUnique.mockResolvedValue(
      docente(cuenta({ rol: RolCuenta.COORDINACION_ACADEMICA })),
    );
    await expect(
      desactivarAcceso('docente', 'd1', { motivo: 'x' }, AUTH, prisma),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('reactiva un acceso desactivado de un alumno y rechaza el que ya está activo', async () => {
    const prisma = prismaMock();
    prisma.alumno.findUnique.mockResolvedValue({
      id: 'a1',
      codigo: '20200001',
      nombre: 'Valeria López',
      cuenta: cuenta({ rol: RolCuenta.ALUMNO, activa: false }),
    });
    prisma.cuenta.update.mockResolvedValue(cuenta({ rol: RolCuenta.ALUMNO }));
    const r = await reactivarAcceso('alumno', 'a1', prisma);
    expect(r.cuenta.estado).toBe('ACTIVA');
    expect(prisma.cuenta.update.mock.calls[0][0].data).toMatchObject({
      activa: true,
      bajaPorId: null,
    });

    prisma.alumno.findUnique.mockResolvedValue({
      id: 'a1',
      codigo: '20200001',
      nombre: 'Valeria López',
      cuenta: cuenta({ rol: RolCuenta.ALUMNO }),
    });
    await expect(reactivarAcceso('alumno', 'a1', prisma)).rejects.toMatchObject({ status: 409 });
  });

  it('da 404 si la persona no existe', async () => {
    const prisma = prismaMock();
    prisma.docente.findUnique.mockResolvedValue(null);
    prisma.alumno.findUnique.mockResolvedValue(null);
    await expect(reactivarAcceso('docente', 'x', prisma)).rejects.toMatchObject({ status: 404 });
    await expect(reactivarAcceso('alumno', 'x', prisma)).rejects.toMatchObject({ status: 404 });
  });
});
