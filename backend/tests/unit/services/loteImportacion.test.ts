import {
  deshacerLote,
  listarLotes,
  obtenerLote,
  periodoDeLasFilas,
  registrarImportacionEnHistorial,
  registrarLote,
  ultimoLoteGuardado,
} from '../../../src/services/loteImportacion.service';
import { registrarDecision } from '../../../src/services/auditoriaAcciones.service';

jest.mock('../../../src/services/auditoriaAcciones.service', () => ({
  registrarDecision: jest.fn().mockResolvedValue(undefined),
}));

const decision = registrarDecision as jest.Mock;

/** Transacción falsa: cada modelo y método es un jest.fn() que devuelve undefined por defecto. */
function crearTx(): any {
  const modelos: Record<string, Record<string, jest.Mock>> = {};
  return new Proxy(modelos, {
    get: (m, nombre: string) =>
      (m[nombre] ??= new Proxy({} as Record<string, jest.Mock>, {
        get: (f, metodo: string) => (f[metodo] ??= jest.fn()),
      })),
  });
}

const FECHA = new Date('2026-08-10T15:00:00Z');

function lote(sobre: Record<string, unknown> = {}) {
  return {
    modo: 'AGREGAR',
    origen: 'XLSX',
    nombreArchivo: 'libro.xlsx',
    periodo: '2026-2',
    resumen: { 'matricula.crear': 2, malo: 'x' },
    errores: ['fila 3 mal', 7],
    cambios: [{ e: 'matricula', a: 'crear', alumnoId: 'a1', seccionId: 's1' }],
    deshechoEn: null,
    deshechoPor: null,
    deshacerOmitidos: null,
    ...sobre,
  };
}

function importacion(
  sobre: Record<string, unknown> = {},
  sobreLote: Record<string, unknown> | null = {},
) {
  return {
    id: 'imp-1',
    tipo: 'MATRICULAS',
    fecha: FECHA,
    cuentaId: 'cta-1',
    resultado: 'EXITOSA',
    filasRecibidas: 10,
    filasAceptadas: 9,
    filasRechazadas: 1,
    cuentasCreadas: 2,
    lote: sobreLote === null ? null : lote(sobreLote),
    ...sobre,
  };
}

/** Prisma falso con las lecturas del historial y la transacción de deshacer. */
function crearPrisma(
  opciones: {
    importaciones?: any[];
    estados?: { codigo: string; estado: string }[];
    tx?: any;
  } = {},
) {
  const tx = opciones.tx ?? crearTx();
  const importaciones = opciones.importaciones ?? [];
  return {
    tx,
    importacion: {
      count: jest.fn().mockResolvedValue(importaciones.length),
      findMany: jest.fn().mockResolvedValue(importaciones),
      findFirst: jest.fn().mockResolvedValue(importaciones[0] ?? null),
      findUnique: jest.fn().mockResolvedValue(importaciones[0] ?? null),
      findUniqueOrThrow: jest.fn().mockResolvedValue(importaciones[0]),
    },
    cuenta: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'cta-1',
          usuarioLogin: 'admin',
          rol: 'ADMIN',
          alumno: null,
          docente: { nombre: 'Dra. Paz' },
        },
        {
          id: 'cta-2',
          usuarioLogin: 'otro',
          rol: 'ADMIN',
          alumno: { nombre: 'Luis' },
          docente: null,
        },
      ]),
    },
    periodo: { findMany: jest.fn().mockResolvedValue(opciones.estados ?? []) },
    registroAuditoria: { create: jest.fn() },
    loteImportacion: { create: jest.fn() },
    $transaction: jest.fn(async (fn: (t: any) => unknown) => fn(tx)),
  } as any;
}

function txOk() {
  const tx = crearTx();
  tx.loteImportacion.updateMany.mockResolvedValue({ count: 1 });
  return tx;
}

beforeEach(() => decision.mockClear());

describe('periodoDeLasFilas', () => {
  it('devuelve el periodo más repetido, ignorando filas sin periodo', () => {
    expect(
      periodoDeLasFilas([
        { periodo: '2026-1' },
        { periodo: ' 2026-2 ' },
        { periodo: '2026-2' },
        { periodo: '' },
        { periodo: 5 },
        null,
        'x',
      ]),
    ).toBe('2026-2');
  });

  it('devuelve null si ninguna fila lo trae', () => {
    expect(periodoDeLasFilas([{ codigo: 'D1' }, null])).toBeNull();
  });
});

describe('registrarImportacionEnHistorial', () => {
  const base = { tipo: 'matriculas' as const, cuentaId: 'c1', periodo: '2026-2' };

  it('describe en lenguaje llano las cifras, el periodo y el archivo', async () => {
    const prisma = crearPrisma();
    await registrarImportacionEnHistorial(prisma, {
      ...base,
      contexto: { modo: 'agregar', origen: 'xlsx', nombreArchivo: 'a.xlsx', columnas: null },
      cambios: [
        { e: 'matricula', a: 'crear', alumnoId: 'a', seccionId: 's' },
        { e: 'alumno', a: 'crear', id: 'x', codigo: '1', cuentaCreadaId: null },
        {
          e: 'matricula',
          a: 'actualizar',
          alumnoId: 'a',
          seccionId: 's',
          antes: false,
          despues: true,
        },
        { e: 'matricula', a: 'retirar', alumnoId: 'b', seccionId: 's', movilidadReducida: false },
      ],
    });
    expect(decision).toHaveBeenCalledWith(prisma, {
      tipoEvento: 'IMPORTACION',
      cuentaId: 'c1',
      detalle:
        'Importación de matrículas del periodo 2026-2 (Excel “a.xlsx”): 2 nuevos · 1 actualizado · 1 retirado',
    });
  });

  it('sin cambios, sin periodo y sin archivo', async () => {
    await registrarImportacionEnHistorial(crearPrisma(), {
      tipo: 'docentes',
      cuentaId: null,
      periodo: null,
      contexto: { modo: 'agregar', origen: 'pdf', nombreArchivo: null, columnas: null },
      cambios: [],
    });
    expect(decision.mock.calls[0][1].detalle).toBe(
      'Importación de docentes (reporte del SUM): sin cambios',
    );
  });
});

describe('registrarLote', () => {
  it('guarda el modo, el origen, el resumen y los cambios del lote', async () => {
    const prisma = crearPrisma();
    const cambios = [{ e: 'curso', a: 'crear', id: 'c', codigo: 'INF1' }] as any;
    await registrarLote(prisma, {
      importacionId: 'imp-1',
      contexto: {
        modo: 'sincronizar',
        origen: 'texto',
        nombreArchivo: 'n'.repeat(300),
        columnas: null,
      },
      periodo: '2026-2',
      cambios,
      errores: ['e1'],
    });
    const { data } = prisma.loteImportacion.create.mock.calls[0][0];
    expect(data).toMatchObject({
      importacionId: 'imp-1',
      modo: 'SINCRONIZAR',
      origen: 'TEXTO',
      periodo: '2026-2',
      resumen: { 'curso.crear': 1 },
      errores: ['e1'],
      cambios,
    });
    expect(data.nombreArchivo).toHaveLength(255);
  });

  it('sin nombre de archivo guarda null', async () => {
    const prisma = crearPrisma();
    await registrarLote(prisma, {
      importacionId: 'i',
      contexto: { modo: 'agregar', origen: 'json', nombreArchivo: null, columnas: null },
      periodo: null,
      cambios: [],
      errores: [],
    });
    expect(prisma.loteImportacion.create.mock.calls[0][0].data).toMatchObject({
      nombreArchivo: null,
      origen: 'JSON',
      modo: 'AGREGAR',
    });
  });
});

describe('listarLotes', () => {
  it('pagina, filtra por tipo y periodo y arma el DTO con nombres de cuenta', async () => {
    const prisma = crearPrisma({
      importaciones: [
        importacion({}, { deshechoEn: FECHA, deshechoPor: 'cta-2' }),
        importacion({ id: 'imp-2', cuentaId: null }, null),
      ],
      estados: [{ codigo: '2026-2', estado: 'VIGENTE' }],
    });
    const r = await listarLotes(prisma, {
      tipo: 'matriculas',
      periodo: '2026-2',
      pagina: 3,
      porPagina: 5,
    });

    const where = { tipo: 'MATRICULAS', lote: { periodo: '2026-2' } };
    expect(prisma.importacion.count).toHaveBeenCalledWith({ where });
    expect(prisma.importacion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 10, take: 5, orderBy: { fecha: 'desc' } }),
    );
    expect(r).toMatchObject({ total: 2, pagina: 3, porPagina: 5 });
    expect(r.lotes[0]).toMatchObject({
      id: 'imp-1',
      tipo: 'matriculas',
      fecha: FECHA.toISOString(),
      cuenta: { id: 'cta-1', nombre: 'Dra. Paz' },
      modo: 'agregar',
      origen: 'xlsx',
      nombreArchivo: 'libro.xlsx',
      periodo: '2026-2',
      resumen: { 'matricula.crear': 2 },
      cantidadErrores: 1,
      sePuedeDeshacer: false,
      motivoNoDeshacer: 'Esta importación ya se deshizo.',
      deshecho: { fecha: FECHA.toISOString(), cuenta: { id: 'cta-2', nombre: 'Luis' } },
    });
    // Anterior al historial: sin lote.
    expect(r.lotes[1]).toMatchObject({
      cuenta: null,
      modo: null,
      origen: null,
      nombreArchivo: null,
      periodo: null,
      resumen: {},
      cantidadErrores: 1,
      sePuedeDeshacer: false,
      motivoNoDeshacer: 'Esta importación es anterior al historial y no guardó sus cambios.',
      deshecho: null,
    });
  });

  it('sin filtros consulta con un where vacío', async () => {
    const prisma = crearPrisma();
    const r = await listarLotes(prisma, { pagina: 1, porPagina: 20 });
    expect(prisma.importacion.count).toHaveBeenCalledWith({ where: {} });
    expect(prisma.cuenta.findMany).not.toHaveBeenCalled();
    expect(r.lotes).toEqual([]);
  });

  it.each([
    ['rechazada', { resultado: 'RECHAZADA' }, {}, 'No se guardó ninguna fila.'],
    ['sin cambios', {}, { cambios: [] }, 'La importación no cambió ningún dato.'],
    ['cambios no es lista', {}, { cambios: null }, 'La importación no cambió ningún dato.'],
    ['periodo cerrado', {}, {}, 'El periodo 2026-2 ya terminó y solo admite consulta.'],
  ])('motivo para no deshacer: %s', async (_nombre, imp, sobreLote, motivo) => {
    const prisma = crearPrisma({
      importaciones: [importacion(imp, sobreLote)],
      estados: [{ codigo: '2026-2', estado: 'CERRADO' }],
    });
    const r = await listarLotes(prisma, { pagina: 1, porPagina: 20 });
    expect(r.lotes[0].motivoNoDeshacer).toBe(motivo);
    expect(r.lotes[0].sePuedeDeshacer).toBe(false);
  });

  it('se puede deshacer con el periodo abierto o desconocido', async () => {
    const abierto = crearPrisma({
      importaciones: [importacion()],
      estados: [{ codigo: '2026-2', estado: 'EN_PREPARACION' }],
    });
    expect((await listarLotes(abierto, { pagina: 1, porPagina: 1 })).lotes[0]).toMatchObject({
      sePuedeDeshacer: true,
      motivoNoDeshacer: null,
    });
    const desconocido = crearPrisma({ importaciones: [importacion()] });
    const r = await listarLotes(desconocido, { pagina: 1, porPagina: 1 });
    expect(r.lotes[0].sePuedeDeshacer).toBe(true);
  });

  it('un lote sin periodo (docentes) no consulta estados de periodos', async () => {
    const prisma = crearPrisma({
      importaciones: [importacion({ tipo: 'DOCENTES' }, { periodo: null })],
    });
    const r = await listarLotes(prisma, { pagina: 1, porPagina: 1 });
    expect(prisma.periodo.findMany).not.toHaveBeenCalled();
    expect(r.lotes[0]).toMatchObject({ tipo: 'docentes', sePuedeDeshacer: true });
  });

  it('un resumen que no es objeto se muestra vacío', async () => {
    const prisma = crearPrisma({ importaciones: [importacion({}, { resumen: [1, 2] })] });
    const r = await listarLotes(prisma, { pagina: 1, porPagina: 1 });
    expect(r.lotes[0].resumen).toEqual({});
  });
});

describe('ultimoLoteGuardado', () => {
  it('busca la última importación no rechazada ni deshecha', async () => {
    const prisma = crearPrisma({ importaciones: [importacion()] });
    const r = await ultimoLoteGuardado(prisma);
    expect(prisma.importacion.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          resultado: { not: 'RECHAZADA' },
          OR: [{ lote: null }, { lote: { deshechoEn: null } }],
        },
      }),
    );
    expect(r?.id).toBe('imp-1');
  });

  it('devuelve null si no hay ninguna', async () => {
    expect(await ultimoLoteGuardado(crearPrisma())).toBeNull();
  });
});

describe('obtenerLote', () => {
  it('404 si no existe', async () => {
    await expect(obtenerLote(crearPrisma(), 'nada')).rejects.toMatchObject({ status: 404 });
  });

  it('agrega los errores y lo que se omitió al deshacer', async () => {
    const prisma = crearPrisma({
      importaciones: [importacion({}, { deshacerOmitidos: ['uno', 3, 'dos'] })],
    });
    const r = await obtenerLote(prisma, 'imp-1');
    expect(r.errores).toEqual(['fila 3 mal']);
    expect(r.deshacerOmitidos).toEqual(['uno', 'dos']);
    expect(r.id).toBe('imp-1');
  });

  it('sin lote, las listas salen vacías', async () => {
    const prisma = crearPrisma({ importaciones: [importacion({}, null)] });
    const r = await obtenerLote(prisma, 'imp-1');
    expect(r.errores).toEqual([]);
    expect(r.deshacerOmitidos).toEqual([]);
  });
});

describe('deshacerLote: validaciones', () => {
  const nunca = () => false;

  it('404 si la importación no existe', async () => {
    await expect(deshacerLote(crearPrisma(), 'x', 'c', nunca)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('409 con el motivo si no se puede deshacer', async () => {
    const prisma = crearPrisma({ importaciones: [importacion({}, { deshechoEn: FECHA })] });
    await expect(deshacerLote(prisma, 'imp-1', 'c', nunca)).rejects.toMatchObject({
      status: 409,
      message: 'Esta importación ya se deshizo.',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('409 si hay una importación del mismo tipo en curso', async () => {
    const prisma = crearPrisma({ importaciones: [importacion()] });
    const enCurso = jest.fn().mockReturnValue(true);
    await expect(deshacerLote(prisma, 'imp-1', 'c', enCurso)).rejects.toMatchObject({
      status: 409,
    });
    expect(enCurso).toHaveBeenCalledWith('matriculas');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('409 si otra petición ya marcó el lote como deshecho', async () => {
    const tx = crearTx();
    tx.loteImportacion.updateMany.mockResolvedValue({ count: 0 });
    const prisma = crearPrisma({ importaciones: [importacion()], tx });
    await expect(deshacerLote(prisma, 'imp-1', 'c', nunca)).rejects.toMatchObject({
      status: 409,
      message: 'Esta importación ya se deshizo.',
    });
    expect(tx.loteImportacion.update).not.toHaveBeenCalled();
  });
});

type Caso = {
  nombre: string;
  tipo?: string;
  cambio: Record<string, unknown>;
  prepara?: (tx: any) => void;
  omitido?: RegExp;
  asignacion?: boolean;
  verifica?: (tx: any) => void;
};

/** Deshace un lote con un solo cambio y devuelve el resultado y la transacción usada. */
async function deshacerUno(c: Caso) {
  const tx = txOk();
  c.prepara?.(tx);
  const imp = importacion({ tipo: c.tipo ?? 'MATRICULAS' }, { cambios: [c.cambio], periodo: null });
  const prisma = crearPrisma({ importaciones: [imp], tx });
  const r = await deshacerLote(prisma, 'imp-1', 'cta-1', () => false);
  return { r, tx, prisma };
}

const cursoBase = { id: 'cu1', nombre: 'Prog', ciclo: 1, creditos: 4, _count: { secciones: 0 } };
const seccionBase = {
  id: 's1',
  tipoEspacioRequerido: 'AULA',
  activa: true,
  docenteId: null,
  softwareRequerido: [],
  _count: { horarios: 0, matriculas: 0, asignaciones: 0 },
};
const datosSeccion = (sobre: Record<string, unknown> = {}) => ({
  tipoEspacioRequerido: 'AULA',
  activa: true,
  software: [],
  ...sobre,
});
const horarioBase = {
  e: 'horario',
  seccionId: 's1',
  diaSemana: 'LUNES',
  horaInicio: '08:00',
  horaFin: '10:00',
};
const seccionDeHorario = {
  codigoSeccion: '1-LAB',
  periodo: '2026-2',
  curso: { codigo: 'INF1' },
};
const alumnoBase = {
  id: 'al1',
  nombre: 'Ana',
  correo: 'ana@unmsm.edu.pe',
  cuentaId: 'cta-9',
  vinculacionTelegram: null,
  codigoTelegram: null,
  _count: { matriculas: 0, solicitudesAccesibilidad: 0 },
};
const datosAlumno = (sobre: Record<string, unknown> = {}) => ({
  nombre: 'Ana',
  correo: 'ana@unmsm.edu.pe',
  cuentaId: 'cta-9',
  ...sobre,
});
const docenteBase = {
  id: 'do1',
  nombre: 'Luis',
  correoInstitucional: 'luis@unmsm.edu.pe',
  departamento: 'Sistemas',
  cuentaId: 'cta-8',
  _count: { secciones: 0, incidencias: 0, solicitudesSoftware: 0 },
};
const datosDocente = (sobre: Record<string, unknown> = {}) => ({
  nombre: 'Luis',
  correoInstitucional: 'luis@unmsm.edu.pe',
  departamento: 'Sistemas',
  cuentaId: 'cta-8',
  ...sobre,
});
const crearAlumno = {
  e: 'alumno',
  a: 'crear',
  id: 'al1',
  codigo: '20200001',
  cuentaCreadaId: null,
};
const actualizarAlumno = {
  e: 'alumno',
  a: 'actualizar',
  id: 'al1',
  codigo: '20200001',
  cuentaCreadaId: null,
};
const matriculaBase = { e: 'matricula', alumnoId: 'a1', seccionId: 's1' };
const claveMatricula = { alumnoId_seccionId: { alumnoId: 'a1', seccionId: 's1' } };

const casos: Caso[] = [
  // ---- curso
  { nombre: 'curso: ya no existe', cambio: { e: 'curso', a: 'crear', id: 'cu1', codigo: 'INF1' } },
  {
    nombre: 'curso creado con secciones: se conserva',
    cambio: { e: 'curso', a: 'crear', id: 'cu1', codigo: 'INF1' },
    prepara: (tx) =>
      tx.curso.findUnique.mockResolvedValue({ ...cursoBase, _count: { secciones: 2 } }),
    omitido: /curso INF1 se conserva porque tiene secciones/,
    verifica: (tx) => expect(tx.curso.delete).not.toHaveBeenCalled(),
  },
  {
    nombre: 'curso creado sin secciones: se borra',
    cambio: { e: 'curso', a: 'crear', id: 'cu1', codigo: 'INF1' },
    prepara: (tx) => tx.curso.findUnique.mockResolvedValue(cursoBase),
    verifica: (tx) => expect(tx.curso.delete).toHaveBeenCalledWith({ where: { id: 'cu1' } }),
  },
  {
    nombre: 'curso actualizado y cambiado después: se deja',
    cambio: {
      e: 'curso',
      a: 'actualizar',
      id: 'cu1',
      codigo: 'INF1',
      antes: { nombre: 'Viejo', ciclo: 1, creditos: 3 },
      despues: { nombre: 'Prog', ciclo: 2, creditos: 4 },
    },
    prepara: (tx) => tx.curso.findUnique.mockResolvedValue(cursoBase),
    omitido: /curso INF1 cambió después/,
  },
  {
    nombre: 'curso actualizado: se restaura',
    cambio: {
      e: 'curso',
      a: 'actualizar',
      id: 'cu1',
      codigo: 'INF1',
      antes: { nombre: 'Viejo', ciclo: 1, creditos: 3 },
      despues: { nombre: 'Prog', ciclo: 1, creditos: 4 },
    },
    prepara: (tx) => tx.curso.findUnique.mockResolvedValue(cursoBase),
    verifica: (tx) =>
      expect(tx.curso.update).toHaveBeenCalledWith({
        where: { id: 'cu1' },
        data: { nombre: 'Viejo', ciclo: 1, creditos: 3 },
      }),
  },
  // ---- sección
  { nombre: 'sección: ya no existe', cambio: { e: 'seccion', a: 'crear', id: 's1', clave: 'K' } },
  {
    nombre: 'sección creada sin uso: se borra',
    cambio: { e: 'seccion', a: 'crear', id: 's1', clave: 'K' },
    prepara: (tx) => tx.seccion.findUnique.mockResolvedValue(seccionBase),
    verifica: (tx) => expect(tx.seccion.delete).toHaveBeenCalledWith({ where: { id: 's1' } }),
  },
  {
    nombre: 'sección creada en uso: se desactiva y libera su aula',
    cambio: { e: 'seccion', a: 'crear', id: 's1', clave: 'K' },
    prepara: (tx) =>
      tx.seccion.findUnique.mockResolvedValue({ ...seccionBase, _count: { horarios: 1 } }),
    omitido: /sección K se desactivó en lugar de borrarse/,
    asignacion: true,
    verifica: (tx) => {
      expect(tx.seccion.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { activa: false },
      });
      expect(tx.asignacion.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { estado: 'HISTORICA' } }),
      );
      expect(tx.seccion.delete).not.toHaveBeenCalled();
    },
  },
  {
    nombre: 'sección inactivada que ya está activa: nada que hacer',
    cambio: { e: 'seccion', a: 'inactivar', id: 's1', clave: 'K' },
    prepara: (tx) => tx.seccion.findUnique.mockResolvedValue(seccionBase),
    verifica: (tx) => expect(tx.seccion.update).not.toHaveBeenCalled(),
  },
  {
    nombre: 'sección inactivada: se reactiva',
    cambio: { e: 'seccion', a: 'inactivar', id: 's1', clave: 'K' },
    prepara: (tx) => tx.seccion.findUnique.mockResolvedValue({ ...seccionBase, activa: false }),
    asignacion: true,
    verifica: (tx) =>
      expect(tx.seccion.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { activa: true },
      }),
  },
  {
    nombre: 'sección actualizada y cambiada después: se deja',
    cambio: {
      e: 'seccion',
      a: 'actualizar',
      id: 's1',
      clave: 'K',
      antes: datosSeccion({ tipoEspacioRequerido: 'LABORATORIO' }),
      despues: datosSeccion({ activa: false }),
    },
    prepara: (tx) => tx.seccion.findUnique.mockResolvedValue(seccionBase),
    omitido: /sección K cambió después/,
  },
  {
    nombre: 'sección actualizada con otro docente después: se deja',
    cambio: {
      e: 'seccion',
      a: 'actualizar',
      id: 's1',
      clave: 'K',
      antes: datosSeccion({ docenteId: null }),
      despues: datosSeccion({ docenteId: 'd9' }),
    },
    prepara: (tx) => tx.seccion.findUnique.mockResolvedValue(seccionBase),
    omitido: /sección K cambió después/,
  },
  {
    nombre: 'sección actualizada con otro software después: se deja',
    cambio: {
      e: 'seccion',
      a: 'actualizar',
      id: 's1',
      clave: 'K',
      antes: datosSeccion(),
      despues: datosSeccion({ software: [{ softwareId: 'sw1', comparacionVersion: 'EXACTA' }] }),
    },
    prepara: (tx) => tx.seccion.findUnique.mockResolvedValue(seccionBase),
    omitido: /sección K cambió después/,
  },
  {
    nombre: 'sección actualizada: restaura solo el software que sigue en el catálogo',
    cambio: {
      e: 'seccion',
      a: 'actualizar',
      id: 's1',
      clave: 'K',
      antes: datosSeccion({
        tipoEspacioRequerido: 'LABORATORIO',
        software: [
          { softwareId: 'sw1', comparacionVersion: 'EXACTA' },
          { softwareId: 'sw2', comparacionVersion: 'MINIMA' },
        ],
      }),
      despues: datosSeccion({ docenteId: 'd2' }),
    },
    prepara: (tx) => {
      tx.seccion.findUnique.mockResolvedValue({ ...seccionBase, docenteId: 'd2' });
      tx.software.findMany.mockResolvedValue([{ id: 'sw1' }]);
    },
    asignacion: true,
    verifica: (tx) =>
      expect(tx.seccion.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: {
          tipoEspacioRequerido: 'LABORATORIO',
          activa: true,
          docenteId: null,
          softwareRequerido: {
            deleteMany: {},
            create: [{ softwareId: 'sw1', comparacionVersion: 'EXACTA' }],
          },
        },
      }),
  },
  {
    nombre: 'sección actualizada que estaba inactiva: libera su aula',
    cambio: {
      e: 'seccion',
      a: 'actualizar',
      id: 's1',
      clave: 'K',
      antes: datosSeccion({ activa: false }),
      despues: datosSeccion(),
    },
    prepara: (tx) => {
      tx.seccion.findUnique.mockResolvedValue(seccionBase);
      tx.software.findMany.mockResolvedValue([]);
    },
    asignacion: true,
    verifica: (tx) => {
      expect(tx.seccion.update.mock.calls[0][0].data).not.toHaveProperty('docenteId');
      expect(tx.asignacion.updateMany).toHaveBeenCalledTimes(1);
    },
  },
  // ---- horario
  {
    nombre: 'horario retirado en una sección borrada: nada',
    cambio: { ...horarioBase, a: 'retirar' },
    verifica: (tx) => expect(tx.horario.create).not.toHaveBeenCalled(),
  },
  {
    nombre: 'horario retirado que alguien ya recreó: nada',
    cambio: { ...horarioBase, a: 'retirar' },
    prepara: (tx) => {
      tx.seccion.findUnique.mockResolvedValue({ id: 's1' });
      tx.horario.findUnique.mockResolvedValue({ id: 'h1' });
    },
    verifica: (tx) => expect(tx.horario.create).not.toHaveBeenCalled(),
  },
  {
    nombre: 'horario retirado: se vuelve a crear',
    cambio: { ...horarioBase, a: 'retirar' },
    prepara: (tx) => {
      tx.seccion.findUnique.mockResolvedValue({ id: 's1' });
      tx.horario.findUnique.mockResolvedValue(null);
    },
    asignacion: true,
    verifica: (tx) =>
      expect(tx.horario.create).toHaveBeenCalledWith({
        data: { seccionId: 's1', diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
      }),
  },
  {
    nombre: 'horario creado que ya no existe: nada',
    cambio: { ...horarioBase, a: 'crear', id: 'h1' },
  },
  {
    nombre: 'horario creado y modificado después: se deja',
    cambio: { ...horarioBase, a: 'crear', id: 'h1' },
    prepara: (tx) => {
      tx.horario.findUnique.mockResolvedValue({
        id: 'h1',
        seccionId: 's1',
        horaFin: '11:00',
        _count: { clasesEnFecha: 0 },
      });
      tx.seccion.findUnique.mockResolvedValue(seccionDeHorario);
    },
    omitido: /INF1.*\(2026-2\) cambió después de importar/,
  },
  {
    nombre: 'horario creado con clases de un día: se conserva',
    cambio: { ...horarioBase, a: 'crear', id: 'h1' },
    prepara: (tx) => {
      tx.horario.findUnique.mockResolvedValue({
        id: 'h1',
        seccionId: 's1',
        horaFin: '10:00',
        _count: { clasesEnFecha: 1 },
      });
      tx.seccion.findUnique.mockResolvedValue(null);
    },
    omitido: /una sección borrada tiene clases de un solo día/,
  },
  {
    nombre: 'horario creado: se borra',
    cambio: { ...horarioBase, a: 'crear', id: 'h1' },
    prepara: (tx) =>
      tx.horario.findUnique.mockResolvedValue({
        id: 'h1',
        seccionId: 's1',
        horaFin: '10:00',
        _count: { clasesEnFecha: 0 },
      }),
    asignacion: true,
    verifica: (tx) => expect(tx.horario.delete).toHaveBeenCalledWith({ where: { id: 'h1' } }),
  },
  {
    nombre: 'horario actualizado que ya no existe: nada',
    cambio: { e: 'horario', a: 'actualizar', id: 'h1', antes: '10:00', despues: '11:00' },
  },
  {
    nombre: 'horario actualizado y cambiado después: se deja',
    cambio: { e: 'horario', a: 'actualizar', id: 'h1', antes: '10:00', despues: '11:00' },
    prepara: (tx) => {
      tx.horario.findUnique.mockResolvedValue({
        id: 'h1',
        seccionId: 's1',
        horaFin: '12:00',
        _count: { clasesEnFecha: 0 },
      });
      tx.seccion.findUnique.mockResolvedValue(seccionDeHorario);
    },
    omitido: /Una franja de INF1/,
  },
  {
    nombre: 'horario actualizado: vuelve a su hora de fin',
    cambio: { e: 'horario', a: 'actualizar', id: 'h1', antes: '10:00', despues: '11:00' },
    prepara: (tx) =>
      tx.horario.findUnique.mockResolvedValue({
        id: 'h1',
        seccionId: 's1',
        horaFin: '11:00',
        _count: { clasesEnFecha: 0 },
      }),
    asignacion: true,
    verifica: (tx) =>
      expect(tx.horario.update).toHaveBeenCalledWith({
        where: { id: 'h1' },
        data: { horaFin: '10:00' },
      }),
  },
  // ---- matrícula
  { nombre: 'matrícula creada que ya no existe: nada', cambio: { ...matriculaBase, a: 'crear' } },
  {
    nombre: 'matrícula creada: se borra',
    cambio: { ...matriculaBase, a: 'crear' },
    prepara: (tx) => tx.matricula.findUnique.mockResolvedValue({ movilidadReducida: false }),
    asignacion: true,
    verifica: (tx) => expect(tx.matricula.delete).toHaveBeenCalledWith({ where: claveMatricula }),
  },
  {
    nombre: 'matrícula retirada que ya existe de nuevo: nada',
    cambio: { ...matriculaBase, a: 'retirar', movilidadReducida: true },
    prepara: (tx) => tx.matricula.findUnique.mockResolvedValue({ movilidadReducida: true }),
    verifica: (tx) => expect(tx.matricula.create).not.toHaveBeenCalled(),
  },
  {
    nombre: 'matrícula retirada con el alumno borrado: nada',
    cambio: { ...matriculaBase, a: 'retirar', movilidadReducida: true },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue(null);
      tx.seccion.findUnique.mockResolvedValue({ id: 's1' });
    },
    verifica: (tx) => expect(tx.matricula.create).not.toHaveBeenCalled(),
  },
  {
    nombre: 'matrícula retirada: se vuelve a crear con su movilidad',
    cambio: { ...matriculaBase, a: 'retirar', movilidadReducida: true },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue({ id: 'a1' });
      tx.seccion.findUnique.mockResolvedValue({ id: 's1' });
    },
    asignacion: true,
    verifica: (tx) =>
      expect(tx.matricula.create).toHaveBeenCalledWith({
        data: { alumnoId: 'a1', seccionId: 's1', movilidadReducida: true },
      }),
  },
  {
    nombre: 'matrícula actualizada que ya no existe: nada',
    cambio: { ...matriculaBase, a: 'actualizar', antes: false, despues: true },
  },
  {
    nombre: 'matrícula actualizada y cambiada después: se deja',
    cambio: { ...matriculaBase, a: 'actualizar', antes: false, despues: true },
    prepara: (tx) => {
      tx.matricula.findUnique.mockResolvedValue({ movilidadReducida: false });
      tx.alumno.findUnique.mockResolvedValue({ codigo: '20200001' });
    },
    omitido: /matrícula de 20200001 cambió después/,
  },
  {
    nombre: 'matrícula actualizada con alumno borrado: se deja con texto genérico',
    cambio: { ...matriculaBase, a: 'actualizar', antes: false, despues: true },
    prepara: (tx) => tx.matricula.findUnique.mockResolvedValue({ movilidadReducida: false }),
    omitido: /matrícula de un alumno borrado cambió/,
  },
  {
    nombre: 'matrícula actualizada: restaura la movilidad',
    cambio: { ...matriculaBase, a: 'actualizar', antes: false, despues: true },
    prepara: (tx) => tx.matricula.findUnique.mockResolvedValue({ movilidadReducida: true }),
    verifica: (tx) =>
      expect(tx.matricula.update).toHaveBeenCalledWith({
        where: claveMatricula,
        data: { movilidadReducida: false },
      }),
  },
  // ---- alumno
  { nombre: 'alumno que ya no existe: nada', cambio: crearAlumno },
  {
    nombre: 'alumno creado con matrículas: se conserva',
    cambio: { ...crearAlumno, cuentaCreadaId: 'cta-9' },
    prepara: (tx) =>
      tx.alumno.findUnique.mockResolvedValue({
        ...alumnoBase,
        _count: { matriculas: 1, solicitudesAccesibilidad: 0 },
      }),
    omitido: /alumno 20200001 se conserva/,
    verifica: (tx) => expect(tx.alumno.delete).not.toHaveBeenCalled(),
  },
  {
    nombre: 'alumno creado que ya usó Telegram: se conserva',
    cambio: crearAlumno,
    prepara: (tx) =>
      tx.alumno.findUnique.mockResolvedValue({ ...alumnoBase, vinculacionTelegram: { id: 'v' } }),
    omitido: /se conserva/,
  },
  {
    nombre: 'alumno creado con código de Telegram: se conserva',
    cambio: crearAlumno,
    prepara: (tx) =>
      tx.alumno.findUnique.mockResolvedValue({ ...alumnoBase, codigoTelegram: { id: 'c' } }),
    omitido: /se conserva/,
  },
  {
    nombre: 'alumno creado con solicitudes de accesibilidad: se conserva',
    cambio: crearAlumno,
    prepara: (tx) =>
      tx.alumno.findUnique.mockResolvedValue({
        ...alumnoBase,
        _count: { matriculas: 0, solicitudesAccesibilidad: 2 },
      }),
    omitido: /se conserva/,
  },
  {
    nombre: 'alumno creado sin cuenta: se borra solo el alumno',
    cambio: crearAlumno,
    prepara: (tx) => tx.alumno.findUnique.mockResolvedValue(alumnoBase),
    verifica: (tx) => {
      expect(tx.alumno.delete).toHaveBeenCalledWith({ where: { id: 'al1' } });
      expect(tx.cuenta.findUnique).not.toHaveBeenCalled();
    },
  },
  {
    nombre: 'alumno creado con su cuenta sin otro dueño: se borra la cuenta',
    cambio: { ...crearAlumno, cuentaCreadaId: 'cta-9' },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue(alumnoBase);
      tx.cuenta.findUnique.mockResolvedValue({ alumno: null, docente: null });
    },
    verifica: (tx) => expect(tx.cuenta.delete).toHaveBeenCalledWith({ where: { id: 'cta-9' } }),
  },
  {
    nombre: 'alumno creado cuya cuenta ya la usa otra persona: no se borra',
    cambio: { ...crearAlumno, cuentaCreadaId: 'cta-9' },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue(alumnoBase);
      tx.cuenta.findUnique.mockResolvedValue({ alumno: { id: 'otro' }, docente: null });
    },
    verifica: (tx) => expect(tx.cuenta.delete).not.toHaveBeenCalled(),
  },
  {
    nombre: 'alumno creado cuya cuenta ya no existe: no se borra',
    cambio: { ...crearAlumno, cuentaCreadaId: 'cta-9' },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue(alumnoBase);
      tx.cuenta.findUnique.mockResolvedValue(null);
    },
    verifica: (tx) => expect(tx.cuenta.delete).not.toHaveBeenCalled(),
  },
  {
    nombre: 'alumno actualizado y cambiado después: se deja',
    cambio: {
      ...actualizarAlumno,
      antes: datosAlumno({ nombre: 'Viejo' }),
      despues: datosAlumno({ nombre: 'Otro' }),
    },
    prepara: (tx) => tx.alumno.findUnique.mockResolvedValue(alumnoBase),
    omitido: /datos del alumno 20200001 cambiaron/,
  },
  {
    nombre: 'alumno actualizado cuyo correo anterior ya lo usa otro: se deja',
    cambio: {
      ...actualizarAlumno,
      antes: datosAlumno({ correo: 'viejo@unmsm.edu.pe' }),
      despues: datosAlumno(),
    },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue(alumnoBase);
      tx.alumno.findFirst.mockResolvedValue({ id: 'otro' });
    },
    omitido: /correo anterior del alumno 20200001 ya lo usa otro alumno/,
    verifica: (tx) => expect(tx.alumno.update).not.toHaveBeenCalled(),
  },
  {
    nombre: 'alumno actualizado: se restauran sus datos y se borra la cuenta creada',
    cambio: {
      ...actualizarAlumno,
      cuentaCreadaId: 'cta-9',
      antes: datosAlumno({ nombre: 'Viejo', cuentaId: null }),
      despues: datosAlumno(),
    },
    prepara: (tx) => {
      tx.alumno.findUnique.mockResolvedValue(alumnoBase);
      tx.alumno.findFirst.mockResolvedValue(null);
      tx.cuenta.findUnique.mockResolvedValue({ alumno: null, docente: null });
    },
    verifica: (tx) => {
      expect(tx.alumno.update).toHaveBeenCalledWith({
        where: { id: 'al1' },
        data: { nombre: 'Viejo', correo: 'ana@unmsm.edu.pe', cuentaId: null },
      });
      expect(tx.cuenta.delete).toHaveBeenCalled();
    },
  },
  // ---- docente
  {
    nombre: 'docente que ya no existe: nada',
    cambio: { e: 'docente', a: 'crear', id: 'do1', codigo: 'D1', cuentaCreadaId: null },
  },
  {
    nombre: 'docente creado con secciones: se conserva',
    cambio: { e: 'docente', a: 'crear', id: 'do1', codigo: 'D1', cuentaCreadaId: 'cta-8' },
    prepara: (tx) =>
      tx.docente.findUnique.mockResolvedValue({
        ...docenteBase,
        _count: { secciones: 1, incidencias: 0 },
      }),
    omitido: /docente D1 se conserva porque ya tiene secciones o solicitudes/,
    verifica: (tx) => expect(tx.docente.delete).not.toHaveBeenCalled(),
  },
  {
    nombre: 'docente creado sin uso: se borra con su cuenta',
    cambio: { e: 'docente', a: 'crear', id: 'do1', codigo: 'D1', cuentaCreadaId: 'cta-8' },
    prepara: (tx) => {
      tx.docente.findUnique.mockResolvedValue(docenteBase);
      tx.cuenta.findUnique.mockResolvedValue({ alumno: null, docente: null });
    },
    verifica: (tx) => {
      expect(tx.docente.delete).toHaveBeenCalledWith({ where: { id: 'do1' } });
      expect(tx.cuenta.delete).toHaveBeenCalledWith({ where: { id: 'cta-8' } });
    },
  },
  {
    nombre: 'docente actualizado y cambiado después: se deja',
    cambio: {
      e: 'docente',
      a: 'actualizar',
      id: 'do1',
      codigo: 'D1',
      cuentaCreadaId: null,
      antes: datosDocente({ departamento: 'Otro' }),
      despues: datosDocente({ departamento: 'Redes' }),
    },
    prepara: (tx) => tx.docente.findUnique.mockResolvedValue(docenteBase),
    omitido: /datos del docente D1 cambiaron/,
  },
  {
    nombre: 'docente actualizado: se restauran sus datos',
    cambio: {
      e: 'docente',
      a: 'actualizar',
      id: 'do1',
      codigo: 'D1',
      cuentaCreadaId: null,
      antes: datosDocente({ departamento: 'Otro' }),
      despues: datosDocente(),
    },
    prepara: (tx) => tx.docente.findUnique.mockResolvedValue(docenteBase),
    verifica: (tx) =>
      expect(tx.docente.update).toHaveBeenCalledWith({
        where: { id: 'do1' },
        data: datosDocente({ departamento: 'Otro' }),
      }),
  },
];

describe('deshacerLote: reversión de cada tipo de cambio', () => {
  it.each(casos.map((c) => [c.nombre, c] as const))('%s', async (_nombre, caso) => {
    const { r, tx } = await deshacerUno(caso);
    if (caso.omitido) {
      expect(r.omitidos).toHaveLength(1);
      expect(r.omitidos[0]).toMatch(caso.omitido);
      expect(r.revertidos).toEqual({});
    } else {
      expect(r.omitidos).toEqual([]);
      expect(r.revertidos).toEqual({ [`${caso.cambio.e}.${caso.cambio.a}`]: 1 });
    }
    expect(r.requiereAsignacion).toBe(caso.asignacion ?? false);
    caso.verifica?.(tx);
  });
});

describe('deshacerLote: lote completo', () => {
  it('marca el lote, revierte en orden inverso, registra el historial y devuelve el DTO', async () => {
    const tx = txOk();
    const orden: string[] = [];
    tx.matricula.findUnique.mockResolvedValue({ movilidadReducida: false });
    tx.matricula.delete.mockImplementation(async () => orden.push('matricula'));
    tx.alumno.findUnique.mockResolvedValue(alumnoBase);
    tx.alumno.delete.mockImplementation(async () => orden.push('alumno'));
    const imp = importacion(
      {},
      {
        periodo: null,
        cambios: [
          crearAlumno,
          { e: 'matricula', a: 'crear', alumnoId: 'al1', seccionId: 's1' },
          { e: 'curso', a: 'crear', id: 'x', codigo: 'INF1' },
        ],
      },
    );
    const prisma = crearPrisma({ importaciones: [imp], tx });
    const r = await deshacerLote(prisma, 'imp-1', 'cta-1', () => false);

    expect(orden).toEqual(['matricula', 'alumno']);
    expect(tx.loteImportacion.updateMany).toHaveBeenCalledWith({
      where: { importacionId: 'imp-1', deshechoEn: null },
      data: { deshechoEn: expect.any(Date), deshechoPor: 'cta-1' },
    });
    expect(tx.loteImportacion.update).toHaveBeenCalledWith({
      where: { importacionId: 'imp-1' },
      data: { deshacerOmitidos: [] },
    });
    expect(decision).toHaveBeenCalledWith(tx, {
      tipoEvento: 'IMPORTACION_DESHECHA',
      cuentaId: 'cta-1',
      detalle: expect.stringContaining('Importación de matrículas del 2026-08-10 deshecha'),
    });
    expect(decision.mock.calls[0][1].detalle).not.toContain('se dejaron como estaban');
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 120_000,
      maxWait: 10_000,
    });
    expect(r.revertidos).toEqual({ 'curso.crear': 1, 'matricula.crear': 1, 'alumno.crear': 1 });
    expect(r.requiereAsignacion).toBe(true);
    expect(r.lote.id).toBe('imp-1');
  });

  it('informa cuántos cambios se dejaron como estaban', async () => {
    const tx = txOk();
    tx.curso.findUnique.mockResolvedValue({ ...cursoBase, _count: { secciones: 3 } });
    const imp = importacion(
      {},
      { periodo: null, cambios: [{ e: 'curso', a: 'crear', id: 'cu1', codigo: 'INF1' }] },
    );
    const prisma = crearPrisma({ importaciones: [imp], tx });
    const r = await deshacerLote(prisma, 'imp-1', null, () => false);
    expect(tx.loteImportacion.update).toHaveBeenCalledWith({
      where: { importacionId: 'imp-1' },
      data: { deshacerOmitidos: r.omitidos },
    });
    expect(decision.mock.calls[0][1].detalle).toContain(
      '; 1 se dejaron como estaban porque cambiaron después',
    );
    expect(decision.mock.calls[0][1].detalle).toContain('sin cambios revertidos');
  });

  it('deshacer docentes nunca pide reasignar aulas', async () => {
    const { r } = await deshacerUno({
      nombre: 'x',
      tipo: 'DOCENTES',
      cambio: { e: 'seccion', a: 'inactivar', id: 's1', clave: 'K' },
      prepara: (tx) => tx.seccion.findUnique.mockResolvedValue({ ...seccionBase, activa: false }),
    });
    expect(r.requiereAsignacion).toBe(false);
  });
});
