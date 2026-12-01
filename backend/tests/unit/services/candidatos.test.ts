import { EstadoAsignacion, TipoEspacio } from '@prisma/client';
import { obtenerCandidatosSeccion } from '../../../src/services/candidatos.service';

const DOCKER = {
  id: 'sw-docker',
  nombre: 'Docker',
  nombreNormalizado: 'docker',
  version: '24',
};
const PYTHON = {
  id: 'sw-python',
  nombre: 'Python',
  nombreNormalizado: 'python',
  version: '3.12',
};

const LUNES_8_10 = { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' };
const LUNES_9_11 = { diaSemana: 'LUNES', horaInicio: '09:00', horaFin: '11:00' };
const MARTES_8_10 = { diaSemana: 'MARTES', horaInicio: '08:00', horaFin: '10:00' };

function lab(id: string, aforoNominal: number, software: unknown[], extra = {}) {
  return {
    id,
    identificador: `Lab ${id}`,
    pabellon: 'Nuevo',
    piso: 1,
    tipo: TipoEspacio.LABORATORIO,
    aforoNominal,
    pcsMalogradas: 0,
    softwareInstaladoCatalogo: software.map((s) => ({ software: s })),
    ...extra,
  };
}

function seccion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sec-1',
    periodo: '2026-2',
    tipoEspacioRequerido: TipoEspacio.LABORATORIO,
    horarios: [LUNES_8_10],
    softwareRequerido: [
      { softwareId: DOCKER.id, comparacionVersion: 'CUALQUIERA', software: DOCKER },
    ],
    _count: { matriculas: 20 },
    ...overrides,
  };
}

function vigente(seccionId: string, espacioIds: string[], horarios: unknown[]) {
  return {
    seccionId,
    espacios: espacioIds.map((espacioId) => ({ espacioId })),
    seccion: {
      codigoSeccion: '5',
      curso: { codigo: 'IS303', nombre: 'Redes' },
      horarios,
    },
  };
}

function dbMock(opts: {
  seccion?: unknown;
  labs?: unknown[];
  vigentes?: unknown[];
  contiguos?: unknown[] | null;
}) {
  const db: any = {
    seccion: {
      findUnique: jest.fn().mockResolvedValue('seccion' in opts ? opts.seccion : seccion()),
    },
    espacio: { findMany: jest.fn().mockResolvedValue(opts.labs ?? []) },
    asignacion: { findMany: jest.fn().mockResolvedValue(opts.vigentes ?? []) },
  };
  if (opts.contiguos !== null) {
    db.espacioContiguo = { findMany: jest.fn().mockResolvedValue(opts.contiguos ?? []) };
  }
  return db;
}

describe('obtenerCandidatosSeccion', () => {
  it('404 si la sección no existe', async () => {
    await expect(obtenerCandidatosSeccion('x', dbMock({ seccion: null }))).rejects.toMatchObject({
      status: 404,
    });
  });

  it('409 si la sección no pide laboratorio', async () => {
    const db = dbMock({ seccion: seccion({ tipoEspacioRequerido: TipoEspacio.AULA_TEORICA }) });
    await expect(obtenerCandidatosSeccion('sec-1', db)).rejects.toMatchObject({ status: 409 });
    expect(db.espacio.findMany).not.toHaveBeenCalled();
  });

  it('consulta las asignaciones vigentes del mismo periodo, menos la propia', async () => {
    const db = dbMock({});
    await obtenerCandidatosSeccion('sec-1', db);
    expect(db.asignacion.findMany.mock.calls[0][0].where).toEqual({
      estado: EstadoAsignacion.VIGENTE,
      seccionId: { not: 'sec-1' },
      seccion: { periodo: '2026-2' },
    });
  });

  it('sin laboratorios no hay libres, ocupados ni grupo sugerido', async () => {
    const res = await obtenerCandidatosSeccion('sec-1', dbMock({}));
    expect(res).toEqual({
      seccionId: 'sec-1',
      alumnosMatriculados: 20,
      programas: ['Docker 24'],
      libres: [],
      ocupadosConSoftware: [],
      grupoSugerido: null,
    });
  });

  it('separa libres, ocupados con software y descarta los ocupados sin él', async () => {
    const db = dbMock({
      labs: [
        lab('A', 30, [DOCKER]),
        lab('B', 25, []),
        lab('C', 40, [DOCKER, PYTHON], { pcsMalogradas: 5 }),
        lab('D', 40, []),
      ],
      vigentes: [
        // Se cruza con la franja de la sección: ocupa C (dos veces el mismo espacio) y D.
        vigente('sec-9', ['C', 'C', 'D'], [LUNES_9_11]),
        // No se cruza (otro día): A sigue libre.
        vigente('sec-8', ['A'], [MARTES_8_10]),
      ],
    });

    const res = await obtenerCandidatosSeccion('sec-1', db);

    expect(res.libres.map((l) => l.id)).toEqual(['A', 'B']);
    expect(res.libres[0]).toMatchObject({
      aforoReal: 30,
      alcanza: true,
      faltan: [],
      faltanIds: [],
    });
    expect(res.libres[1]).toMatchObject({
      aforoReal: 25,
      alcanza: true,
      faltan: ['Docker 24'],
      faltanIds: ['sw-docker'],
    });
    expect(res.ocupadosConSoftware).toEqual([
      {
        id: 'C',
        identificador: 'Lab C',
        pabellon: 'Nuevo',
        piso: 1,
        aforoReal: 35,
        ocupadoPor: [
          { seccionId: 'sec-9', codigoCurso: 'IS303', nombreCurso: 'Redes', codigoSeccion: '5' },
        ],
      },
    ]);
  });

  it('ordena por menos programas faltantes, luego los que alcanzan y el aforo más justo', async () => {
    const db = dbMock({
      labs: [
        lab('chico', 10, [DOCKER]), // no alcanza
        lab('holgado', 40, [DOCKER]), // alcanza, sobran 20
        lab('justo', 22, [DOCKER]), // alcanza, sobran 2
        lab('sinSw', 20, []), // le falta Docker
      ],
    });
    const res = await obtenerCandidatosSeccion('sec-1', db);
    expect(res.libres.map((l) => l.id)).toEqual(['justo', 'holgado', 'chico', 'sinSw']);
    expect(res.libres.find((l) => l.id === 'chico')?.alcanza).toBe(false);
  });

  it('una sección sin software requerido deja libres a todos y no lista ocupados', async () => {
    const db = dbMock({
      seccion: seccion({ softwareRequerido: [] }),
      labs: [lab('A', 30, []), lab('B', 30, [])],
      vigentes: [vigente('sec-9', ['B'], [LUNES_8_10])],
    });
    const res = await obtenerCandidatosSeccion('sec-1', db);
    expect(res.programas).toEqual([]);
    expect(res.libres.map((l) => l.id)).toEqual(['A']);
    expect(res.ocupadosConSoftware).toEqual([]);
  });

  describe('grupo sugerido', () => {
    it('un laboratorio que alcanza solo, el que no necesita instalar', async () => {
      const db = dbMock({
        labs: [lab('A', 30, []), lab('B', 25, [DOCKER])],
      });
      const res = await obtenerCandidatosSeccion('sec-1', db);
      expect(res.grupoSugerido).toEqual({ ids: ['B'], lugares: 25 });
    });

    it('sin la tabla de contigüidad, solo cuentan los que alcanzan solos', async () => {
      const db = dbMock({
        labs: [lab('A', 12, [DOCKER]), lab('B', 12, [DOCKER])],
        contiguos: null,
      });
      expect((await obtenerCandidatosSeccion('sec-1', db)).grupoSugerido).toBeNull();
    });

    it('junta laboratorios contiguos cuando ninguno alcanza solo', async () => {
      const db = dbMock({
        labs: [lab('A', 12, [DOCKER]), lab('B', 12, [DOCKER]), lab('C', 12, [DOCKER])],
        contiguos: [{ espacioIdA: 'A', espacioIdB: 'B' }],
      });
      const res = await obtenerCandidatosSeccion('sec-1', db);
      expect(res.grupoSugerido?.ids.sort()).toEqual(['A', 'B']);
      expect(res.grupoSugerido?.lugares).toBe(24);
    });

    it('prefiere el bloque con menos laboratorios por instalar', async () => {
      const db = dbMock({
        // A+B contiguos (B sin Docker) y C+D contiguos (ambos con Docker).
        labs: [
          lab('A', 12, [DOCKER]),
          lab('B', 12, []),
          lab('C', 12, [DOCKER]),
          lab('D', 12, [DOCKER]),
        ],
        contiguos: [
          { espacioIdA: 'A', espacioIdB: 'B' },
          { espacioIdA: 'C', espacioIdB: 'D' },
        ],
      });
      const res = await obtenerCandidatosSeccion('sec-1', db);
      expect(res.grupoSugerido?.ids.sort()).toEqual(['C', 'D']);
    });

    it('null si ni juntando hay lugares suficientes', async () => {
      const db = dbMock({ labs: [lab('A', 5, [DOCKER]), lab('B', 5, [DOCKER])] });
      expect((await obtenerCandidatosSeccion('sec-1', db)).grupoSugerido).toBeNull();
    });
  });
});
