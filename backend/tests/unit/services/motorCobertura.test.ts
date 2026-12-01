import { EstadoAsignacion, OrigenAsignacion, TipoEspacio } from '@prisma/client';
import { bus } from '../../../src/events/bus';
import { ejecutarCorridaBatch } from '../../../src/rules/corridaBatch';
import { ejecutarCorridaGlobal } from '../../../src/rules/motorGlobal';
import { orquestarAsignacionSeccion } from '../../../src/rules/orquestadorAsignacion';
import { registrarAlertaAccesibilidad } from '../../../src/services/alerta.service';
import {
  asignacionFueraDePiso1,
  calcularAsignacionSeccion,
  cambioPorReorganizacion,
  cargarContextoEspacios,
  cargarEntradaCorridaPeriodo,
  cargarSeccionInputPorId,
  compararReorganizacion,
  detalleEscalada,
  detalleMejora,
  detallePiso1,
  detalleReacomodo,
  detalleReubicacion,
  procesarAsignacionSeccionIndividual,
  procesarCorridaBatchPeriodo,
  requierePiso1,
  resolverCorrida,
  simularReorganizacion,
} from '../../../src/services/motor.service';
import { HttpError } from '../../../src/lib/http';
import type { ResultadoCorridaBatch, ResultadoOrquestacion } from '../../../src/types/asignacion';

jest.mock('../../../src/rules/orquestadorAsignacion', () => ({
  orquestarAsignacionSeccion: jest.fn(),
}));
jest.mock('../../../src/rules/motorGlobal', () => ({ ejecutarCorridaGlobal: jest.fn() }));
jest.mock('../../../src/rules/corridaBatch', () => ({ ejecutarCorridaBatch: jest.fn() }));
jest.mock('../../../src/rules/cercaniaParalelas', () => ({
  consultarUbicacionesSeccionesParalelas: jest.fn().mockResolvedValue([]),
}));
jest.mock('../../../src/services/alerta.service', () => ({
  registrarAlertaAccesibilidad: jest.fn().mockResolvedValue(null),
}));
jest.mock('../../../src/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

const orquestar = orquestarAsignacionSeccion as jest.Mock;
const global_ = ejecutarCorridaGlobal as jest.Mock;
const voraz = ejecutarCorridaBatch as jest.Mock;
const alertaAccesibilidad = registrarAlertaAccesibilidad as jest.Mock;

const horario = [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' }];

function espacioDb(id: string, piso = 1, tipo: TipoEspacio = TipoEspacio.AULA_TEORICA) {
  return {
    id,
    identificador: `Aula ${id}`,
    tipo,
    pabellon: 'A',
    piso,
    aforoNominal: 40,
    pcsMalogradas: tipo === TipoEspacio.LABORATORIO ? 0 : null,
    distanciaAscensor: null,
    softwareInstaladoCatalogo: [],
  };
}

function seccionDb(over: Record<string, unknown> = {}) {
  return {
    id: 'sec-1',
    cursoId: 'cur-1',
    codigoSeccion: 'S1',
    periodo: '2026-2',
    activa: true,
    tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
    curso: { codigo: 'CC100', nombre: 'Algoritmos' },
    horarios: horario,
    matriculas: [{ movilidadReducida: false }, { movilidadReducida: false }],
    docente: null,
    softwareRequerido: [],
    ...over,
  };
}

function resultado(over: Partial<ResultadoOrquestacion> = {}): ResultadoOrquestacion {
  return {
    seccionId: 'sec-1',
    codigoSeccion: 'S1',
    cursoId: 'cur-1',
    estado: EstadoAsignacion.VIGENTE,
    espacioIds: ['e1'],
    huellaEntrada: 'h1',
    ...over,
  };
}

function batch(resultados: ResultadoOrquestacion[]): ResultadoCorridaBatch {
  return {
    corridaId: 'corrida-1',
    periodo: '2026-2',
    fechaEjecucion: new Date(),
    totalSecciones: resultados.length,
    asignadas: 0,
    escaladas: 0,
    conservadas: 0,
    desglosePorTipoEspacio: {} as ResultadoCorridaBatch['desglosePorTipoEspacio'],
    resultados,
  };
}

interface Opciones {
  secciones?: unknown[];
  espacios?: unknown[];
  vigentes?: unknown[];
  previa?: unknown;
  manuales?: unknown[];
  existentes?: unknown[];
  seccionUnica?: unknown;
  softwareEscaso?: unknown[] | Error;
}

function crearPrisma(o: Opciones = {}) {
  const tx = {
    asignacion: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({ id: 'asig-nueva' }),
    },
    registroAuditoria: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    espacio: { findMany: jest.fn().mockResolvedValue(o.espacios ?? [espacioDb('e1')]) },
    espacioContiguo: { findMany: jest.fn().mockResolvedValue([]) },
    seccion: {
      findUnique: jest
        .fn()
        .mockResolvedValue(o.seccionUnica === undefined ? seccionDb() : o.seccionUnica),
      findMany: jest.fn().mockImplementation(async (args: any) => {
        if (args.where?.tipoEspacioRequerido === TipoEspacio.LABORATORIO) {
          if (o.softwareEscaso instanceof Error) throw o.softwareEscaso;
          return o.softwareEscaso ?? [];
        }
        return o.secciones ?? [seccionDb()];
      }),
    },
    asignacion: {
      findMany: jest.fn().mockImplementation(async (args: any) => {
        if (args.where?.origen === OrigenAsignacion.MANUAL) return o.manuales ?? [];
        if (args.where?.seccion?.periodo && args.where?.seccionId?.notIn && !args.where?.estado?.in)
          return o.vigentes ?? [];
        return o.existentes ?? [];
      }),
      findFirst: jest.fn().mockResolvedValue(o.previa ?? null),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    asignacionEspacio: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    registroAuditoria: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest
      .fn()
      .mockImplementation(async (arg: unknown) =>
        typeof arg === 'function' ? arg(tx) : Promise.all(arg as Promise<unknown>[]),
      ),
  };
  return { prisma: prisma as any, tx, mocks: prisma };
}

function asignacionDb(
  seccionId: string,
  estado: EstadoAsignacion,
  espacios: string[],
  extra: Record<string, unknown> = {},
) {
  return {
    id: `asig-${seccionId}`,
    seccionId,
    estado,
    origen: OrigenAsignacion.AUTOMATICA,
    espacios: espacios.map((espacioId) => ({ espacioId })),
    seccion: { horarios: horario },
    huellaEntrada: 'h-prev',
    motivoEscalamiento: null,
    ...extra,
  };
}

describe('motor.service: funciones puras', () => {
  const espacios = [
    { id: 'e1', identificador: 'Aula 101', pabellon: 'A', piso: 1 },
    { id: 'e2', identificador: 'Aula 301', pabellon: 'A', piso: 3 },
    { id: 'e3', identificador: 'Aula 302', pabellon: 'A', piso: 3 },
  ] as any[];

  it('requierePiso1 distingue alumno con movilidad reducida, docente accesible y ninguno', () => {
    expect(requierePiso1({ matriculas: [{ movilidadReducida: true }] })).toBe(true);
    expect(requierePiso1({ matriculas: [], docente: { condicionAccesible: true } })).toBe(true);
    expect(requierePiso1({ matriculas: [{ movilidadReducida: false }], docente: null })).toBe(
      false,
    );
  });

  it('detalleReacomodo es null sin reacomodo y nombra los espacios de antes y de ahora', () => {
    expect(detalleReacomodo(resultado(), espacios)).toBeNull();
    const frase = detalleReacomodo(
      resultado({ espacioIds: ['e2'], reacomodada: { espacioIdsAnteriores: ['e1', 'zz'] } }),
      espacios,
    );
    expect(frase).toContain('Reacomodada de Aula 101');
    expect(frase).toContain('a Aula 301');
    expect(frase).toContain('necesita su espacio para otra sección');
  });

  it('detalleReubicacion cita la sección que necesita el software', () => {
    expect(detalleReubicacion(resultado(), espacios)).toBeNull();
    const frase = detalleReubicacion(
      resultado({
        espacioIds: ['e2'],
        reubicadaPara: { seccionId: 'x', codigoSeccion: 'S9', espacioIdsAnteriores: ['e1'] },
      }),
      espacios,
    );
    expect(frase).toContain('Reubicada de Aula 101');
    expect(frase).toContain('la sección S9 necesita el software de ese laboratorio');
  });

  describe('detallePiso1', () => {
    const vigente = (ids: string[]) => resultado({ espacioIds: ids });

    it('describe el paso al piso 1 de una sección con movilidad reducida', () => {
      const frase = detallePiso1(
        vigente(['e1']),
        ['e2', 'e3'],
        { movilidadReducida: true },
        espacios,
      );
      expect(frase).toContain('Reasignada al piso 1 (Aula 101');
      expect(frase).toContain('antes estaba en Aula 301');
    });

    it.each([
      [
        'la sección no tiene movilidad reducida',
        vigente(['e1']),
        ['e2'],
        { movilidadReducida: false },
      ],
      ['no hay sección', vigente(['e1']), ['e2'], undefined],
      [
        'el resultado no es VIGENTE',
        resultado({ estado: EstadoAsignacion.ESCALADA, espacioIds: [] }),
        ['e2'],
        { movilidadReducida: true },
      ],
      ['no había asignación previa', vigente(['e1']), undefined, { movilidadReducida: true }],
      ['la previa estaba vacía', vigente(['e1']), [], { movilidadReducida: true }],
      ['ya estaba en el piso 1', vigente(['e1']), ['e1'], { movilidadReducida: true }],
      ['no queda en el piso 1', vigente(['e2']), ['e3'], { movilidadReducida: true }],
    ])('devuelve null si %s', (_caso, res, previos, seccion) => {
      expect(
        detallePiso1(
          res as ResultadoOrquestacion,
          previos as string[] | undefined,
          seccion,
          espacios,
        ),
      ).toBeNull();
    });
  });

  it('detalleEscalada distingue una sección nueva en revisión de una que ya lo estaba', () => {
    const res = resultado({ estado: EstadoAsignacion.ESCALADA, motivoEscalamiento: 'sin aforo' });
    expect(detalleEscalada(res, undefined)).toBe('Escalada: sin aforo');
    expect(detalleEscalada(res, EstadoAsignacion.VIGENTE)).toBe('Escalada: sin aforo');
    expect(detalleEscalada(res, EstadoAsignacion.ESCALADA)).toBe(
      'Sigue en revisión, con el motivo actualizado: sin aforo',
    );
  });

  it('detalleMejora cuenta los espacios de ahora y los de antes', () => {
    expect(detalleMejora(resultado(), espacios)).toBeNull();
    expect(
      detalleMejora(resultado({ mejora: { espacioIdsAnteriores: ['e2', 'e3'] } }), espacios),
    ).toBe(
      'Reasignada: ahora cabe en un solo espacio (Aula 101 · Pabellón A, piso 1); antes ocupaba 2',
    );
    const dos = detalleMejora(
      resultado({ espacioIds: ['e2', 'e3'], mejora: { espacioIdsAnteriores: ['e1', 'e2', 'e3'] } }),
      espacios,
    );
    expect(dos).toContain('ahora cabe en 2 espacios');
    expect(dos).toContain('antes ocupaba 3');
  });

  describe('cambioPorReorganizacion', () => {
    it('no hay cambio sin previa o con el mismo estado', () => {
      expect(cambioPorReorganizacion(undefined, EstadoAsignacion.VIGENTE, ['e1'])).toBeNull();
      expect(
        cambioPorReorganizacion(
          { estado: EstadoAsignacion.VIGENTE, espacioIds: ['e1'] },
          EstadoAsignacion.VIGENTE,
          ['e2'],
        ),
      ).toBeNull();
    });

    it('escalada que consigue aula: solo hay espacios nuevos', () => {
      expect(
        cambioPorReorganizacion(
          { estado: EstadoAsignacion.ESCALADA, espacioIds: [] },
          EstadoAsignacion.VIGENTE,
          ['e2'],
        ),
      ).toEqual({ anteriores: [], nuevos: ['e2'] });
    });

    it('sección que pierde su aula: solo hay espacios anteriores', () => {
      expect(
        cambioPorReorganizacion(
          { estado: EstadoAsignacion.VIGENTE, espacioIds: ['e1'] },
          EstadoAsignacion.ESCALADA,
          [],
        ),
      ).toEqual({ anteriores: ['e1'], nuevos: [] });
    });
  });

  it('compararReorganizacion cuenta escaladas con aula, pérdidas y cambios de aula', () => {
    const previa = (seccionId: string, estado: EstadoAsignacion, espacioIds: string[]) => ({
      id: `a-${seccionId}`,
      seccionId,
      estado,
      espacioIds,
      horarios: [],
    });
    const previas = [
      previa('s1', EstadoAsignacion.ESCALADA, []),
      previa('s2', EstadoAsignacion.ESCALADA, []),
      previa('s3', EstadoAsignacion.VIGENTE, ['e1']),
      previa('s4', EstadoAsignacion.VIGENTE, ['e1']),
      previa('s5', EstadoAsignacion.VIGENTE, ['e1']),
    ];
    const sim = compararReorganizacion(previas, [
      resultado({ seccionId: 's1', espacioIds: ['e2'] }),
      resultado({ seccionId: 's2', estado: EstadoAsignacion.ESCALADA, espacioIds: [] }),
      resultado({ seccionId: 's3', estado: EstadoAsignacion.ESCALADA, espacioIds: [] }),
      resultado({ seccionId: 's4', espacioIds: ['e2'] }),
      resultado({ seccionId: 's5', espacioIds: ['e1'] }),
      resultado({ seccionId: 'sin-previa', espacioIds: ['e1'] }),
    ]);
    expect(sim).toEqual({
      totalEscaladas: 2,
      escaladasConAula: 1,
      cambianDeAula: 1,
      pierdenAula: 1,
    });
  });

  describe('asignacionFueraDePiso1', () => {
    const seccion = {
      id: 's',
      cursoId: 'c',
      codigoCurso: 'CC100',
      codigoSeccion: 'S1',
      periodo: '2026-2',
      tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
      alumnosMatriculados: 1,
      horarios: [],
    };

    it('devuelve los datos de la alerta cuando se aplicó el plan B', () => {
      expect(
        asignacionFueraDePiso1(
          resultado({ espacioIds: ['e2'], fallbackPiso1Aplicado: true }),
          'asig-1',
          seccion,
          espacios,
        ),
      ).toEqual({
        asignacionId: 'asig-1',
        codigoCurso: 'CC100',
        codigoSeccion: 'S1',
        espacio: { id: 'e2', identificador: 'Aula 301', piso: 3 },
      });
    });

    it('usa cadena vacía si la sección no tiene código de curso', () => {
      const r = asignacionFueraDePiso1(
        resultado({ espacioIds: ['e2'], fallbackPiso1Aplicado: true }),
        'asig-1',
        { ...seccion, codigoCurso: undefined },
        espacios,
      );
      expect(r?.codigoCurso).toBe('');
    });

    it.each([
      ['no se aplicó el plan B', resultado({ espacioIds: ['e2'] }), seccion],
      [
        'no está vigente',
        resultado({ estado: EstadoAsignacion.ESCALADA, fallbackPiso1Aplicado: true }),
        seccion,
      ],
      [
        'el espacio no existe',
        resultado({ espacioIds: ['zz'], fallbackPiso1Aplicado: true }),
        seccion,
      ],
      ['no hay sección', resultado({ espacioIds: ['e2'], fallbackPiso1Aplicado: true }), undefined],
    ])('devuelve null si %s', (_caso, res, sec) => {
      expect(asignacionFueraDePiso1(res, 'asig-1', sec, espacios)).toBeNull();
    });
  });
});

describe('motor.service: cargas desde la base', () => {
  it('obtenerVecinos devuelve [] para un espacio que no está en el grafo', async () => {
    const { prisma } = crearPrisma();
    const { obtenerVecinos } = await cargarContextoEspacios(prisma);
    expect(obtenerVecinos('no-existe')).toEqual([]);
  });

  it('cargarSeccionInputPorId rechaza con 409 una sección inactiva', async () => {
    const { prisma } = crearPrisma({ seccionUnica: seccionDb({ activa: false }) });
    await expect(cargarSeccionInputPorId('sec-1', prisma)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('inactiva'),
    });
  });

  it('cargarSeccionInputPorId marca movilidad reducida si el docente es accesible', async () => {
    const { prisma } = crearPrisma({
      seccionUnica: seccionDb({ docente: { condicionAccesible: true } }),
    });
    const input = await cargarSeccionInputPorId('sec-1', prisma);
    expect(input?.movilidadReducida).toBe(true);
    expect(input?.codigoCurso).toBe('CC100');
    expect(input?.alumnosMatriculados).toBe(2);
  });

  describe('cargarEntradaCorridaPeriodo', () => {
    it('deja fuera de la corrida las secciones fijadas a mano y ocupa sus espacios', async () => {
      const { prisma, mocks } = crearPrisma({
        espacios: [espacioDb('e1'), espacioDb('e2')],
        manuales: [
          asignacionDb('fija', EstadoAsignacion.VIGENTE, ['e1'], {
            origen: OrigenAsignacion.MANUAL,
          }),
          // Un espacio deshabilitado (no está entre los cargados): la asignación ya no se respeta.
          asignacionDb('con-espacio-deshabilitado', EstadoAsignacion.VIGENTE, ['e1', 'off'], {
            origen: OrigenAsignacion.MANUAL,
          }),
          // Sin espacios: tampoco se fija.
          asignacionDb('vacia', EstadoAsignacion.VIGENTE, [], { origen: OrigenAsignacion.MANUAL }),
        ],
        existentes: [
          asignacionDb('sec-1', EstadoAsignacion.ESCALADA, [], { motivoEscalamiento: 'x' }),
        ],
      });

      const entrada = await cargarEntradaCorridaPeriodo('2026-2', prisma);

      expect(entrada.ocupacionesFijas).toEqual([
        {
          id: 'asig-fija',
          estado: EstadoAsignacion.VIGENTE,
          espacioIds: ['e1'],
          horarios: horario,
        },
      ]);
      expect(mocks.seccion.findMany.mock.calls[0][0].where.id).toEqual({ notIn: ['fija'] });
      expect(mocks.asignacion.findMany.mock.calls[1][0].where.seccionId).toEqual({
        notIn: ['fija'],
      });
      expect(entrada.asignacionesPrevias).toEqual([
        {
          id: 'asig-sec-1',
          seccionId: 'sec-1',
          estado: EstadoAsignacion.ESCALADA,
          espacioIds: [],
          horarios: horario,
          huellaEntrada: 'h-prev',
          motivoEscalamiento: 'x',
        },
      ]);
      expect(entrada.seccionesInput).toHaveLength(1);
      expect(entrada.seccionesInput[0]).toMatchObject({
        id: 'sec-1',
        codigoCurso: 'CC100',
        alumnosMatriculados: 2,
        movilidadReducida: false,
      });
    });

    it('sin fijadas no excluye ninguna sección', async () => {
      const { prisma, mocks } = crearPrisma();
      await cargarEntradaCorridaPeriodo('2026-2', prisma);
      expect(mocks.seccion.findMany.mock.calls[0][0].where).toEqual({
        periodo: '2026-2',
        activa: true,
      });
    });
  });
});

describe('motor.service: resolverCorrida y simulación', () => {
  beforeEach(() => jest.clearAllMocks());

  const input = {
    periodo: '2026-2',
    secciones: [],
    todosLosEspacios: [],
    obtenerVecinosContiguos: () => [],
    asignacionesPrevias: [],
  };

  it('usa el motor global cuando funciona', async () => {
    const esperado = batch([]);
    global_.mockResolvedValue(esperado);
    await expect(resolverCorrida(input)).resolves.toBe(esperado);
    expect(voraz).not.toHaveBeenCalled();
  });

  it('si el motor global falla, usa el motor voraz de respaldo', async () => {
    const respaldo = batch([resultado()]);
    global_.mockRejectedValue(new Error('solver caído'));
    voraz.mockReturnValue(respaldo);
    await expect(resolverCorrida(input)).resolves.toBe(respaldo);
    expect(voraz).toHaveBeenCalledWith(input);
  });

  it('simularReorganizacion compara el resultado con las asignaciones actuales sin guardar', async () => {
    const { prisma, mocks } = crearPrisma({
      existentes: [
        asignacionDb('sec-1', EstadoAsignacion.ESCALADA, []),
        asignacionDb('sec-2', EstadoAsignacion.VIGENTE, ['e1']),
      ],
    });
    global_.mockResolvedValue(
      batch([
        resultado({ seccionId: 'sec-1', espacioIds: ['e1'] }),
        resultado({ seccionId: 'sec-2', estado: EstadoAsignacion.ESCALADA, espacioIds: [] }),
      ]),
    );

    const sim = await simularReorganizacion('2026-2', prisma);

    expect(sim).toEqual({
      totalEscaladas: 1,
      escaladasConAula: 1,
      cambianDeAula: 0,
      pierdenAula: 1,
    });
    expect(global_.mock.calls[0][0].priorizarEscaladas).toBe(true);
    expect(mocks.$transaction).not.toHaveBeenCalled();
  });
});

describe('motor.service: procesarCorridaBatchPeriodo (persistencia de la corrida)', () => {
  let emitir: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    emitir = jest.spyOn(bus, 'emitir').mockResolvedValue(undefined);
  });
  afterEach(() => emitir.mockRestore());

  const secciones = ['s1', 's2', 's3', 's4', 's5', 's6'].map((id) =>
    seccionDb({
      id,
      codigoSeccion: id.toUpperCase(),
      matriculas: id === 's6' ? [{ movilidadReducida: true }] : [{ movilidadReducida: false }],
    }),
  );
  const espacios = [espacioDb('e1', 1), espacioDb('e2', 2), espacioDb('e3', 3)];

  it('guarda lo que cambió con su detalle, alertas de accesibilidad y avisos de cambio', async () => {
    const { prisma, mocks } = crearPrisma({
      secciones,
      espacios,
      existentes: [
        asignacionDb('s1', EstadoAsignacion.VIGENTE, ['e1']),
        asignacionDb('s2', EstadoAsignacion.ESCALADA, [], { motivoEscalamiento: 'viejo' }),
        asignacionDb('s6', EstadoAsignacion.VIGENTE, ['e3']),
      ],
    });
    global_.mockResolvedValue(
      batch([
        // s1: pasa de e1 a e2 (aviso de cambio)
        resultado({ seccionId: 's1', espacioIds: ['e2'] }),
        // s2: sigue escalada con otro motivo
        resultado({
          seccionId: 's2',
          estado: EstadoAsignacion.ESCALADA,
          espacioIds: [],
          motivoEscalamiento: 'nuevo motivo',
        }),
        // s3: escalada nueva, sin previa
        resultado({
          seccionId: 's3',
          estado: EstadoAsignacion.ESCALADA,
          espacioIds: [],
          motivoEscalamiento: 'sin lugar',
        }),
        // s4: reubicada para otra
        resultado({
          seccionId: 's4',
          espacioIds: ['e2'],
          puntajeCercania: 80,
          reubicadaPara: { seccionId: 'x', codigoSeccion: 'X1', espacioIdsAnteriores: ['e1'] },
        }),
        // s5: reacomodada
        resultado({
          seccionId: 's5',
          espacioIds: ['e1'],
          reacomodada: { espacioIdsAnteriores: ['e2'] },
        }),
        // s6: movilidad reducida, pasa al piso 1 y además aplica plan B
        resultado({ seccionId: 's6', espacioIds: ['e1'], fallbackPiso1Aplicado: true }),
        // conservada: no se toca
        resultado({ seccionId: 's7', conservadaPorIdempotencia: true }),
      ]),
    );

    const res = await procesarCorridaBatchPeriodo('2026-2', prisma, 'TIEMPO');

    expect(res.resultados).toHaveLength(7);
    expect(mocks.asignacion.updateMany).toHaveBeenCalledWith({
      where: {
        seccionId: { in: ['s1', 's2', 's3', 's4', 's5', 's6'] },
        estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] },
      },
      data: { estado: EstadoAsignacion.HISTORICA },
    });
    const filas = mocks.asignacion.createMany.mock.calls[0][0].data;
    expect(filas).toHaveLength(6);
    expect(filas.map((f: any) => f.seccionId)).not.toContain('s7');
    expect(filas[1]).toMatchObject({
      estado: EstadoAsignacion.ESCALADA,
      motivoEscalamiento: 'nuevo motivo',
    });
    expect(filas[0]).toMatchObject({ motivoEscalamiento: null, corridaId: 'corrida-1' });

    const vinculos = mocks.asignacionEspacio.createMany.mock.calls[0][0].data;
    expect(vinculos).toHaveLength(4);
    expect(vinculos[0]).toEqual({ asignacionId: filas[0].id, espacioId: 'e2' });

    const auditoria = mocks.registroAuditoria.createMany.mock.calls[0][0].data;
    const detalle = (i: number) => auditoria[i].detalle as string;
    expect(detalle(0)).toContain('[Origen: TIEMPO] Corrida Batch [corrida-1] - Asignada a: [e2]');
    expect(detalle(1)).toContain('Sigue en revisión, con el motivo actualizado: nuevo motivo');
    expect(detalle(2)).toContain('Escalada: sin lugar');
    expect(detalle(3)).toContain('Reubicada de Aula e1');
    expect(auditoria[3].puntaje).toBe(80);
    expect(detalle(4)).toContain('Reacomodada de Aula e2');
    expect(detalle(5)).toContain('Reasignada al piso 1');
    expect(auditoria[1].tipoEvento).toBe('ESCALAMIENTO');
    expect(auditoria[0].tipoEvento).toBe('ASIGNACION');

    // Plan B: alerta de accesibilidad en una segunda transacción.
    expect(alertaAccesibilidad).toHaveBeenCalledTimes(1);
    expect(alertaAccesibilidad.mock.calls[0][0]).toMatchObject({
      asignacionId: filas[5].id,
      codigoSeccion: 'S6',
      espacio: { id: 'e1', piso: 1 },
    });
    expect(mocks.$transaction).toHaveBeenCalledTimes(2);

    // Solo s1 cambió de aula entre dos vigentes: un aviso (la reorganización no estaba pedida).
    const avisos = emitir.mock.calls.filter(([nombre]) => nombre === 'asignacion.cambiada');
    expect(avisos.map(([, ev]) => ev.seccionId)).toEqual(['s1', 's6']);
  });

  it('con prioridad avisa también a la escalada que consigue aula y a quien pierde la suya', async () => {
    const { prisma } = crearPrisma({
      secciones,
      espacios,
      existentes: [
        asignacionDb('s1', EstadoAsignacion.ESCALADA, []),
        asignacionDb('s2', EstadoAsignacion.VIGENTE, ['e1']),
      ],
    });
    global_.mockResolvedValue(
      batch([
        resultado({ seccionId: 's1', espacioIds: ['e1'] }),
        resultado({ seccionId: 's2', estado: EstadoAsignacion.ESCALADA, espacioIds: [] }),
      ]),
    );

    await procesarCorridaBatchPeriodo('2026-2', prisma, 'DEMANDA', { priorizarEscaladas: true });

    const avisos = emitir.mock.calls.filter(([nombre]) => nombre === 'asignacion.cambiada');
    expect(avisos).toHaveLength(2);
    const porSeccion = Object.fromEntries(avisos.map(([, ev]) => [ev.seccionId, ev]));
    expect(porSeccion.s1.espaciosAnteriores).toEqual([]);
    expect(porSeccion.s1.espaciosNuevos.map((e: any) => e.id)).toEqual(['e1']);
    expect(porSeccion.s2.espaciosNuevos).toEqual([]);
  });

  it('si todo se conserva no abre ninguna transacción', async () => {
    const { prisma, mocks } = crearPrisma({ secciones, espacios });
    global_.mockResolvedValue(batch([resultado({ conservadaPorIdempotencia: true })]));

    await procesarCorridaBatchPeriodo('2026-2', prisma);

    expect(mocks.$transaction).not.toHaveBeenCalled();
    expect(emitir).not.toHaveBeenCalled();
  });
});

describe('motor.service: calcularAsignacionSeccion', () => {
  let emitir: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    emitir = jest.spyOn(bus, 'emitir').mockResolvedValue(undefined);
  });
  afterEach(() => emitir.mockRestore());

  it('una fusión solo se puede simular', async () => {
    const { prisma } = crearPrisma();
    await expect(
      calcularAsignacionSeccion('sec-1', prisma, {
        fusion: {
          horariosExtra: [],
          alumnosExtra: 0,
          movilidadReducida: false,
          liberarSeccionIds: [],
        },
      }),
    ).rejects.toThrow('no se puede guardar');
  });

  it('falla si la sección no existe', async () => {
    const { prisma } = crearPrisma({ seccionUnica: null });
    await expect(calcularAsignacionSeccion('zz', prisma)).rejects.toThrow(
      'Sección con ID zz no encontrada',
    );
  });

  it('propaga el 409 de una sección inactiva', async () => {
    const { prisma } = crearPrisma({ seccionUnica: seccionDb({ activa: false }) });
    await expect(calcularAsignacionSeccion('sec-1', prisma)).rejects.toBeInstanceOf(HttpError);
  });

  it('una asignación vigente y exitosa se guarda con su auditoría y aviso de cambio', async () => {
    const { prisma, tx } = crearPrisma({
      espacios: [espacioDb('e1'), espacioDb('e2')],
      previa: asignacionDb('sec-1', EstadoAsignacion.VIGENTE, ['e1']),
      vigentes: [asignacionDb('otra', EstadoAsignacion.VIGENTE, ['e2'])],
    });
    orquestar.mockReturnValue(resultado({ espacioIds: ['e2'], puntajeCercania: 70 }));

    const salida = await calcularAsignacionSeccion('sec-1', prisma);

    expect(salida.espacioIdsAnteriores).toEqual(['e1']);
    expect(salida.alumnos).toBe(2);
    const entrada = orquestar.mock.calls[0][0];
    expect(entrada.asignacionesVigentes).toEqual([
      { id: 'asig-otra', estado: 'VIGENTE', espacioIds: ['e2'], horarios: horario },
    ]);
    expect(entrada.preferirEspacioIds).toEqual(['e1']);
    expect(entrada.valorSoftwareEspacio).toBeUndefined();
    expect(tx.asignacion.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { estado: EstadoAsignacion.HISTORICA } }),
    );
    expect(tx.asignacion.create.mock.calls[0][0].data).toMatchObject({
      seccionId: 'sec-1',
      estado: EstadoAsignacion.VIGENTE,
      motivoEscalamiento: null,
      huellaEntrada: 'h1',
      espacios: { create: [{ espacioId: 'e2' }] },
    });
    const auditoria = tx.registroAuditoria.create.mock.calls[0][0].data;
    expect(auditoria.tipoEvento).toBe('ASIGNACION');
    expect(auditoria.detalle).toBe(
      'Asignación automática exitosa a espacios: [e2] (Puntaje cercanía: 70)',
    );
    expect(emitir).toHaveBeenCalledWith(
      'asignacion.cambiada',
      expect.objectContaining({ seccionId: 'sec-1', codigoCurso: 'CC100' }),
    );
  });

  it('una asignación sin puntaje ni previa dice N/A y no avisa de cambio', async () => {
    const { prisma, tx } = crearPrisma();
    orquestar.mockReturnValue(resultado());

    await calcularAsignacionSeccion('sec-1', prisma);

    expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toContain(
      'Puntaje cercanía: N/A',
    );
    expect(emitir).not.toHaveBeenCalled();
  });

  it('con plan B de accesibilidad registra la alerta dentro de la transacción', async () => {
    const { prisma, tx } = crearPrisma({
      espacios: [espacioDb('e1', 3)],
      seccionUnica: seccionDb({ matriculas: [{ movilidadReducida: true }] }),
    });
    orquestar.mockReturnValue(resultado({ fallbackPiso1Aplicado: true }));

    await calcularAsignacionSeccion('sec-1', prisma);

    expect(alertaAccesibilidad).toHaveBeenCalledWith(
      expect.objectContaining({
        asignacionId: 'asig-nueva',
        codigoCurso: 'CC100',
        espacio: { id: 'e1', identificador: 'Aula e1', piso: 3 },
      }),
      tx,
    );
  });

  it('describe el paso al piso 1 en la auditoría de una sección con movilidad reducida', async () => {
    const { prisma, tx } = crearPrisma({
      espacios: [espacioDb('e1', 1), espacioDb('e3', 3)],
      seccionUnica: seccionDb({ matriculas: [{ movilidadReducida: true }] }),
      previa: asignacionDb('sec-1', EstadoAsignacion.VIGENTE, ['e3']),
    });
    orquestar.mockReturnValue(resultado({ espacioIds: ['e1'] }));

    await calcularAsignacionSeccion('sec-1', prisma);

    expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toContain(
      'Reasignada al piso 1',
    );
  });

  describe('buscar una mejor aula (conservar: false)', () => {
    it('sin mejora (mismo número de espacios) conserva la asignación y no guarda nada', async () => {
      const { prisma, mocks } = crearPrisma({
        espacios: [espacioDb('e1'), espacioDb('e2')],
        previa: asignacionDb('sec-1', EstadoAsignacion.VIGENTE, ['e1']),
      });
      orquestar.mockReturnValue(resultado({ espacioIds: ['e2'] }));

      const salida = await calcularAsignacionSeccion('sec-1', prisma, { conservar: false });

      expect(salida.resultado).toMatchObject({
        estado: EstadoAsignacion.VIGENTE,
        espacioIds: ['e1'],
        conservadaPorIdempotencia: true,
      });
      expect(mocks.$transaction).not.toHaveBeenCalled();
    });

    it('si el motor la escalaría, también conserva la actual', async () => {
      const { prisma } = crearPrisma({
        previa: asignacionDb('sec-1', EstadoAsignacion.VIGENTE, ['e1']),
      });
      orquestar.mockReturnValue(
        resultado({ estado: EstadoAsignacion.ESCALADA, espacioIds: [], motivoEscalamiento: 'x' }),
      );

      const salida = await calcularAsignacionSeccion('sec-1', prisma, { conservar: false });

      expect(salida.resultado.estado).toBe(EstadoAsignacion.VIGENTE);
      expect(salida.resultado.motivoEscalamiento).toBeUndefined();
      expect(global_).not.toHaveBeenCalled();
    });

    it('con menos espacios registra la mejora en el Historial', async () => {
      const { prisma, tx } = crearPrisma({
        espacios: [espacioDb('e1'), espacioDb('e2'), espacioDb('e3')],
        previa: asignacionDb('sec-1', EstadoAsignacion.VIGENTE, ['e1', 'e2']),
      });
      orquestar.mockReturnValue(resultado({ espacioIds: ['e3'] }));

      const salida = await calcularAsignacionSeccion('sec-1', prisma, { conservar: false });

      expect(salida.resultado.mejora).toEqual({ espacioIdsAnteriores: ['e1', 'e2'] });
      expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toContain(
        'Reasignada: ahora cabe en un solo espacio',
      );
    });

    it('sin asignación previa no hay mejora que comparar', async () => {
      const { prisma } = crearPrisma();
      orquestar.mockReturnValue(resultado());
      const salida = await calcularAsignacionSeccion('sec-1', prisma, { conservar: false });
      expect(salida.resultado.mejora).toBeUndefined();
    });
  });

  describe('sección de laboratorio y software escaso', () => {
    const lab = seccionDb({ tipoEspacioRequerido: TipoEspacio.LABORATORIO });

    it('calcula el valor de software de cada laboratorio y se lo pasa al motor', async () => {
      const soft = { nombre: 'Matlab', nombreNormalizado: 'matlab', version: '2024' };
      const { prisma } = crearPrisma({
        seccionUnica: lab,
        espacios: [
          {
            ...espacioDb('lab1', 1, TipoEspacio.LABORATORIO),
            softwareInstaladoCatalogo: [{ software: soft }],
          },
        ],
        softwareEscaso: [
          seccionDb({
            id: 'otra',
            tipoEspacioRequerido: TipoEspacio.LABORATORIO,
            softwareRequerido: [{ comparacionVersion: 'CUALQUIERA', software: soft }],
          }),
        ],
      });
      orquestar.mockReturnValue(resultado({ espacioIds: ['lab1'] }));

      await calcularAsignacionSeccion('sec-1', prisma);

      expect(orquestar.mock.calls[0][0].valorSoftwareEspacio).toEqual(new Map([['lab1', 1]]));
    });

    it('si la consulta del software falla, asigna sin esa preferencia', async () => {
      const { prisma } = crearPrisma({ seccionUnica: lab, softwareEscaso: new Error('db') });
      orquestar.mockReturnValue(resultado());

      await calcularAsignacionSeccion('sec-1', prisma);

      expect(orquestar.mock.calls[0][0].valorSoftwareEspacio).toBeUndefined();
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('simulación', () => {
    it('una fusión suma alumnos y horarios y libera las secciones indicadas, sin guardar', async () => {
      const { prisma, mocks } = crearPrisma();
      orquestar.mockReturnValue(resultado());
      const extra = { diaSemana: 'MARTES', horaInicio: '10:00', horaFin: '12:00' };

      const salida = await calcularAsignacionSeccion('sec-1', prisma, {
        simular: true,
        fusion: {
          horariosExtra: [extra as any],
          alumnosExtra: 10,
          movilidadReducida: true,
          liberarSeccionIds: ['teoria'],
        },
      });

      const seccion = orquestar.mock.calls[0][0].seccion;
      expect(seccion.alumnosMatriculados).toBe(12);
      expect(seccion.movilidadReducida).toBe(true);
      expect(seccion.horarios).toEqual([...horario, extra]);
      expect(mocks.asignacion.findMany.mock.calls[0][0].where.seccionId).toEqual({
        notIn: ['sec-1', 'teoria'],
      });
      expect(salida.alumnos).toBe(12);
      expect(mocks.$transaction).not.toHaveBeenCalled();
    });

    it('procesarAsignacionSeccionIndividual devuelve solo el resultado', async () => {
      const { prisma } = crearPrisma();
      orquestar.mockReturnValue(resultado({ puntajeCercania: 5 }));
      const res = await procesarAsignacionSeccionIndividual('sec-1', prisma, { simular: true });
      expect(res).toMatchObject({ seccionId: 'sec-1', puntajeCercania: 5 });
    });
  });

  describe('sección escalada: motor global', () => {
    const escalada = resultado({
      estado: EstadoAsignacion.ESCALADA,
      espacioIds: [],
      motivoEscalamiento: 'no hay aula libre',
    });

    it('si el reparto del periodo la acomoda, guarda la corrida y devuelve ese resultado', async () => {
      const { prisma, mocks } = crearPrisma({
        existentes: [asignacionDb('sec-1', EstadoAsignacion.ESCALADA, [])],
      });
      orquestar.mockReturnValue(escalada);
      const acomodada = resultado({ espacioIds: ['e1'] });
      global_.mockResolvedValue(batch([acomodada]));

      const salida = await calcularAsignacionSeccion('sec-1', prisma);

      expect(salida.resultado).toBe(acomodada);
      expect(global_).toHaveBeenCalledTimes(1);
      expect(mocks.asignacion.createMany).toHaveBeenCalledTimes(1);
      expect(mocks.registroAuditoria.createMany.mock.calls[0][0].data[0]).toMatchObject({
        origen: 'DEMANDA',
        corridaId: 'corrida-1',
      });
      // La persistencia por sección no se repite.
      expect(mocks.$transaction).toHaveBeenCalledTimes(1);
    });

    it('en simulación calcula el reparto pero no guarda nada', async () => {
      const { prisma, mocks } = crearPrisma();
      orquestar.mockReturnValue(escalada);
      const acomodada = resultado({ espacioIds: ['e1'] });
      global_.mockResolvedValue(batch([acomodada]));

      const salida = await calcularAsignacionSeccion('sec-1', prisma, { simular: true });

      expect(salida.resultado).toBe(acomodada);
      expect(mocks.$transaction).not.toHaveBeenCalled();
    });

    it('las secciones liberadas por una fusión no entran al reparto', async () => {
      const { prisma } = crearPrisma({
        secciones: [seccionDb(), seccionDb({ id: 'teoria' })],
        existentes: [asignacionDb('teoria', EstadoAsignacion.VIGENTE, ['e1'])],
      });
      orquestar.mockReturnValue(escalada);
      global_.mockResolvedValue(batch([resultado()]));

      await calcularAsignacionSeccion('sec-1', prisma, {
        simular: true,
        fusion: {
          horariosExtra: [],
          alumnosExtra: 0,
          movilidadReducida: false,
          liberarSeccionIds: ['teoria'],
        },
      });

      const entrada = global_.mock.calls[0][0];
      expect(entrada.secciones.map((s: any) => s.id)).toEqual(['sec-1']);
      expect(entrada.asignacionesPrevias).toEqual([]);
    });

    it('si ni reacomodando entra, deja el motivo real del reparto y la guarda escalada', async () => {
      const { prisma, tx } = crearPrisma({
        existentes: [asignacionDb('sec-1', EstadoAsignacion.ESCALADA, [])],
        previa: asignacionDb('sec-1', EstadoAsignacion.ESCALADA, []),
      });
      orquestar.mockReturnValue(escalada);
      const sigueEscalada = resultado({
        estado: EstadoAsignacion.ESCALADA,
        espacioIds: [],
        motivoEscalamiento: 'ni reacomodando entra',
      });
      global_.mockResolvedValue(batch([sigueEscalada]));

      const salida = await calcularAsignacionSeccion('sec-1', prisma);

      expect(salida.resultado).toBe(sigueEscalada);
      const auditoria = tx.registroAuditoria.create.mock.calls[0][0].data;
      expect(auditoria.tipoEvento).toBe('ESCALAMIENTO');
      expect(auditoria.detalle).toBe(
        'Sigue en revisión, con el motivo actualizado: ni reacomodando entra',
      );
    });

    it('una escalada nueva queda en revisión manual', async () => {
      const { prisma, tx } = crearPrisma();
      orquestar.mockReturnValue(escalada);
      global_.mockResolvedValue(batch([]));

      const salida = await calcularAsignacionSeccion('sec-1', prisma);

      expect(salida.resultado).toBe(escalada);
      expect(tx.registroAuditoria.create.mock.calls[0][0].data.detalle).toBe(
        'Sección escalada a revisión manual: no hay aula libre',
      );
    });

    it('si el solver falla, se queda con el resultado del motor por sección', async () => {
      const { prisma, mocks } = crearPrisma();
      orquestar.mockReturnValue(escalada);
      global_.mockRejectedValue(new Error('solver caído'));

      const salida = await calcularAsignacionSeccion('sec-1', prisma);

      expect(salida.resultado).toBe(escalada);
      expect(mocks.$transaction).toHaveBeenCalledTimes(1);
    });

    it('si la sección no entra en la corrida (fijada a mano) no consulta al motor global', async () => {
      const { prisma } = crearPrisma({ secciones: [] });
      orquestar.mockReturnValue(escalada);

      const salida = await calcularAsignacionSeccion('sec-1', prisma);

      expect(global_).not.toHaveBeenCalled();
      expect(salida.resultado).toBe(escalada);
    });

    it('sin horarios o sin conservar no se intenta reacomodar', async () => {
      const sinHorario = crearPrisma({ seccionUnica: seccionDb({ horarios: [] }) });
      orquestar.mockReturnValue(escalada);
      await calcularAsignacionSeccion('sec-1', sinHorario.prisma);

      const sinConservar = crearPrisma({
        previa: asignacionDb('sec-1', EstadoAsignacion.ESCALADA, []),
      });
      await calcularAsignacionSeccion('sec-1', sinConservar.prisma, { conservar: false });

      expect(global_).not.toHaveBeenCalled();
    });
  });
});
