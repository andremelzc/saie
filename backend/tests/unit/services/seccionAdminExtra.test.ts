import { EstadoAsignacion, RolCuenta, TipoEspacio } from '@prisma/client';
import {
  CrearSeccionSchema,
  FiltrosSeccionesSchema,
  choquesDeDocente,
  crearSeccion,
  desactivarSeccion,
  listarDocentesParaAsignar,
  listarSecciones,
  reactivarSeccion,
  textoFranja,
} from '../../../src/services/seccionAdmin.service';

const COORDINACION = {
  sub: 'cuenta-coord',
  rol: RolCuenta.COORDINACION_ACADEMICA,
  email: 'coord@unmsm.edu.pe',
} as never;

const JEFATURA = {
  sub: 'cuenta-jef',
  rol: RolCuenta.JEFATURA_LABORATORIOS,
  email: 'jef@unmsm.edu.pe',
} as never;

const UUID_CURSO = '11111111-1111-4111-8111-111111111111';
const UUID_DOC = '22222222-2222-4222-8222-222222222222';
const UUID_SW = '33333333-3333-4333-8333-333333333333';

function filaSeccion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sec-n',
    codigoSeccion: '2',
    periodo: '2026-2',
    tipoEspacioRequerido: TipoEspacio.LABORATORIO,
    activa: true,
    docenteId: 'doc-1',
    curso: { codigo: 'IS101', nombre: 'Algoritmos' },
    docente: { id: 'doc-1', codigoDocente: 'D001', nombre: 'Dra. García' },
    horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' }],
    _count: { matriculas: 0 },
    softwareRequerido: [],
    asignaciones: [],
    ...overrides,
  };
}

function prismaCrear() {
  const tx = {
    software: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: UUID_SW,
          nombre: 'Docker',
          nombreNormalizado: 'docker',
          version: '24',
          activo: true,
        },
      ]),
    },
    seccion: { create: jest.fn().mockResolvedValue({ id: 'sec-n' }) },
    registroAuditoria: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    periodo: {
      findFirst: jest.fn().mockResolvedValue({ codigo: '2026-2' }),
      findUnique: jest.fn().mockResolvedValue({ estado: 'VIGENTE' }),
    },
    curso: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: UUID_CURSO, codigo: 'IS101', nombre: 'Algoritmos' }),
    },
    docente: {
      findUnique: jest.fn().mockResolvedValue({ id: UUID_DOC, nombre: 'Dra. García' }),
    },
    seccion: {
      findUnique: jest.fn().mockResolvedValue(null),
      findUniqueOrThrow: jest.fn().mockResolvedValue(filaSeccion()),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  } as any;
  return { prisma, tx };
}

describe('seccionAdmin: filtros y esquemas', () => {
  it('FiltrosSeccionesSchema aplica valores por defecto y rechaza claves extra', () => {
    const ok = FiltrosSeccionesSchema.parse({});
    expect(ok).toMatchObject({ pagina: 1, limite: 50 });
    expect(FiltrosSeccionesSchema.safeParse({ periodo: 'abc' }).success).toBe(false);
    expect(FiltrosSeccionesSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(FiltrosSeccionesSchema.safeParse({ limite: 500 }).success).toBe(false);
  });

  it('CrearSeccionSchema rechaza software en un aula teórica', () => {
    const r = CrearSeccionSchema.safeParse({
      cursoId: UUID_CURSO,
      codigoSeccion: '1',
      tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
      softwareRequerido: [{ softwareId: UUID_SW }],
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(/aula teórica/);
  });

  it('CrearSeccionSchema aplica defaults y valida las franjas', () => {
    const ok = CrearSeccionSchema.parse({
      cursoId: UUID_CURSO,
      codigoSeccion: ' 1 ',
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      softwareRequerido: [{ softwareId: UUID_SW }],
    });
    expect(ok.codigoSeccion).toBe('1');
    expect(ok.horarios).toEqual([]);
    expect(ok.softwareRequerido[0].comparacionVersion).toBe('CUALQUIERA');

    const invertida = CrearSeccionSchema.safeParse({
      cursoId: UUID_CURSO,
      codigoSeccion: '1',
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      horarios: [{ diaSemana: 'LUNES', horaInicio: '10:00', horaFin: '08:00' }],
    });
    expect(invertida.success).toBe(false);

    const cruzadas = CrearSeccionSchema.safeParse({
      cursoId: UUID_CURSO,
      codigoSeccion: '1',
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      horarios: [
        { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
        { diaSemana: 'LUNES', horaInicio: '09:00', horaFin: '11:00' },
      ],
    });
    expect(cruzadas.success).toBe(false);
    if (!cruzadas.success) expect(cruzadas.error.issues[0].message).toMatch(/se cruzan/);
  });

  it('textoFranja nombra el día', () => {
    expect(textoFranja({ diaSemana: 'MIERCOLES', horaInicio: '08:00', horaFin: '10:00' })).toBe(
      'Miércoles 08:00–10:00',
    );
  });
});

describe('seccionAdmin: filtros del listado', () => {
  function dbListado() {
    return {
      seccion: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      periodo: { findFirst: jest.fn().mockResolvedValue(null) },
    } as any;
  }

  it.each(['SIN_DOCENTE', 'SIN_MATRICULAS', 'LABORATORIO_SIN_SOFTWARE'] as const)(
    'filtra por el pendiente %s',
    async (pendiente) => {
      const db = dbListado();
      await listarSecciones(
        { pendiente, tipo: TipoEspacio.LABORATORIO, periodo: '2026-1', pagina: 1, limite: 10 },
        COORDINACION,
        db,
      );
      const where = db.seccion.findMany.mock.calls[0][0].where;
      expect(where.periodo).toBe('2026-1');
      expect(where.tipoEspacioRequerido).toBe(TipoEspacio.LABORATORIO);
      expect(where.AND).toHaveLength(1);
      expect(where.AND[0].activa).toBe(true);
    },
  );

  it.each(['INACTIVA', 'SIN_HORARIO', 'EN_REVISION', 'CON_AULA', 'SIN_ASIGNAR'] as const)(
    'filtra por el estado %s y devuelve los conteos',
    async (estado) => {
      const db = dbListado();
      db.seccion.count.mockResolvedValue(3);
      const res = await listarSecciones({ estado, pagina: 1, limite: 10 }, COORDINACION, db);
      expect(res.conteos).toEqual({
        INACTIVA: 3,
        SIN_HORARIO: 3,
        EN_REVISION: 3,
        CON_AULA: 3,
        SIN_ASIGNAR: 3,
      });
      // Sin periodo explícito se usa el vigente; aquí no hay ninguno.
      expect(db.seccion.findMany.mock.calls[0][0].where.periodo).toBeUndefined();
    },
  );

  it('con estado y pendiente combina ambas condiciones', async () => {
    const db = dbListado();
    await listarSecciones(
      { estado: 'EN_REVISION', pendiente: 'SIN_DOCENTE', pagina: 1, limite: 10 },
      COORDINACION,
      db,
    );
    expect(db.seccion.findMany.mock.calls[0][0].where.AND).toHaveLength(2);
  });
});

describe('listarDocentesParaAsignar', () => {
  it('cuenta las secciones del periodo vigente y agrupa teoría y laboratorio', async () => {
    const prisma = {
      periodo: { findFirst: jest.fn().mockResolvedValue({ codigo: '2026-2' }) },
      docente: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'd1',
            codigoDocente: 'D1',
            nombre: 'Ana',
            departamento: 'Sistemas',
            secciones: [
              { cursoId: 'c1', codigoSeccion: '1' },
              { cursoId: 'c1', codigoSeccion: '1' },
              { cursoId: 'c2', codigoSeccion: '1' },
            ],
          },
        ]),
      },
    } as any;
    const res = await listarDocentesParaAsignar(prisma, 9999, 'an');
    const args = prisma.docente.findMany.mock.calls[0][0];
    expect(args.take).toBe(200);
    expect(args.where.OR).toHaveLength(2);
    expect(args.select.secciones.where).toEqual({ periodo: '2026-2', activa: true });
    expect(res).toEqual([
      expect.objectContaining({ id: 'd1', nombre: 'Ana', seccionesQueDicta: 2 }),
    ]);
    expect(res[0]).not.toHaveProperty('secciones');
  });

  it('sin periodo ni búsqueda lista todo con un mínimo de 1', async () => {
    const prisma = {
      docente: { findMany: jest.fn().mockResolvedValue([]) },
    } as any;
    expect(await listarDocentesParaAsignar(prisma, 0)).toEqual([]);
    const args = prisma.docente.findMany.mock.calls[0][0];
    expect(args.take).toBe(1);
    expect(args.where).toBeUndefined();
    expect(args.select.secciones.where.periodo).toBe('');
  });
});

describe('choquesDeDocente', () => {
  const horarios = [{ diaSemana: 'LUNES' as const, horaInicio: '09:00', horaFin: '11:00' }];

  it('no consulta si no hay docente o no hay horario', async () => {
    const prisma = { seccion: { findMany: jest.fn() } } as any;
    expect(
      await choquesDeDocente({ id: 's', periodo: 'p', docenteId: null, horarios }, prisma),
    ).toEqual([]);
    expect(
      await choquesDeDocente({ id: 's', periodo: 'p', docenteId: 'd', horarios: [] }, prisma),
    ).toEqual([]);
    expect(prisma.seccion.findMany).not.toHaveBeenCalled();
  });

  it('avisa del cruce con otra sección del docente', async () => {
    const prisma = {
      seccion: {
        findMany: jest.fn().mockResolvedValue([
          {
            codigoSeccion: '3',
            curso: { codigo: 'IS202' },
            horarios: [
              { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
              { diaSemana: 'MARTES', horaInicio: '08:00', horaFin: '10:00' },
            ],
          },
        ]),
      },
    } as any;
    const avisos = await choquesDeDocente(
      { id: 's', periodo: '2026-2', docenteId: 'd', horarios },
      prisma,
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('IS202-3');
    expect(avisos[0]).toContain('Lunes 08:00–10:00');
  });
});

describe('crearSeccion', () => {
  const entrada = {
    cursoId: UUID_CURSO,
    codigoSeccion: '2',
    tipoEspacioRequerido: TipoEspacio.LABORATORIO,
    docenteId: UUID_DOC,
    horarios: [
      { diaSemana: 'MARTES' as const, horaInicio: '10:00', horaFin: '12:00' },
      { diaSemana: 'LUNES' as const, horaInicio: '08:00', horaFin: '10:00' },
    ],
    softwareRequerido: [{ softwareId: UUID_SW, comparacionVersion: 'MINIMA' as const }],
  };

  it('Jefatura recibe 403', async () => {
    const { prisma } = prismaCrear();
    await expect(crearSeccion(entrada as never, JEFATURA, prisma)).rejects.toMatchObject({
      status: 403,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('crea la sección con franjas ordenadas, software y asiento de auditoría', async () => {
    const { prisma, tx } = prismaCrear();
    const res = await crearSeccion(entrada as never, COORDINACION, prisma);

    const data = tx.seccion.create.mock.calls[0][0].data;
    expect(data.periodo).toBe('2026-2');
    expect(data.horarios.create.map((h: any) => h.diaSemana)).toEqual(['LUNES', 'MARTES']);
    expect(data.softwareRequerido.create).toEqual([
      { softwareId: UUID_SW, comparacionVersion: 'MINIMA' },
    ]);
    const asiento = tx.registroAuditoria.create.mock.calls[0][0].data;
    expect(asiento.tipoEvento).toBe('EDICION_SECCION');
    expect(asiento.seccionId).toBe('sec-n');
    expect(asiento.detalle).toContain('Sección IS101-2 creada');
    expect(res.seccion.id).toBe('sec-n');
    expect(res.advertencias).toEqual([]);
  });

  it('sin horario ni docente avisa de que falta el horario', async () => {
    const { prisma, tx } = prismaCrear();
    prisma.seccion.findUniqueOrThrow.mockResolvedValue(
      filaSeccion({ docenteId: null, docente: null, horarios: [] }),
    );
    const res = await crearSeccion(
      {
        cursoId: UUID_CURSO,
        codigoSeccion: '2',
        periodo: '2026-1',
        tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
        horarios: [],
        softwareRequerido: [],
      } as never,
      COORDINACION,
      prisma,
    );
    expect(res.advertencias).toEqual([expect.stringContaining('no tiene horario')]);
    expect(prisma.periodo.findFirst).not.toHaveBeenCalled();
    expect(tx.seccion.create.mock.calls[0][0].data.periodo).toBe('2026-1');
  });

  it('añade los choques del docente a las advertencias', async () => {
    const { prisma } = prismaCrear();
    prisma.seccion.findMany.mockResolvedValue([
      {
        codigoSeccion: '9',
        curso: { codigo: 'IS999' },
        horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '09:00' }],
      },
    ]);
    const res = await crearSeccion(entrada as never, COORDINACION, prisma);
    expect(res.advertencias[0]).toContain('IS999-9');
  });

  it('422 si no hay periodo vigente ni se indica uno', async () => {
    const { prisma } = prismaCrear();
    prisma.periodo.findFirst.mockResolvedValue(null);
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 422,
    });
  });

  it('409 si el periodo está cerrado', async () => {
    const { prisma } = prismaCrear();
    prisma.periodo.findUnique.mockResolvedValue({ estado: 'CERRADO' });
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('404 si el curso no existe', async () => {
    const { prisma } = prismaCrear();
    prisma.curso.findUnique.mockResolvedValue(null);
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('409 si la sección ya existe, con otro mensaje si está desactivada', async () => {
    const { prisma } = prismaCrear();
    prisma.seccion.findUnique.mockResolvedValue({ activa: true });
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 409,
      message: expect.not.stringContaining('desactivada'),
    });
    prisma.seccion.findUnique.mockResolvedValue({ activa: false });
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('desactivada'),
    });
  });

  it('404 si el docente no existe', async () => {
    const { prisma } = prismaCrear();
    prisma.docente.findUnique.mockResolvedValue(null);
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('404 si el software no existe y 422 si está dado de baja', async () => {
    const { prisma, tx } = prismaCrear();
    tx.software.findMany.mockResolvedValue([]);
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 404,
    });
    tx.software.findMany.mockResolvedValue([
      { id: UUID_SW, nombre: 'Docker', nombreNormalizado: 'docker', version: '24', activo: false },
    ]);
    await expect(crearSeccion(entrada as never, COORDINACION, prisma)).rejects.toMatchObject({
      status: 422,
    });
    expect(tx.seccion.create).not.toHaveBeenCalled();
  });
});

describe('desactivarSeccion y reactivarSeccion', () => {
  function prismaBaja(activa: boolean) {
    const tx = {
      seccion: { update: jest.fn().mockResolvedValue({}) },
      asignacion: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      registroAuditoria: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      seccion: {
        findUnique: jest.fn().mockResolvedValue({
          ...filaSeccion({ activa }),
          curso: { codigo: 'IS101', nombre: 'A' },
        }),
      },
      periodo: { findUnique: jest.fn().mockResolvedValue({ estado: 'VIGENTE' }) },
      solicitudFusionLaboratorio: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    } as any;
    return { prisma, tx };
  }

  it('desactivar: exige Coordinación', async () => {
    const { prisma } = prismaBaja(true);
    await expect(desactivarSeccion('sec-n', JEFATURA, prisma)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('desactivar: 404 si no existe y 409 si ya está desactivada o el periodo está cerrado', async () => {
    const { prisma } = prismaBaja(true);
    prisma.seccion.findUnique.mockResolvedValueOnce(null);
    await expect(desactivarSeccion('x', COORDINACION, prisma)).rejects.toMatchObject({
      status: 404,
    });

    const inactiva = prismaBaja(false);
    await expect(desactivarSeccion('sec-n', COORDINACION, inactiva.prisma)).rejects.toMatchObject({
      status: 409,
    });

    const cerrado = prismaBaja(true);
    cerrado.prisma.periodo.findUnique.mockResolvedValue({ estado: 'CERRADO' });
    await expect(desactivarSeccion('sec-n', COORDINACION, cerrado.prisma)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('desactivar: da de baja, pasa la asignación a histórica y audita', async () => {
    const { prisma, tx } = prismaBaja(true);
    const res = await desactivarSeccion('sec-n', COORDINACION, prisma);

    expect(tx.seccion.update).toHaveBeenCalledWith({
      where: { id: 'sec-n' },
      data: { activa: false },
    });
    expect(tx.asignacion.updateMany).toHaveBeenCalledWith({
      where: {
        seccionId: 'sec-n',
        estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
      },
      data: { estado: EstadoAsignacion.HISTORICA },
    });
    expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toContain('desactivada');
    expect(res.id).toBe('sec-n');
  });

  it('reactivar: exige Coordinación y valida existencia y estado', async () => {
    const { prisma } = prismaBaja(false);
    await expect(reactivarSeccion('sec-n', JEFATURA, prisma)).rejects.toMatchObject({
      status: 403,
    });
    prisma.seccion.findUnique.mockResolvedValueOnce(null);
    await expect(reactivarSeccion('x', COORDINACION, prisma)).rejects.toMatchObject({
      status: 404,
    });
    const activa = prismaBaja(true);
    await expect(reactivarSeccion('sec-n', COORDINACION, activa.prisma)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('reactivar: 409 si la sección se fusionó al aprobar “Dictar en laboratorio”', async () => {
    const { prisma, tx } = prismaBaja(false);
    prisma.solicitudFusionLaboratorio.findFirst.mockResolvedValue({ id: 'f1' });
    await expect(reactivarSeccion('sec-n', COORDINACION, prisma)).rejects.toMatchObject({
      status: 409,
    });
    expect(tx.seccion.update).not.toHaveBeenCalled();
  });

  it('reactivar: vuelve a activar y audita', async () => {
    const { prisma, tx } = prismaBaja(false);
    const res = await reactivarSeccion('sec-n', COORDINACION, prisma);
    expect(tx.seccion.update).toHaveBeenCalledWith({
      where: { id: 'sec-n' },
      data: { activa: true },
    });
    expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toContain('reactivada');
    expect(res.id).toBe('sec-n');
  });
});
