import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import {
  buscarCursos,
  crearCurso,
  crearSeccion,
  desactivarAcceso,
  desactivarSeccion,
  editarAlumno,
  editarDocente,
  matricular,
  obtenerAlumnoDetalle,
  obtenerDirectorioAlumnos,
  obtenerDirectorioDocentes,
  obtenerDocenteDetalle,
  obtenerMatriculados,
  reactivarAcceso,
  reactivarSeccion,
  retirar,
} from './datosAcademicos';
import type { FiltrosDirectorio, NuevaSeccionDTO } from '../types/datosAcademicos';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);
const eliminar = vi.mocked(api.delete);
const respuesta = <T>(data: T) => ({ data: { success: true, data } });

describe('services/datosAcademicos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue(respuesta('ok'));
    post.mockResolvedValue(respuesta('ok'));
    patch.mockResolvedValue(respuesta('ok'));
    eliminar.mockResolvedValue(respuesta('ok'));
  });

  describe('directorio', () => {
    const filtros = { q: 'ana', pagina: 1 } as unknown as FiltrosDirectorio;

    it('lista docentes y alumnos con los filtros como parámetros', async () => {
      expect(await obtenerDirectorioDocentes(filtros)).toBe('ok');
      expect(await obtenerDirectorioAlumnos(filtros)).toBe('ok');
      expect(get).toHaveBeenNthCalledWith(1, '/v1/admin/directorio/docentes', { params: filtros });
      expect(get).toHaveBeenNthCalledWith(2, '/v1/admin/directorio/alumnos', { params: filtros });
    });

    it('pide el detalle de una persona escapando el identificador', async () => {
      await obtenerDocenteDetalle('d/1');
      await obtenerAlumnoDetalle('a 1');
      expect(get).toHaveBeenNthCalledWith(1, '/v1/admin/directorio/docentes/d%2F1');
      expect(get).toHaveBeenNthCalledWith(2, '/v1/admin/directorio/alumnos/a%201');
    });

    it('edita un docente y un alumno con PATCH', async () => {
      await editarDocente('d1', { correo: 'a@b.pe' } as never);
      await editarAlumno('a1', { nombre: 'ANA' } as never);
      expect(patch).toHaveBeenNthCalledWith(1, '/v1/admin/docentes/d1', { correo: 'a@b.pe' });
      expect(patch).toHaveBeenNthCalledWith(2, '/v1/admin/alumnos/a1', { nombre: 'ANA' });
    });

    it('desactiva el acceso con el motivo y lo reactiva sin cuerpo', async () => {
      await desactivarAcceso('docentes', 'd1', 'Ya no trabaja aquí');
      await reactivarAcceso('alumnos', 'a1');
      expect(post).toHaveBeenNthCalledWith(1, '/v1/admin/docentes/d1/desactivar', {
        motivo: 'Ya no trabaja aquí',
      });
      expect(post).toHaveBeenNthCalledWith(2, '/v1/admin/alumnos/a1/reactivar', {});
    });
  });

  describe('cursos y secciones', () => {
    it('buscarCursos manda el texto con límite 20, o nada si está vacío', async () => {
      await buscarCursos('algo');
      await buscarCursos('');
      expect(get).toHaveBeenNthCalledWith(1, '/v1/admin/cursos', {
        params: { q: 'algo', limite: 20 },
      });
      expect(get).toHaveBeenNthCalledWith(2, '/v1/admin/cursos', {
        params: { q: undefined, limite: 20 },
      });
    });

    it('crea un curso y una sección', async () => {
      const seccion = { cursoId: 'c1' } as unknown as NuevaSeccionDTO;
      await crearCurso({ codigo: 'IS101', nombre: 'ALGORITMOS' });
      await crearSeccion(seccion);
      expect(post).toHaveBeenNthCalledWith(1, '/v1/admin/cursos', {
        codigo: 'IS101',
        nombre: 'ALGORITMOS',
      });
      expect(post).toHaveBeenNthCalledWith(2, '/v1/admin/secciones', seccion);
    });

    it('da de baja una sección con DELETE y la reactiva con POST', async () => {
      await desactivarSeccion('s/1');
      await reactivarSeccion('s/1');
      expect(eliminar).toHaveBeenCalledWith('/v1/admin/secciones/s%2F1');
      expect(post).toHaveBeenCalledWith('/v1/admin/secciones/s%2F1/reactivar', {});
    });
  });

  describe('matrícula', () => {
    it('lista, matricula y retira alumnos de una sección', async () => {
      expect(await obtenerMatriculados('s1')).toBe('ok');
      await matricular('s1', '20200001');
      await retirar('s1', 'a/1');
      expect(get).toHaveBeenCalledWith('/v1/admin/secciones/s1/matriculas');
      expect(post).toHaveBeenCalledWith('/v1/admin/secciones/s1/matriculas', {
        codigo: '20200001',
      });
      expect(eliminar).toHaveBeenCalledWith('/v1/admin/secciones/s1/matriculas/a%2F1');
    });
  });
});
