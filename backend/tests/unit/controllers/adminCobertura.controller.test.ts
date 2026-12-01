import { Request, Response } from 'express';
import { RolCuenta } from '@prisma/client';
import * as ctl from '../../../src/controllers/admin.controller';
import { HttpError } from '../../../src/lib/http';

/** Sustituye por jest.fn cada función exportada y conserva los esquemas Zod reales. */
function mockStubFunciones(actual: Record<string, unknown>): Record<string, unknown> {
  const salida: Record<string, unknown> = { ...actual };
  for (const [k, v] of Object.entries(actual)) {
    if (typeof v === 'function') salida[k] = jest.fn();
  }
  return salida;
}

jest.mock('../../../src/lib/prisma', () => ({ prisma: { marca: 'prisma' } }));
jest.mock('../../../src/services/ocupacion.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/ocupacion.service')),
);
jest.mock('../../../src/services/revision.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/revision.service')),
);
jest.mock('../../../src/services/candidatos.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/candidatos.service')),
);
jest.mock('../../../src/services/laboratorioDetalle.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/laboratorioDetalle.service')),
);
jest.mock('../../../src/services/pendientes.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/pendientes.service')),
);
jest.mock('../../../src/services/pedidoInstalacion.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/pedidoInstalacion.service')),
);
jest.mock('../../../src/services/cambioLaboratorio.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/cambioLaboratorio.service')),
);
jest.mock('../../../src/services/periodo.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/periodo.service')),
);
jest.mock('../../../src/services/importacionRegistro.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/importacionRegistro.service')),
);
jest.mock('../../../src/services/ultimaCorrida.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/ultimaCorrida.service')),
);
jest.mock('../../../src/services/espacioAdmin.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/espacioAdmin.service')),
);
jest.mock('../../../src/services/seccionAdmin.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/seccionAdmin.service')),
);
jest.mock('../../../src/services/auditoria.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/auditoria.service')),
);
jest.mock('../../../src/services/informeSalonesPdf.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/informeSalonesPdf.service')),
);
jest.mock('../../../src/services/informeSalonesExcel.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/informeSalonesExcel.service')),
);
jest.mock('../../../src/services/usuario.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/usuario.service')),
);
jest.mock('../../../src/services/incidenciaAdmin.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/incidenciaAdmin.service')),
);
jest.mock('../../../src/services/alerta.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/alerta.service')),
);
jest.mock('../../../src/services/restablecerClave.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/restablecerClave.service')),
);
jest.mock('../../../src/services/laboratorio.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/laboratorio.service')),
);
jest.mock('../../../src/services/reubicacion.service', () =>
  mockStubFunciones(jest.requireActual('../../../src/services/reubicacion.service')),
);

/* eslint-disable @typescript-eslint/no-require-imports */
function servicio(nombre: string, funcion: string): jest.Mock {
  return require(`../../../src/services/${nombre}`)[funcion] as jest.Mock;
}

const UUID = '00000000-0000-4000-8000-000000000001';
const UUID2 = '00000000-0000-4000-8000-000000000002';
const auth = { sub: 'admin-1', rol: RolCuenta.COORDINACION_ACADEMICA };
const prismaFalso = { marca: 'prisma' };

function crearRes() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
    send: jest.fn(),
    set: jest.fn(),
    setHeader: jest.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  res.send.mockReturnValue(res);
  res.set.mockReturnValue(res);
  res.setHeader.mockReturnValue(res);
  return res;
}

function crearReq(partes: { params?: object; query?: object; body?: unknown }) {
  return { params: {}, query: {}, body: {}, auth, ...partes } as unknown as Request;
}

interface Caso {
  nombre: string;
  handler: (req: Request, res: Response) => Promise<void>;
  req: Request;
  servicio: [string, string];
  estado: number;
  /** Argumentos con los que se espera que se llame al servicio. */
  args?: unknown[];
}

const casos: Caso[] = [
  {
    nombre: 'simularCambioLaboratorioAdmin',
    handler: ctl.simularCambioLaboratorioAdmin,
    req: crearReq({ params: { id: 'lab-1' }, body: { pcsMalogradas: 3 } }),
    servicio: ['cambioLaboratorio.service', 'simularCambioLaboratorio'],
    estado: 200,
    args: ['lab-1', { pcsMalogradas: 3 }, auth, prismaFalso],
  },
  {
    nombre: 'registrarCambioLaboratorioAdmin',
    handler: ctl.registrarCambioLaboratorioAdmin,
    req: crearReq({ params: { id: 'lab-1' }, body: { softwareIds: [UUID], pcsMalogradas: 1 } }),
    servicio: ['cambioLaboratorio.service', 'registrarCambioLaboratorio'],
    estado: 200,
    args: ['lab-1', { softwareIds: [UUID], pcsMalogradas: 1 }, auth, prismaFalso],
  },
  {
    nombre: 'consultarDetalleLaboratorio',
    handler: ctl.consultarDetalleLaboratorio,
    req: crearReq({ params: { id: 'lab-1' } }),
    servicio: ['laboratorioDetalle.service', 'obtenerDetalleLaboratorio'],
    estado: 200,
    args: ['lab-1', auth, prismaFalso],
  },
  {
    nombre: 'listarAlertas',
    handler: ctl.listarAlertas,
    req: crearReq({ query: { tipo: 'SOFTWARE', limite: '10' } }),
    servicio: ['alerta.service', 'listarAlertasActivas'],
    estado: 200,
    args: [{ tipo: 'SOFTWARE', pagina: 1, limite: 10 }, auth, prismaFalso],
  },
  {
    nombre: 'resolverAlertaPendiente',
    handler: ctl.resolverAlertaPendiente,
    req: crearReq({ params: { id: 'al-1' } }),
    servicio: ['alerta.service', 'resolverAlerta'],
    estado: 200,
    args: ['al-1', auth, prismaFalso],
  },
  {
    nombre: 'reubicarSeccionesAlerta',
    handler: ctl.reubicarSeccionesAlerta,
    req: crearReq({ params: { id: 'al-1' }, body: { dejarSinAula: [UUID] } }),
    servicio: ['reubicacion.service', 'reubicarSeccionesDeAlerta'],
    estado: 200,
    args: ['al-1', auth, prismaFalso, { dejarSinAula: [UUID] }],
  },
  {
    nombre: 'simularReubicacionAlerta',
    handler: ctl.simularReubicacionAlerta,
    req: crearReq({ params: { id: 'al-1' } }),
    servicio: ['reubicacion.service', 'simularReubicacionDeAlerta'],
    estado: 200,
    args: ['al-1', prismaFalso],
  },
  {
    nombre: 'consultarMapaOcupacion',
    handler: ctl.consultarMapaOcupacion,
    req: crearReq({
      query: { pabellon: 'A', piso: '2', dia: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
    }),
    servicio: ['ocupacion.service', 'obtenerOcupacionPorPiso'],
    estado: 200,
    args: [
      {
        pabellon: 'A',
        piso: 2,
        franja: { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
      },
      prismaFalso,
    ],
  },
  {
    nombre: 'consultarUltimasImportaciones',
    handler: ctl.consultarUltimasImportaciones,
    req: crearReq({ query: { tipo: 'horarios' } }),
    servicio: ['importacionRegistro.service', 'obtenerUltimasImportaciones'],
    estado: 200,
    args: ['horarios', prismaFalso],
  },
  {
    nombre: 'listarPeriodosAdmin',
    handler: ctl.listarPeriodosAdmin,
    req: crearReq({}),
    servicio: ['periodo.service', 'listarPeriodos'],
    estado: 200,
    args: [prismaFalso],
  },
  {
    nombre: 'registrarPeriodoAdmin',
    handler: ctl.registrarPeriodoAdmin,
    req: crearReq({ body: { codigo: '2027-I' } }),
    servicio: ['periodo.service', 'registrarPeriodo'],
    estado: 201,
    args: [{ codigo: '2027-1' }, auth, prismaFalso],
  },
  {
    nombre: 'activarPeriodoAdmin',
    handler: ctl.activarPeriodoAdmin,
    req: crearReq({ params: { codigo: '2026-II' } }),
    servicio: ['periodo.service', 'activarPeriodo'],
    estado: 200,
    args: ['2026-2', auth, prismaFalso],
  },
  {
    nombre: 'cerrarPeriodoAdmin',
    handler: ctl.cerrarPeriodoAdmin,
    req: crearReq({ params: { codigo: '2026-1' }, body: { confirmacion: ' 2026-1 ' } }),
    servicio: ['periodo.service', 'cerrarPeriodo'],
    estado: 200,
    args: ['2026-1', '2026-1', auth, prismaFalso],
  },
  {
    nombre: 'listarEscaladas',
    handler: ctl.listarEscaladas,
    req: crearReq({ query: { periodo: '2026-1', pagina: '2' } }),
    servicio: ['revision.service', 'listarSeccionesEscaladas'],
    estado: 200,
    args: ['2026-1', prismaFalso, { pagina: 2, limite: 50 }],
  },
  {
    nombre: 'consultarCandidatosSeccion',
    handler: ctl.consultarCandidatosSeccion,
    req: crearReq({ params: { id: UUID } }),
    servicio: ['candidatos.service', 'obtenerCandidatosSeccion'],
    estado: 200,
    args: [UUID, prismaFalso],
  },
  {
    nombre: 'pedirInstalacion',
    handler: ctl.pedirInstalacion,
    req: crearReq({ params: { id: UUID }, body: { espacioId: UUID2, softwareIds: [UUID] } }),
    servicio: ['pedidoInstalacion.service', 'crearPedidoInstalacion'],
    estado: 201,
    args: [UUID, { espacioId: UUID2, softwareIds: [UUID] }, auth, prismaFalso],
  },
  {
    nombre: 'listarPedidos',
    handler: ctl.listarPedidos,
    req: crearReq({ query: {} }),
    servicio: ['pedidoInstalacion.service', 'listarPedidosInstalacion'],
    estado: 200,
    args: [undefined, auth, prismaFalso],
  },
  {
    nombre: 'consultarResumenPendientes',
    handler: ctl.consultarResumenPendientes,
    req: crearReq({}),
    servicio: ['pendientes.service', 'resumenPendientes'],
    estado: 200,
    args: [auth, prismaFalso],
  },
  {
    nombre: 'consultarResumenSolicitudes',
    handler: ctl.consultarResumenSolicitudes,
    req: crearReq({}),
    servicio: ['pendientes.service', 'resumenSolicitudes'],
    estado: 200,
    args: [prismaFalso],
  },
  {
    nombre: 'listarIncidenciasReportadas',
    handler: ctl.listarIncidenciasReportadas,
    req: crearReq({ query: { estado: 'PENDIENTE', espacioId: 'e-1' } }),
    servicio: ['incidenciaAdmin.service', 'listarIncidencias'],
    estado: 200,
  },
  {
    nombre: 'resolverIncidencia',
    handler: ctl.resolverIncidencia,
    req: crearReq({
      params: { id: 'inc-1' },
      body: { estado: 'RESUELTA', comentario: 'Se reinstaló todo' },
    }),
    servicio: ['incidenciaAdmin.service', 'cerrarIncidencia'],
    estado: 200,
  },
  {
    nombre: 'altaAlumno',
    handler: ctl.altaAlumno,
    req: crearReq({
      body: { codigo: '20200001', nombre: 'Ana Ruiz', correo: 'ana.ruiz@unmsm.edu.pe' },
    }),
    servicio: ['usuario.service', 'crearAlumno'],
    estado: 201,
  },
  {
    nombre: 'altaDocente',
    handler: ctl.altaDocente,
    req: crearReq({
      body: {
        codigoDocente: '0A1234',
        nombre: 'Luis Soto',
        correoInstitucional: 'luis.soto@unmsm.edu.pe',
        departamento: 'Ingeniería de Software',
      },
    }),
    servicio: ['usuario.service', 'crearDocente'],
    estado: 201,
  },
  {
    nombre: 'listarEspaciosAdmin',
    handler: ctl.listarEspaciosAdmin,
    req: crearReq({ query: { tipo: 'LABORATORIO', piso: '3' } }),
    servicio: ['espacioAdmin.service', 'listarEspacios'],
    estado: 200,
    args: [{ tipo: 'LABORATORIO', piso: 3, pagina: 1, limite: 50 }, auth, prismaFalso],
  },
  {
    nombre: 'obtenerEspacio',
    handler: ctl.obtenerEspacio,
    req: crearReq({ params: { id: 'esp-1' } }),
    servicio: ['espacioAdmin.service', 'obtenerEspacioAdmin'],
    estado: 200,
    args: ['esp-1', auth, prismaFalso],
  },
  {
    nombre: 'altaEspacio',
    handler: ctl.altaEspacio,
    req: crearReq({
      body: {
        identificador: 'A-101',
        tipo: 'AULA_TEORICA',
        pabellon: 'A',
        piso: 1,
        aforoNominal: 40,
      },
    }),
    servicio: ['espacioAdmin.service', 'crearEspacio'],
    estado: 201,
  },
  {
    nombre: 'editarEspacio',
    handler: ctl.editarEspacio,
    req: crearReq({ params: { id: 'esp-1' }, body: { aforoNominal: 30 } }),
    servicio: ['espacioAdmin.service', 'actualizarEspacio'],
    estado: 200,
    args: ['esp-1', { aforoNominal: 30 }, auth, prismaFalso],
  },
  {
    nombre: 'restablecerClaveUsuario',
    handler: ctl.restablecerClaveUsuario,
    req: crearReq({ body: { usuario: '20200001' } }),
    servicio: ['restablecerClave.service', 'restablecerClave'],
    estado: 200,
    args: [{ usuario: '20200001' }, prismaFalso],
  },
  {
    nombre: 'listarSeccionesAdmin',
    handler: ctl.listarSeccionesAdmin,
    req: crearReq({ query: { q: 'calculo' } }),
    servicio: ['seccionAdmin.service', 'listarSecciones'],
    estado: 200,
    args: [{ q: 'calculo', pagina: 1, limite: 50 }, auth, prismaFalso],
  },
  {
    nombre: 'obtenerSeccion',
    handler: ctl.obtenerSeccion,
    req: crearReq({ params: { id: 'sec-1' } }),
    servicio: ['seccionAdmin.service', 'obtenerSeccionAdmin'],
    estado: 200,
    args: ['sec-1', auth, prismaFalso],
  },
  {
    nombre: 'listarDocentes',
    handler: ctl.listarDocentes,
    req: crearReq({ query: { limite: '5', q: ' soto ' } }),
    servicio: ['seccionAdmin.service', 'listarDocentesParaAsignar'],
    estado: 200,
    args: [prismaFalso, 5, 'soto'],
  },
  {
    nombre: 'editarSeccion',
    handler: ctl.editarSeccion,
    req: crearReq({ params: { id: 'sec-1' }, body: { tipoEspacioRequerido: 'LABORATORIO' } }),
    servicio: ['seccionAdmin.service', 'actualizarSeccion'],
    estado: 200,
    args: ['sec-1', { tipoEspacioRequerido: 'LABORATORIO' }, auth, prismaFalso],
  },
  {
    nombre: 'listarRegistrosAuditoria',
    handler: ctl.listarRegistrosAuditoria,
    req: crearReq({ query: { tipos: 'ASIGNACION_MANUAL, ' } }),
    servicio: ['auditoria.service', 'listarAuditoria'],
    estado: 200,
    args: [{ tipos: ['ASIGNACION_MANUAL'], pagina: 1, limite: 50 }, prismaFalso],
  },
  {
    nombre: 'listarHistorial',
    handler: ctl.listarHistorial,
    req: crearReq({ query: { periodo: '2026-1', estado: 'VIGENTE' } }),
    servicio: ['auditoria.service', 'listarHistorialAsignaciones'],
    estado: 200,
    args: [{ periodo: '2026-1', estado: 'VIGENTE', pagina: 1, limite: 50 }, prismaFalso],
  },
  {
    nombre: 'consultarReporteAsignaciones',
    handler: ctl.consultarReporteAsignaciones,
    req: crearReq({ query: { periodo: '2026-1' } }),
    servicio: ['auditoria.service', 'generarReporteAsignaciones'],
    estado: 200,
    args: ['2026-1', prismaFalso],
  },
];

describe('admin.controller: handlers por servicio', () => {
  beforeEach(() => jest.clearAllMocks());

  describe.each(casos)('$nombre', (caso) => {
    it('responde con el resultado del servicio', async () => {
      const resultado = { marca: caso.nombre };
      const mock = servicio(...caso.servicio);
      mock.mockResolvedValue(resultado);
      const res = crearRes();

      await caso.handler(caso.req, res as unknown as Response);

      expect(res.status).toHaveBeenCalledWith(caso.estado);
      expect(res.json).toHaveBeenCalledWith({ success: true, data: resultado });
      if (caso.args) expect(mock).toHaveBeenCalledWith(...caso.args);
      else expect(mock).toHaveBeenCalledTimes(1);
    });

    it('traduce un HttpError del servicio a su estado', async () => {
      servicio(...caso.servicio).mockRejectedValue(new HttpError(409, 'Conflicto de prueba'));
      const res = crearRes();

      await caso.handler(caso.req, res as unknown as Response);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Conflicto de prueba' });
    });

    it('un error no controlado responde 500 sin filtrar el detalle', async () => {
      servicio(...caso.servicio).mockRejectedValue(new Error('detalle interno secreto'));
      const res = crearRes();

      await caso.handler(caso.req, res as unknown as Response);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(JSON.stringify(res.json.mock.calls)).not.toContain('secreto');
    });
  });
});

describe('admin.controller: cabeceras y casos particulares', () => {
  beforeEach(() => jest.clearAllMocks());

  it('altaAlumno no permite cachear la clave inicial', async () => {
    servicio('usuario.service', 'crearAlumno').mockResolvedValue({});
    const res = crearRes();
    await ctl.altaAlumno(
      crearReq({ body: { codigo: '20200001', nombre: 'Ana', correo: 'a.b@unmsm.edu.pe' } }),
      res as unknown as Response,
    );
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('restablecerClaveUsuario responde con Cache-Control no-store', async () => {
    servicio('restablecerClave.service', 'restablecerClave').mockResolvedValue({ clave: 'x' });
    const res = crearRes();
    await ctl.restablecerClaveUsuario(
      crearReq({ body: { usuario: 'u1' } }),
      res as unknown as Response,
    );
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('anularPedido responde con el id y llama al servicio', async () => {
    const anular = servicio('pedidoInstalacion.service', 'anularPedidoInstalacion');
    anular.mockResolvedValue(undefined);
    const res = crearRes();

    await ctl.anularPedido(crearReq({ params: { id: UUID } }), res as unknown as Response);

    expect(anular).toHaveBeenCalledWith(UUID, auth, prismaFalso);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { id: UUID } });
  });

  it('anularPedido rechaza un id que no es uuid con 400', async () => {
    const res = crearRes();
    await ctl.anularPedido(crearReq({ params: { id: 'x' } }), res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(servicio('pedidoInstalacion.service', 'anularPedidoInstalacion')).not.toHaveBeenCalled();
  });

  it('anularPedido traduce el HttpError del servicio', async () => {
    servicio('pedidoInstalacion.service', 'anularPedidoInstalacion').mockRejectedValue(
      new HttpError(404, 'No existe'),
    );
    const res = crearRes();
    await ctl.anularPedido(crearReq({ params: { id: UUID } }), res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  describe('consultarUltimaCorrida', () => {
    it('usa el periodo indicado', async () => {
      const ultima = servicio('ultimaCorrida.service', 'obtenerUltimaCorrida');
      ultima.mockResolvedValue({ total: 3 });
      const res = crearRes();

      await ctl.consultarUltimaCorrida(
        crearReq({ query: { periodo: '2026-II' } }),
        res as unknown as Response,
      );

      expect(ultima).toHaveBeenCalledWith('2026-2', prismaFalso);
      expect(res.json).toHaveBeenCalledWith({ success: true, data: { total: 3 } });
    });

    it('sin periodo usa el vigente', async () => {
      servicio('periodo.service', 'obtenerPeriodoVigente').mockResolvedValue('2026-2');
      const ultima = servicio('ultimaCorrida.service', 'obtenerUltimaCorrida');
      ultima.mockResolvedValue(null);
      const res = crearRes();

      await ctl.consultarUltimaCorrida(crearReq({}), res as unknown as Response);

      expect(ultima).toHaveBeenCalledWith('2026-2', prismaFalso);
      expect(res.json).toHaveBeenCalledWith({ success: true, data: null });
    });

    it('sin periodo vigente responde data null sin consultar corridas', async () => {
      servicio('periodo.service', 'obtenerPeriodoVigente').mockResolvedValue(null);
      const ultima = servicio('ultimaCorrida.service', 'obtenerUltimaCorrida');
      const res = crearRes();

      await ctl.consultarUltimaCorrida(crearReq({}), res as unknown as Response);

      expect(ultima).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ success: true, data: null });
    });

    it('un periodo con formato inválido responde 400', async () => {
      const res = crearRes();
      await ctl.consultarUltimaCorrida(
        crearReq({ query: { periodo: 'abc' } }),
        res as unknown as Response,
      );
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('un fallo del servicio se traduce a su estado', async () => {
      servicio('periodo.service', 'obtenerPeriodoVigente').mockRejectedValue(
        new HttpError(503, 'Sin base'),
      );
      const res = crearRes();
      await ctl.consultarUltimaCorrida(crearReq({}), res as unknown as Response);
      expect(res.status).toHaveBeenCalledWith(503);
    });
  });

  describe('validación de entrada (400)', () => {
    type Handler = (req: Request, res: Response) => Promise<void>;
    const invalidos: Array<[string, Handler, object]> = [
      [
        'simularCambioLaboratorioAdmin con campo extra',
        ctl.simularCambioLaboratorioAdmin,
        { params: { id: 'l' }, body: { otro: 1 } },
      ],
      [
        'registrarCambioLaboratorioAdmin con pcs negativas',
        ctl.registrarCambioLaboratorioAdmin,
        { params: { id: 'l' }, body: { pcsMalogradas: -1 } },
      ],
      [
        'consultarDetalleLaboratorio sin id',
        ctl.consultarDetalleLaboratorio,
        { params: { id: '' } },
      ],
      ['resolverAlertaPendiente sin id', ctl.resolverAlertaPendiente, { params: { id: '' } }],
      [
        'reubicarSeccionesAlerta con uuid inválido',
        ctl.reubicarSeccionesAlerta,
        { params: { id: 'a' }, body: { dejarSinAula: ['x'] } },
      ],
      ['simularReubicacionAlerta sin id', ctl.simularReubicacionAlerta, { params: { id: '' } }],
      ['consultarMapaOcupacion sin pabellón', ctl.consultarMapaOcupacion, { query: { piso: '1' } }],
      [
        'consultarUltimasImportaciones con tipo inválido',
        ctl.consultarUltimasImportaciones,
        { query: { tipo: 'nada' } },
      ],
      [
        'registrarPeriodoAdmin con código inválido',
        ctl.registrarPeriodoAdmin,
        { body: { codigo: 'x' } },
      ],
      [
        'activarPeriodoAdmin con código inválido',
        ctl.activarPeriodoAdmin,
        { params: { codigo: 'x' } },
      ],
      [
        'cerrarPeriodoAdmin sin confirmación',
        ctl.cerrarPeriodoAdmin,
        { params: { codigo: '2026-1' }, body: {} },
      ],
      ['listarEscaladas con límite excesivo', ctl.listarEscaladas, { query: { limite: '999' } }],
      [
        'consultarCandidatosSeccion con id no uuid',
        ctl.consultarCandidatosSeccion,
        { params: { id: 'x' } },
      ],
      [
        'pedirInstalacion sin programas',
        ctl.pedirInstalacion,
        { params: { id: UUID }, body: { espacioId: UUID, softwareIds: [] } },
      ],
      ['listarPedidos con estado inválido', ctl.listarPedidos, { query: { estado: 'RARO' } }],
      [
        'listarIncidenciasReportadas con prioridad inválida',
        ctl.listarIncidenciasReportadas,
        { query: { prioridad: 'X' } },
      ],
      [
        'resolverIncidencia sin comentario',
        ctl.resolverIncidencia,
        { params: { id: 'i' }, body: { estado: 'RESUELTA' } },
      ],
      ['altaAlumno con cuerpo vacío', ctl.altaAlumno, { body: {} }],
      ['altaDocente con cuerpo vacío', ctl.altaDocente, { body: {} }],
      ['listarEspaciosAdmin con tipo inválido', ctl.listarEspaciosAdmin, { query: { tipo: 'X' } }],
      ['obtenerEspacio sin id', ctl.obtenerEspacio, { params: { id: '' } }],
      ['altaEspacio con cuerpo vacío', ctl.altaEspacio, { body: {} }],
      ['editarEspacio sin campos', ctl.editarEspacio, { params: { id: 'e' }, body: {} }],
      ['restablecerClaveUsuario sin usuario', ctl.restablecerClaveUsuario, { body: {} }],
      [
        'listarSeccionesAdmin con periodo inválido',
        ctl.listarSeccionesAdmin,
        { query: { periodo: 'x' } },
      ],
      ['obtenerSeccion sin id', ctl.obtenerSeccion, { params: { id: '' } }],
      ['listarDocentes con límite 0', ctl.listarDocentes, { query: { limite: '0' } }],
      ['editarSeccion sin campos', ctl.editarSeccion, { params: { id: 's' }, body: {} }],
      [
        'listarRegistrosAuditoria con tipo inválido',
        ctl.listarRegistrosAuditoria,
        { query: { tipo: 'X' } },
      ],
      ['listarHistorial con periodo inválido', ctl.listarHistorial, { query: { periodo: 'x' } }],
      [
        'consultarReporteAsignaciones con periodo inválido',
        ctl.consultarReporteAsignaciones,
        { query: { periodo: 'x' } },
      ],
      [
        'descargarReportePdf con periodo inválido',
        ctl.descargarReportePdf,
        { query: { periodo: 'x' } },
      ],
      [
        'descargarReporteExcel con periodo inválido',
        ctl.descargarReporteExcel,
        { query: { periodo: 'x' } },
      ],
    ];

    it.each(invalidos)('%s responde 400', async (_nombre, handler, partes) => {
      const res = crearRes();
      await handler(crearReq(partes), res as unknown as Response);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: false, message: 'Parámetros inválidos' }),
      );
    });
  });

  describe('descargarReportePdf', () => {
    const reporte = { periodo: '2026-1' };

    it('envía el PDF con sus cabeceras', async () => {
      servicio('auditoria.service', 'generarReporteAsignaciones').mockResolvedValue(reporte);
      const generar = servicio('informeSalonesPdf.service', 'generarPdfInformeSalones');
      const pdf = Buffer.from('%PDF-falso');
      generar.mockResolvedValue(pdf);
      const res = crearRes();

      await ctl.descargarReportePdf(
        crearReq({ query: { periodo: '2026-1' } }),
        res as unknown as Response,
      );

      expect(generar).toHaveBeenCalledWith(reporte, RolCuenta.COORDINACION_ACADEMICA);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="informe-salones-2026-1.pdf"',
      );
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledWith(pdf);
    });

    it('si falla el generador responde el error', async () => {
      servicio('auditoria.service', 'generarReporteAsignaciones').mockResolvedValue(reporte);
      servicio('informeSalonesPdf.service', 'generarPdfInformeSalones').mockRejectedValue(
        new HttpError(500, 'Sin fuente'),
      );
      const res = crearRes();
      await ctl.descargarReportePdf(crearReq({}), res as unknown as Response);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.send).not.toHaveBeenCalled();
    });
  });

  describe('descargarReporteExcel', () => {
    const reporte = { periodo: '2026-2' };

    it('envía el Excel con sus cabeceras', async () => {
      servicio('auditoria.service', 'generarReporteAsignaciones').mockResolvedValue(reporte);
      const generar = servicio('informeSalonesExcel.service', 'generarExcelInformeSalones');
      const excel = Buffer.from('xlsx-falso');
      generar.mockResolvedValue(excel);
      const res = crearRes();

      await ctl.descargarReporteExcel(crearReq({}), res as unknown as Response);

      expect(generar).toHaveBeenCalledWith(reporte, RolCuenta.COORDINACION_ACADEMICA);
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="informe-salones-2026-2.xlsx"',
      );
      expect(res.send).toHaveBeenCalledWith(excel);
    });

    it('si falla la consulta responde el error', async () => {
      servicio('auditoria.service', 'generarReporteAsignaciones').mockRejectedValue(
        new HttpError(404, 'Sin periodo'),
      );
      const res = crearRes();
      await ctl.descargarReporteExcel(crearReq({}), res as unknown as Response);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.send).not.toHaveBeenCalled();
    });
  });
});
