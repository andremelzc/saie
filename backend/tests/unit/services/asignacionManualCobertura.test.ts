import { EstadoAsignacion, OrigenAsignacion, TipoEspacio } from '@prisma/client';
import { bus } from '../../../src/events/bus';
import { HttpError } from '../../../src/lib/http';
import {
  AsignacionManualSchema,
  asignarAMano,
  obtenerOpcionesManual,
} from '../../../src/services/asignacionManual.service';
import {
  cargarContextoEspacios,
  cargarSeccionInputPorId,
} from '../../../src/services/motor.service';

jest.mock('../../../src/services/motor.service', () => ({
  cargarContextoEspacios: jest.fn(),
  cargarSeccionInputPorId: jest.fn(),
}));

const cargarSeccion = cargarSeccionInputPorId as jest.Mock;
const cargarEspacios = cargarContextoEspacios as jest.Mock;

const UUID_A = '00000000-0000-4000-8000-00000000000a';
const UUID_B = '00000000-0000-4000-8000-00000000000b';
const lunes = { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' };
const auth = { sub: 'coord-1', rol: 'COORDINACION_ACADEMICA' } as any;

const matlab = { nombre: 'Matlab', nombreNormalizado: 'matlab', version: '2024' };

function seccion(over: Record<string, unknown> = {}) {
  return {
    id: 'sec-1',
    cursoId: 'cur-1',
    codigoCurso: 'CC100',
    nombreCurso: 'Algoritmos',
    codigoSeccion: 'S1',
    periodo: '2026-2',
    tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
    softwareRequerido: [],
    alumnosMatriculados: 30,
    horarios: [lunes],
    ...over,
  };
}

function espacio(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    identificador: `Aula ${id}`,
    pabellon: 'A',
    piso: 1,
    tipo: TipoEspacio.AULA_TEORICA,
    aforoNominal: 40,
    pcsMalogradas: null,
    softwareInstalado: [],
    ...over,
  };
}

function vigenteDeOtra(espacioIds: string[], horarios = [lunes]) {
  return {
    espacios: espacioIds.map((espacioId) => ({ espacioId })),
    seccion: { horarios },
  };
}

function crearPrisma(opts: { vigentes?: unknown[]; actual?: unknown } = {}) {
  const tx = {
    asignacion: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({ id: 'asig-nueva' }),
    },
    registroAuditoria: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    asignacion: {
      findMany: jest.fn().mockResolvedValue(opts.vigentes ?? []),
      findFirst: jest.fn().mockResolvedValue(opts.actual ?? null),
    },
    $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return { prisma: prisma as any, tx };
}

function configurar(sec: unknown, espacios: unknown[]) {
  cargarSeccion.mockResolvedValue(sec);
  cargarEspacios.mockResolvedValue({ todosLosEspacios: espacios, obtenerVecinos: () => [] });
}

describe('AsignacionManualSchema', () => {
  const valido = { espacioIds: [UUID_A], motivo: 'Pedido de la Dirección' };

  it('acepta una entrada válida y recorta el motivo', () => {
    const r = AsignacionManualSchema.parse({ ...valido, motivo: '  Pedido de la Dirección  ' });
    expect(r.motivo).toBe('Pedido de la Dirección');
  });

  it.each([
    ['sin espacios', { ...valido, espacioIds: [] }],
    ['más de 4 espacios', { ...valido, espacioIds: [UUID_A, UUID_B, UUID_A, UUID_B, UUID_A] }],
    ['id que no es uuid', { ...valido, espacioIds: ['x'] }],
    ['motivo corto', { ...valido, motivo: 'corto' }],
    ['motivo demasiado largo', { ...valido, motivo: 'x'.repeat(501) }],
    ['campo desconocido', { ...valido, otro: 1 }],
  ])('rechaza %s', (_caso, entrada) => {
    expect(AsignacionManualSchema.safeParse(entrada).success).toBe(false);
  });
});

describe('obtenerOpcionesManual', () => {
  beforeEach(() => jest.clearAllMocks());

  it('404 si la sección no existe', async () => {
    cargarSeccion.mockResolvedValue(null);
    const { prisma } = crearPrisma();
    await expect(obtenerOpcionesManual('zz', prisma)).rejects.toMatchObject({
      status: 404,
      message: "La sección con ID 'zz' no existe",
    });
  });

  it('422 si la sección no tiene horario', async () => {
    cargarSeccion.mockResolvedValue(seccion({ horarios: [] }));
    const { prisma } = crearPrisma();
    await expect(obtenerOpcionesManual('sec-1', prisma)).rejects.toBeInstanceOf(HttpError);
    await expect(obtenerOpcionesManual('sec-1', prisma)).rejects.toMatchObject({ status: 422 });
  });

  it('excluye los espacios ocupados a esa hora y los de aforo 0, y marca el actual', async () => {
    configurar(seccion(), [
      espacio('libre'),
      espacio('ocupado'),
      espacio('ocupado-otro-dia'),
      espacio('sin-aforo', { aforoNominal: 0 }),
      espacio('actual'),
    ]);
    const { prisma } = crearPrisma({
      vigentes: [
        vigenteDeOtra(['ocupado']),
        vigenteDeOtra(['ocupado-otro-dia'], [{ ...lunes, diaSemana: 'MARTES' }]),
      ],
      actual: { estado: EstadoAsignacion.VIGENTE, espacios: [{ espacioId: 'actual' }] },
    });

    const r = await obtenerOpcionesManual('sec-1', prisma);

    expect(r).toMatchObject({
      seccionId: 'sec-1',
      alumnosMatriculados: 30,
      tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
    });
    const ids = r.opciones.map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(['libre', 'actual', 'ocupado-otro-dia']));
    expect(ids).not.toContain('ocupado');
    expect(ids).not.toContain('sin-aforo');
    expect(r.opciones.find((o) => o.id === 'actual')?.actual).toBe(true);
    expect(r.opciones.find((o) => o.id === 'libre')?.actual).toBe(false);
    expect(prisma.asignacion.findMany.mock.calls[0][0].where).toMatchObject({
      estado: EstadoAsignacion.VIGENTE,
      seccionId: { not: 'sec-1' },
      seccion: { periodo: '2026-2' },
    });
  });

  it('ordena: primero el tipo pedido, luego menos faltantes, luego los que alcanzan, luego menor aforo', async () => {
    configurar(seccion({ alumnosMatriculados: 30 }), [
      espacio('grande', { aforoNominal: 100 }),
      espacio('justo', { aforoNominal: 30 }),
      espacio('chico', { aforoNominal: 10 }),
      espacio('lab', { tipo: TipoEspacio.LABORATORIO, aforoNominal: 30, pcsMalogradas: 0 }),
    ]);
    const { prisma } = crearPrisma();

    const r = await obtenerOpcionesManual('sec-1', prisma);

    expect(r.opciones.map((o) => o.id)).toEqual(['justo', 'grande', 'chico', 'lab']);
  });

  it('la capacidad de un laboratorio descuenta las PCs malogradas', async () => {
    configurar(seccion({ tipoEspacioRequerido: TipoEspacio.LABORATORIO }), [
      espacio('lab', { tipo: TipoEspacio.LABORATORIO, aforoNominal: 30, pcsMalogradas: 5 }),
    ]);
    const { prisma } = crearPrisma();
    const r = await obtenerOpcionesManual('sec-1', prisma);
    expect(r.opciones[0].aforoReal).toBe(25);
  });

  it('en laboratorios lista el software que falta y pone primero al que lo tiene todo', async () => {
    configurar(
      seccion({
        tipoEspacioRequerido: TipoEspacio.LABORATORIO,
        softwareRequerido: [{ ...matlab, comparacionVersion: 'CUALQUIERA' }],
      }),
      [
        espacio('lab-sin', { tipo: TipoEspacio.LABORATORIO, pcsMalogradas: 0 }),
        espacio('lab-con', {
          tipo: TipoEspacio.LABORATORIO,
          pcsMalogradas: 0,
          softwareInstalado: [matlab],
        }),
        // Un aula teórica para una sección de laboratorio también reporta lo que le falta.
        espacio('aula'),
      ],
    );
    const { prisma } = crearPrisma();

    const r = await obtenerOpcionesManual('sec-1', prisma);

    expect(r.opciones.map((o) => [o.id, o.faltan])).toEqual([
      ['lab-con', []],
      ['lab-sin', ['Matlab 2024']],
      ['aula', ['Matlab 2024']],
    ]);
  });

  it('un aula teórica para una sección de aula no reporta software faltante', async () => {
    configurar(seccion({ softwareRequerido: [{ ...matlab, comparacionVersion: 'CUALQUIERA' }] }), [
      espacio('aula'),
    ]);
    const { prisma } = crearPrisma();
    const r = await obtenerOpcionesManual('sec-1', prisma);
    expect(r.opciones[0].faltan).toEqual([]);
  });

  it('un laboratorio sin lista de software instalado ni requerimientos no tiene faltantes', async () => {
    configurar(seccion({ softwareRequerido: undefined }), [
      espacio('lab', {
        tipo: TipoEspacio.LABORATORIO,
        pcsMalogradas: 0,
        softwareInstalado: undefined,
      }),
    ]);
    const { prisma } = crearPrisma();
    const r = await obtenerOpcionesManual('sec-1', prisma);
    expect(r.opciones[0].faltan).toEqual([]);
  });
});

describe('asignarAMano', () => {
  let emitir: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    emitir = jest.spyOn(bus, 'emitir').mockResolvedValue(undefined);
  });
  afterEach(() => emitir.mockRestore());

  const entrada = (over: Record<string, unknown> = {}) => ({
    espacioIds: ['e1'],
    motivo: 'Lo pidió la Dirección',
    ...over,
  });

  it('409 si algún espacio ya no está libre y no escribe nada', async () => {
    configurar(seccion(), [espacio('e1')]);
    const { prisma } = crearPrisma({ vigentes: [vigenteDeOtra(['e1'])] });

    await expect(asignarAMano('sec-1', entrada(), auth, prisma)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('ya no está libre'),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('409 si el espacio ni siquiera existe', async () => {
    configurar(seccion(), [espacio('e1')]);
    const { prisma } = crearPrisma();
    await expect(
      asignarAMano(
        'sec-1',
        entrada({ espacioIds: ['e1', 'fantasma'] }),
        auth,
        prismaSinEscritura(prisma),
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('asigna a mano un espacio que cumple todo, sin avisos ni confirmar', async () => {
    configurar(seccion(), [espacio('e1')]);
    const { prisma, tx } = crearPrisma();

    const r = await asignarAMano('sec-1', entrada(), auth, prisma);

    expect(r).toEqual({ asignacionId: 'asig-nueva', avisos: [] });
    expect(tx.asignacion.updateMany).toHaveBeenCalledWith({
      where: {
        seccionId: 'sec-1',
        estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
      },
      data: { estado: EstadoAsignacion.HISTORICA },
    });
    expect(tx.asignacion.create).toHaveBeenCalledWith({
      data: {
        seccionId: 'sec-1',
        estado: EstadoAsignacion.VIGENTE,
        origen: OrigenAsignacion.MANUAL,
        motivoManual: 'Lo pidió la Dirección',
        espacios: { create: [{ espacioId: 'e1' }] },
      },
    });
    expect(tx.registroAuditoria.create).toHaveBeenCalledWith({
      data: {
        tipoEvento: 'ASIGNACION_MANUAL',
        asignacionId: 'asig-nueva',
        cuentaId: 'coord-1',
        origen: 'MANUAL',
        seccionId: 'sec-1',
        espaciosIds: ['e1'],
        detalle: 'Asignación manual a Aula e1 · Pabellón A. Motivo: Lo pidió la Dirección',
      },
    });
    // Sin asignación previa no hay aviso de cambio de aula.
    expect(emitir).not.toHaveBeenCalled();
  });

  it('quita los espacios repetidos', async () => {
    configurar(seccion(), [espacio('e1')]);
    const { prisma, tx } = crearPrisma();
    await asignarAMano('sec-1', entrada({ espacioIds: ['e1', 'e1'] }), auth, prisma);
    expect(tx.asignacion.create.mock.calls[0][0].data.espacios).toEqual({
      create: [{ espacioId: 'e1' }],
    });
  });

  describe('avisos que exigen confirmar', () => {
    it('falta de capacidad: 409 sin confirmar', async () => {
      configurar(seccion({ alumnosMatriculados: 50 }), [espacio('e1', { aforoNominal: 40 })]);
      const { prisma } = crearPrisma();

      await expect(asignarAMano('sec-1', entrada(), auth, prisma)).rejects.toMatchObject({
        status: 409,
        message: 'Confirma la asignación: tiene 40 lugares para 50 alumnos.',
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('con confirmar guarda y deja la advertencia en la auditoría', async () => {
      configurar(seccion({ alumnosMatriculados: 50 }), [espacio('e1', { aforoNominal: 40 })]);
      const { prisma, tx } = crearPrisma();

      const r = await asignarAMano('sec-1', entrada({ confirmar: true }), auth, prisma);

      expect(r.avisos).toEqual(['tiene 40 lugares para 50 alumnos']);
      expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toContain(
        '(confirmada aunque tiene 40 lugares para 50 alumnos)',
      );
    });

    it('suma el aforo de varios espacios antes de avisar', async () => {
      configurar(seccion({ alumnosMatriculados: 60 }), [
        espacio('e1', { aforoNominal: 40 }),
        espacio('e2', { aforoNominal: 30 }),
      ]);
      const { prisma } = crearPrisma();
      const r = await asignarAMano('sec-1', entrada({ espacioIds: ['e1', 'e2'] }), auth, prisma);
      expect(r.avisos).toEqual([]);
    });

    it('software faltante y tipo distinto: avisa de ambos', async () => {
      configurar(
        seccion({
          tipoEspacioRequerido: TipoEspacio.LABORATORIO,
          softwareRequerido: [{ ...matlab, comparacionVersion: 'CUALQUIERA' }],
        }),
        [espacio('e1')],
      );
      const { prisma } = crearPrisma();

      await expect(asignarAMano('sec-1', entrada(), auth, prisma)).rejects.toMatchObject({
        status: 409,
        message: 'Confirma la asignación: le falta Matlab 2024; la sección pide laboratorio.',
      });
      const r = await asignarAMano('sec-1', entrada({ confirmar: true }), auth, prisma);
      expect(r.avisos).toEqual(['le falta Matlab 2024', 'la sección pide laboratorio']);
    });

    it('un laboratorio para una sección de aula teórica avisa que pide aula teórica', async () => {
      configurar(seccion(), [espacio('e1', { tipo: TipoEspacio.LABORATORIO, pcsMalogradas: 0 })]);
      const { prisma } = crearPrisma();
      const r = await asignarAMano('sec-1', entrada({ confirmar: true }), auth, prisma);
      expect(r.avisos).toEqual(['la sección pide aula teórica']);
    });
  });

  it('avisa al docente si la sección cambia de aula y archiva la asignación anterior', async () => {
    configurar(seccion(), [espacio('e1'), espacio('e2')]);
    const { prisma } = crearPrisma({
      actual: { estado: EstadoAsignacion.VIGENTE, espacios: [{ espacioId: 'e1' }] },
    });

    await asignarAMano('sec-1', entrada({ espacioIds: ['e2'] }), auth, prisma);

    expect(emitir).toHaveBeenCalledTimes(1);
    const [nombre, evento] = emitir.mock.calls[0];
    expect(nombre).toBe('asignacion.cambiada');
    expect(evento).toMatchObject({
      seccionId: 'sec-1',
      codigoCurso: 'CC100',
      espaciosAnteriores: [{ id: 'e1', identificador: 'Aula e1' }],
      espaciosNuevos: [{ id: 'e2', identificador: 'Aula e2' }],
    });
  });

  it('si fija el mismo espacio que ya tenía no avisa de cambio', async () => {
    configurar(seccion(), [espacio('e1')]);
    const { prisma } = crearPrisma({
      actual: { estado: EstadoAsignacion.VIGENTE, espacios: [{ espacioId: 'e1' }] },
    });
    await asignarAMano('sec-1', entrada(), auth, prisma);
    expect(emitir).not.toHaveBeenCalled();
  });

  it('si la transacción falla no se emite ningún aviso', async () => {
    configurar(seccion(), [espacio('e1'), espacio('e2')]);
    const { prisma } = crearPrisma({
      actual: { estado: EstadoAsignacion.VIGENTE, espacios: [{ espacioId: 'e1' }] },
    });
    prisma.$transaction.mockRejectedValue(new Error('db caída'));

    await expect(
      asignarAMano('sec-1', entrada({ espacioIds: ['e2'] }), auth, prisma),
    ).rejects.toThrow('db caída');
    expect(emitir).not.toHaveBeenCalled();
  });
});

/** Deja claro en la prueba que el 409 se decide antes de abrir la transacción. */
function prismaSinEscritura<T extends { $transaction: jest.Mock }>(prisma: T): T {
  prisma.$transaction.mockRejectedValue(new Error('no debía escribir'));
  return prisma;
}
