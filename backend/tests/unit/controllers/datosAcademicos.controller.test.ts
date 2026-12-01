/**
 * Controladores de “Datos académicos” (directorio, cursos, secciones y matrícula) y del historial
 * de importaciones: cada uno valida la entrada, llama al servicio y responde con el estado correcto.
 * Los esquemas Zod tienen sus propias pruebas; aquí pasan la entrada tal cual.
 */
import { Request, Response } from 'express';
import * as datos from '../../../src/controllers/datosAcademicos.controller';
import * as hist from '../../../src/controllers/importaciones.controller';
import { HttpError } from '../../../src/lib/http';

jest.mock('../../../src/lib/prisma', () => ({ prisma: { marca: 'prisma' } }));
jest.mock('../../../src/services/cursoAdmin.service', () => ({
  crearCurso: jest.fn(),
  editarCurso: jest.fn(),
  listarCursos: jest.fn(),
  CrearCursoSchema: { parse: (x: unknown) => x },
  EditarCursoSchema: { parse: (x: unknown) => x },
  FiltrosCursosSchema: { parse: (x: unknown) => x },
}));
jest.mock('../../../src/services/seccionAdmin.service', () => ({
  crearSeccion: jest.fn(),
  desactivarSeccion: jest.fn(),
  reactivarSeccion: jest.fn(),
  CrearSeccionSchema: { parse: (x: unknown) => x },
}));
jest.mock('../../../src/services/matriculaAdmin.service', () => ({
  listarMatriculados: jest.fn(),
  matricularAlumno: jest.fn(),
  retirarAlumno: jest.fn(),
  MatricularSchema: { parse: (x: unknown) => x },
}));
jest.mock('../../../src/services/directorio.service', () => ({
  desactivarAcceso: jest.fn(),
  editarAlumno: jest.fn(),
  editarDocente: jest.fn(),
  listarDirectorioAlumnos: jest.fn(),
  listarDirectorioDocentes: jest.fn(),
  obtenerAlumnoDetalle: jest.fn(),
  obtenerDocenteDetalle: jest.fn(),
  reactivarAcceso: jest.fn(),
  DesactivarAccesoSchema: { parse: (x: unknown) => x },
  DetalleDirectorioQuerySchema: { parse: (x: unknown) => x },
  EditarAlumnoSchema: { parse: (x: unknown) => x },
  EditarDocenteSchema: { parse: (x: unknown) => x },
  FiltrosDirectorioSchema: { parse: (x: unknown) => x },
}));
jest.mock('../../../src/services/loteImportacion.service', () => ({
  deshacerLote: jest.fn(),
  listarLotes: jest.fn(),
  obtenerLote: jest.fn(),
}));
jest.mock('../../../src/services/trabajosImportacion', () => ({ importacionEnCurso: 'en-curso' }));
jest.mock('../../../src/services/estadoPeriodo.service', () => ({
  obtenerEstadoPeriodo: jest.fn(),
}));
jest.mock('../../../src/services/listaMatriculas.service', () => ({
  matricularLista: jest.fn(),
  ListaMatriculasSchema: { parse: (x: unknown) => x },
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const servicio = (nombre: string, funcion: string) =>
  require(`../../../src/services/${nombre}`)[funcion] as jest.Mock;

const auth = { sub: 'coord-1', rol: 'COORDINACION_ACADEMICA' };
const prismaFalso = { marca: 'prisma' };

function crearRes() {
  const res = { status: jest.fn(), json: jest.fn(), set: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  res.set.mockReturnValue(res);
  return res;
}
const crearReq = (partes: { params?: object; query?: object; body?: unknown } = {}) =>
  ({ params: {}, query: {}, body: {}, auth, ...partes }) as unknown as Request;

interface Caso {
  nombre: string;
  handler: (req: Request, res: Response) => Promise<void>;
  req: Request;
  servicio: [string, string];
  estado: number;
  args: unknown[];
}

const filtros = { q: 'ana' };
const casos: Caso[] = [
  {
    nombre: 'directorioDocentes',
    handler: datos.directorioDocentes,
    req: crearReq({ query: filtros }),
    servicio: ['directorio.service', 'listarDirectorioDocentes'],
    estado: 200,
    args: [filtros, prismaFalso],
  },
  {
    nombre: 'directorioAlumnos',
    handler: datos.directorioAlumnos,
    req: crearReq({ query: filtros }),
    servicio: ['directorio.service', 'listarDirectorioAlumnos'],
    estado: 200,
    args: [filtros, prismaFalso],
  },
  {
    nombre: 'detalleDocente',
    handler: datos.detalleDocente,
    req: crearReq({ params: { id: 'd1' }, query: { periodo: '2026-2' } }),
    servicio: ['directorio.service', 'obtenerDocenteDetalle'],
    estado: 200,
    args: ['d1', '2026-2', prismaFalso],
  },
  {
    nombre: 'detalleAlumno',
    handler: datos.detalleAlumno,
    req: crearReq({ params: { id: 'a1' }, query: {} }),
    servicio: ['directorio.service', 'obtenerAlumnoDetalle'],
    estado: 200,
    args: ['a1', undefined, prismaFalso],
  },
  {
    nombre: 'modificarDocente',
    handler: datos.modificarDocente,
    req: crearReq({ params: { id: 'd1' }, body: { correo: 'a@b.pe' } }),
    servicio: ['directorio.service', 'editarDocente'],
    estado: 200,
    args: ['d1', { correo: 'a@b.pe' }, prismaFalso],
  },
  {
    nombre: 'modificarAlumno',
    handler: datos.modificarAlumno,
    req: crearReq({ params: { id: 'a1' }, body: { nombre: 'ANA' } }),
    servicio: ['directorio.service', 'editarAlumno'],
    estado: 200,
    args: ['a1', { nombre: 'ANA' }, prismaFalso],
  },
  {
    nombre: 'desactivarAccesoDe(docentes)',
    handler: datos.desactivarAccesoDe('docentes'),
    req: crearReq({ params: { id: 'd1' }, body: { motivo: 'Ya no trabaja' } }),
    servicio: ['directorio.service', 'desactivarAcceso'],
    estado: 200,
    args: ['docentes', 'd1', { motivo: 'Ya no trabaja' }, auth, prismaFalso],
  },
  {
    nombre: 'reactivarAccesoDe(alumnos)',
    handler: datos.reactivarAccesoDe('alumnos'),
    req: crearReq({ params: { id: 'a1' } }),
    servicio: ['directorio.service', 'reactivarAcceso'],
    estado: 200,
    args: ['alumnos', 'a1', prismaFalso],
  },
  {
    nombre: 'buscarCursos',
    handler: datos.buscarCursos,
    req: crearReq({ query: filtros }),
    servicio: ['cursoAdmin.service', 'listarCursos'],
    estado: 200,
    args: [filtros, prismaFalso],
  },
  {
    nombre: 'altaCurso',
    handler: datos.altaCurso,
    req: crearReq({ body: { codigo: 'IS101', nombre: 'ALGORITMOS' } }),
    servicio: ['cursoAdmin.service', 'crearCurso'],
    estado: 201,
    args: [{ codigo: 'IS101', nombre: 'ALGORITMOS' }, prismaFalso],
  },
  {
    nombre: 'modificarCurso',
    handler: datos.modificarCurso,
    req: crearReq({ params: { id: 'c1' }, body: { nombre: 'NUEVO' } }),
    servicio: ['cursoAdmin.service', 'editarCurso'],
    estado: 200,
    args: ['c1', { nombre: 'NUEVO' }, prismaFalso],
  },
  {
    nombre: 'altaSeccion',
    handler: datos.altaSeccion,
    req: crearReq({ body: { cursoId: 'c1' } }),
    servicio: ['seccionAdmin.service', 'crearSeccion'],
    estado: 201,
    args: [{ cursoId: 'c1' }, auth, prismaFalso],
  },
  {
    nombre: 'bajaSeccion',
    handler: datos.bajaSeccion,
    req: crearReq({ params: { id: 's1' } }),
    servicio: ['seccionAdmin.service', 'desactivarSeccion'],
    estado: 200,
    args: ['s1', auth, prismaFalso],
  },
  {
    nombre: 'reactivacionSeccion',
    handler: datos.reactivacionSeccion,
    req: crearReq({ params: { id: 's1' } }),
    servicio: ['seccionAdmin.service', 'reactivarSeccion'],
    estado: 200,
    args: ['s1', auth, prismaFalso],
  },
  {
    nombre: 'matricular',
    handler: datos.matricular,
    req: crearReq({ params: { id: 's1' }, body: { codigo: '20200001' } }),
    servicio: ['matriculaAdmin.service', 'matricularAlumno'],
    estado: 201,
    args: ['s1', { codigo: '20200001' }, auth, prismaFalso],
  },
  {
    nombre: 'retirar',
    handler: datos.retirar,
    req: crearReq({ params: { id: 's1', alumnoId: 'a1' } }),
    servicio: ['matriculaAdmin.service', 'retirarAlumno'],
    estado: 200,
    args: ['s1', 'a1', auth, prismaFalso],
  },
  {
    nombre: 'matriculados',
    handler: datos.matriculados,
    req: crearReq({ params: { id: 's1' } }),
    servicio: ['matriculaAdmin.service', 'listarMatriculados'],
    estado: 200,
    args: ['s1', prismaFalso],
  },
  // ---- Historial de importaciones ----
  {
    nombre: 'listarImportaciones',
    handler: hist.listarImportaciones,
    req: crearReq({ query: { tipo: 'matriculas', pagina: '2' } }),
    servicio: ['loteImportacion.service', 'listarLotes'],
    estado: 200,
    args: [prismaFalso, { tipo: 'matriculas', pagina: 2, porPagina: 20 }],
  },
  {
    nombre: 'obtenerImportacion',
    handler: hist.obtenerImportacion,
    req: crearReq({ params: { id: 'l1' } }),
    servicio: ['loteImportacion.service', 'obtenerLote'],
    estado: 200,
    args: [prismaFalso, 'l1'],
  },
  {
    nombre: 'deshacerImportacion',
    handler: hist.deshacerImportacion,
    req: crearReq({ params: { id: 'l1' } }),
    servicio: ['loteImportacion.service', 'deshacerLote'],
    estado: 200,
    args: [prismaFalso, 'l1', 'coord-1', 'en-curso'],
  },
  {
    nombre: 'consultarEstadoPeriodo',
    handler: hist.consultarEstadoPeriodo,
    req: crearReq({ query: { periodo: '2026-2' } }),
    servicio: ['estadoPeriodo.service', 'obtenerEstadoPeriodo'],
    estado: 200,
    args: [prismaFalso, '2026-2'],
  },
  {
    nombre: 'matricularListaPegada',
    handler: hist.matricularListaPegada,
    req: crearReq({ params: { id: 's1' }, body: { codigos: '20200001', confirmar: false } }),
    servicio: ['listaMatriculas.service', 'matricularLista'],
    estado: 200,
    args: [prismaFalso, 's1', { codigos: '20200001', confirmar: false }, 'coord-1'],
  },
];

beforeEach(() => jest.clearAllMocks());

describe.each(casos)('$nombre', (c) => {
  it('llama al servicio y responde con el estado y los datos', async () => {
    const resultado = { ok: c.nombre };
    servicio(...c.servicio).mockResolvedValue(resultado);
    const res = crearRes();
    await c.handler(c.req, res as unknown as Response);
    expect(servicio(...c.servicio)).toHaveBeenCalledWith(...c.args);
    expect(res.status).toHaveBeenCalledWith(c.estado);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: resultado });
  });

  it('si el servicio falla, responde con el error del dominio', async () => {
    servicio(...c.servicio).mockRejectedValue(new HttpError(409, 'Conflicto de prueba'));
    const res = crearRes();
    await c.handler(c.req, res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, message: 'Conflicto de prueba' }),
    );
  });
});

describe('validación de la entrada', () => {
  it('un id vacío responde 400 sin llamar al servicio', async () => {
    const res = crearRes();
    await datos.bajaSeccion(crearReq({ params: { id: '  ' } }), res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(servicio('seccionAdmin.service', 'desactivarSeccion')).not.toHaveBeenCalled();
  });

  it('retirar sin el id del alumno responde 400', async () => {
    const res = crearRes();
    await datos.retirar(crearReq({ params: { id: 's1' } }), res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('un periodo con formato inválido en el estado del periodo responde 400', async () => {
    const res = crearRes();
    await hist.consultarEstadoPeriodo(
      crearReq({ query: { periodo: '2026' } }),
      res as unknown as Response,
    );
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('un tipo de importación desconocido en el historial responde 400', async () => {
    const res = crearRes();
    await hist.listarImportaciones(
      crearReq({ query: { tipo: 'otra-cosa' } }),
      res as unknown as Response,
    );
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('deshacer sin sesión pasa null como autor', async () => {
    servicio('loteImportacion.service', 'deshacerLote').mockResolvedValue({});
    const res = crearRes();
    await hist.deshacerImportacion(
      { params: { id: 'l1' } } as unknown as Request,
      res as unknown as Response,
    );
    expect(servicio('loteImportacion.service', 'deshacerLote')).toHaveBeenCalledWith(
      prismaFalso,
      'l1',
      null,
      'en-curso',
    );
  });
});

describe('matricularListaPegada', () => {
  it('si se crearon alumnos, la respuesta no se guarda en ninguna caché', async () => {
    servicio('listaMatriculas.service', 'matricularLista').mockResolvedValue({
      clavesIniciales: [{ codigo: '20200001', clave: 'x' }],
    });
    const res = crearRes();
    await hist.matricularListaPegada(
      crearReq({ params: { id: 's1' }, body: { codigos: '20200001', confirmar: true } }),
      res as unknown as Response,
    );
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('sin credenciales nuevas no toca la caché', async () => {
    servicio('listaMatriculas.service', 'matricularLista').mockResolvedValue({});
    const res = crearRes();
    await hist.matricularListaPegada(
      crearReq({ params: { id: 's1' }, body: {} }),
      res as unknown as Response,
    );
    expect(res.set).not.toHaveBeenCalled();
  });
});
