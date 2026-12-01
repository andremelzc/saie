import { EstadoAsignacion, EstadoPedidoInstalacion, RolCuenta, TipoEspacio } from '@prisma/client';
import { HttpError } from '../../../src/lib/http';
import { verificarAccesoEspacio } from '../../../src/services/acceso.service';
import {
  PedidoInstalacionSchema,
  anularPedidoInstalacion,
  atenderPedidosCubiertos,
  crearPedidoInstalacion,
  listarPedidosInstalacion,
} from '../../../src/services/pedidoInstalacion.service';

jest.mock('../../../src/services/acceso.service', () => ({ verificarAccesoEspacio: jest.fn() }));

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

const LAB = '11111111-1111-4111-8111-111111111111';
const SW_DOCKER = '22222222-2222-4222-8222-222222222222';
const SW_PYTHON = '33333333-3333-4333-8333-333333333333';
const SW_RETIRADO = '44444444-4444-4444-8444-444444444444';

function laboratorio(overrides: Record<string, unknown> = {}) {
  return {
    id: LAB,
    identificador: 'Lab 01',
    pabellon: 'Nuevo',
    piso: 2,
    tipo: TipoEspacio.LABORATORIO,
    aforoNominal: 30,
    softwareInstaladoCatalogo: [{ softwareId: SW_DOCKER }],
    ...overrides,
  };
}

function seccionConAsignacion(estado: EstadoAsignacion | null, espacioIds: string[] = []) {
  return {
    id: 'sec-1',
    codigoSeccion: '1',
    tipoEspacioRequerido: TipoEspacio.LABORATORIO,
    curso: { nombre: 'Algoritmos' },
    asignaciones: estado
      ? [{ estado, espacios: espacioIds.map((espacioId) => ({ espacioId })) }]
      : [],
  };
}

function filaPedido(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ped-1',
    estado: EstadoPedidoInstalacion.PENDIENTE,
    creadoEn: new Date('2026-11-01T10:00:00Z'),
    fechaLimite: new Date('2026-11-30T00:00:00Z'),
    fechaAtencion: null,
    nota: 'Urgente',
    softwareIds: [SW_PYTHON, SW_RETIRADO],
    espacio: laboratorio(),
    seccion: {
      id: 'sec-1',
      codigoSeccion: '1',
      curso: { codigo: 'IS101', nombre: 'Algoritmos' },
      horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00', id: 'h1' }],
      _count: { matriculas: 28 },
      asignaciones: [{ estado: EstadoAsignacion.ESCALADA }],
    },
    ...overrides,
  };
}

function dbMock() {
  return {
    seccion: { findUnique: jest.fn().mockResolvedValue(seccionConAsignacion('ESCALADA' as never)) },
    espacio: { findUnique: jest.fn().mockResolvedValue(laboratorio()) },
    software: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([{ id: SW_PYTHON, nombre: 'Python', version: '3.12' }]),
    },
    pedidoInstalacion: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue(filaPedido({ softwareIds: [SW_PYTHON] })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    registroAuditoria: { create: jest.fn().mockResolvedValue({}) },
  } as any;
}

beforeEach(() => jest.clearAllMocks());

describe('PedidoInstalacionSchema', () => {
  const base = { espacioId: LAB, softwareIds: [SW_PYTHON] };

  it('acepta un pedido mínimo y recorta la nota', () => {
    const ok = PedidoInstalacionSchema.parse({ ...base, nota: '  hola  ' });
    expect(ok.nota).toBe('hola');
  });

  it.each([
    ['laboratorio no uuid', { ...base, espacioId: 'x' }],
    ['sin programas', { ...base, softwareIds: [] }],
    ['demasiados programas', { ...base, softwareIds: Array(31).fill(SW_PYTHON) }],
    ['software no uuid', { ...base, softwareIds: ['x'] }],
    ['fecha con mal formato', { ...base, fechaLimite: '30/11/2026' }],
    ['fecha inexistente', { ...base, fechaLimite: '2026-02-31' }],
    ['nota muy larga', { ...base, nota: 'a'.repeat(501) }],
    ['clave extra', { ...base, otra: 1 }],
  ])('rechaza: %s', (_n, entrada) => {
    expect(PedidoInstalacionSchema.safeParse(entrada).success).toBe(false);
  });

  it('acepta una fecha límite válida', () => {
    expect(PedidoInstalacionSchema.safeParse({ ...base, fechaLimite: '2026-11-30' }).success).toBe(
      true,
    );
  });
});

describe('crearPedidoInstalacion', () => {
  const entrada = { espacioId: LAB, softwareIds: [SW_DOCKER, SW_PYTHON, SW_PYTHON] };

  it('404 si la sección no existe', async () => {
    const db = dbMock();
    db.seccion.findUnique.mockResolvedValue(null);
    await expect(crearPedidoInstalacion('x', entrada, COORDINACION, db)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('409 si la sección ya no está en revisión ni tiene asignación', async () => {
    const db = dbMock();
    db.seccion.findUnique.mockResolvedValue(seccionConAsignacion(null));
    await expect(crearPedidoInstalacion('sec-1', entrada, COORDINACION, db)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('ya no está en revisión'),
    });

    db.seccion.findUnique.mockResolvedValue(seccionConAsignacion(EstadoAsignacion.HISTORICA));
    await expect(crearPedidoInstalacion('sec-1', entrada, COORDINACION, db)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('409 si ya tiene laboratorio y el pedido es para otro', async () => {
    const db = dbMock();
    db.seccion.findUnique.mockResolvedValue(
      seccionConAsignacion(EstadoAsignacion.VIGENTE, ['otro-lab']),
    );
    await expect(crearPedidoInstalacion('sec-1', entrada, COORDINACION, db)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('solo se puede pedir la instalación en el suyo'),
    });
  });

  it('422 si el espacio no existe, no es laboratorio o no tiene aforo', async () => {
    const db = dbMock();
    for (const lab of [
      null,
      laboratorio({ tipo: TipoEspacio.AULA_TEORICA }),
      laboratorio({ aforoNominal: 0 }),
    ]) {
      db.espacio.findUnique.mockResolvedValue(lab);
      await expect(
        crearPedidoInstalacion('sec-1', entrada, COORDINACION, db),
      ).rejects.toMatchObject({ status: 422 });
    }
  });

  it('422 si algún programa no existe o está dado de baja', async () => {
    const db = dbMock();
    db.software.count.mockResolvedValue(1); // se pidieron 2 distintos
    await expect(crearPedidoInstalacion('sec-1', entrada, COORDINACION, db)).rejects.toMatchObject({
      status: 422,
    });
    expect(db.software.count).toHaveBeenCalledWith({
      where: { id: { in: [SW_DOCKER, SW_PYTHON] }, activo: true },
    });
  });

  it('409 si el laboratorio ya tiene todo lo pedido', async () => {
    const db = dbMock();
    db.software.count.mockResolvedValue(1);
    await expect(
      crearPedidoInstalacion(
        'sec-1',
        { espacioId: LAB, softwareIds: [SW_DOCKER] },
        COORDINACION,
        db,
      ),
    ).rejects.toMatchObject({ status: 409, message: 'Lab 01 ya tiene todo lo pedido' });
  });

  it('409 si ya hay un pedido pendiente para esa sección y laboratorio', async () => {
    const db = dbMock();
    db.software.count.mockResolvedValue(2);
    db.pedidoInstalacion.findFirst.mockResolvedValue({ id: 'ped-0' });
    await expect(crearPedidoInstalacion('sec-1', entrada, COORDINACION, db)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('pedido pendiente'),
    });
    expect(db.pedidoInstalacion.create).not.toHaveBeenCalled();
  });

  it('crea el pedido solo con lo que falta, sin fecha ni nota, y lo audita', async () => {
    const db = dbMock();
    db.software.count.mockResolvedValue(2);

    const dto = await crearPedidoInstalacion('sec-1', entrada, COORDINACION, db);

    const data = db.pedidoInstalacion.create.mock.calls[0][0].data;
    expect(data).toEqual({
      seccionId: 'sec-1',
      espacioId: LAB,
      softwareIds: [SW_PYTHON],
      fechaLimite: null,
      nota: null,
      creadoPorId: 'cuenta-coord',
    });
    const asiento = db.registroAuditoria.create.mock.calls[0][0].data;
    expect(asiento).toMatchObject({
      tipoEvento: 'DECISION_INSTALACION',
      cuentaId: 'cuenta-coord',
      seccionId: 'sec-1',
      espaciosIds: [LAB],
    });
    expect(asiento.detalle).toContain('Python 3.12');
    expect(dto.id).toBe('ped-1');
    expect(dto.fechaLimite).toBe('2026-11-30');
    expect(dto.software).toEqual([
      { id: SW_PYTHON, nombre: 'Python', version: '3.12', instalado: false },
    ]);
    expect(dto.seccion).toMatchObject({
      codigoCurso: 'IS101',
      alumnosMatriculados: 28,
      enRevision: true,
    });
    expect(dto.seccion.horarios).toEqual([
      { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
    ]);
  });

  it('guarda la fecha límite y la nota; vale pedir en el laboratorio donde ya está asignada', async () => {
    const db = dbMock();
    db.seccion.findUnique.mockResolvedValue(seccionConAsignacion(EstadoAsignacion.VIGENTE, [LAB]));
    db.software.count.mockResolvedValue(2);

    await crearPedidoInstalacion(
      'sec-1',
      { ...entrada, fechaLimite: '2026-12-15', nota: 'Para el lunes' },
      COORDINACION,
      db,
    );

    const data = db.pedidoInstalacion.create.mock.calls[0][0].data;
    expect(data.fechaLimite).toEqual(new Date('2026-12-15T00:00:00Z'));
    expect(data.nota).toBe('Para el lunes');
  });
});

describe('listarPedidosInstalacion', () => {
  it('Coordinación ve todos los pendientes por defecto y con los nombres del catálogo', async () => {
    const db = dbMock();
    db.pedidoInstalacion.findMany.mockResolvedValue([
      filaPedido(),
      filaPedido({
        id: 'ped-2',
        fechaLimite: null,
        softwareIds: [SW_DOCKER],
        seccion: { ...filaPedido().seccion, asignaciones: [] },
      }),
    ]);

    const res = await listarPedidosInstalacion(undefined, COORDINACION, db);

    const args = db.pedidoInstalacion.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ estado: EstadoPedidoInstalacion.PENDIENTE });
    expect(args.take).toBe(200);
    const ids = db.software.findMany.mock.calls[0][0].where.id.in;
    expect(ids.sort()).toEqual([SW_DOCKER, SW_PYTHON, SW_RETIRADO].sort());
    expect(res).toHaveLength(2);
    // Python está en catálogo y no instalado; el retirado se rotula como tal.
    expect(res[0].software).toEqual([
      { id: SW_PYTHON, nombre: 'Python', version: '3.12', instalado: false },
      { id: SW_RETIRADO, nombre: 'Programa retirado del catálogo', version: '', instalado: false },
    ]);
    expect(res[1].fechaLimite).toBeNull();
    expect(res[1].seccion.enRevision).toBe(false);
    expect(res[1].software[0].instalado).toBe(true);
  });

  it('respeta el estado pedido', async () => {
    const db = dbMock();
    await listarPedidosInstalacion(EstadoPedidoInstalacion.ATENDIDO, COORDINACION, db);
    expect(db.pedidoInstalacion.findMany.mock.calls[0][0].where.estado).toBe(
      EstadoPedidoInstalacion.ATENDIDO,
    );
  });

  it('Jefatura solo ve los pedidos de los laboratorios que tiene a cargo', async () => {
    const db = dbMock();
    await listarPedidosInstalacion(undefined, JEFATURA, db);
    expect(db.pedidoInstalacion.findMany.mock.calls[0][0].where).toEqual({
      estado: EstadoPedidoInstalacion.PENDIENTE,
      espacio: { responsables: { some: { cuentaId: 'cuenta-jef' } } },
    });
  });
});

describe('anularPedidoInstalacion', () => {
  it('404 si el pedido no existe', async () => {
    const db = dbMock();
    db.pedidoInstalacion.findUnique.mockResolvedValue(null);
    await expect(anularPedidoInstalacion('x', JEFATURA, db)).rejects.toMatchObject({ status: 404 });
  });

  it('propaga el 403 si Jefatura no tiene a cargo el laboratorio', async () => {
    const db = dbMock();
    db.pedidoInstalacion.findUnique.mockResolvedValue({ id: 'ped-1', espacioId: LAB });
    (verificarAccesoEspacio as jest.Mock).mockRejectedValueOnce(new HttpError(403, 'sin acceso'));
    await expect(anularPedidoInstalacion('ped-1', JEFATURA, db)).rejects.toMatchObject({
      status: 403,
    });
    expect(db.pedidoInstalacion.updateMany).not.toHaveBeenCalled();
  });

  it('409 si el pedido ya no está pendiente', async () => {
    const db = dbMock();
    db.pedidoInstalacion.findUnique.mockResolvedValue({ id: 'ped-1', espacioId: LAB });
    db.pedidoInstalacion.updateMany.mockResolvedValue({ count: 0 });
    await expect(anularPedidoInstalacion('ped-1', JEFATURA, db)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('anula el pedido pendiente y anota la fecha', async () => {
    const db = dbMock();
    db.pedidoInstalacion.findUnique.mockResolvedValue({ id: 'ped-1', espacioId: LAB });
    await anularPedidoInstalacion('ped-1', JEFATURA, db);

    expect(verificarAccesoEspacio).toHaveBeenCalledWith(JEFATURA, LAB, db);
    const args = db.pedidoInstalacion.updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: 'ped-1', estado: EstadoPedidoInstalacion.PENDIENTE });
    expect(args.data.estado).toBe(EstadoPedidoInstalacion.ANULADO);
    expect(args.data.fechaAtencion).toBeInstanceOf(Date);
  });
});

describe('atenderPedidosCubiertos', () => {
  function tx(pendientes: unknown[], instalados: string[], count = 1) {
    return {
      pedidoInstalacion: {
        findMany: jest.fn().mockResolvedValue(pendientes),
        updateMany: jest.fn().mockResolvedValue({ count }),
      },
      espacioSoftware: {
        findMany: jest.fn().mockResolvedValue(instalados.map((softwareId) => ({ softwareId }))),
      },
    } as any;
  }

  it('sin pedidos pendientes no consulta el software instalado', async () => {
    const t = tx([], []);
    expect(await atenderPedidosCubiertos(LAB, t)).toBe(0);
    expect(t.espacioSoftware.findMany).not.toHaveBeenCalled();
  });

  it('si ninguno quedó cubierto no actualiza nada', async () => {
    const t = tx([{ id: 'p1', softwareIds: [SW_DOCKER, SW_PYTHON] }], [SW_DOCKER]);
    expect(await atenderPedidosCubiertos(LAB, t)).toBe(0);
    expect(t.pedidoInstalacion.updateMany).not.toHaveBeenCalled();
  });

  it('marca como atendidos solo los pedidos totalmente cubiertos', async () => {
    const t = tx(
      [
        { id: 'p1', softwareIds: [SW_DOCKER] },
        { id: 'p2', softwareIds: [SW_DOCKER, SW_PYTHON] },
      ],
      [SW_DOCKER],
    );
    expect(await atenderPedidosCubiertos(LAB, t)).toBe(1);
    const args = t.pedidoInstalacion.updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: { in: ['p1'] } });
    expect(args.data.estado).toBe(EstadoPedidoInstalacion.ATENDIDO);
    expect(args.data.fechaAtencion).toBeInstanceOf(Date);
  });
});
