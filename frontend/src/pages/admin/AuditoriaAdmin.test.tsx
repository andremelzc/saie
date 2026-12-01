import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AuditoriaAdmin from './AuditoriaAdmin';
import ReporteSalones from './ReporteSalones';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import {
  descargarInformePdf,
  obtenerAuditoria,
  obtenerEspacios,
  obtenerHistorial,
  obtenerPeriodos,
  obtenerReporteAsignaciones,
  obtenerSecciones,
} from '../../services/admin';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import type {
  EspacioAdminDTO,
  HistorialAsignacionDTO,
  ListadoSeccionesDTO,
} from '../../types/admin';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';

const auth = vi.hoisted(() => ({ rol: 'COORDINACION_ACADEMICA' }));
vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: auth.rol }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', () => ({
  obtenerEspacios: vi.fn(),
  obtenerSecciones: vi.fn(),
  obtenerAuditoria: vi.fn(),
  obtenerHistorial: vi.fn(),
  obtenerReporteAsignaciones: vi.fn(),
  obtenerPeriodos: vi.fn(),
  descargarInformePdf: vi.fn(),
  descargarInformeExcel: vi.fn(),
}));

const auditoria = vi.mocked(obtenerAuditoria);
const historial = vi.mocked(obtenerHistorial);
const reporte = vi.mocked(obtenerReporteAsignaciones);
const espacios = vi.mocked(obtenerEspacios);
const secciones = vi.mocked(obtenerSecciones);
const periodos = vi.mocked(obtenerPeriodos);

const UUID_AULA = '6f1c2a3b-4d5e-4f60-8a71-9b8c7d6e5f40';
const UUID_CORRIDA = '11111111-2222-4333-8444-555555555555';

const asignacion = (o: Partial<HistorialAsignacionDTO> = {}): HistorialAsignacionDTO => ({
  id: 'a1',
  seccionId: 's1',
  codigoCurso: 'IS101',
  nombreCurso: 'Algoritmos',
  codigoSeccion: '1',
  periodo: '2026-2',
  estado: 'HISTORICA',
  fechaAsignacion: '2026-10-01T10:00:00Z',
  corridaId: 'c1',
  motivoEscalamiento: null,
  espacios: [{ id: 'e1', identificador: 'Lab 03', pabellon: 'A', piso: 2 }],
  ...o,
});

const SECCION = 'Algoritmos · Grupo 1';

const montar = (pantalla: React.ReactElement) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>{pantalla}</ProveedorAvisos>
    </MemoryRouter>,
  );

/**
 * El rango de fechas se marca en un calendario: el primer día y el último del mes a la vista. El
 * calendario va en la capa `popover`, que la consulta por rol de jsdom no ve: se busca en el DOM.
 */
function marcarRango(primero: string, ultimo: string) {
  fireEvent.click(screen.getByRole('button', { name: /^Fechas:/ }));
  const panel = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Fechas"]')!;
  const dia = (n: string) =>
    [...panel.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === n)!;
  fireEvent.click(dia(primero));
  fireEvent.click(dia(ultimo));
}

describe('Historial de asignaciones y registro de actividad (Issue 4.32)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.rol = 'COORDINACION_ACADEMICA';
    periodos.mockResolvedValue({
      vigente: '2026-2',
      periodos: ['2026-2', '2026-1'],
      registrados: [],
    });
    vaciarCacheCarga();
    espacios.mockResolvedValue([
      {
        id: UUID_AULA,
        identificador: 'Aula 102',
        pabellon: 'C',
        piso: 3,
      } as EspacioAdminDTO,
    ]);
    historial.mockResolvedValue({ items: [asignacion()], total: 1, pagina: 1, limite: 50 });
    auditoria.mockResolvedValue({
      items: [
        {
          id: 'au1',
          tipoEvento: 'ASIGNACION',
          detalle: 'Asignación automática exitosa',
          fechaHora: '2026-10-01T10:00:00Z',
          asignacionId: 'a1',
          alertaId: null,
          seccion: {
            id: 's1',
            codigoCurso: 'IS101',
            codigoSeccion: '1',
            nombreCurso: 'Algoritmos',
          },
        },
      ],
      total: 1,
      pagina: 1,
      limite: 50,
    });
  });

  it('muestra el historial de asignaciones con su aula y su estado', async () => {
    montar(<AuditoriaAdmin />);

    expect((await screen.findAllByText(SECCION)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Reemplazada').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Lab 03/).length).toBeGreaterThan(0);
  });

  it('agrupa por corrida con un resumen legible y sin mostrar su identificador', async () => {
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);

    expect(
      screen.getByRole('heading', { level: 3, name: /^Asignación automática del .* · 1 asignada/ }),
    ).toBeVisible();
    expect(screen.queryByText('c1')).not.toBeInTheDocument();
  });

  it('parte del periodo vigente y deja elegir todos los periodos (Issue 4.43)', async () => {
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);

    expect(desplegable('Periodo')).toHaveTextContent('2026-2 (vigente)');
    expect(historial).toHaveBeenCalledWith(expect.objectContaining({ periodo: '2026-2' }));

    elegirEnDesplegable('Periodo', 'Todos los periodos');
    await waitFor(() =>
      expect(historial).toHaveBeenLastCalledWith(expect.objectContaining({ periodo: undefined })),
    );
    expect(desplegable('Periodo')).toHaveTextContent('Todos los periodos');
  });

  it('filtra el historial por periodo y estado', async () => {
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);

    elegirEnDesplegable('Periodo', '2026-1');
    await waitFor(() =>
      expect(historial).toHaveBeenCalledWith(expect.objectContaining({ periodo: '2026-1' })),
    );

    elegirEnDesplegable('Estado', 'En revisión');
    await waitFor(() =>
      expect(historial).toHaveBeenCalledWith(
        expect.objectContaining({ periodo: '2026-1', estado: 'ESCALADA' }),
      ),
    );
  });

  it('pagina el historial con el total real y vuelve a la página 1 al filtrar (Issue 4.39)', async () => {
    historial.mockResolvedValue({ items: [asignacion()], total: 120, pagina: 1, limite: 50 });
    montar(<AuditoriaAdmin />);
    await waitFor(() =>
      expect(historial).toHaveBeenCalledWith(expect.objectContaining({ pagina: 1, limite: 50 })),
    );
    expect(await screen.findByText('120 asignaciones')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await waitFor(() =>
      expect(historial).toHaveBeenCalledWith(expect.objectContaining({ pagina: 2, limite: 50 })),
    );

    elegirEnDesplegable('Estado', 'En revisión');
    await waitFor(() =>
      expect(historial).toHaveBeenLastCalledWith(
        expect.objectContaining({ pagina: 1, estado: 'ESCALADA' }),
      ),
    );
  });

  it('muestra el estado vacío cuando no hay historial', async () => {
    historial.mockResolvedValue({ items: [], total: 0, pagina: 1, limite: 50 });
    montar(<AuditoriaAdmin />);

    expect(await screen.findByText('Sin asignaciones registradas')).toBeInTheDocument();
  });

  it('busca una sección y muestra solo sus registros (Issue 4.46)', async () => {
    secciones.mockResolvedValue({
      items: [
        {
          id: 's1',
          codigoCurso: 'IS101',
          nombreCurso: 'Algoritmos',
          codigoSeccion: '1',
          periodo: '2026-2',
        },
      ],
      total: 1,
      pagina: 1,
      limite: 8,
    } as unknown as ListadoSeccionesDTO);
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);

    fireEvent.change(screen.getByLabelText('Sección o curso'), { target: { value: 'IS1' } });
    await waitFor(() =>
      expect(secciones).toHaveBeenCalledWith(expect.objectContaining({ q: 'IS1' })),
    );
    fireEvent.click(
      within(await screen.findByRole('list', { name: 'Secciones encontradas' })).getByRole(
        'button',
        { name: new RegExp(SECCION) },
      ),
    );

    await waitFor(() =>
      expect(historial).toHaveBeenCalledWith(expect.objectContaining({ seccionId: 's1' })),
    );
    expect(screen.getByRole('button', { name: /Quitar filtro Sección/ })).toBeInTheDocument();
  });

  it('filtra el historial por un rango de fechas (Issue 4.46)', async () => {
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);

    // La asignación es del 1 de octubre: un rango del mes a la vista la deja fuera.
    marcarRango('5', '10');
    expect(await screen.findByText('Sin coincidencias')).toBeInTheDocument();
  });

  it('avisa que el filtro de fechas solo alcanza a la página visible cuando hay más páginas', async () => {
    historial.mockResolvedValue({ items: [asignacion()], total: 120, pagina: 1, limite: 50 });
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);
    expect(screen.queryByText(/El filtro de fechas se aplica solo/)).toBeNull();

    marcarRango('5', '10');
    expect(
      await screen.findByText(/El filtro de fechas se aplica solo a las 1 asignaciones/),
    ).toBeVisible();
  });

  it('al abrir una sección muestra su línea de tiempo (Issue 4.46)', async () => {
    historial.mockImplementation(async (filtros) =>
      filtros?.seccionId
        ? {
            items: [
              asignacion({
                id: 'a3',
                estado: 'VIGENTE',
                fechaAsignacion: '2026-10-03T10:00:00Z',
                corridaId: 'c2',
                espacios: [{ id: 'e2', identificador: 'Lab 05', pabellon: 'A', piso: 3 }],
              }),
              asignacion(),
            ],
            total: 2,
            pagina: 1,
            limite: 200,
          }
        : { items: [asignacion()], total: 1, pagina: 1, limite: 50 },
    );
    montar(<AuditoriaAdmin />);
    await screen.findAllByText(SECCION);

    fireEvent.click(screen.getByRole('button', { name: `Ver el detalle de ${SECCION}` }));
    const linea = await screen.findByRole('list', { name: 'Línea de tiempo de la sección' });
    const pasos = within(linea).getAllByRole('listitem');
    // La más reciente va primero y es la que rige ahora.
    expect(pasos[0]).toHaveTextContent(/Reasignada a Lab 05/);
    expect(pasos[0]).toHaveTextContent('Ahora');
    expect(pasos[1]).toHaveTextContent(/Asignada a Lab 03/);
  });

  describe('registro de actividad', () => {
    it('lista lo que pasó con su sección y filtra por tipo de evento', async () => {
      montar(<AuditoriaAdmin vista="auditoria" />);

      const tabla = await screen.findByRole('list', { name: 'Registro de actividad' });
      expect(within(tabla).getAllByText(SECCION).length).toBeGreaterThan(0);

      elegirEnDesplegable('Tipo de evento', 'Alerta resuelta');
      await waitFor(() =>
        expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'ALERTA' })),
      );
    });

    it('pagina el registro y reinicia la página al cambiar el filtro (Issue 4.39)', async () => {
      auditoria.mockResolvedValue({ items: [], total: 75, pagina: 1, limite: 50 });
      montar(<AuditoriaAdmin vista="auditoria" />);
      await waitFor(() =>
        expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ pagina: 1, limite: 50 })),
      );

      fireEvent.click(await screen.findByRole('button', { name: 'Página siguiente' }));
      await waitFor(() =>
        expect(auditoria).toHaveBeenCalledWith(expect.objectContaining({ pagina: 2, limite: 50 })),
      );

      elegirEnDesplegable('Tipo de evento', 'Alerta resuelta');
      await waitFor(() =>
        expect(auditoria).toHaveBeenLastCalledWith(
          expect.objectContaining({ pagina: 1, tipo: 'ALERTA' }),
        ),
      );
    });

    it('muestra el estado vacío', async () => {
      auditoria.mockResolvedValue({ items: [], total: 0, pagina: 1, limite: 50 });
      montar(<AuditoriaAdmin vista="auditoria" />);
      expect(await screen.findByText('Sin actividad registrada')).toBeInTheDocument();
    });

    it('cuenta cada registro como una frase con el aula y su ubicación, sin UUID (Issue 4.49)', async () => {
      auditoria.mockResolvedValue({
        items: [
          {
            id: 'au2',
            tipoEvento: 'ASIGNACION',
            detalle: `[Origen: MANUAL] Corrida Batch [${UUID_CORRIDA}] - Asignada a: [${UUID_AULA}]`,
            fechaHora: '2026-10-12T15:32:00Z',
            asignacionId: 'a1',
            alertaId: null,
            seccion: { id: 's1', codigoCurso: 'CC-101', codigoSeccion: '1', nombreCurso: 'Intro' },
          },
        ],
        total: 1,
        pagina: 1,
        limite: 50,
      });
      montar(<AuditoriaAdmin vista="auditoria" />);

      expect(
        (await screen.findAllByText(/^Intro · Grupo 1 pasó a Aula 102/)).length,
      ).toBeGreaterThan(0);
      expect(screen.getAllByText(/^Asignación automática del /).length).toBeGreaterThan(0);
      expect(screen.queryByText(new RegExp(UUID_AULA))).toBeNull();
      expect(screen.queryByText(new RegExp(UUID_CORRIDA))).toBeNull();
    });

    it('envía el rango de fechas al servidor', async () => {
      montar(<AuditoriaAdmin vista="auditoria" />);
      await screen.findByRole('list', { name: 'Registro de actividad' });

      marcarRango('5', '10');
      await waitFor(() =>
        expect(auditoria).toHaveBeenLastCalledWith(
          expect.objectContaining({ desde: expect.any(String), hasta: expect.any(String) }),
        ),
      );
    });

    it('avisa si el registro no se puede cargar', async () => {
      auditoria.mockRejectedValue(new Error('sin red'));
      montar(<AuditoriaAdmin vista="auditoria" />);
      expect(await screen.findByRole('alert')).toBeInTheDocument();
    });

    it('para Jefatura es su Historial: solo los eventos de los laboratorios', async () => {
      auth.rol = 'JEFATURA_LABORATORIOS';
      montar(<AuditoriaAdmin />);

      expect(await screen.findByRole('heading', { name: 'Historial' })).toBeInTheDocument();
      await waitFor(() =>
        expect(auditoria).toHaveBeenCalledWith(
          expect.objectContaining({ tipos: expect.any(String) }),
        ),
      );
      expect(historial).not.toHaveBeenCalled();
    });
  });
});

describe('Informe de salones (Issue 4.33)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.rol = 'COORDINACION_ACADEMICA';
    periodos.mockResolvedValue({
      vigente: '2026-2',
      periodos: ['2026-2', '2026-1'],
      registrados: [],
    });
    vaciarCacheCarga();
    reporte.mockResolvedValue({
      periodo: '2026-2',
      generadoEn: '2026-10-20T10:00:00Z',
      secciones: [
        {
          codigoCurso: 'IS101',
          nombreCurso: 'Algoritmos',
          codigoSeccion: '1',
          tipoEspacioRequerido: 'LABORATORIO',
          docente: 'Dra. García',
          aula: { identificador: 'Lab 03', pabellon: 'A', piso: 2 },
          sinAula: false,
          horarios: ['Lunes 08:00–10:00'],
          alumnosMatriculados: 30,
          softwareRequerido: ['Docker 24.0'],
        },
        {
          codigoCurso: 'IS202',
          nombreCurso: 'Bases de datos',
          codigoSeccion: '2',
          tipoEspacioRequerido: 'AULA_TEORICA',
          docente: null,
          aula: null,
          sinAula: true,
          horarios: [],
          alumnosMatriculados: 20,
          softwareRequerido: [],
        },
      ],
      totales: {
        secciones: 2,
        asignadas: 1,
        sinAula: 1,
        aulasDistintas: 1,
        alumnos: 50,
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const cuadro = () => screen.findByRole('list', { name: 'Cuadro de asignación de aulas' });

  it('arma el cuadro con las secciones, su aula y el software que piden', async () => {
    montar(<ReporteSalones />);

    const tabla = within(await cuadro());
    expect(tabla.getByText('Algoritmos')).toBeInTheDocument();
    expect(tabla.getAllByText(/Lab 03/).length).toBeGreaterThan(0);
    expect(tabla.getByText('A · piso 2')).toBeInTheDocument();
    expect(tabla.getByText('Software: Docker 24.0')).toBeInTheDocument();
    expect(tabla.getByText('Lunes 08:00–10:00')).toBeInTheDocument();
  });

  it('avisa de las secciones que todavía no tienen aula y deja verlas solas', async () => {
    montar(<ReporteSalones />);

    // Cada fila es una clase: la teoría y el laboratorio de un grupo van por separado.
    expect(await screen.findByText(/1 clase todavía no tiene aula/)).toBeInTheDocument();
    expect(screen.getAllByText('Sin aula').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Ver la clase' }));
    const tabla = within(await cuadro());
    expect(tabla.queryByText('Algoritmos')).toBeNull();
    expect(tabla.getByText('Bases de datos')).toBeInTheDocument();
  });

  it('muestra las cifras del cuadro', async () => {
    montar(<ReporteSalones />);
    await cuadro();

    expect(screen.getByText(/generado el/)).toBeInTheDocument();
    const cifras = screen.getByText('aula usada').closest('ul')!;
    expect(cifras).toHaveTextContent(/2\s*secciones/);
    expect(cifras).toHaveTextContent(/1\s*clase con aula/);
    expect(cifras).toHaveTextContent(/1\s*clase sin aula/);
    expect(cifras).toHaveTextContent(/1\s*aula usada/);
    expect(cifras).toHaveTextContent(/50\s*alumnos/);
  });

  it('descarga el PDF del periodo desde «Descargar»', async () => {
    vi.mocked(descargarInformePdf).mockResolvedValue(new Blob(['%PDF']));
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:x'),
      revokeObjectURL: vi.fn(),
    });
    montar(<ReporteSalones />);
    await cuadro();

    fireEvent.click(screen.getByRole('button', { name: /^Descargar/ }));
    fireEvent.click(screen.getByRole('button', { name: /^PDF/ }));
    await waitFor(() => expect(descargarInformePdf).toHaveBeenCalledWith('2026-2'));
  });

  it('muestra el estado vacío con su acción si el periodo no tiene secciones (Issue 4.57)', async () => {
    reporte.mockResolvedValue({
      periodo: '2026-2',
      generadoEn: '2026-10-20T10:00:00Z',
      secciones: [],
      totales: { secciones: 0, asignadas: 0, sinAula: 0, aulasDistintas: 0, alumnos: 0 },
    });
    montar(<ReporteSalones />);

    expect(await screen.findByText('No hay secciones en este periodo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Datos académicos' })).toHaveAttribute(
      'href',
      '/admin/carga',
    );
    expect(screen.queryByRole('list', { name: 'Cuadro de asignación de aulas' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Descargar/ })).toBeDisabled();
  });

  it('trata el 404 «sin periodo» como estado vacío, no como error (Issue 4.57)', async () => {
    reporte.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { success: false, message: 'No hay periodo' } },
    });
    montar(<ReporteSalones />);

    expect(await screen.findByText('No hay secciones en este periodo')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('avisa si el informe no se puede cargar', async () => {
    reporte.mockRejectedValue(new Error('sin red'));
    montar(<ReporteSalones />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
