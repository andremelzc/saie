/**
 * F-08 y J-19 — el efecto de aprobar una solicitud de software y la lista de lo aprobado que
 * ningún laboratorio tiene todavía.
 */
import { ComparacionVersion } from '@prisma/client';
import {
  efectoDeAprobar,
  listarSoftwarePorInstalar,
} from '../../../src/services/efectoSoftware.service';
import { obtenerPeriodoVigente } from '../../../src/services/periodo.service';

jest.mock('../../../src/services/periodo.service', () => ({
  obtenerPeriodoVigente: jest.fn(),
}));
// Cada laboratorio “instala” lo que dice su campo `instala`; el requisito se cumple si el nombre
// coincide. Así la prueba no depende de las reglas de versión, que tienen las suyas.
jest.mock('../../../src/services/software.service', () => ({
  mapearSoftwareInstalado: (filas: { instala: string }[]) => filas,
}));
jest.mock('../../../src/rules/validarSoftware', () => ({
  cumpleRequerimiento: (instalado: { instala: string }, req: { nombre: string }) =>
    instalado.instala === req.nombre,
}));

const periodoVigente = jest.mocked(obtenerPeriodoVigente);

const lab = (identificador: string, pabellon: string, instala: string[]) => ({
  identificador,
  pabellon,
  softwareInstaladoCatalogo: instala.map((i) => ({ instala: i })),
});

const solicitud = (o: Record<string, unknown> = {}) => ({
  id: 'sol-1',
  nombre: 'Octave',
  version: '9',
  seccionId: 'sec-1',
  ...o,
});

function crearPrisma(over: {
  solicitud?: unknown;
  laboratorios?: unknown[];
  vigente?: unknown;
  tipoSeccion?: string | null;
}) {
  return {
    solicitudSoftware: {
      findUnique: jest
        .fn()
        .mockResolvedValue(over.solicitud === undefined ? solicitud() : over.solicitud),
      findMany: jest.fn().mockResolvedValue([]),
    },
    espacio: { findMany: jest.fn().mockResolvedValue(over.laboratorios ?? []) },
    asignacion: { findFirst: jest.fn().mockResolvedValue(over.vigente ?? null) },
    seccion: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          over.tipoSeccion === null
            ? null
            : { tipoEspacioRequerido: over.tipoSeccion ?? 'LABORATORIO' },
        ),
    },
  } as any;
}

const asignacionEn = (...espacios: ReturnType<typeof lab>[]) => ({
  espacios: espacios.map((espacio) => ({ espacio })),
});

beforeEach(() => jest.clearAllMocks());

describe('efectoDeAprobar', () => {
  it('una solicitud que no existe da 404', async () => {
    const prisma = crearPrisma({ solicitud: null });
    await expect(efectoDeAprobar('x', ComparacionVersion.EXACTA, prisma)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('si algún laboratorio ya lo tiene, lo dice con su pabellón', async () => {
    const prisma = crearPrisma({
      laboratorios: [lab('Lab 01', 'Antiguo', ['Octave']), lab('Lab 02', 'Nuevo', [])],
      vigente: asignacionEn(lab('Lab 01', 'Antiguo', ['Octave'])),
    });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.software).toBe('Octave 9');
    expect(r.laboratoriosConSoftware).toEqual(['Lab 01 · Antiguo']);
    expect(r.aulaActual).toEqual({ espacios: ['Lab 01 · Antiguo'], loTiene: true });
    expect(r.aviso).toBe('Octave 9 ya está en Lab 01 · Antiguo.');
  });

  it('con la regla “mínima” nombra la versión “o superior”', async () => {
    const prisma = crearPrisma({ laboratorios: [lab('Lab 01', 'Antiguo', ['Octave'])] });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.MINIMA, prisma);
    expect(r.software).toBe('Octave 9 o superior');
  });

  it('una solicitud sin versión se trata como “cualquier versión”', async () => {
    const prisma = crearPrisma({
      solicitud: solicitud({ version: '' }),
      laboratorios: [lab('Lab 01', 'Antiguo', ['Octave'])],
    });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.software).toBe('Octave (cualquier versión)');
  });

  it('si ningún laboratorio lo tiene, la sección quedará en revisión', async () => {
    const prisma = crearPrisma({ laboratorios: [lab('Lab 01', 'Antiguo', ['Python'])] });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.laboratoriosConSoftware).toEqual([]);
    expect(r.aviso).toMatch(/Ningún laboratorio tiene Octave 9.*en revisión.*Jefatura/);
  });

  it('si el aula actual no lo tiene pero otro laboratorio sí, avisa el cambio de laboratorio', async () => {
    const prisma = crearPrisma({
      laboratorios: [lab('Lab 02', 'Nuevo', ['Octave'])],
      vigente: asignacionEn(lab('Lab 01', 'Antiguo', ['Python'])),
    });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.aulaActual).toEqual({ espacios: ['Lab 01 · Antiguo'], loTiene: false });
    expect(r.aviso).toMatch(
      /Su aula actual \(Lab 01 · Antiguo\) no tiene Octave 9.*Lab 02 · Nuevo/,
    );
  });

  it('un aula vigente sin espacios cuenta como sin aula', async () => {
    const prisma = crearPrisma({
      laboratorios: [lab('Lab 01', 'Antiguo', ['Octave'])],
      vigente: { espacios: [] },
    });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.aulaActual).toBeNull();
  });

  it('una sección de aula teórica no cambia de aula por el software', async () => {
    const prisma = crearPrisma({ tipoSeccion: 'AULA_TEORICA' });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.aviso).toMatch(/se dicta en aula teórica/);
  });

  it('una solicitud sin sección no consulta asignaciones ni sección', async () => {
    const prisma = crearPrisma({
      solicitud: solicitud({ seccionId: null }),
      laboratorios: [lab('Lab 01', 'Antiguo', ['Octave'])],
    });
    const r = await efectoDeAprobar('sol-1', ComparacionVersion.EXACTA, prisma);
    expect(r.aulaActual).toBeNull();
    expect(prisma.asignacion.findFirst).not.toHaveBeenCalled();
    expect(prisma.seccion.findUnique).not.toHaveBeenCalled();
  });
});

describe('listarSoftwarePorInstalar', () => {
  const aprobada = (o: Record<string, unknown> = {}) => ({
    id: 'sol-1',
    softwareId: 'sw-1',
    fechaResolucion: new Date('2026-11-20T10:00:00Z'),
    docente: { nombre: 'DOCENTE UNO' },
    seccion: {
      id: 'sec-1',
      codigoSeccion: '1-LAB',
      curso: { codigo: 'IS101', nombre: 'ALGORITMOS' },
      softwareRequerido: [
        {
          softwareId: 'sw-1',
          comparacionVersion: ComparacionVersion.EXACTA,
          software: { nombre: 'Octave', nombreNormalizado: 'octave', version: '9' },
        },
      ],
    },
    ...o,
  });

  it('sin periodo vigente no hay nada que instalar', async () => {
    periodoVigente.mockResolvedValue(null as never);
    const prisma = crearPrisma({});
    expect(await listarSoftwarePorInstalar(prisma)).toEqual([]);
    expect(prisma.solicitudSoftware.findMany).not.toHaveBeenCalled();
  });

  it('sin solicitudes aprobadas devuelve una lista vacía sin consultar los laboratorios', async () => {
    periodoVigente.mockResolvedValue('2026-2' as never);
    const prisma = crearPrisma({});
    expect(await listarSoftwarePorInstalar(prisma)).toEqual([]);
    expect(prisma.espacio.findMany).not.toHaveBeenCalled();
  });

  it('lista lo aprobado que ningún laboratorio tiene', async () => {
    periodoVigente.mockResolvedValue('2026-2' as never);
    const prisma = crearPrisma({ laboratorios: [lab('Lab 01', 'Antiguo', ['Python'])] });
    prisma.solicitudSoftware.findMany.mockResolvedValue([aprobada()]);
    expect(await listarSoftwarePorInstalar(prisma)).toEqual([
      {
        solicitudId: 'sol-1',
        software: 'Octave 9',
        fechaAprobacion: new Date('2026-11-20T10:00:00Z'),
        docente: 'DOCENTE UNO',
        seccion: {
          id: 'sec-1',
          codigoCurso: 'IS101',
          nombreCurso: 'ALGORITMOS',
          codigoSeccion: '1-LAB',
        },
      },
    ]);
  });

  it('un pedido sale de la lista en cuanto un laboratorio tiene el programa', async () => {
    periodoVigente.mockResolvedValue('2026-2' as never);
    const prisma = crearPrisma({ laboratorios: [lab('Lab 01', 'Antiguo', ['Octave'])] });
    prisma.solicitudSoftware.findMany.mockResolvedValue([aprobada()]);
    expect(await listarSoftwarePorInstalar(prisma)).toEqual([]);
  });

  it('ignora lo aprobado que no quedó como requisito de la sección o no tiene sección', async () => {
    periodoVigente.mockResolvedValue('2026-2' as never);
    const prisma = crearPrisma({ laboratorios: [] });
    prisma.solicitudSoftware.findMany.mockResolvedValue([
      aprobada({ id: 'a', seccion: { ...aprobada().seccion, softwareRequerido: [] } }),
      aprobada({ id: 'b', seccion: null }),
    ]);
    expect(await listarSoftwarePorInstalar(prisma)).toEqual([]);
  });
});
