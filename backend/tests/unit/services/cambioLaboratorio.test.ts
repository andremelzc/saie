import { EstadoAsignacion, EstadoIncidencia, RolCuenta, TipoEspacio } from '@prisma/client';
import { emitirAlertasCreadas } from '../../../src/events/emisores';
import { HttpError } from '../../../src/lib/http';
import { verificarAccesoEspacio } from '../../../src/services/acceso.service';
import { ejecutarAsignacionADemanda } from '../../../src/services/asignacionDemanda.service';
import {
  reasignarEscaladasCubiertas,
  registrarCambioLaboratorio,
  simularCambioLaboratorio,
} from '../../../src/services/cambioLaboratorio.service';
import { aplicarCambioPcs, aplicarCambioSoftware } from '../../../src/services/laboratorio.service';
import { atenderPedidosCubiertos } from '../../../src/services/pedidoInstalacion.service';

jest.mock('../../../src/events/emisores', () => ({ emitirAlertasCreadas: jest.fn() }));
jest.mock('../../../src/services/acceso.service', () => ({ verificarAccesoEspacio: jest.fn() }));
jest.mock('../../../src/services/asignacionDemanda.service', () => ({
  ejecutarAsignacionADemanda: jest.fn(),
}));
jest.mock('../../../src/services/laboratorio.service', () => ({
  aplicarCambioSoftware: jest.fn(),
  aplicarCambioPcs: jest.fn(),
}));
jest.mock('../../../src/services/pedidoInstalacion.service', () => ({
  atenderPedidosCubiertos: jest.fn(),
}));

const AUTH = {
  sub: 'cuenta-jef',
  rol: RolCuenta.JEFATURA_LABORATORIOS,
  email: 'jef@unmsm.edu.pe',
} as never;

const DOCKER = { id: 'sw-docker', nombre: 'Docker', nombreNormalizado: 'docker', version: '24' };
const PYTHON = { id: 'sw-python', nombre: 'Python', nombreNormalizado: 'python', version: '3.12' };

function laboratorio(overrides: Record<string, unknown> = {}) {
  return {
    id: 'lab-1',
    identificador: 'Lab 01',
    pabellon: 'A',
    piso: 1,
    tipo: TipoEspacio.LABORATORIO,
    aforoNominal: 30,
    pcsMalogradas: 0,
    habilitado: true,
    softwareInstaladoCatalogo: [{ software: DOCKER }],
    ...overrides,
  };
}

/** Una asignación vigente en el laboratorio, con 25 alumnos que piden Docker. */
function vigente(alumnos = 25) {
  return {
    id: 'asig-1',
    seccionId: 'sec-1',
    seccion: {
      codigoSeccion: '1',
      curso: { codigo: 'IS101', nombre: 'Algoritmos' },
      _count: { matriculas: alumnos },
      softwareRequerido: [{ comparacionVersion: 'CUALQUIERA', software: DOCKER }],
    },
    espacios: [{ espacio: laboratorio() }],
  };
}

/** Una sección en revisión por falta de Python. */
function escalada() {
  return {
    seccionId: 'sec-esc',
    seccion: {
      codigoSeccion: '2',
      curso: { codigo: 'IS202', nombre: 'Datos' },
      softwareRequerido: [{ comparacionVersion: 'CUALQUIERA', software: PYTHON }],
    },
  };
}

function dbMock(opts: { lab?: unknown; vigentes?: unknown[]; escaladas?: unknown[] } = {}) {
  return {
    espacio: {
      findUnique: jest.fn().mockResolvedValue('lab' in opts ? opts.lab : laboratorio()),
      findMany: jest.fn().mockResolvedValue([]),
    },
    periodo: { findFirst: jest.fn().mockResolvedValue({ codigo: '2026-2' }) },
    asignacion: {
      findMany: jest.fn(async (args: any) =>
        args.where.estado === EstadoAsignacion.ESCALADA
          ? (opts.escaladas ?? [])
          : (opts.vigentes ?? []),
      ),
    },
    software: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(),
  } as any;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('simularCambioLaboratorio', () => {
  it('404 si el laboratorio no existe', async () => {
    await expect(
      simularCambioLaboratorio('x', {}, AUTH, dbMock({ lab: null })),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('400 si el espacio es un aula teórica', async () => {
    const db = dbMock({ lab: laboratorio({ tipo: TipoEspacio.AULA_TEORICA }) });
    await expect(simularCambioLaboratorio('lab-1', {}, AUTH, db)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('propaga el 403 de la verificación de acceso', async () => {
    (verificarAccesoEspacio as jest.Mock).mockRejectedValueOnce(new HttpError(403, 'sin acceso'));
    await expect(simularCambioLaboratorio('lab-1', {}, AUTH, dbMock())).rejects.toMatchObject({
      status: 403,
    });
  });

  it('422 si las PCs fuera de servicio superan el aforo nominal', async () => {
    await expect(
      simularCambioLaboratorio('lab-1', { pcsMalogradas: 31 }, AUTH, dbMock()),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('sin cambios: mismo aforo, nadie afectado y demanda por software', async () => {
    const db = dbMock({ vigentes: [vigente()] });
    const res = await simularCambioLaboratorio('lab-1', {}, AUTH, db);

    expect(verificarAccesoEspacio).toHaveBeenCalledWith(AUTH, 'lab-1', db);
    expect(res.aforoActual).toBe(30);
    expect(res.aforoNuevo).toBe(30);
    expect(res.pierdenSoftware).toEqual([]);
    expect(res.sinLugar).toEqual([]);
    expect(res.podrianAsignarse).toEqual([]);
    expect(res.demandaPorSoftware).toEqual({ 'sw-docker': 1 });
  });

  it('quitar el software que una sección usa la deja en pierdenSoftware', async () => {
    const db = dbMock({ vigentes: [vigente()] });
    const res = await simularCambioLaboratorio('lab-1', { softwareIds: [] }, AUTH, db);

    expect(res.pierdenSoftware).toHaveLength(1);
    expect(res.pierdenSoftware[0]).toMatchObject({
      asignacionId: 'asig-1',
      codigoCurso: 'IS101',
      seccionId: 'sec-1',
    });
    expect(res.pierdenSoftware[0].detalle).toContain('Docker');
    // Docker sigue contado como instalado hoy: lo piden 1 sección.
    expect(res.demandaPorSoftware['sw-docker']).toBe(1);
  });

  it('subir las PCs malogradas deja sin lugar a la sección que ya no cabe', async () => {
    const db = dbMock({ vigentes: [vigente(25)] });
    const res = await simularCambioLaboratorio('lab-1', { pcsMalogradas: 10 }, AUTH, db);

    expect(res.aforoActual).toBe(30);
    expect(res.aforoNuevo).toBe(20);
    expect(res.sinLugar).toHaveLength(1);
    expect(res.sinLugar[0].asignacionId).toBe('asig-1');
  });

  it('no cuenta como nuevo lo que ya estaba mal antes del cambio', async () => {
    // 25 alumnos y ya hay 10 PCs malogradas: hoy ya no caben, el cambio no lo empeora.
    const lab = laboratorio({ pcsMalogradas: 10 });
    const asig = { ...vigente(25), espacios: [{ espacio: lab }] };
    const db = dbMock({ lab, vigentes: [asig] });
    const res = await simularCambioLaboratorio('lab-1', { pcsMalogradas: 12 }, AUTH, db);
    expect(res.sinLugar).toEqual([]);
  });

  it('instalar un programa permite asignar la sección en revisión que lo pedía', async () => {
    const db = dbMock({ escaladas: [escalada()] });
    db.software.findMany.mockResolvedValue([
      { ...DOCKER, activo: true },
      { ...PYTHON, activo: true },
    ]);

    const res = await simularCambioLaboratorio(
      'lab-1',
      { softwareIds: ['sw-docker', 'sw-python'] },
      AUTH,
      db,
    );

    expect(res.podrianAsignarse).toEqual([
      {
        seccionId: 'sec-esc',
        codigoCurso: 'IS202',
        nombreCurso: 'Datos',
        codigoSeccion: '2',
      },
    ]);
    expect(res.demandaPorSoftware).toEqual({ 'sw-docker': 0, 'sw-python': 0 });
    const filtro = db.asignacion.findMany.mock.calls.find(
      ([a]: any[]) => a.where.estado === EstadoAsignacion.ESCALADA,
    )[0];
    expect(filtro.where.motivoEscalamiento).toEqual({ startsWith: '[SOFTWARE_FALTANTE]' });
  });

  it('una sección en revisión que ya estaba cubierta, o sin requisitos, no cuenta', async () => {
    const yaCubierta = {
      ...escalada(),
      seccion: {
        ...escalada().seccion,
        softwareRequerido: [{ comparacionVersion: 'CUALQUIERA', software: DOCKER }],
      },
    };
    const sinRequisitos = {
      ...escalada(),
      seccion: { ...escalada().seccion, softwareRequerido: [] },
    };
    const db = dbMock({ escaladas: [yaCubierta, sinRequisitos] });
    const res = await simularCambioLaboratorio('lab-1', { softwareIds: [] }, AUTH, db);
    expect(res.podrianAsignarse).toEqual([]);
  });

  it('sin periodo vigente no hay asignaciones ni secciones en revisión', async () => {
    const db = dbMock({ vigentes: [vigente()], escaladas: [escalada()] });
    db.periodo.findFirst.mockResolvedValue(null);
    const res = await simularCambioLaboratorio('lab-1', { softwareIds: [] }, AUTH, db);
    expect(res.pierdenSoftware).toEqual([]);
    expect(res.podrianAsignarse).toEqual([]);
    expect(db.asignacion.findMany).not.toHaveBeenCalled();
  });
});

describe('reasignarEscaladasCubiertas', () => {
  function resumen(estado: EstadoAsignacion, extra: Record<string, unknown> = {}) {
    return { resultados: [{ estado, espacioIds: ['lab-1'], ...extra }] };
  }

  it('404 si el laboratorio no existe', async () => {
    await expect(reasignarEscaladasCubiertas('x', dbMock({ lab: null }))).rejects.toMatchObject({
      status: 404,
    });
  });

  it('un laboratorio deshabilitado no recibe nada', async () => {
    const db = dbMock({ lab: laboratorio({ habilitado: false }), escaladas: [escalada()] });
    expect(await reasignarEscaladasCubiertas('lab-1', db)).toEqual([]);
    expect(ejecutarAsignacionADemanda).not.toHaveBeenCalled();
  });

  it('solo reintenta las secciones cuyo software ya cubre el laboratorio', async () => {
    // El laboratorio tiene Docker y la sección en revisión pide Python: no se reintenta.
    const db = dbMock({ escaladas: [escalada()] });
    expect(await reasignarEscaladasCubiertas('lab-1', db)).toEqual([]);
    expect(ejecutarAsignacionADemanda).not.toHaveBeenCalled();
  });

  describe('con una sección cubierta', () => {
    const cubierta = () => ({
      ...escalada(),
      seccion: {
        ...escalada().seccion,
        softwareRequerido: [{ comparacionVersion: 'CUALQUIERA', software: DOCKER }],
      },
    });

    it('queda asignada: devuelve los espacios y sin motivo', async () => {
      const db = dbMock({ escaladas: [cubierta()] });
      db.espacio.findMany.mockResolvedValue([{ identificador: 'Lab 01', pabellon: 'A' }]);
      (ejecutarAsignacionADemanda as jest.Mock).mockResolvedValue(
        resumen(EstadoAsignacion.VIGENTE),
      );

      const res = await reasignarEscaladasCubiertas('lab-1', db);

      expect(ejecutarAsignacionADemanda).toHaveBeenCalledWith('sec-esc', db);
      expect(res).toEqual([
        {
          seccionId: 'sec-esc',
          codigoCurso: 'IS202',
          nombreCurso: 'Datos',
          codigoSeccion: '2',
          estado: EstadoAsignacion.VIGENTE,
          espacios: ['Lab 01 · A'],
          motivo: null,
        },
      ]);
    });

    it('sigue en revisión: muestra el motivo sin el código interno', async () => {
      const db = dbMock({ escaladas: [cubierta()] });
      (ejecutarAsignacionADemanda as jest.Mock).mockResolvedValue(
        resumen(EstadoAsignacion.ESCALADA, {
          motivoEscalamiento: '[SIN_ESPACIO_DISPONIBLE] No hay aula libre',
        }),
      );
      const [fila] = await reasignarEscaladasCubiertas('lab-1', db);
      expect(fila.estado).toBe(EstadoAsignacion.ESCALADA);
      expect(fila.motivo).toBe('No hay aula libre');
    });

    it('si el motor no devuelve resultado queda en revisión y sin motivo', async () => {
      const db = dbMock({ escaladas: [cubierta()] });
      (ejecutarAsignacionADemanda as jest.Mock).mockResolvedValue({ resultados: [] });
      const [fila] = await reasignarEscaladasCubiertas('lab-1', db);
      expect(fila).toMatchObject({ estado: EstadoAsignacion.ESCALADA, espacios: [], motivo: null });
      expect(db.espacio.findMany).not.toHaveBeenCalled();
    });

    it('con una corrida en curso (409) queda pendiente', async () => {
      const db = dbMock({ escaladas: [cubierta()] });
      (ejecutarAsignacionADemanda as jest.Mock).mockRejectedValue(new HttpError(409, 'corrida'));
      const [fila] = await reasignarEscaladasCubiertas('lab-1', db);
      expect(fila.estado).toBe('PENDIENTE');
      expect(fila.motivo).toMatch(/corrida de asignación en curso/);
    });

    it('cualquier otro error se propaga', async () => {
      const db = dbMock({ escaladas: [cubierta()] });
      (ejecutarAsignacionADemanda as jest.Mock).mockRejectedValue(new Error('boom'));
      await expect(reasignarEscaladasCubiertas('lab-1', db)).rejects.toThrow('boom');
      (ejecutarAsignacionADemanda as jest.Mock).mockRejectedValue(new HttpError(500, 'x'));
      await expect(reasignarEscaladasCubiertas('lab-1', db)).rejects.toMatchObject({
        status: 500,
      });
    });
  });
});

describe('registrarCambioLaboratorio', () => {
  function conTransaccion(db: any, tx: any) {
    db.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
    return tx;
  }
  const alerta = { id: 'al-1' };

  it('400 si no se indica software ni PCs', async () => {
    await expect(registrarCambioLaboratorio('lab-1', {}, AUTH, dbMock())).rejects.toMatchObject({
      status: 400,
    });
  });

  it('422 si las PCs exceden el aforo, sin abrir transacción', async () => {
    const db = dbMock();
    await expect(
      registrarCambioLaboratorio('lab-1', { pcsMalogradas: 99 }, AUTH, db),
    ).rejects.toMatchObject({ status: 422 });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('404 si el laboratorio no existe', async () => {
    await expect(
      registrarCambioLaboratorio('x', { pcsMalogradas: 1 }, AUTH, dbMock({ lab: null })),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('guarda software y PCs, atiende pedidos, emite alertas y reasigna', async () => {
    const db = dbMock();
    const tx = conTransaccion(db, {});
    (aplicarCambioSoftware as jest.Mock).mockResolvedValue({
      cambioRegistrado: true,
      alertas: [alerta],
    });
    (aplicarCambioPcs as jest.Mock).mockResolvedValue({ cambioRegistrado: false, alertas: [] });

    const res = await registrarCambioLaboratorio(
      'lab-1',
      { softwareIds: ['sw-docker'], pcsMalogradas: 2 },
      AUTH,
      db,
    );

    expect(aplicarCambioSoftware).toHaveBeenCalledWith('lab-1', ['sw-docker'], AUTH, tx);
    expect(atenderPedidosCubiertos).toHaveBeenCalledWith('lab-1', tx);
    expect(aplicarCambioPcs).toHaveBeenCalledWith('lab-1', 2, AUTH, tx);
    expect(emitirAlertasCreadas).toHaveBeenCalledWith([alerta]);
    expect(res).toEqual({ cambioRegistrado: true, alertas: [alerta], reasignadas: [] });
    // Como cambió el software, se volvió a cargar el laboratorio para reasignar.
    expect(db.espacio.findUnique).toHaveBeenCalledTimes(2);
  });

  it('solo PCs: no toca el software ni los pedidos', async () => {
    const db = dbMock();
    conTransaccion(db, {});
    (aplicarCambioPcs as jest.Mock).mockResolvedValue({ cambioRegistrado: true, alertas: [] });

    const res = await registrarCambioLaboratorio('lab-1', { pcsMalogradas: 0 }, AUTH, db);

    expect(aplicarCambioSoftware).not.toHaveBeenCalled();
    expect(atenderPedidosCubiertos).not.toHaveBeenCalled();
    expect(res.cambioRegistrado).toBe(true);
    expect(db.espacio.findUnique).toHaveBeenCalledTimes(2);
  });

  it('si nada cambió no reasigna', async () => {
    const db = dbMock();
    conTransaccion(db, {});
    (aplicarCambioSoftware as jest.Mock).mockResolvedValue({
      cambioRegistrado: false,
      alertas: [],
    });

    const res = await registrarCambioLaboratorio('lab-1', { softwareIds: [] }, AUTH, db);

    expect(res).toEqual({ cambioRegistrado: false, alertas: [], reasignadas: [] });
    expect(db.espacio.findUnique).toHaveBeenCalledTimes(1);
  });

  describe('cerrar incidencias', () => {
    const cierre = { ids: ['i1', 'i2', 'i1'], comentario: 'Se reinstaló' };

    it('cierra las incidencias pendientes del laboratorio en la misma transacción', async () => {
      const db = dbMock();
      const tx = conTransaccion(db, {
        incidencia: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      });
      (aplicarCambioPcs as jest.Mock).mockResolvedValue({ cambioRegistrado: true, alertas: [] });

      await registrarCambioLaboratorio(
        'lab-1',
        { pcsMalogradas: 1, cerrarIncidencias: cierre },
        AUTH,
        db,
      );

      const args = tx.incidencia.updateMany.mock.calls[0][0];
      expect(args.where).toEqual({
        id: { in: ['i1', 'i2', 'i1'] },
        espacioId: 'lab-1',
        estado: EstadoIncidencia.PENDIENTE,
      });
      expect(args.data).toMatchObject({
        estado: EstadoIncidencia.RESUELTA,
        comentarioCierre: 'Se reinstaló',
      });
      expect(args.data.fechaCierre).toBeInstanceOf(Date);
    });

    it('409 y sin emitir alertas si alguna ya se cerró o es de otro laboratorio', async () => {
      const db = dbMock();
      conTransaccion(db, {
        incidencia: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      });
      (aplicarCambioPcs as jest.Mock).mockResolvedValue({
        cambioRegistrado: true,
        alertas: [alerta],
      });

      await expect(
        registrarCambioLaboratorio(
          'lab-1',
          { pcsMalogradas: 1, cerrarIncidencias: cierre },
          AUTH,
          db,
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(emitirAlertasCreadas).not.toHaveBeenCalled();
    });

    it('una lista vacía de incidencias no consulta nada', async () => {
      const db = dbMock();
      const tx = conTransaccion(db, {
        incidencia: { updateMany: jest.fn() },
      });
      (aplicarCambioPcs as jest.Mock).mockResolvedValue({ cambioRegistrado: false, alertas: [] });
      await registrarCambioLaboratorio(
        'lab-1',
        { pcsMalogradas: 1, cerrarIncidencias: { ids: [], comentario: 'x' } },
        AUTH,
        db,
      );
      expect(tx.incidencia.updateMany).not.toHaveBeenCalled();
    });
  });
});
