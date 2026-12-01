import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { INTERVALO_AVANCE_MS } from './admin';
import {
  deshacerImportacion,
  descargarPlantillaLibro,
  esArchivoExcel,
  importarTabla,
  leerLibroCarga,
  leerPdfMatriculas,
  leerPdfSum,
  leerTablaImportacion,
  obtenerEstadoPeriodo,
  obtenerHistorialImportaciones,
  obtenerImportacion,
  obtenerVistaPreviaTabla,
  pegarListaMatriculas,
} from './importaciones';
import type { EnvioImportacion, TrabajoImportacionDTO } from '../types/admin';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const respuesta = <T>(data: T) => ({ data: { success: true, data } });

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('services/importaciones', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('esArchivoExcel', () => {
    it('reconoce .xlsx por el nombre, sin importar las mayúsculas', () => {
      expect(esArchivoExcel(new File(['x'], 'LIBRO.XLSX'))).toBe(true);
    });

    it('reconoce el tipo MIME de Excel aunque el nombre no termine en .xlsx', () => {
      expect(esArchivoExcel(new File(['x'], 'datos', { type: TIPO_XLSX }))).toBe(true);
    });

    it('trata como CSV cualquier otro archivo', () => {
      expect(esArchivoExcel(new File(['x'], 'datos.csv', { type: 'text/csv' }))).toBe(false);
    });
  });

  describe('lecturas sin guardar', () => {
    it('leerTablaImportacion envía el texto como text/plain y la hoja como parámetro', async () => {
      post.mockResolvedValue(respuesta({ columnas: [] }));
      const r = await leerTablaImportacion('cursos-secciones', 'a,b', 'Hoja1');
      expect(r).toEqual({ columnas: [] });
      expect(post).toHaveBeenCalledWith('/v1/import/cursos-secciones/tabla', 'a,b', {
        headers: { 'Content-Type': 'text/plain' },
        timeout: 60000,
        params: { hoja: 'Hoja1' },
      });
    });

    it('leerTablaImportacion envía un archivo como Excel y sin hoja no manda parámetros', async () => {
      post.mockResolvedValue(respuesta({ columnas: [] }));
      const archivo = new File(['x'], 'a.xlsx');
      await leerTablaImportacion('docentes', archivo);
      expect(post).toHaveBeenCalledWith('/v1/import/docentes/tabla', archivo, {
        headers: { 'Content-Type': TIPO_XLSX },
        timeout: 60000,
      });
    });

    it('leerPdfSum, leerPdfMatriculas y leerLibroCarga mandan el archivo con su tipo', async () => {
      post.mockResolvedValue(respuesta({ tablas: [] }));
      const pdf = new File(['x'], 'a.pdf');
      await leerPdfSum(pdf);
      await leerPdfMatriculas(pdf);
      await leerLibroCarga(pdf);
      expect(post).toHaveBeenNthCalledWith(1, '/v1/import/pdf-sum', pdf, {
        headers: { 'Content-Type': 'application/pdf' },
        timeout: 60000,
      });
      expect(post).toHaveBeenNthCalledWith(2, '/v1/import/pdf-matriculas', pdf, {
        headers: { 'Content-Type': 'application/pdf' },
        timeout: 60000,
      });
      expect(post).toHaveBeenNthCalledWith(3, '/v1/import/libro', pdf, {
        headers: { 'Content-Type': TIPO_XLSX },
        timeout: 60000,
      });
    });

    it('descargarPlantillaLibro pide el libro como blob', async () => {
      const blob = new Blob(['x']);
      get.mockResolvedValue({ data: blob });
      expect(await descargarPlantillaLibro()).toBe(blob);
      expect(get).toHaveBeenCalledWith('/v1/import/libro/plantilla', { responseType: 'blob' });
    });

    it('obtenerVistaPreviaTabla manda la tabla y el modo', async () => {
      post.mockResolvedValue(respuesta({ filas: [] }));
      const envio = { filas: [], modo: 'AGREGAR' } as unknown as EnvioImportacion;
      expect(await obtenerVistaPreviaTabla('cursos-secciones', envio)).toEqual({ filas: [] });
      expect(post).toHaveBeenCalledWith('/v1/import/cursos-secciones/vista-previa', envio, {
        timeout: 60000,
      });
    });
  });

  describe('importarTabla', () => {
    const envio = { filas: [] } as unknown as EnvioImportacion;
    const trabajo = (o: Partial<TrabajoImportacionDTO>): TrabajoImportacionDTO =>
      ({
        id: 't/1',
        estado: 'EN_CURSO',
        procesadas: 0,
        total: 10,
        resultado: null,
        error: null,
        ...o,
      }) as TrabajoImportacionDTO;

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('si el trabajo ya terminó devuelve el resultado y avisa el progreso', async () => {
      const resultado = { creados: 3 };
      post.mockResolvedValue(
        respuesta(trabajo({ estado: 'TERMINADO', procesadas: 10, resultado } as never)),
      );
      const onProgreso = vi.fn();
      expect(await importarTabla('cursos-secciones', envio, onProgreso)).toBe(resultado);
      expect(onProgreso).toHaveBeenCalledWith(10, 10);
      expect(get).not.toHaveBeenCalled();
      expect(post).toHaveBeenCalledWith('/v1/import/cursos-secciones/trabajos', envio, {
        timeout: 60000,
      });
    });

    it('con asignar en falso manda asignar=false', async () => {
      post.mockResolvedValue(
        respuesta(trabajo({ estado: 'TERMINADO', resultado: { creados: 1 } } as never)),
      );
      await importarTabla('cursos-secciones', envio, undefined, false);
      expect(post).toHaveBeenCalledWith('/v1/import/cursos-secciones/trabajos', envio, {
        timeout: 60000,
        params: { asignar: 'false' },
      });
    });

    it('consulta el avance hasta que termina', async () => {
      const resultado = { creados: 7 };
      post.mockResolvedValue(respuesta(trabajo({ estado: 'EN_CURSO', procesadas: 2 })));
      get
        .mockResolvedValueOnce(respuesta(trabajo({ estado: 'EN_CURSO', procesadas: 6 })))
        .mockResolvedValueOnce(
          respuesta(trabajo({ estado: 'TERMINADO', procesadas: 10, resultado } as never)),
        );
      const onProgreso = vi.fn();

      const promesa = importarTabla('cursos-secciones', envio, onProgreso);
      await vi.advanceTimersByTimeAsync(INTERVALO_AVANCE_MS * 2);

      expect(await promesa).toBe(resultado);
      expect(get).toHaveBeenCalledWith('/v1/import/trabajos/t%2F1');
      expect(onProgreso.mock.calls.map((c) => c[0])).toEqual([2, 6, 10]);
    });

    it('un trabajo fallido lanza el error que dejó el servidor', async () => {
      post.mockResolvedValue(respuesta(trabajo({ estado: 'FALLIDO', error: 'Archivo roto' })));
      await expect(importarTabla('cursos-secciones', envio)).rejects.toThrow('Archivo roto');
    });

    it('un trabajo sin resultado lanza el mensaje genérico', async () => {
      post.mockResolvedValue(respuesta(trabajo({ estado: 'TERMINADO', resultado: undefined })));
      await expect(importarTabla('cursos-secciones', envio)).rejects.toThrow(
        /La importación falló/,
      );
    });
  });

  describe('historial y estado', () => {
    it('obtenerHistorialImportaciones manda los filtros como parámetros', async () => {
      get.mockResolvedValue(respuesta({ lotes: [] }));
      expect(await obtenerHistorialImportaciones({ tipo: 'cursos-secciones', pagina: 2 })).toEqual({
        lotes: [],
      });
      expect(get).toHaveBeenCalledWith('/v1/admin/importaciones', {
        params: { tipo: 'cursos-secciones', pagina: 2 },
      });
    });

    it('obtenerImportacion escapa el identificador', async () => {
      get.mockResolvedValue(respuesta({ id: 'a/b' }));
      await obtenerImportacion('a/b');
      expect(get).toHaveBeenCalledWith('/v1/admin/importaciones/a%2Fb');
    });

    it('deshacerImportacion espera hasta dos minutos', async () => {
      post.mockResolvedValue(respuesta({ revertidas: 3 }));
      expect(await deshacerImportacion('a/b')).toEqual({ revertidas: 3 });
      expect(post).toHaveBeenCalledWith(
        '/v1/admin/importaciones/a%2Fb/deshacer',
        {},
        {
          timeout: 120000,
        },
      );
    });

    it('obtenerEstadoPeriodo manda el periodo solo si se da', async () => {
      get.mockResolvedValue(respuesta({ estado: 'VIGENTE' }));
      await obtenerEstadoPeriodo();
      await obtenerEstadoPeriodo('2026-2');
      expect(get).toHaveBeenNthCalledWith(1, '/v1/admin/periodo/estado', { params: {} });
      expect(get).toHaveBeenNthCalledWith(2, '/v1/admin/periodo/estado', {
        params: { periodo: '2026-2' },
      });
    });

    it('pegarListaMatriculas manda los códigos y si se confirma', async () => {
      post.mockResolvedValue(respuesta({ guardado: false }));
      expect(await pegarListaMatriculas('s1', '2020 2021', false)).toEqual({ guardado: false });
      expect(post).toHaveBeenCalledWith('/v1/admin/secciones/s1/matriculas/lote', {
        codigos: '2020 2021',
        confirmar: false,
      });
    });
  });
});
