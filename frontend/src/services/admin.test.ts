import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import api from './api';
import {
  editarSeccion,
  ejecutarCorrida,
  importarCsv,
  INTERVALO_AVANCE_MS,
  obtenerAlertas,
  obtenerAuditoria,
  obtenerCatalogoActivo,
  obtenerDocentes,
  obtenerEscaladas,
  obtenerEspacios,
  obtenerHistorial,
  obtenerLaboratorios,
  obtenerReporteAsignaciones,
  obtenerSecciones,
  registrarPcsMalogradas,
  registrarSoftware,
  reintentarSeccion,
  resolverAlerta,
} from './admin';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);

describe('Servicios de administración', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('obtenerAlertas devuelve las alertas de la más reciente a la más antigua', async () => {
    get.mockResolvedValue({
      data: {
        data: [
          { id: 'vieja', fechaDeteccion: '2026-01-01T00:00:00Z' },
          { id: 'nueva', fechaDeteccion: '2026-06-01T00:00:00Z' },
        ],
      },
    });
    const alertas = await obtenerAlertas();
    expect(get).toHaveBeenCalledWith('/v1/admin/alertas');
    expect(alertas.map((a) => a.id)).toEqual(['nueva', 'vieja']);
  });

  it('resolverAlerta codifica el id en la URL', async () => {
    patch.mockResolvedValue({ data: {} });
    await resolverAlerta('a/1');
    expect(patch).toHaveBeenCalledWith('/v1/admin/alertas/a%2F1/resolver');
  });

  it('obtenerEscaladas devuelve el contenido de data', async () => {
    const dto = { periodo: '2026-II', total: 0, secciones: [] };
    get.mockResolvedValue({ data: { data: dto } });
    expect(await obtenerEscaladas()).toEqual(dto);
    expect(get).toHaveBeenCalledWith('/v1/admin/secciones-escaladas');
  });

  it('ejecutarCorrida hace POST al batch con timeout de 60 s', async () => {
    const resumen = { modo: 'periodo', asignadas: 3 };
    post.mockResolvedValue({ data: { data: resumen } });
    expect(await ejecutarCorrida()).toEqual(resumen);
    expect(post).toHaveBeenCalledWith('/v1/asignaciones/batch', {}, { timeout: 60000 });
  });

  it('reintentarSeccion hace POST sobre la sección indicada', async () => {
    post.mockResolvedValue({ data: { data: { modo: 'seccion' } } });
    await reintentarSeccion('s 1');
    expect(post).toHaveBeenCalledWith('/v1/asignaciones/seccion/s%201', {}, { timeout: 30000 });
  });

  describe('importarCsv (Issue 1.19)', () => {
    afterEach(() => vi.useRealTimers());

    it('inicia el trabajo con el CSV como text/csv y consulta el avance hasta que termina', async () => {
      vi.useFakeTimers();
      const resultado = { tipo: 'matriculas', exitosa: true };
      post.mockResolvedValue({
        data: {
          data: { id: 't1', tipo: 'matriculas', estado: 'EN_CURSO', procesadas: 0, total: 4 },
        },
      });
      get
        .mockResolvedValueOnce({
          data: { data: { id: 't1', estado: 'EN_CURSO', procesadas: 2, total: 4 } },
        })
        .mockResolvedValueOnce({
          data: { data: { id: 't1', estado: 'TERMINADO', procesadas: 4, total: 4, resultado } },
        });
      const avance: [number, number][] = [];

      const promesa = importarCsv('matriculas', 'a,b\n1,2', (h, t) => avance.push([h, t]));
      await vi.advanceTimersByTimeAsync(INTERVALO_AVANCE_MS * 2);

      expect(await promesa).toEqual(resultado);
      expect(post).toHaveBeenCalledWith('/v1/import/matriculas/trabajos', 'a,b\n1,2', {
        headers: { 'Content-Type': 'text/csv' },
        timeout: 60000,
      });
      expect(get).toHaveBeenCalledWith('/v1/import/trabajos/t1');
      expect(avance).toEqual([
        [0, 4],
        [2, 4],
        [4, 4],
      ]);
    });

    it('si el trabajo falla en el servidor lanza el motivo', async () => {
      post.mockResolvedValue({
        data: {
          data: {
            id: 't2',
            tipo: 'horarios',
            estado: 'FALLIDO',
            procesadas: 0,
            total: 1,
            error: 'La importación falló.',
          },
        },
      });
      await expect(importarCsv('horarios', 'x')).rejects.toThrow('La importación falló.');
    });
  });

  it('obtenerEspacios envía el filtro solo si se indica', async () => {
    get.mockResolvedValue({ data: { data: [] } });
    await obtenerEspacios();
    expect(get).toHaveBeenLastCalledWith('/v1/admin/espacios', {
      params: { pagina: 1, limite: 200 },
    });
    await obtenerEspacios('AULA_TEORICA');
    expect(get).toHaveBeenLastCalledWith('/v1/admin/espacios', {
      params: { tipo: 'AULA_TEORICA', pagina: 1, limite: 200 },
    });
  });

  it('obtenerEspacios recorre todas las páginas', async () => {
    const pagina = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `e${i}` }));
    get.mockReset();
    get
      .mockResolvedValueOnce({ data: { data: pagina(200) } })
      .mockResolvedValueOnce({ data: { data: pagina(3) } });
    expect(await obtenerEspacios()).toHaveLength(203);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenLastCalledWith('/v1/admin/espacios', {
      params: { pagina: 2, limite: 200 },
    });
  });

  it('obtenerLaboratorios filtra por LABORATORIO', async () => {
    get.mockResolvedValue({ data: { data: [] } });
    await obtenerLaboratorios();
    expect(get).toHaveBeenCalledWith('/v1/admin/espacios', {
      params: { tipo: 'LABORATORIO', pagina: 1, limite: 200 },
    });
  });

  it('obtenerCatalogoActivo pide solo el software activo', async () => {
    const lista = { items: [], total: 0, page: 1, limit: 100 };
    get.mockResolvedValue({ data: { data: lista } });
    expect(await obtenerCatalogoActivo()).toEqual(lista);
    expect(get).toHaveBeenCalledWith('/v1/admin/software', {
      params: { activo: 'true', limit: 100 },
    });
  });

  it('registrarSoftware y registrarPcsMalogradas envían el cuerpo esperado', async () => {
    post.mockResolvedValue({ data: { data: { ok: true } } });
    expect(await registrarSoftware('lab 1', ['x', 'y'])).toEqual({ ok: true });
    expect(post).toHaveBeenCalledWith('/v1/admin/laboratorios/lab%201/software', {
      softwareIds: ['x', 'y'],
    });
    await registrarPcsMalogradas('lab1', 4);
    expect(post).toHaveBeenLastCalledWith('/v1/admin/laboratorios/lab1/pcs-malogradas', {
      pcsMalogradas: 4,
    });
  });

  describe('modulos nuevos del panel (Issues 4.31, 4.32 y 4.33)', () => {
    it('obtenerSecciones envia los filtros indicados', async () => {
      const listado = { items: [], total: 0, pagina: 1, limite: 50 };
      get.mockResolvedValue({ data: { data: listado } });

      expect(await obtenerSecciones({ q: 'algorit', periodo: '2026-2' })).toEqual(listado);
      expect(get).toHaveBeenCalledWith('/v1/admin/secciones', {
        params: { q: 'algorit', periodo: '2026-2' },
      });
    });

    it('editarSeccion hace PATCH sobre la seccion indicada', async () => {
      patch.mockResolvedValue({ data: { data: { seccion: { id: 's1' }, alertas: [] } } });

      await editarSeccion('s 1', { docenteId: 'd1' });
      expect(patch).toHaveBeenCalledWith('/v1/admin/secciones/s%201', { docenteId: 'd1' });
    });

    it('obtenerDocentes pide el listado de docentes', async () => {
      const docentes = [
        { id: 'd1', codigoDocente: 'D001', nombre: 'Dra. García', departamento: 'IS' },
      ];
      get.mockResolvedValue({ data: { data: docentes } });

      expect(await obtenerDocentes()).toEqual(docentes);
      expect(get).toHaveBeenCalledWith('/v1/admin/docentes');
    });

    it('obtenerAuditoria envia el filtro de tipo', async () => {
      const listado = { items: [], total: 0, pagina: 1, limite: 50 };
      get.mockResolvedValue({ data: { data: listado } });

      expect(await obtenerAuditoria({ tipo: 'ASIGNACION' })).toEqual(listado);
      expect(get).toHaveBeenCalledWith('/v1/admin/auditoria', {
        params: { tipo: 'ASIGNACION' },
      });
    });

    it('obtenerHistorial envia los filtros del historial', async () => {
      const listado = { items: [], total: 0, pagina: 1, limite: 50 };
      get.mockResolvedValue({ data: { data: listado } });

      expect(await obtenerHistorial({ periodo: '2026-2', estado: 'HISTORICA' })).toEqual(listado);
      expect(get).toHaveBeenCalledWith('/v1/admin/asignaciones/historial', {
        params: { periodo: '2026-2', estado: 'HISTORICA' },
      });
    });

    it('obtenerReporteAsignaciones pide el informe del periodo', async () => {
      const reporte = { periodo: '2026-2', secciones: [], totales: {} };
      get.mockResolvedValue({ data: { data: reporte } });

      expect(await obtenerReporteAsignaciones('2026-2')).toEqual(reporte);
      expect(get).toHaveBeenCalledWith('/v1/admin/reporte/asignaciones', {
        params: { periodo: '2026-2' },
      });
    });
  });
});
