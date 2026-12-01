/**
 * A-02 / A-03 / A-05 — el estado del periodo se calcula sobre los datos y trae los avisos que
 * impiden o aconsejan asignar aulas.
 */
import { obtenerEstadoPeriodo } from '../../../src/services/estadoPeriodo.service';
import { obtenerPeriodoVigente } from '../../../src/services/periodo.service';
import { ultimoLoteGuardado } from '../../../src/services/loteImportacion.service';

jest.mock('../../../src/services/periodo.service', () => ({
  obtenerPeriodoVigente: jest.fn(),
}));
jest.mock('../../../src/services/loteImportacion.service', () => ({
  ultimoLoteGuardado: jest.fn(),
}));

const vigente = jest.mocked(obtenerPeriodoVigente);
const ultimoLote = jest.mocked(ultimoLoteGuardado);

type Conteos = Partial<{
  cursos: number;
  grupos: { cursoId: string; codigoSeccion: string }[];
  inactivas: number;
  sinHorario: number;
  sinDocente: number;
  sinMatriculas: number;
  labsSinSoftware: number;
  horarios: number;
  matriculas: number;
  alumnos: number;
  docentes: number;
  docentesSinCuenta: number;
}>;

/** Una base sana: 2 secciones con horario, docente, alumnos y software. */
function crearPrisma(c: Conteos = {}, registro: { estado: string } | null = { estado: 'ACTIVO' }) {
  const d = {
    cursos: 2,
    grupos: [
      { cursoId: 'c1', codigoSeccion: '1' },
      { cursoId: 'c2', codigoSeccion: '1' },
    ],
    inactivas: 0,
    sinHorario: 0,
    sinDocente: 0,
    sinMatriculas: 0,
    labsSinSoftware: 0,
    horarios: 4,
    matriculas: 60,
    alumnos: 50,
    docentes: 8,
    docentesSinCuenta: 0,
    ...c,
  };
  // `seccion.count` se llama cinco veces, siempre en este orden.
  const conteoSecciones = jest
    .fn()
    .mockResolvedValueOnce(d.inactivas)
    .mockResolvedValueOnce(d.sinHorario)
    .mockResolvedValueOnce(d.sinDocente)
    .mockResolvedValueOnce(d.sinMatriculas)
    .mockResolvedValueOnce(d.labsSinSoftware);
  const prisma: any = {
    periodo: { findUnique: jest.fn().mockResolvedValue(registro) },
    curso: { count: jest.fn().mockResolvedValue(d.cursos) },
    seccion: { findMany: jest.fn().mockResolvedValue(d.grupos), count: conteoSecciones },
    horario: { count: jest.fn().mockResolvedValue(d.horarios) },
    matricula: { count: jest.fn().mockResolvedValue(d.matriculas) },
    alumno: { count: jest.fn().mockResolvedValue(d.alumnos) },
    docente: {
      count: jest.fn().mockResolvedValueOnce(d.docentes).mockResolvedValueOnce(d.docentesSinCuenta),
    },
  };
  return prisma;
}

beforeEach(() => {
  jest.clearAllMocks();
  vigente.mockResolvedValue('2026-2' as never);
  ultimoLote.mockResolvedValue(null as never);
});

describe('obtenerEstadoPeriodo', () => {
  it('con los datos completos no avisa nada y queda listo para asignar', async () => {
    const r = await obtenerEstadoPeriodo(crearPrisma());
    expect(r.periodo).toBe('2026-2');
    expect(r.estadoPeriodo).toBe('ACTIVO');
    expect(r.avisos).toEqual([]);
    expect(r.listoParaAsignar).toBe(true);
    expect(r.conteos).toMatchObject({
      cursos: 2,
      secciones: 2,
      horarios: 4,
      matriculas: 60,
      alumnos: 50,
      docentes: 8,
    });
    expect(r.datos['cursos-secciones']).toEqual({ cargado: true, cantidad: 2 });
    expect(r.ultimaImportacion).toBeNull();
  });

  it('un periodo sin secciones lo avisa y bloquea', async () => {
    const r = await obtenerEstadoPeriodo(
      crearPrisma({ grupos: [], cursos: 0, horarios: 0, matriculas: 0, docentes: 0 }),
    );
    expect(r.avisos.map((a) => a.clave)).toEqual(['sin-secciones']);
    expect(r.avisos[0]).toMatchObject({ bloquea: true, mensaje: 'El periodo no tiene secciones' });
    expect(r.listoParaAsignar).toBe(false);
    expect(r.datos.horarios.cargado).toBe(false);
  });

  it('las secciones sin horario bloquean y se cuentan en singular o plural', async () => {
    const uno = await obtenerEstadoPeriodo(crearPrisma({ sinHorario: 1 }));
    expect(uno.avisos).toEqual([
      expect.objectContaining({
        clave: 'sin-horario',
        mensaje: '1 sección sin horario',
        bloquea: true,
        filtro: { pestana: 'secciones', valor: 'SIN_HORARIO' },
      }),
    ]);
    const varias = await obtenerEstadoPeriodo(crearPrisma({ sinHorario: 3 }));
    expect(varias.avisos[0].mensaje).toBe('3 secciones sin horario');
    expect(varias.listoParaAsignar).toBe(false);
  });

  it('sin ninguna matrícula bloquea; con algunas secciones sin alumnos solo avisa', async () => {
    const sinNinguna = await obtenerEstadoPeriodo(
      crearPrisma({ matriculas: 0, alumnos: 0, sinMatriculas: 2 }),
    );
    expect(sinNinguna.avisos[0]).toMatchObject({
      clave: 'sin-matriculas',
      mensaje: 'El periodo no tiene matrículas',
      bloquea: true,
    });

    const algunas = await obtenerEstadoPeriodo(crearPrisma({ sinMatriculas: 1 }));
    expect(algunas.avisos[0]).toMatchObject({
      clave: 'sin-matriculas',
      mensaje: '1 sección sin alumnos',
      bloquea: false,
    });
    expect(algunas.listoParaAsignar).toBe(true);
  });

  it('los demás avisos no bloquean', async () => {
    const r = await obtenerEstadoPeriodo(
      crearPrisma({ sinDocente: 2, labsSinSoftware: 1, docentesSinCuenta: 4 }),
    );
    expect(r.avisos.map((a) => [a.clave, a.cantidad, a.bloquea])).toEqual([
      ['sin-docente', 2, false],
      ['laboratorio-sin-software', 1, false],
      ['docentes-sin-cuenta', 4, false],
    ]);
    expect(r.avisos[1].mensaje).toBe('1 sección de laboratorio sin software');
    expect(r.avisos[2].mensaje).toBe('4 docentes sin cuenta');
    expect(r.listoParaAsignar).toBe(true);
  });

  it('un periodo pedido que no existe da 404', async () => {
    const prisma = crearPrisma({}, null);
    await expect(obtenerEstadoPeriodo(prisma, '2099-1')).rejects.toMatchObject({ status: 404 });
  });

  it('un periodo pedido que existe se usa en lugar del vigente', async () => {
    const prisma = crearPrisma({}, { estado: 'CONCLUIDO' });
    const r = await obtenerEstadoPeriodo(prisma, '2025-2');
    expect(r.periodo).toBe('2025-2');
    expect(r.estadoPeriodo).toBe('CONCLUIDO');
    expect(vigente).not.toHaveBeenCalled();
  });

  it('sin periodo vigente no consulta el registro y no queda listo para asignar', async () => {
    vigente.mockResolvedValue(null as never);
    const prisma = crearPrisma({ grupos: [], cursos: 0 });
    const r = await obtenerEstadoPeriodo(prisma);
    expect(r.periodo).toBeNull();
    expect(r.estadoPeriodo).toBeNull();
    expect(prisma.periodo.findUnique).not.toHaveBeenCalled();
    expect(r.listoParaAsignar).toBe(false);
  });

  it('devuelve la última importación guardada', async () => {
    const lote = { id: 'l1', tipo: 'matriculas' };
    ultimoLote.mockResolvedValue(lote as never);
    const r = await obtenerEstadoPeriodo(crearPrisma());
    expect(r.ultimaImportacion).toBe(lote);
  });
});
