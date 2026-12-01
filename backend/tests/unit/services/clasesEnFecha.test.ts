/**
 * DO-12: clases de un solo día (cambio de aula y recuperaciones). Prisma y los servicios vecinos
 * van simulados; las reglas puras (contiguos, capacidad, software) y las fechas son las reales.
 */
import { RolCuenta } from '@prisma/client';
import { bus } from '../../../src/events/bus';
import { HttpError } from '../../../src/lib/http';
import { logger } from '../../../src/lib/logger';
import {
  actorDe,
  aClaseDTO,
  AnularClaseSchema,
  anularClaseEnFecha,
  consultarOpciones,
  crearClaseEnFecha,
  CrearClaseEnFechaSchema,
  listarClasesDeDocente,
  listarClasesDeEspacio,
  listarClasesParaCoordinacion,
  listarEspaciosParaMover,
  listarSeccionesParaClase,
  OpcionesClaseSchema,
  reubicarClasesEnChoque,
  resolverClaseEnFecha,
  retirarClaseEnFecha,
} from '../../../src/services/clasesEnFecha.service';
import {
  registrarAccionDePersona,
  registrarDecision,
} from '../../../src/services/auditoriaAcciones.service';
import { obtenerDocenteDeCuenta } from '../../../src/services/docente.service';
import {
  asegurarPeriodoEscribible,
  obtenerPeriodoVigente,
} from '../../../src/services/periodo.service';

jest.mock('../../../src/events/bus', () => ({ bus: { emitir: jest.fn() } }));
jest.mock('../../../src/services/auditoriaAcciones.service', () => ({
  registrarAccionDePersona: jest.fn(),
  registrarDecision: jest.fn(),
}));
jest.mock('../../../src/services/docente.service', () => ({ obtenerDocenteDeCuenta: jest.fn() }));
jest.mock('../../../src/services/periodo.service', () => ({
  asegurarPeriodoEscribible: jest.fn(),
  obtenerPeriodoVigente: jest.fn(),
}));

// Martes 1 dic. 2026, 10:00 en Lima. El jueves siguiente es 2026-12-03.
const AHORA = new Date('2026-12-01T15:00:00Z');
const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const esp = (id: string, o: Record<string, unknown> = {}): any => ({
  id,
  identificador: `Aula ${id}`,
  tipo: 'AULA_TEORICA',
  pabellon: 'NUEVO',
  piso: 1,
  aforoNominal: 30,
  pcsMalogradas: null,
  habilitado: true,
  distanciaAscensor: 5,
  softwareInstaladoCatalogo: [],
  ...o,
});

const ESPACIOS = () => [
  esp('e1'),
  esp('e2'),
  esp('e3', { piso: 2 }),
  esp('e4'),
  esp('lab1', { tipo: 'LABORATORIO' }),
];

const PYTHON = { nombre: 'Python', nombreNormalizado: 'python', version: '3.12' };

const seccionPedido = (o: Record<string, unknown> = {}): any => ({
  id: 's1',
  periodo: '2026-2',
  activa: true,
  docenteId: 'd1',
  codigoSeccion: '1',
  tipoEspacioRequerido: 'AULA_TEORICA',
  curso: { codigo: 'IS101', nombre: 'Algoritmos' },
  docente: { id: 'd1', nombre: 'Dra. García', condicionAccesible: false },
  horarios: [{ id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' }],
  matriculas: [
    { alumnoId: 'a1', movilidadReducida: false },
    { alumnoId: 'a2', movilidadReducida: false },
  ],
  softwareRequerido: [],
  asignaciones: [{ espacios: [{ espacio: esp('e1') }] }],
  ...o,
});

const detalle = (o: Record<string, unknown> = {}): any => ({
  id: 'cl1',
  seccionId: 's1',
  horarioId: 'h1',
  horario: { id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' },
  fecha: new Date('2026-12-03T00:00:00Z'),
  horaInicio: null,
  horaFin: null,
  estado: 'PENDIENTE',
  motivo: 'Proyector dañado',
  motivoRechazo: null,
  sinAula: false,
  docenteId: 'd1',
  creadaEn: new Date('2026-11-30T12:00:00Z'),
  seccion: {
    id: 's1',
    periodo: '2026-2',
    codigoSeccion: '1',
    docenteId: 'd1',
    tipoEspacioRequerido: 'AULA_TEORICA',
    curso: { codigo: 'IS101', nombre: 'Algoritmos' },
    docente: { nombre: 'Dra. García' },
    _count: { matriculas: 2 },
  },
  espacios: [{ espacioId: 'e2', espacio: esp('e2') }],
  ...o,
});

const recuperacion = (o: Record<string, unknown> = {}) =>
  detalle({
    id: 'rec1',
    horarioId: null,
    horario: null,
    fecha: new Date('2026-12-02T00:00:00Z'),
    horaInicio: '14:00',
    horaFin: '16:00',
    ...o,
  });

function prismaMock(): any {
  const p: any = {
    seccion: {
      findUnique: jest.fn().mockResolvedValue(seccionPedido()),
      findUniqueOrThrow: jest.fn().mockResolvedValue(seccionPedido()),
      findMany: jest.fn().mockResolvedValue([]),
    },
    periodo: {
      findUnique: jest.fn().mockResolvedValue({
        fechaInicio: new Date('2026-08-01T00:00:00Z'),
        fechaFin: new Date('2026-12-20T00:00:00Z'),
      }),
    },
    espacio: {
      findMany: jest.fn().mockResolvedValue(ESPACIOS()),
      findUnique: jest.fn(),
    },
    espacioContiguo: { findMany: jest.fn().mockResolvedValue([]) },
    claseEnFecha: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(detalle()),
      findUniqueOrThrow: jest.fn().mockResolvedValue(detalle()),
      create: jest.fn().mockResolvedValue({ id: 'cl1' }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    claseEnFechaEspacio: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    asignacion: { findMany: jest.fn().mockResolvedValue([]) },
    matricula: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    espacioResponsable: { findMany: jest.fn().mockResolvedValue([]) },
    docente: {},
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  p.$transaction = jest.fn((fn: (tx: any) => unknown) => fn(p));
  return p;
}

const DOCENTE = { cuentaId: 'cuenta-doc', docenteId: 'd1' };
const COORD = { cuentaId: 'coord-1' };
const AUTH_COORD: any = { sub: 'coord-1', rol: RolCuenta.COORDINACION_ACADEMICA };

const MOTIVO = 'Proyector dañado en el aula';
const pedirCambio = (o: Record<string, unknown> = {}): any => ({
  seccionId: 's1',
  horarioId: 'h1',
  fecha: '2026-12-03',
  espacioIds: ['e2'],
  motivo: MOTIVO,
  ...o,
});
const pedirRecuperacion = (o: Record<string, unknown> = {}): any => ({
  seccionId: 's1',
  fecha: '2026-12-03',
  horaInicio: '14:00',
  horaFin: '16:00',
  espacioIds: ['e2'],
  motivo: MOTIVO,
  ...o,
});

const falla = (promesa: Promise<unknown>, status: number, texto?: string | RegExp) =>
  expect(promesa).rejects.toMatchObject({
    status,
    ...(texto && { message: typeof texto === 'string' ? texto : expect.stringMatching(texto) }),
  });

let prisma: any;

beforeEach(() => {
  jest.resetAllMocks();
  (obtenerPeriodoVigente as jest.Mock).mockResolvedValue('2026-2');
  (asegurarPeriodoEscribible as jest.Mock).mockResolvedValue(undefined);
  (obtenerDocenteDeCuenta as jest.Mock).mockResolvedValue({ id: 'd1' });
  (registrarAccionDePersona as jest.Mock).mockResolvedValue(true);
  prisma = prismaMock();
});

describe('esquemas Zod', () => {
  const mensajes = (r: any) => r.error.issues.map((i: any) => i.message);

  it('OpcionesClaseSchema acepta un cambio de aula y una recuperación', () => {
    expect(
      OpcionesClaseSchema.safeParse({
        seccionId: UUID(1),
        horarioId: UUID(2),
        fecha: '2026-12-03',
        tipo: 'AULA_TEORICA',
      }).success,
    ).toBe(true);
    expect(
      OpcionesClaseSchema.safeParse({
        seccionId: UUID(1),
        fecha: '2026-12-03',
        horaInicio: '14:00',
        horaFin: '16:00',
        tipo: 'LABORATORIO',
      }).success,
    ).toBe(true);
  });

  it('rechaza horas en un cambio de aula', () => {
    const r = OpcionesClaseSchema.safeParse({
      seccionId: UUID(1),
      horarioId: UUID(2),
      fecha: '2026-12-03',
      horaInicio: '08:00',
      tipo: 'AULA_TEORICA',
    });
    expect(r.success).toBe(false);
    expect(mensajes(r)).toContain('Un cambio de aula no cambia la hora de la clase');
  });

  it('exige las dos horas en una recuperación y que el fin sea posterior', () => {
    const base = { seccionId: UUID(1), fecha: '2026-12-03', tipo: 'AULA_TEORICA' };
    expect(mensajes(OpcionesClaseSchema.safeParse({ ...base, horaInicio: '14:00' }))).toContain(
      'Indica la hora de inicio y de fin de la recuperación',
    );
    expect(
      mensajes(OpcionesClaseSchema.safeParse({ ...base, horaInicio: '16:00', horaFin: '16:00' })),
    ).toContain('La hora de fin debe ser posterior a la de inicio');
    expect(
      mensajes(OpcionesClaseSchema.safeParse({ ...base, horaInicio: '25:00', horaFin: '26:00' })),
    ).toContain('La hora debe tener formato HH:mm');
  });

  it('valida sección, fecha y tipo', () => {
    const r = OpcionesClaseSchema.safeParse({
      seccionId: 'x',
      horarioId: UUID(2),
      fecha: '2026-02-31',
      tipo: 'OTRO',
    });
    const m = mensajes(r);
    expect(m).toContain('Elige la sección');
    expect(m).toContain('La fecha no es válida');
    expect(m).toContain('Elige el tipo de espacio');
    expect(mensajes(OpcionesClaseSchema.safeParse({}))).toEqual(
      expect.arrayContaining(['Elige la fecha']),
    );
  });

  it('CrearClaseEnFechaSchema valida espacios y motivo', () => {
    const base = { seccionId: UUID(1), horarioId: UUID(2), fecha: '2026-12-03' };
    expect(
      CrearClaseEnFechaSchema.safeParse({ ...base, espacioIds: [UUID(3)], motivo: ' Motivo ok ' })
        .success,
    ).toBe(true);
    expect(
      mensajes(CrearClaseEnFechaSchema.safeParse({ ...base, espacioIds: [], motivo: MOTIVO })),
    ).toContain('Elige un espacio');
    expect(
      mensajes(
        CrearClaseEnFechaSchema.safeParse({
          ...base,
          espacioIds: [1, 2, 3, 4, 5].map(UUID),
          motivo: MOTIVO,
        }),
      ),
    ).toContain('Elige como máximo 4 espacios');
    expect(
      mensajes(CrearClaseEnFechaSchema.safeParse({ ...base, espacioIds: ['x'], motivo: 'abc' })),
    ).toEqual(
      expect.arrayContaining([
        'El espacio indicado no es válido',
        'Explica el motivo (al menos 5 caracteres)',
      ]),
    );
    expect(
      CrearClaseEnFechaSchema.safeParse({
        ...base,
        espacioIds: [UUID(3)],
        motivo: MOTIVO,
        extra: 1,
      }).success,
    ).toBe(false);
  });

  it('AnularClaseSchema pide un motivo entre 5 y 300 caracteres', () => {
    expect(AnularClaseSchema.safeParse({ motivo: 'Se suspende' }).success).toBe(true);
    expect(AnularClaseSchema.safeParse({ motivo: 'no' }).success).toBe(false);
    expect(AnularClaseSchema.safeParse({ motivo: 'x'.repeat(301) }).success).toBe(false);
    expect(AnularClaseSchema.safeParse({}).success).toBe(false);
  });
});

describe('consultarOpciones', () => {
  const entrada = (o: Record<string, unknown> = {}): any => ({
    seccionId: 's1',
    horarioId: 'h1',
    fecha: '2026-12-03',
    tipo: 'AULA_TEORICA',
    ...o,
  });

  it('ofrece los espacios libres y no el aula habitual', async () => {
    const r = await consultarOpciones(entrada(), DOCENTE, prisma, AHORA);
    expect(r).toMatchObject({
      alumnos: 2,
      urgente: false,
      docenteOcupado: null,
      alumnosConOtraClase: 0,
    });
    const ids = r.opciones.map((o) => o.espacioIds[0]);
    expect(ids).toEqual(expect.arrayContaining(['e2', 'e3', 'e4']));
    expect(ids).not.toContain('e1');
    expect(ids).not.toContain('lab1');
    expect(r.opciones[0]).toMatchObject({ capacidad: 30, holgado: true });
  });

  it('Jefatura solo ve los espacios a su cargo', async () => {
    const r = await consultarOpciones(
      entrada(),
      { cuentaId: 'j1', espaciosPermitidos: new Set(['e3']) },
      prisma,
      AHORA,
    );
    expect(r.opciones.map((o) => o.espacioIds)).toEqual([['e3']]);
  });

  it('sin espacios que sirvan no hay opciones', async () => {
    prisma.espacio.findMany.mockResolvedValue([esp('e1'), esp('e2', { habilitado: false })]);
    const r = await consultarOpciones(entrada(), COORD, prisma, AHORA);
    expect(r.opciones).toEqual([]);
  });

  it('ofrece bloques contiguos si ningún espacio alcanza solo', async () => {
    prisma.seccion.findUnique.mockResolvedValue(
      seccionPedido({
        matriculas: Array.from({ length: 50 }, (_, i) => ({
          alumnoId: `a${i}`,
          movilidadReducida: false,
        })),
      }),
    );
    prisma.espacioContiguo.findMany.mockResolvedValue([{ espacioIdA: 'e2', espacioIdB: 'e4' }]);
    const r = await consultarOpciones(entrada(), COORD, prisma, AHORA);
    expect(r.opciones[0].espacioIds.sort()).toEqual(['e2', 'e4']);
    expect(r.opciones[0].capacidad).toBe(60);
  });

  it('una recuperación informa el choque del docente y de los alumnos', async () => {
    prisma.seccion.findMany.mockResolvedValue([
      {
        id: 's2',
        docenteId: 'd1',
        codigoSeccion: '2',
        curso: { nombre: 'Redes' },
        horarios: [
          { diaSemana: 'JUEVES', horaInicio: '15:00', horaFin: '17:00' },
          { diaSemana: 'LUNES', horaInicio: '15:00', horaFin: '17:00' },
          { diaSemana: 'JUEVES', horaInicio: '18:00', horaFin: '19:00' },
        ],
        matriculas: [{ alumnoId: 'a1' }],
      },
      {
        id: 's1',
        docenteId: 'd1',
        codigoSeccion: '1',
        curso: { nombre: 'Algoritmos' },
        horarios: [{ diaSemana: 'JUEVES', horaInicio: '14:30', horaFin: '15:30' }],
        matriculas: [{ alumnoId: 'a2' }],
      },
    ]);
    const r = await consultarOpciones(
      entrada({ horarioId: undefined, horaInicio: '14:00', horaFin: '16:00' }),
      COORD,
      prisma,
      AHORA,
    );
    expect(r.docenteOcupado).toBe('Redes (sección 2), 15:00–17:00');
    // Solo los alumnos de la otra sección cuentan.
    expect(r.alumnosConOtraClase).toBe(1);
  });

  it('una recuperación de otra sección del mismo docente también choca', async () => {
    prisma.claseEnFecha.findMany.mockResolvedValue([
      recuperacion({
        id: 'r2',
        seccionId: 's2',
        fecha: new Date('2026-12-03T00:00:00Z'),
        horaInicio: '15:00',
        horaFin: '17:00',
        seccion: {
          ...detalle().seccion,
          id: 's2',
          docenteId: 'd1',
          curso: { codigo: 'IS102', nombre: 'Redes' },
          codigoSeccion: '2',
        },
        espacios: [{ espacioId: 'e3', espacio: esp('e3', { piso: 2 }) }],
      }),
    ]);
    prisma.matricula.findMany.mockResolvedValue([{ alumnoId: 'a2' }, { alumnoId: 'a1' }]);
    const r = await consultarOpciones(
      entrada({ horarioId: undefined, horaInicio: '14:00', horaFin: '16:00' }),
      COORD,
      prisma,
      AHORA,
    );
    expect(r.docenteOcupado).toBe('Redes (sección 2) (recuperación), 15:00–17:00');
    expect(r.alumnosConOtraClase).toBe(2);
    expect(prisma.matricula.findMany.mock.calls[0][0].where.seccionId).toEqual({ in: ['s2'] });
    // El espacio de la otra recuperación está ocupado a esa hora.
    expect(r.opciones.flatMap((o) => o.espacioIds)).not.toContain('e3');
  });

  it('marca como urgente una clase que empieza en menos de 2 horas', async () => {
    const r = await consultarOpciones(
      entrada({ horarioId: undefined, fecha: '2026-12-01', horaInicio: '11:00', horaFin: '12:00' }),
      COORD,
      prisma,
      AHORA,
    );
    expect(r.urgente).toBe(true);
  });

  describe('validaciones del pedido', () => {
    it('404 si la sección no existe (coordinación)', async () => {
      prisma.seccion.findUnique.mockResolvedValue(null);
      await falla(
        consultarOpciones(entrada(), COORD, prisma, AHORA),
        404,
        'No encontramos esa sección',
      );
    });

    it('404 si la sección es de otro docente, igual que una inexistente', async () => {
      await falla(
        consultarOpciones(entrada(), { cuentaId: 'x', docenteId: 'd9' }, prisma, AHORA),
        404,
        'No encontramos esa sección entre las tuyas',
      );
    });

    it('409 si la sección está inactiva', async () => {
      prisma.seccion.findUnique.mockResolvedValue(seccionPedido({ activa: false }));
      await falla(
        consultarOpciones(entrada(), DOCENTE, prisma, AHORA),
        409,
        'La sección ya no está activa',
      );
    });

    it('409 si no es del periodo vigente', async () => {
      (obtenerPeriodoVigente as jest.Mock).mockResolvedValue('2026-3');
      await falla(consultarOpciones(entrada(), DOCENTE, prisma, AHORA), 409, /periodo vigente/);
    });

    it('propaga el error del periodo no escribible', async () => {
      (asegurarPeriodoEscribible as jest.Mock).mockRejectedValue(
        new HttpError(409, 'Periodo cerrado'),
      );
      await falla(consultarOpciones(entrada(), DOCENTE, prisma, AHORA), 409, 'Periodo cerrado');
    });

    it('404 si la franja no es de la sección', async () => {
      await falla(
        consultarOpciones(entrada({ horarioId: 'zzz' }), DOCENTE, prisma, AHORA),
        404,
        'Esa clase no es de la sección elegida',
      );
    });

    it('422 si la fecha no es del día de la franja', async () => {
      await falla(
        consultarOpciones(entrada({ fecha: '2026-12-02' }), DOCENTE, prisma, AHORA),
        422,
        /se dicta los jueves/,
      );
    });

    it('422 si la clase ya pasó', async () => {
      await falla(
        consultarOpciones(
          entrada({
            horarioId: undefined,
            fecha: '2026-12-01',
            horaInicio: '07:00',
            horaFin: '09:00',
          }),
          DOCENTE,
          prisma,
          AHORA,
        ),
        422,
        'Esa clase ya pasó: elige otra fecha',
      );
    });

    it('422 si la fecha cae fuera del periodo', async () => {
      await falla(
        consultarOpciones(entrada({ fecha: '2026-12-24' }), DOCENTE, prisma, AHORA),
        422,
        'La fecha está fuera del periodo 2026-2',
      );
      prisma.periodo.findUnique.mockResolvedValue({
        fechaInicio: new Date('2026-12-10T00:00:00Z'),
        fechaFin: null,
      });
      await falla(consultarOpciones(entrada(), DOCENTE, prisma, AHORA), 422, /fuera del periodo/);
    });

    it('sin fechas de periodo no limita la fecha', async () => {
      prisma.periodo.findUnique.mockResolvedValue(null);
      const r = await consultarOpciones(entrada(), DOCENTE, prisma, AHORA);
      expect(r.alumnos).toBe(2);
    });
  });
});

describe('crearClaseEnFecha', () => {
  it('el docente pide un cambio: queda pendiente y reserva el espacio', async () => {
    const r = await crearClaseEnFecha(pedirCambio(), DOCENTE, prisma, AHORA);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 10_000,
      timeout: 20_000,
    });
    const { data } = prisma.claseEnFecha.create.mock.calls[0][0];
    expect(data).toMatchObject({
      seccionId: 's1',
      horarioId: 'h1',
      fecha: new Date('2026-12-03T00:00:00.000Z'),
      horaInicio: null,
      horaFin: null,
      motivo: MOTIVO,
      docenteId: 'd1',
      creadaPorId: 'cuenta-doc',
      espacios: { create: [{ espacioId: 'e2' }] },
    });
    expect(data.estado).toBeUndefined();
    expect(registrarAccionDePersona).not.toHaveBeenCalled();
    expect(bus.emitir).not.toHaveBeenCalled();
    expect(r).toMatchObject({
      id: 'cl1',
      tipo: 'CAMBIO',
      estado: 'PENDIENTE',
      fecha: '2026-12-03',
    });
  });

  it('un pedido del docente con menos de 2 horas avisa como urgente', async () => {
    prisma.seccion.findUnique.mockResolvedValue(
      seccionPedido({
        horarios: [{ id: 'h1', diaSemana: 'MARTES', horaInicio: '11:00', horaFin: '13:00' }],
      }),
    );
    await crearClaseEnFecha(pedirCambio({ fecha: '2026-12-01' }), DOCENTE, prisma, AHORA);
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'URGENTE',
    });
  });

  it('409 si el docente pide un cambio que ya tiene otro pedido', async () => {
    prisma.claseEnFecha.findMany.mockResolvedValueOnce([{ id: 'ant1' }]);
    await falla(
      crearClaseEnFecha(pedirCambio(), DOCENTE, prisma, AHORA),
      409,
      'Esa clase ya tiene un cambio pedido para esa fecha',
    );
    expect(prisma.claseEnFecha.create).not.toHaveBeenCalled();
  });

  it('Coordinación aprueba directo, audita y avisa', async () => {
    await crearClaseEnFecha(pedirCambio(), COORD, prisma, AHORA);
    const { data } = prisma.claseEnFecha.create.mock.calls[0][0];
    expect(data).toMatchObject({
      docenteId: null,
      estado: 'APROBADA',
      resueltaPorId: 'coord-1',
      fechaResolucion: AHORA,
    });
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        tipoEvento: 'EDICION_SECCION',
        cuentaId: 'coord-1',
        seccionId: 's1',
        descripcion: 'Clase de un solo día de Algoritmos (sección 1)',
        cambios: [expect.objectContaining({ anterior: expect.stringContaining('e1') })],
      }),
    );
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'APROBADA',
    });
  });

  it('un cambio directo anula el pedido anterior de esa franja', async () => {
    prisma.claseEnFecha.findMany.mockResolvedValueOnce([{ id: 'ant1' }, { id: 'ant2' }]);
    await crearClaseEnFecha(pedirCambio(), COORD, prisma, AHORA);
    const arg = prisma.claseEnFecha.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ id: { in: ['ant1', 'ant2'] } });
    expect(arg.data).toMatchObject({
      estado: 'ANULADA',
      resueltaPorId: 'coord-1',
      motivoRechazo: expect.stringContaining('Se cambió directamente a'),
    });
  });

  it('la franja que se mueve libera su propia aula habitual', async () => {
    prisma.asignacion.findMany.mockResolvedValueOnce([
      {
        id: 'a1',
        seccionId: 's1',
        espacios: [{ espacioId: 'e1' }],
        seccion: { ...seccionPedido(), horarios: seccionPedido().horarios },
      },
    ]);
    await crearClaseEnFecha(pedirCambio({ espacioIds: ['e1'] }), COORD, prisma, AHORA);
    expect(prisma.claseEnFecha.create).toHaveBeenCalled();
  });

  it('una recuperación guarda su propia hora y se audita sin clase previa', async () => {
    await crearClaseEnFecha(pedirRecuperacion(), COORD, prisma, AHORA);
    const { data } = prisma.claseEnFecha.create.mock.calls[0][0];
    expect(data).toMatchObject({ horarioId: null, horaInicio: '14:00', horaFin: '16:00' });
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        cambios: [expect.objectContaining({ anterior: 'sin clase' })],
      }),
    );
  });

  it('un cambio sin aula habitual se audita como “sin aula”', async () => {
    prisma.seccion.findUnique.mockResolvedValue(seccionPedido({ asignaciones: [] }));
    await crearClaseEnFecha(pedirCambio(), COORD, prisma, AHORA);
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ cambios: [expect.objectContaining({ anterior: 'sin aula' })] }),
    );
  });

  it('409 si el docente de una recuperación tiene otra clase', async () => {
    prisma.seccion.findMany.mockResolvedValue([
      {
        id: 's2',
        docenteId: 'd1',
        codigoSeccion: '2',
        curso: { nombre: 'Redes' },
        horarios: [{ diaSemana: 'JUEVES', horaInicio: '15:00', horaFin: '17:00' }],
        matriculas: [],
      },
    ]);
    await falla(
      crearClaseEnFecha(pedirRecuperacion(), COORD, prisma, AHORA),
      409,
      'El docente tiene clase a esa hora: Redes (sección 2), 15:00–17:00',
    );
  });

  it('403 si Jefatura elige un espacio que no tiene a cargo', async () => {
    const jefatura = { cuentaId: 'j1', espaciosPermitidos: new Set(['e4']) };
    await falla(
      crearClaseEnFecha(pedirCambio(), jefatura, prisma, AHORA),
      403,
      'No tienes a cargo Aula e2: elige uno de tus laboratorios',
    );
    await falla(
      crearClaseEnFecha(pedirCambio({ espacioIds: ['desconocido'] }), jefatura, prisma, AHORA),
      403,
      /No tienes a cargo ese espacio/,
    );
  });

  it('Jefatura puede mover a un espacio a su cargo', async () => {
    const jefatura = { cuentaId: 'j1', espaciosPermitidos: new Set(['e2']) };
    await crearClaseEnFecha(pedirCambio(), jefatura, prisma, AHORA);
    expect(prisma.claseEnFecha.create.mock.calls[0][0].data.estado).toBe('APROBADA');
  });

  describe('validación de los espacios', () => {
    it('404 si el espacio no existe o se repite', async () => {
      await falla(
        crearClaseEnFecha(pedirCambio({ espacioIds: ['nada'] }), COORD, prisma, AHORA),
        404,
        'No encontramos ese espacio',
      );
      await falla(
        crearClaseEnFecha(pedirCambio({ espacioIds: ['e2', 'e2'] }), COORD, prisma, AHORA),
        404,
        'No encontramos ese espacio',
      );
    });

    it('409 si está fuera de servicio', async () => {
      prisma.espacio.findMany.mockResolvedValue([esp('e2', { habilitado: false })]);
      await falla(
        crearClaseEnFecha(pedirCambio(), COORD, prisma, AHORA),
        409,
        'Aula e2 está fuera de servicio',
      );
    });

    it('409 si está ocupado a esa hora por otra clase', async () => {
      prisma.asignacion.findMany.mockResolvedValue([
        {
          id: 'a9',
          seccionId: 's9',
          espacios: [{ espacioId: 'e2' }],
          seccion: {
            codigoSeccion: '2',
            curso: { nombre: 'Redes' },
            periodo: '2026-2',
            horarios: [{ id: 'hx', diaSemana: 'JUEVES', horaInicio: '09:00', horaFin: '11:00' }],
          },
        },
      ]);
      await falla(
        crearClaseEnFecha(pedirCambio(), COORD, prisma, AHORA),
        409,
        'Aula e2 ya está ocupada a esa hora (Redes (sección 2), 09:00–11:00)',
      );
    });

    it.each([
      [
        'un alumno con movilidad reducida',
        { matriculas: [{ alumnoId: 'a1', movilidadReducida: true }] },
      ],
      [
        'un docente con condición accesible',
        { docente: { id: 'd1', nombre: 'X', condicionAccesible: true } },
      ],
    ])('409 si %s necesita el piso 1', async (_nombre, extra) => {
      prisma.seccion.findUnique.mockResolvedValue(seccionPedido(extra));
      await falla(
        crearClaseEnFecha(pedirCambio({ espacioIds: ['e3'] }), COORD, prisma, AHORA),
        409,
        'Aula e3 no está en el piso 1 y la clase lo necesita',
      );
    });

    it('409 si un laboratorio no tiene el software requerido, y pasa si lo tiene', async () => {
      prisma.seccion.findUnique.mockResolvedValue(
        seccionPedido({
          tipoEspacioRequerido: 'LABORATORIO',
          softwareRequerido: [{ comparacionVersion: 'EXACTA', software: PYTHON }],
        }),
      );
      await falla(
        crearClaseEnFecha(pedirCambio({ espacioIds: ['lab1'] }), COORD, prisma, AHORA),
        409,
        /Aula lab1 no tiene Python/,
      );
      prisma.espacio.findMany.mockResolvedValue([
        esp('lab1', { tipo: 'LABORATORIO', softwareInstaladoCatalogo: [{ software: PYTHON }] }),
      ]);
      await crearClaseEnFecha(pedirCambio({ espacioIds: ['lab1'] }), COORD, prisma, AHORA);
      expect(prisma.claseEnFecha.create).toHaveBeenCalledTimes(1);
    });

    it('422 si mezcla aulas y laboratorios', async () => {
      await falla(
        crearClaseEnFecha(pedirCambio({ espacioIds: ['e2', 'lab1'] }), COORD, prisma, AHORA),
        422,
        'No se pueden mezclar aulas y laboratorios',
      );
    });

    it('422 si no son contiguos y pasa si lo son', async () => {
      await falla(
        crearClaseEnFecha(pedirCambio({ espacioIds: ['e2', 'e4'] }), COORD, prisma, AHORA),
        422,
        'Los espacios elegidos no son contiguos',
      );
      prisma.espacioContiguo.findMany.mockResolvedValue([{ espacioIdA: 'e2', espacioIdB: 'e4' }]);
      await crearClaseEnFecha(pedirCambio({ espacioIds: ['e2', 'e4'] }), COORD, prisma, AHORA);
      expect(prisma.claseEnFecha.create.mock.calls[0][0].data.espacios.create).toEqual([
        { espacioId: 'e2' },
        { espacioId: 'e4' },
      ]);
    });

    it('422 si no alcanza la capacidad', async () => {
      prisma.espacio.findMany.mockResolvedValue([esp('e2', { aforoNominal: 1 })]);
      await falla(
        crearClaseEnFecha(pedirCambio(), COORD, prisma, AHORA),
        422,
        'No alcanza: 1 lugares para 2 alumnos',
      );
    });
  });
});

describe('lecturas', () => {
  it('aClaseDTO describe una recuperación finalizada sin docente', () => {
    const dto = aClaseDTO(
      recuperacion({ docenteId: null, seccion: { ...detalle().seccion, docente: null } }),
      [],
      new Date('2026-12-02T22:00:00Z'),
    );
    expect(dto).toMatchObject({
      tipo: 'RECUPERACION',
      finalizada: true,
      urgente: false,
      pedidaPorDocente: false,
      docente: null,
      horaInicio: '14:00',
      horaFin: '16:00',
      curso: { codigo: 'IS101', nombre: 'Algoritmos' },
    });
  });

  it('aClaseDTO marca urgente solo una pendiente cercana', () => {
    expect(aClaseDTO(detalle(), [], new Date('2026-12-03T12:00:00Z')).urgente).toBe(true);
    expect(aClaseDTO(detalle(), [], AHORA).urgente).toBe(false);
    const aprobada = detalle({ estado: 'APROBADA' });
    expect(aClaseDTO(aprobada, [], new Date('2026-12-03T12:00:00Z')).urgente).toBe(false);
  });

  describe('listarSeccionesParaClase', () => {
    it('sin periodo vigente no hay secciones', async () => {
      (obtenerPeriodoVigente as jest.Mock).mockResolvedValue(null);
      expect(await listarSeccionesParaClase(COORD, prisma, AHORA)).toEqual([]);
      expect(prisma.seccion.findMany).not.toHaveBeenCalled();
    });

    const filaSeccion = (horarios: any[]) => ({
      id: 's1',
      codigoSeccion: '1',
      tipoEspacioRequerido: 'AULA_TEORICA',
      curso: { codigo: 'IS101', nombre: 'Algoritmos' },
      _count: { matriculas: 25 },
      horarios,
    });

    it('lista las franjas con sus próximas fechas, la más próxima primero', async () => {
      prisma.seccion.findMany.mockResolvedValue([
        filaSeccion([
          { id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' },
          // Hoy ya terminó: la primera fecha es la del martes siguiente.
          { id: 'h2', diaSemana: 'MARTES', horaInicio: '08:00', horaFin: '10:00' },
        ]),
      ]);
      const [s] = await listarSeccionesParaClase(DOCENTE, prisma, AHORA);
      expect(prisma.seccion.findMany.mock.calls[0][0].where).toMatchObject({
        periodo: '2026-2',
        activa: true,
        docenteId: 'd1',
      });
      expect(s).toMatchObject({
        seccionId: 's1',
        codigoCurso: 'IS101',
        alumnos: 25,
        primeraFecha: '2026-12-01',
        ultimaFecha: '2026-12-20',
      });
      expect(s.franjas.map((f) => f.horarioId)).toEqual(['h1', 'h2']);
      expect(s.franjas[0].fechas).toEqual(['2026-12-03', '2026-12-10', '2026-12-17']);
      expect(s.franjas[1].fechas[0]).toBe('2026-12-08');
    });

    it('si el periodo empieza más adelante parte de su inicio; sin periodo, de hoy', async () => {
      prisma.seccion.findMany.mockResolvedValue([filaSeccion([])]);
      prisma.periodo.findUnique.mockResolvedValue({
        fechaInicio: new Date('2026-12-14T00:00:00Z'),
        fechaFin: null,
      });
      const [a] = await listarSeccionesParaClase(COORD, prisma, AHORA);
      expect(a).toMatchObject({ primeraFecha: '2026-12-14', ultimaFecha: null });
      expect(prisma.seccion.findMany.mock.calls[0][0].where).not.toHaveProperty('docenteId');

      prisma.periodo.findUnique.mockResolvedValue(null);
      const [b] = await listarSeccionesParaClase(COORD, prisma, AHORA);
      expect(b.primeraFecha).toBe('2026-12-01');
    });

    it('las franjas sin fechas van al final', async () => {
      prisma.periodo.findUnique.mockResolvedValue({
        fechaInicio: new Date('2026-08-01T00:00:00Z'),
        fechaFin: new Date('2026-12-02T00:00:00Z'),
      });
      prisma.seccion.findMany.mockResolvedValue([
        filaSeccion([
          { id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' },
          { id: 'h4', diaSemana: 'MIERCOLES', horaInicio: '14:00', horaFin: '16:00' },
        ]),
      ]);
      const [s] = await listarSeccionesParaClase(COORD, prisma, AHORA);
      expect(s.franjas.map((f) => [f.horarioId, f.fechas.length])).toEqual([
        ['h4', 1],
        ['h1', 0],
      ]);
    });
  });

  describe('listarClasesDeDocente', () => {
    it('trae los pedidos del docente con el aula habitual de los cambios', async () => {
      prisma.claseEnFecha.findMany.mockResolvedValue([detalle(), recuperacion()]);
      prisma.asignacion.findMany.mockResolvedValue([
        { seccionId: 's1', espacios: [{ espacio: esp('e1') }] },
      ]);
      const r = await listarClasesDeDocente('cuenta-doc', prisma, AHORA);
      expect(obtenerDocenteDeCuenta).toHaveBeenCalledWith('cuenta-doc', prisma);
      expect(prisma.claseEnFecha.findMany.mock.calls[0][0]).toMatchObject({
        where: { OR: [{ docenteId: 'd1' }, { seccion: { docenteId: 'd1' } }] },
        take: 50,
      });
      expect(r.map((c) => [c.id, c.tipo])).toEqual([
        ['cl1', 'CAMBIO'],
        ['rec1', 'RECUPERACION'],
      ]);
      expect(r[0].espaciosHabituales.map((e) => e.id)).toEqual(['e1']);
      expect(r[1].espaciosHabituales).toEqual([]);
    });

    it('sin pedidos no consulta las asignaciones', async () => {
      expect(await listarClasesDeDocente('cuenta-doc', prisma, AHORA)).toEqual([]);
      expect(prisma.asignacion.findMany).not.toHaveBeenCalled();
    });
  });

  describe('listarClasesParaCoordinacion', () => {
    it('separa sin aula, pendientes y próximas, y cuenta por docente', async () => {
      const lista = [
        detalle({ id: 'pend-tarde', fecha: new Date('2026-12-04T00:00:00Z') }),
        detalle({ id: 'pend-temprano', fecha: new Date('2026-12-03T00:00:00Z') }),
        recuperacion({ id: 'apr', estado: 'APROBADA' }),
        recuperacion({ id: 'sin', sinAula: true, espacios: [] }),
        // Ya terminó hoy.
        recuperacion({
          id: 'pasada',
          estado: 'APROBADA',
          fecha: new Date('2026-12-01T00:00:00Z'),
          horaInicio: '07:00',
          horaFin: '09:00',
        }),
        // Otro periodo.
        detalle({ id: 'otro', seccion: { ...detalle().seccion, periodo: '2026-1' } }),
      ];
      prisma.claseEnFecha.findMany.mockImplementation(async (arg: any) =>
        arg.select
          ? [
              { docente: { nombre: 'Beto' } },
              { docente: { nombre: 'Beto' } },
              { docente: { nombre: 'Ana' } },
              { docente: { nombre: 'Carla' } },
              { docente: null },
            ]
          : lista,
      );
      const r = await listarClasesParaCoordinacion(prisma, AHORA);
      expect(r.sinAula.map((c) => c.id)).toEqual(['sin']);
      expect(r.pendientes.map((c) => c.id)).toEqual(['pend-temprano', 'pend-tarde']);
      expect(r.proximas.map((c) => c.id)).toEqual(['apr']);
      expect(r.porDocente).toEqual([
        { docente: 'Beto', total: 2 },
        { docente: 'Ana', total: 1 },
        { docente: 'Carla', total: 1 },
      ]);
    });

    it('sin periodo vigente no devuelve nada', async () => {
      (obtenerPeriodoVigente as jest.Mock).mockResolvedValue(null);
      const r = await listarClasesParaCoordinacion(prisma, AHORA);
      expect(r).toEqual({ sinAula: [], pendientes: [], proximas: [], porDocente: [] });
    });
  });

  describe('listarEspaciosParaMover', () => {
    it('Coordinación ve todos los espacios', async () => {
      prisma.espacio.findMany.mockResolvedValue([esp('e1'), esp('e2')]);
      const r = await listarEspaciosParaMover(COORD, prisma);
      expect(r.map((e) => e.id)).toEqual(['e1', 'e2']);
      expect(prisma.espacio.findMany.mock.calls[0][0]).not.toHaveProperty('where');
    });

    it('Jefatura ve solo los suyos', async () => {
      prisma.espacio.findMany.mockResolvedValue([esp('e2')]);
      await listarEspaciosParaMover(
        { cuentaId: 'j1', espaciosPermitidos: new Set(['e2']) },
        prisma,
      );
      expect(prisma.espacio.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['e2'] } });
    });
  });

  describe('listarClasesDeEspacio', () => {
    it('404 si el espacio no existe y 403 si Jefatura no lo tiene a cargo', async () => {
      prisma.espacio.findUnique.mockResolvedValue(null);
      await falla(listarClasesDeEspacio('e1', '2026-12-03', COORD, prisma, AHORA), 404);
      prisma.espacio.findUnique.mockResolvedValue(esp('e1'));
      await falla(
        listarClasesDeEspacio(
          'e1',
          '2026-12-03',
          { cuentaId: 'j1', espaciosPermitidos: new Set(['e2']) },
          prisma,
          AHORA,
        ),
        403,
        'No tienes a cargo Aula e1',
      );
    });

    it('sin periodo vigente no hay clases', async () => {
      prisma.espacio.findUnique.mockResolvedValue(esp('e1'));
      (obtenerPeriodoVigente as jest.Mock).mockResolvedValue(null);
      const r = await listarClasesDeEspacio('e1', '2026-12-03', COORD, prisma, AHORA);
      expect(r).toMatchObject({ fecha: '2026-12-03', clases: [] });
      expect(r.espacio.id).toBe('e1');
    });

    it('lista lo que se dicta en el espacio, ordenado por hora', async () => {
      prisma.espacio.findUnique.mockResolvedValue(esp('e1'));
      prisma.asignacion.findMany.mockResolvedValue([
        {
          id: 'a1',
          seccionId: 's1',
          espacios: [{ espacioId: 'e1' }],
          seccion: {
            codigoSeccion: '1',
            curso: { nombre: 'Algoritmos' },
            periodo: '2026-2',
            horarios: [{ id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' }],
          },
        },
      ]);
      prisma.claseEnFecha.findMany.mockResolvedValue([
        recuperacion({
          id: 'rec9',
          seccionId: 's5',
          fecha: new Date('2026-12-03T00:00:00Z'),
          horaInicio: '06:00',
          horaFin: '07:00',
          espacios: [{ espacioId: 'e1', espacio: esp('e1') }],
        }),
        // Otro espacio: no aparece.
        recuperacion({ id: 'rec8', fecha: new Date('2026-12-03T00:00:00Z') }),
      ]);
      prisma.matricula.groupBy.mockResolvedValue([{ seccionId: 's1', _count: { _all: 22 } }]);
      const r = await listarClasesDeEspacio('e1', '2026-12-03', COORD, prisma, AHORA);
      expect(r.clases.map((c) => [c.seccionId, c.estado, c.alumnos, c.finalizada])).toEqual([
        ['s5', 'PENDIENTE', 0, false],
        ['s1', 'SEMANAL', 22, false],
      ]);
      expect(r.clases[0]).toMatchObject({ claseEnFechaId: 'rec9', horarioId: null });
      expect(r.clases[1]).toMatchObject({ claseEnFechaId: null, horarioId: 'h1' });
    });
  });
});

describe('resolverClaseEnFecha', () => {
  const pendiente = (o: Record<string, unknown> = {}) =>
    detalle({ estado: 'PENDIENTE', espacios: [{ espacioId: 'e2', espacio: esp('e2') }], ...o });

  it('404 si el pedido no existe', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(null);
    await falla(
      resolverClaseEnFecha('cl1', AUTH_COORD, { decision: 'APROBAR' }, prisma, AHORA),
      404,
      'No encontramos ese pedido',
    );
  });

  it('409 si ya fue resuelto', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(pendiente({ estado: 'APROBADA' }));
    await falla(
      resolverClaseEnFecha('cl1', AUTH_COORD, { decision: 'APROBAR' }, prisma, AHORA),
      409,
      'La solicitud ya fue resuelta',
    );
  });

  it('rechaza con motivo, deja constancia y avisa', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(pendiente());
    const r = await resolverClaseEnFecha(
      'cl1',
      AUTH_COORD,
      { decision: 'RECHAZAR', motivo: 'No hay cupo' },
      prisma,
      AHORA,
    );
    expect(prisma.claseEnFecha.update).toHaveBeenCalledWith({
      where: { id: 'cl1' },
      data: {
        resueltaPorId: 'coord-1',
        fechaResolucion: AHORA,
        estado: 'RECHAZADA',
        motivoRechazo: 'No hay cupo',
      },
    });
    expect(registrarDecision).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        tipoEvento: 'DECISION_CLASE_EN_FECHA',
        cuentaId: 'coord-1',
        seccionId: 's1',
        detalle: expect.stringContaining('Motivo: No hay cupo'),
      }),
    );
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'RECHAZADA',
    });
    expect(r.id).toBe('cl1');
  });

  it('aprueba si el espacio sigue sirviendo', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(pendiente());
    await resolverClaseEnFecha('cl1', AUTH_COORD, { decision: 'APROBAR' }, prisma, AHORA);
    expect(prisma.claseEnFecha.update).toHaveBeenCalledWith({
      where: { id: 'cl1' },
      data: { resueltaPorId: 'coord-1', fechaResolucion: AHORA, estado: 'APROBADA' },
    });
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        tipoEvento: 'DECISION_CLASE_EN_FECHA',
        descripcion: expect.stringContaining('Pedido de clase de un solo día aprobado'),
      }),
    );
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'APROBADA',
    });
  });

  it('aprueba también una recuperación pendiente', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(
      pendiente({
        horarioId: null,
        horario: null,
        fecha: new Date('2026-12-03T00:00:00Z'),
        horaInicio: '14:00',
        horaFin: '16:00',
      }),
    );
    await resolverClaseEnFecha('cl1', AUTH_COORD, { decision: 'APROBAR' }, prisma, AHORA);
    expect(prisma.claseEnFecha.update).toHaveBeenCalled();
  });

  it('409 si se quedó sin aula', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(pendiente({ sinAula: true }));
    await falla(
      resolverClaseEnFecha('cl1', AUTH_COORD, { decision: 'APROBAR' }, prisma, AHORA),
      409,
      /Se quedó sin aula/,
    );
    expect(prisma.claseEnFecha.update).not.toHaveBeenCalled();
  });

  it('409 si el espacio ya no sirve', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(pendiente());
    prisma.espacio.findMany.mockResolvedValue([esp('e2', { habilitado: false })]);
    await falla(
      resolverClaseEnFecha('cl1', AUTH_COORD, { decision: 'APROBAR' }, prisma, AHORA),
      409,
      'Aula e2 está fuera de servicio',
    );
    expect(bus.emitir).not.toHaveBeenCalled();
  });
});

describe('anularClaseEnFecha', () => {
  const aprobada = (o: Record<string, unknown> = {}) => detalle({ estado: 'APROBADA', ...o });

  it('404 si no existe', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(null);
    await falla(anularClaseEnFecha('cl1', AUTH_COORD, 'Se suspende', prisma, AHORA), 404);
  });

  it('409 si no está aprobada', async () => {
    await falla(
      anularClaseEnFecha('cl1', AUTH_COORD, 'Se suspende', prisma, AHORA),
      409,
      'Solo se puede anular una clase aprobada',
    );
  });

  it('409 si la clase ya pasó', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(aprobada());
    await falla(
      anularClaseEnFecha(
        'cl1',
        AUTH_COORD,
        'Se suspende',
        prisma,
        new Date('2026-12-04T00:00:00Z'),
      ),
      409,
      'Esa clase ya pasó',
    );
  });

  it('409 si la clase cambió mientras tanto', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(aprobada());
    prisma.claseEnFecha.updateMany.mockResolvedValue({ count: 0 });
    await falla(
      anularClaseEnFecha('cl1', AUTH_COORD, 'Se suspende', prisma, AHORA),
      409,
      'La clase ya cambió: recarga la lista',
    );
    expect(registrarAccionDePersona).not.toHaveBeenCalled();
  });

  it('anula, audita y avisa', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(aprobada());
    await anularClaseEnFecha('cl1', AUTH_COORD, 'Se suspende', prisma, AHORA);
    expect(prisma.claseEnFecha.updateMany).toHaveBeenCalledWith({
      where: { id: 'cl1', estado: 'APROBADA' },
      data: {
        estado: 'ANULADA',
        resueltaPorId: 'coord-1',
        fechaResolucion: AHORA,
        motivoRechazo: 'Se suspende',
      },
    });
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        tipoEvento: 'DECISION_CLASE_EN_FECHA',
        descripcion: 'Clase de un solo día anulada: Algoritmos (sección 1). Motivo: Se suspende',
        cambios: [expect.objectContaining({ nuevo: 'anulada' })],
      }),
    );
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'ANULADA',
    });
  });

  it('anular una clase sin aula audita “sin aula”', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(aprobada({ espacios: [], sinAula: true }));
    await anularClaseEnFecha('cl1', AUTH_COORD, 'Se suspende', prisma, AHORA);
    expect(registrarAccionDePersona).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        cambios: [expect.objectContaining({ anterior: 'sin aula' })],
      }),
    );
  });
});

describe('retirarClaseEnFecha', () => {
  it('404 si el pedido es de otro docente', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(detalle({ docenteId: 'otro' }));
    await falla(retirarClaseEnFecha('cl1', 'cuenta-doc', prisma, AHORA), 404);
    expect(prisma.claseEnFecha.updateMany).not.toHaveBeenCalled();
  });

  it('404 si el pedido no existe', async () => {
    prisma.claseEnFecha.findUnique.mockResolvedValue(null);
    await falla(retirarClaseEnFecha('cl1', 'cuenta-doc', prisma, AHORA), 404);
  });

  it('409 si ya no está pendiente', async () => {
    prisma.claseEnFecha.updateMany.mockResolvedValue({ count: 0 });
    await falla(
      retirarClaseEnFecha('cl1', 'cuenta-doc', prisma, AHORA),
      409,
      'Solo puedes retirar un pedido que sigue pendiente',
    );
  });

  it('retira el pedido pendiente', async () => {
    const r = await retirarClaseEnFecha('cl1', 'cuenta-doc', prisma, AHORA);
    expect(prisma.claseEnFecha.updateMany).toHaveBeenCalledWith({
      where: { id: 'cl1', estado: 'PENDIENTE' },
      data: { estado: 'RETIRADA', fechaResolucion: AHORA },
    });
    expect(r.id).toBe('cl1');
  });
});

describe('actorDe', () => {
  it('Jefatura queda limitada a los espacios a su cargo', async () => {
    prisma.espacioResponsable.findMany.mockResolvedValue([
      { espacioId: 'e1' },
      { espacioId: 'e2' },
    ]);
    const actor = await actorDe({ sub: 'j1', rol: RolCuenta.JEFATURA_LABORATORIOS } as any, prisma);
    expect(actor.cuentaId).toBe('j1');
    expect([...actor.espaciosPermitidos!]).toEqual(['e1', 'e2']);
    expect(prisma.espacioResponsable.findMany.mock.calls[0][0].where).toEqual({ cuentaId: 'j1' });
  });

  it('Coordinación no tiene límites', async () => {
    expect(await actorDe(AUTH_COORD, prisma)).toEqual({ cuentaId: 'coord-1' });
    expect(obtenerDocenteDeCuenta).not.toHaveBeenCalled();
  });

  it('el docente actúa solo sobre lo suyo', async () => {
    const actor = await actorDe({ sub: 'u1', rol: RolCuenta.DOCENTE } as any, prisma);
    expect(actor).toEqual({ cuentaId: 'u1', docenteId: 'd1' });
  });
});

describe('reubicarClasesEnChoque', () => {
  const clase = (o: Record<string, unknown> = {}) =>
    detalle({
      estado: 'APROBADA',
      espacios: [{ espacioId: 'e2', espacio: esp('e2', { habilitado: false }) }],
      ...o,
    });

  beforeEach(() => {
    prisma.espacio.findMany.mockResolvedValue([
      esp('e1'),
      esp('e2', { habilitado: false }),
      esp('e3', { piso: 2 }),
    ]);
  });

  it('reubica una clase cuyo espacio quedó fuera de servicio', async () => {
    prisma.claseEnFecha.findMany.mockResolvedValue([clase()]);
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(r).toEqual({ reubicadas: 1, sinAula: 0 });
    expect(prisma.claseEnFechaEspacio.deleteMany).toHaveBeenCalledWith({
      where: { claseEnFechaId: 'cl1' },
    });
    const { data } = prisma.claseEnFecha.update.mock.calls[0][0];
    expect(data.sinAula).toBe(false);
    expect(data.espacios.create).toEqual([{ espacioId: 'e3' }]);
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'REUBICADA',
    });
  });

  it('la deja sin aula si no hay otro espacio que sirva', async () => {
    prisma.espacio.findMany.mockResolvedValue([esp('e2', { habilitado: false })]);
    prisma.claseEnFecha.findMany.mockResolvedValue([clase()]);
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(r).toEqual({ reubicadas: 0, sinAula: 1 });
    const { data } = prisma.claseEnFecha.update.mock.calls[0][0];
    expect(data).toEqual({ sinAula: true });
    expect(bus.emitir).toHaveBeenCalledWith('clase.enFecha', {
      claseEnFechaId: 'cl1',
      suceso: 'SIN_AULA',
    });
  });

  it('una clase ya sin aula que sigue sin opciones no se vuelve a avisar', async () => {
    prisma.espacio.findMany.mockResolvedValue([esp('e2', { habilitado: false })]);
    prisma.claseEnFecha.findMany.mockResolvedValue([clase({ sinAula: true, espacios: [] })]);
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(r).toEqual({ reubicadas: 0, sinAula: 0 });
    expect(prisma.claseEnFecha.update).not.toHaveBeenCalled();
    expect(bus.emitir).not.toHaveBeenCalled();
  });

  it('una clase sin aula vuelve a tenerla si aparece un espacio', async () => {
    prisma.claseEnFecha.findMany.mockResolvedValue([clase({ sinAula: true, espacios: [] })]);
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(r).toEqual({ reubicadas: 1, sinAula: 0 });
  });

  it('no toca las clases que no chocan, de otro periodo o que ya terminaron', async () => {
    prisma.claseEnFecha.findMany.mockResolvedValue([
      clase({ espacios: [{ espacioId: 'e3', espacio: esp('e3', { piso: 2 }) }] }),
      clase({ id: 'otro', seccion: { ...detalle().seccion, periodo: '2026-1' } }),
      clase({
        id: 'pasada',
        horarioId: null,
        horario: null,
        fecha: new Date('2026-12-01T00:00:00Z'),
        horaInicio: '07:00',
        horaFin: '09:00',
      }),
    ]);
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(r).toEqual({ reubicadas: 0, sinAula: 0 });
    expect(prisma.seccion.findUniqueOrThrow).toHaveBeenCalledTimes(1);
    expect(prisma.claseEnFecha.update).not.toHaveBeenCalled();
  });

  it('reubica una clase que choca con la ocupación de otra sección', async () => {
    prisma.espacio.findMany.mockResolvedValue([esp('e1'), esp('e2'), esp('e3', { piso: 2 })]);
    prisma.asignacion.findMany.mockResolvedValue([
      {
        id: 'a9',
        seccionId: 's9',
        espacios: [{ espacioId: 'e2' }],
        seccion: {
          codigoSeccion: '2',
          curso: { nombre: 'Redes' },
          periodo: '2026-2',
          horarios: [{ id: 'hx', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' }],
        },
      },
    ]);
    prisma.claseEnFecha.findMany.mockResolvedValue([
      clase({ espacios: [{ espacioId: 'e2', espacio: esp('e2') }] }),
    ]);
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(r.reubicadas).toBe(1);
  });

  it('un fallo en una clase no frena la corrida y se registra', async () => {
    const error = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    prisma.claseEnFecha.findMany.mockResolvedValue([clase(), clase({ id: 'cl2' })]);
    prisma.seccion.findUniqueOrThrow
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(seccionPedido());
    const r = await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(error).toHaveBeenCalledWith(
      { claseEnFechaId: 'cl1', tipo: 'Error' },
      'No se pudo reubicar una clase por fecha',
    );
    expect(r).toEqual({ reubicadas: 1, sinAula: 0 });
    // Con un valor que no es un Error, el tipo es “desconocido”.
    prisma.seccion.findUniqueOrThrow.mockRejectedValueOnce('texto');
    prisma.claseEnFecha.findMany.mockResolvedValue([clase()]);
    await reubicarClasesEnChoque('2026-2', prisma, AHORA);
    expect(error).toHaveBeenLastCalledWith(
      { claseEnFechaId: 'cl1', tipo: 'desconocido' },
      expect.any(String),
    );
  });
});
