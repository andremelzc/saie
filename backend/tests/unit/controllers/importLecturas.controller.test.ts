/**
 * Controladores de lectura de archivos del asistente de importación (Excel, PDF del SUM, PDF de
 * matrículas, libro de carga) y de consulta de trabajos: validan el cuerpo y delegan en el servicio.
 */
import { Request, Response } from 'express';
import * as ctl from '../../../src/controllers/import.controller';

jest.mock('../../../src/lib/prisma', () => ({ prisma: { marca: 'prisma' } }));
jest.mock('../../../src/services/entradaImportacion.service', () => ({
  leerEnvio: jest.fn(),
  prepararTablaXlsx: jest.fn(),
}));
jest.mock('../../../src/services/pdfSum.service', () => ({ leerReporteSum: jest.fn() }));
jest.mock('../../../src/services/pdfMatriculas.service', () => ({
  leerReporteMatriculados: jest.fn(),
}));
jest.mock('../../../src/services/libroCarga.service', () => ({
  leerLibroCarga: jest.fn(),
  plantillaLibroCarga: jest.fn(),
}));
jest.mock('../../../src/services/trabajosImportacion', () => ({
  iniciarTrabajoImportacion: jest.fn(),
  obtenerTrabajoImportacion: jest.fn(),
}));
jest.mock('../../../src/services/vistaPreviaImportacion.service', () => ({
  calcularVistaPrevia: jest.fn(),
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const servicio = (nombre: string, funcion: string) =>
  require(`../../../src/services/${nombre}`)[funcion] as jest.Mock;

const prismaFalso = { marca: 'prisma' };

function crearRes() {
  const res: Record<string, jest.Mock> = {
    status: jest.fn(),
    json: jest.fn(),
    set: jest.fn(),
    type: jest.fn(),
    attachment: jest.fn(),
    send: jest.fn(),
  };
  for (const k of Object.keys(res)) res[k].mockReturnValue(res);
  return res;
}
const crearReq = (partes: { params?: object; query?: object; body?: unknown; auth?: unknown }) =>
  ({ params: {}, query: {}, body: undefined, auth: { sub: 'coord-1' }, ...partes }) as Request;
const como = (res: ReturnType<typeof crearRes>) => res as unknown as Response;

beforeEach(() => jest.clearAllMocks());

describe('leerExcel', () => {
  it('un tipo desconocido responde 404', async () => {
    const res = crearRes();
    await ctl.leerExcel(crearReq({ params: { tipo: 'otro' }, body: 'a,b' }), como(res));
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it.each([[undefined], [''], ['   '], [Buffer.alloc(0)], [{ x: 1 }]])(
    'un cuerpo vacío o que no es texto ni binario (%p) responde 400',
    async (body) => {
      const res = crearRes();
      await ctl.leerExcel(crearReq({ params: { tipo: 'cursos-secciones' }, body }), como(res));
      expect(res.status).toHaveBeenCalledWith(400);
      expect(servicio('entradaImportacion.service', 'prepararTablaXlsx')).not.toHaveBeenCalled();
    },
  );

  it('un CSV en texto se prepara sin hoja', async () => {
    servicio('entradaImportacion.service', 'prepararTablaXlsx').mockResolvedValue({ tabla: [] });
    const res = crearRes();
    await ctl.leerExcel(crearReq({ params: { tipo: 'horarios' }, body: 'a,b\n1,2' }), como(res));
    expect(servicio('entradaImportacion.service', 'prepararTablaXlsx')).toHaveBeenCalledWith(
      'horarios',
      'a,b\n1,2',
      undefined,
      prismaFalso,
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { tabla: [] } });
  });

  it('un Excel binario se prepara con la hoja pedida', async () => {
    servicio('entradaImportacion.service', 'prepararTablaXlsx').mockResolvedValue({ tabla: [1] });
    const res = crearRes();
    const cuerpo = Buffer.from('xlsx');
    await ctl.leerExcel(
      crearReq({ params: { tipo: 'docentes' }, query: { hoja: 'Hoja2' }, body: cuerpo }),
      como(res),
    );
    expect(servicio('entradaImportacion.service', 'prepararTablaXlsx')).toHaveBeenCalledWith(
      'docentes',
      cuerpo,
      'Hoja2',
      prismaFalso,
    );
  });

  it('una hoja vacía en la consulta se trata como sin hoja', async () => {
    servicio('entradaImportacion.service', 'prepararTablaXlsx').mockResolvedValue({});
    const res = crearRes();
    await ctl.leerExcel(
      crearReq({ params: { tipo: 'docentes' }, query: { hoja: '' }, body: Buffer.from('x') }),
      como(res),
    );
    expect(servicio('entradaImportacion.service', 'prepararTablaXlsx').mock.calls[0][2]).toBe(
      undefined,
    );
  });

  it('si el servicio falla responde con su error', async () => {
    servicio('entradaImportacion.service', 'prepararTablaXlsx').mockRejectedValue(
      new Error('archivo corrupto'),
    );
    const res = crearRes();
    await ctl.leerExcel(crearReq({ params: { tipo: 'docentes' }, body: 'a,b' }), como(res));
    expect(res.status).toHaveBeenCalledWith(500);
  });
});

describe.each([
  ['leerPdfSum', ctl.leerPdfSum, ['pdfSum.service', 'leerReporteSum']],
  [
    'leerPdfMatriculas',
    ctl.leerPdfMatriculas,
    ['pdfMatriculas.service', 'leerReporteMatriculados'],
  ],
  ['leerLibro', ctl.leerLibro, ['libroCarga.service', 'leerLibroCarga']],
] as const)('%s', (_nombre, handler, srv) => {
  it.each([[undefined], ['texto'], [Buffer.alloc(0)]])(
    'un cuerpo que no es un archivo (%p) responde 400',
    async (body) => {
      const res = crearRes();
      await handler(crearReq({ body }), como(res));
      expect(res.status).toHaveBeenCalledWith(400);
      expect(servicio(srv[0], srv[1])).not.toHaveBeenCalled();
    },
  );

  it('lee el archivo y responde con las tablas', async () => {
    servicio(srv[0], srv[1]).mockResolvedValue({ tablas: [] });
    const res = crearRes();
    const cuerpo = Buffer.from('contenido');
    await handler(crearReq({ body: cuerpo }), como(res));
    expect(servicio(srv[0], srv[1])).toHaveBeenCalledWith(cuerpo, prismaFalso);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { tablas: [] } });
  });

  it('si la lectura falla responde con el error', async () => {
    servicio(srv[0], srv[1]).mockRejectedValue(new Error('no se pudo leer'));
    const res = crearRes();
    await handler(crearReq({ body: Buffer.from('x') }), como(res));
    expect(res.status).toHaveBeenCalledWith(500);
  });
});

describe('descargarPlantillaLibro', () => {
  it('entrega el libro vacío como un archivo de Excel', async () => {
    const contenido = Buffer.from('libro');
    servicio('libroCarga.service', 'plantillaLibroCarga').mockResolvedValue(contenido);
    const res = crearRes();
    await ctl.descargarPlantillaLibro(crearReq({}), como(res));
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.type).toHaveBeenCalledWith(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.attachment).toHaveBeenCalledWith('libro_de_carga_saie.xlsx');
    expect(res.send).toHaveBeenCalledWith(contenido);
  });

  it('si no se puede armar responde con el error', async () => {
    servicio('libroCarga.service', 'plantillaLibroCarga').mockRejectedValue(new Error('falló'));
    const res = crearRes();
    await ctl.descargarPlantillaLibro(crearReq({}), como(res));
    expect(res.status).toHaveBeenCalledWith(500);
  });
});

describe('importarDatos, iniciarImportacion y previsualizarImportacion', () => {
  const envio = { filas: [{ a: 1 }], contexto: { modo: 'AGREGAR' } };

  beforeEach(() => servicio('entradaImportacion.service', 'leerEnvio').mockResolvedValue(envio));

  it('un tipo desconocido responde 404 en las tres rutas', async () => {
    for (const handler of [
      ctl.importarDatos,
      ctl.iniciarImportacion,
      ctl.previsualizarImportacion,
    ]) {
      const res = crearRes();
      await handler(crearReq({ params: { tipo: 'otro' } }), como(res));
      expect(res.status).toHaveBeenCalledWith(404);
    }
  });

  it('iniciarImportacion responde 202 con el trabajo y asigna salvo que se pida lo contrario', async () => {
    servicio('trabajosImportacion', 'iniciarTrabajoImportacion').mockReturnValue({
      trabajo: { id: 't1' },
    });
    const res = crearRes();
    await ctl.iniciarImportacion(crearReq({ params: { tipo: 'horarios' } }), como(res));
    expect(servicio('trabajosImportacion', 'iniciarTrabajoImportacion')).toHaveBeenCalledWith(
      'horarios',
      envio.filas,
      prismaFalso,
      'coord-1',
      true,
      envio.contexto,
    );
    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { id: 't1' } });
  });

  it('con asignar=false no asigna el periodo al terminar', async () => {
    servicio('trabajosImportacion', 'iniciarTrabajoImportacion').mockReturnValue({ trabajo: {} });
    const res = crearRes();
    await ctl.iniciarImportacion(
      crearReq({ params: { tipo: 'horarios' }, query: { asignar: 'false' } }),
      como(res),
    );
    expect(servicio('trabajosImportacion', 'iniciarTrabajoImportacion').mock.calls[0][4]).toBe(
      false,
    );
  });

  it('previsualizarImportacion calcula la vista previa con el modo del contexto', async () => {
    servicio('vistaPreviaImportacion.service', 'calcularVistaPrevia').mockResolvedValue({
      filas: [],
    });
    const res = crearRes();
    await ctl.previsualizarImportacion(crearReq({ params: { tipo: 'matriculas' } }), como(res));
    expect(servicio('vistaPreviaImportacion.service', 'calcularVistaPrevia')).toHaveBeenCalledWith(
      'matriculas',
      envio.filas,
      prismaFalso,
      'AGREGAR',
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  describe('importarDatos (síncrona)', () => {
    const terminar = (trabajo: unknown) => {
      servicio('trabajosImportacion', 'iniciarTrabajoImportacion').mockReturnValue({
        terminado: Promise.resolve({ id: 't1' }),
      });
      servicio('trabajosImportacion', 'obtenerTrabajoImportacion').mockReturnValue(trabajo);
    };

    it('responde con el resultado del trabajo', async () => {
      terminar({ estado: 'TERMINADO', resultado: { creados: 3 } });
      const res = crearRes();
      await ctl.importarDatos(crearReq({ params: { tipo: 'cursos-secciones' } }), como(res));
      expect(servicio('trabajosImportacion', 'obtenerTrabajoImportacion')).toHaveBeenCalledWith(
        't1',
        'coord-1',
      );
      expect(res.set).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ success: true, data: { creados: 3 } });
    });

    it('si el resultado trae credenciales iniciales no se guarda en ninguna caché', async () => {
      terminar({ estado: 'TERMINADO', resultado: { creados: 1, clavesIniciales: [{}] } });
      const res = crearRes();
      await ctl.importarDatos(crearReq({ params: { tipo: 'docentes' } }), como(res));
      expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('un trabajo fallido responde 500 con su mensaje', async () => {
      terminar({ estado: 'FALLIDO', error: 'Se cayó la base' });
      const res = crearRes();
      await ctl.importarDatos(crearReq({ params: { tipo: 'docentes' } }), como(res));
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Se cayó la base' }),
      );
    });

    it('un trabajo sin resultado ni mensaje responde 500 con el genérico', async () => {
      terminar({ estado: 'TERMINADO', resultado: null });
      const res = crearRes();
      await ctl.importarDatos(crearReq({ params: { tipo: 'docentes' } }), como(res));
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'La importación falló' }),
      );
    });
  });
});

describe('consultarTrabajoImportacion', () => {
  it('responde con el avance y nunca lo deja en caché', async () => {
    servicio('trabajosImportacion', 'obtenerTrabajoImportacion').mockReturnValue({ id: 't1' });
    const res = crearRes();
    await ctl.consultarTrabajoImportacion(crearReq({ params: { id: 't1' } }), como(res));
    expect(servicio('trabajosImportacion', 'obtenerTrabajoImportacion')).toHaveBeenCalledWith(
      't1',
      'coord-1',
    );
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { id: 't1' } });
  });

  it('sin sesión consulta como anónimo', async () => {
    servicio('trabajosImportacion', 'obtenerTrabajoImportacion').mockReturnValue({});
    const res = crearRes();
    await ctl.consultarTrabajoImportacion(
      crearReq({ params: { id: 't1' }, auth: undefined }),
      como(res),
    );
    expect(servicio('trabajosImportacion', 'obtenerTrabajoImportacion')).toHaveBeenCalledWith(
      't1',
      null,
    );
  });
});
