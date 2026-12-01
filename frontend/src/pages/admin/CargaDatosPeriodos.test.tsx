import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CargaDatos from './CargaDatos';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { ejecutarCorrida, obtenerPeriodos } from '../../services/admin';
import {
  deshacerImportacion,
  obtenerEstadoPeriodo,
  obtenerHistorialImportaciones,
  obtenerImportacion,
} from '../../services/importaciones';
import type {
  EstadoPeriodoDTO,
  LoteImportacionDTO,
  PeriodoListadoDTO,
  ResultadoDeshacerDTO,
} from '../../types/admin';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'COORDINACION_ACADEMICA' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', async (original) => ({
  ...(await original<typeof import('../../services/admin')>()),
  obtenerPeriodos: vi.fn(),
  ejecutarCorrida: vi.fn(),
  activarPeriodo: vi.fn().mockResolvedValue({}),
  registrarPeriodo: vi.fn(),
}));
vi.mock('../../services/importaciones', async (original) => ({
  ...(await original<typeof import('../../services/importaciones')>()),
  obtenerHistorialImportaciones: vi.fn(),
  obtenerImportacion: vi.fn(),
  deshacerImportacion: vi.fn(),
  obtenerEstadoPeriodo: vi.fn(),
}));

// Los asistentes tienen sus propias pruebas: aquí solo importa cómo los maneja la página.
vi.mock('../../components/admin/importacion/AsistenteImportacion', () => ({
  AsistenteImportacion: (p: {
    tipo: string | null;
    periodoVigente: string | null;
    onCerrar: () => void;
    onImportado: () => void;
    onVerHistorial: () => void;
    onDeshacer: (id: string) => void;
  }) =>
    p.tipo ? (
      <div role="dialog" aria-label={`Asistente ${p.tipo}`}>
        <p>periodo {String(p.periodoVigente)}</p>
        <button type="button" onClick={p.onImportado}>
          importado
        </button>
        <button type="button" onClick={p.onVerHistorial}>
          ver historial
        </button>
        <button type="button" onClick={() => p.onDeshacer('lote-9')}>
          deshacer desde asistente
        </button>
        <button type="button" onClick={p.onCerrar}>
          cerrar asistente
        </button>
      </div>
    ) : null,
}));
const asistenteSimulado =
  (nombre: string) =>
  ({
    abierto,
    onCerrar,
    onVerHistorial,
    onDeshacer,
  }: {
    abierto: boolean;
    onCerrar: () => void;
    onVerHistorial: () => void;
    onDeshacer: (id: string) => void;
  }) =>
    abierto ? (
      <div role="dialog" aria-label={nombre}>
        <button type="button" onClick={onVerHistorial}>
          {nombre}: historial
        </button>
        <button type="button" onClick={() => onDeshacer('lote-9')}>
          {nombre}: deshacer
        </button>
        <button type="button" onClick={onCerrar}>
          {nombre}: cerrar
        </button>
      </div>
    ) : null;
vi.mock('../../components/admin/importacion/AsistentePdfSum', () => ({
  AsistentePdfSum: (p: never) => asistenteSimulado('Reporte SUM')(p),
}));
vi.mock('../../components/admin/importacion/AsistenteLibroExcel', () => ({
  AsistenteLibroExcel: (p: never) => asistenteSimulado('Libro')(p),
}));
vi.mock('../../components/admin/importacion/AsistentePdfMatriculas', () => ({
  AsistentePdfMatriculas: (p: never) => asistenteSimulado('Matrículas PDF')(p),
}));

const estadoPeriodo = vi.mocked(obtenerEstadoPeriodo);
const historial = vi.mocked(obtenerHistorialImportaciones);
const periodos = vi.mocked(obtenerPeriodos);
const corrida = vi.mocked(ejecutarCorrida);
const deshacer = vi.mocked(deshacerImportacion);

const periodo = (codigo: string, estado: PeriodoListadoDTO['estado'], listo = true) =>
  ({
    codigo,
    fechaInicio: null,
    fechaFin: null,
    estado,
    conteos: { secciones: 30, horarios: 60, matriculas: 900 },
    listo,
  }) as PeriodoListadoDTO;

const ESTADO: EstadoPeriodoDTO = {
  periodo: '2026-2',
  estadoPeriodo: 'VIGENTE',
  conteos: {
    cursos: 12,
    secciones: 30,
    seccionesInactivas: 0,
    seccionesSinHorario: 0,
    seccionesSinDocente: 0,
    seccionesSinMatriculas: 0,
    laboratoriosSinSoftware: 0,
    horarios: 60,
    docentes: 15,
    docentesSinCuenta: 0,
    alumnos: 400,
    matriculas: 900,
  },
  datos: {
    'cursos-secciones': { cargado: true, cantidad: 30 },
    horarios: { cargado: true, cantidad: 60 },
    matriculas: { cargado: true, cantidad: 900 },
    docentes: { cargado: true, cantidad: 15 },
  },
  avisos: [],
  ultimaImportacion: null,
  listoParaAsignar: true,
};

const LOTE = {
  id: 'lote-1',
  tipo: 'horarios',
  fecha: '2026-11-20T15:00:00.000Z',
  cuenta: { id: 'c1', nombre: 'COORDINACION' },
  resultado: 'EXITOSA',
  filasRecibidas: 2,
  filasAceptadas: 2,
  filasRechazadas: 0,
  cuentasCreadas: 0,
  modo: 'agregar',
  origen: 'csv',
  nombreArchivo: 'horarios.csv',
  periodo: '2026-2',
  resumen: { horariosNuevos: 2 },
  cantidadErrores: 0,
  sePuedeDeshacer: true,
  motivoNoDeshacer: null,
  deshecho: null,
} as unknown as LoteImportacionDTO;

const montar = (ruta = '/admin/carga') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <ProveedorAvisos>
        <CargaDatos />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

const menuImportar = async () =>
  fireEvent.click(await screen.findByRole('button', { name: /^Importar/ }));

/** El botón existe antes de que cargue el estado, pero deshabilitado: se espera a que sirva. */
const botonAsignarListo = async () => {
  const boton = await screen.findByRole('button', { name: 'Asignar aulas' });
  await waitFor(() => expect(boton).toBeEnabled());
  return boton;
};

describe('Datos académicos: periodos, asistentes y deshacer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    periodos.mockResolvedValue({
      vigente: '2026-2',
      periodos: ['2026-2'],
      registrados: [periodo('2026-2', 'VIGENTE')],
    });
    estadoPeriodo.mockResolvedValue(ESTADO);
    historial.mockResolvedValue({ lotes: [LOTE], total: 1, pagina: 1, porPagina: 100 });
    corrida.mockResolvedValue({ asignadas: 3, mantenidas: 20, escaladas: 1 } as never);
    vi.mocked(obtenerImportacion).mockResolvedValue({
      ...LOTE,
      errores: [],
      deshacerOmitidos: [],
    } as never);
  });

  describe('periodos', () => {
    it('ordena los periodos: primero el vigente y luego los demás por código descendente', async () => {
      periodos.mockResolvedValue({
        vigente: '2026-2',
        periodos: [],
        registrados: [
          periodo('2025-1', 'CERRADO'),
          periodo('2026-1', 'CONCLUIDO'),
          periodo('2027-1', 'EN_PREPARACION'),
          periodo('2026-2', 'VIGENTE'),
          periodo('2025-2', 'CERRADO'),
        ],
      });
      montar();
      const selector = await screen.findByRole('combobox', { name: /^Periodo/ });
      expect(selector).toHaveTextContent('2026-2');
      fireEvent.click(selector);
      const opciones = (await screen.findAllByRole('option')).map((o) => o.textContent ?? '');
      expect(opciones.findIndex((t) => t.includes('2026-2'))).toBeLessThan(
        opciones.findIndex((t) => t.includes('2027-1')),
      );
      expect(opciones.findIndex((t) => t.includes('2025-2'))).toBeLessThan(
        opciones.findIndex((t) => t.includes('2025-1')),
      );
    });

    it('sin periodo vigente usa el primero registrado', async () => {
      periodos.mockResolvedValue({
        vigente: null,
        periodos: [],
        registrados: [periodo('2027-1', 'EN_PREPARACION', false)],
      });
      montar();
      expect(await screen.findByRole('combobox', { name: /^Periodo/ })).toHaveTextContent('2027-1');
      expect(estadoPeriodo).toHaveBeenCalledWith('2027-1');
    });

    it('registrar un periodo lo elige y vuelve a pedir la lista', async () => {
      const { registrarPeriodo } = await import('../../services/admin');
      vi.mocked(registrarPeriodo).mockResolvedValue({ codigo: '2027-1' } as never);
      montar();
      await screen.findByRole('combobox', { name: /^Periodo/ });
      fireEvent.click(screen.getByRole('button', { name: 'Más acciones de periodos' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Registrar periodo' }));
      const dialogo = await screen.findByRole('dialog', { name: 'Registrar periodo' });
      fireEvent.change(within(dialogo).getByRole('textbox', { name: /Código/ }), {
        target: { value: '2027-1' },
      });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Registrar periodo' }));
      await waitFor(() => expect(periodos).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Registrar periodo' })).toBeNull(),
      );
    });

    it('activar un periodo en preparación pide confirmación y lo activa', async () => {
      const { activarPeriodo } = await import('../../services/admin');
      periodos.mockResolvedValue({
        vigente: '2026-2',
        periodos: [],
        registrados: [periodo('2026-2', 'VIGENTE'), periodo('2027-1', 'EN_PREPARACION')],
      });
      montar();
      const selector = await screen.findByRole('combobox', { name: /^Periodo/ });
      fireEvent.click(selector);
      fireEvent.click(await screen.findByRole('option', { name: /2027-1/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Activar 2027-1' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Activar' }));
      await waitFor(() => expect(activarPeriodo).toHaveBeenCalledWith('2027-1'));
      await waitFor(() => expect(periodos).toHaveBeenCalledTimes(2));
    });
  });

  describe('enlace #periodos', () => {
    it('enfoca la tarjeta del periodo cuando el historial ya cargó', async () => {
      montar('/admin/carga#periodos');
      await screen.findByRole('list', { name: 'Importaciones' });
      await waitFor(() => expect(document.getElementById('periodos')).toBe(document.activeElement));
    });
  });

  describe('asignar aulas', () => {
    it('confirma, corre la asignación y avisa el resultado', async () => {
      montar();
      fireEvent.click(await botonAsignarListo());
      const dialogo = await screen.findByRole('alertdialog', {
        name: '¿Asignar las aulas del periodo?',
      });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar aulas' }));
      await waitFor(() => expect(corrida).toHaveBeenCalledTimes(1));
      expect(
        await screen.findByText(/Aulas asignadas: 3 secciones con aula nueva/),
      ).toBeInTheDocument();
      await waitFor(() => expect(estadoPeriodo).toHaveBeenCalledTimes(2));
    });

    it('cancelar no corre nada', async () => {
      montar();
      fireEvent.click(await botonAsignarListo());
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
      expect(corrida).not.toHaveBeenCalled();
    });

    it('si falla no recarga el estado', async () => {
      corrida.mockRejectedValue(new Error('falló'));
      montar();
      fireEvent.click(await botonAsignarListo());
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar aulas' }));
      await waitFor(() => expect(corrida).toHaveBeenCalled());
      expect(estadoPeriodo).toHaveBeenCalledTimes(1);
    });
  });

  describe('asistentes', () => {
    it('el asistente de una tabla importa al periodo vigente, recarga y puede ir al historial', async () => {
      montar();
      await menuImportar();
      fireEvent.click(screen.getByRole('button', { name: /^Horarios/ }));
      const dialogo = await screen.findByRole('dialog', { name: 'Asistente horarios' });
      expect(within(dialogo).getByText('periodo 2026-2')).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'importado' }));
      await waitFor(() => expect(historial).toHaveBeenCalledTimes(2));
      fireEvent.click(within(dialogo).getByRole('button', { name: 'ver historial' }));
      expect(screen.queryByRole('dialog', { name: 'Asistente horarios' })).toBeNull();
    });

    it('cerrar el asistente lo descarta', async () => {
      montar();
      await menuImportar();
      fireEvent.click(screen.getByRole('button', { name: /^Horarios/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'cerrar asistente' }));
      expect(screen.queryByRole('dialog', { name: 'Asistente horarios' })).toBeNull();
    });

    it('un periodo cerrado importa al vigente', async () => {
      periodos.mockResolvedValue({
        vigente: '2026-2',
        periodos: [],
        registrados: [periodo('2026-2', 'VIGENTE'), periodo('2025-2', 'CERRADO')],
      });
      montar('/admin/carga#carga-horarios');
      const dialogo = await screen.findByRole('dialog', { name: 'Asistente horarios' });
      expect(within(dialogo).getByText('periodo 2026-2')).toBeInTheDocument();
    });

    it.each([
      ['Reporte del SUM (PDF)', 'Reporte SUM'],
      ['Libro de carga (Excel)', 'Libro'],
      ['Alumnos matriculados (PDF)', 'Matrículas PDF'],
    ])('“%s” abre su asistente y se puede cerrar o ir al historial', async (opcion, nombre) => {
      montar();
      await menuImportar();
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(opcion.replace(/[()]/g, '\\$&')) }),
      );
      fireEvent.click(await screen.findByRole('button', { name: `${nombre}: historial` }));
      expect(screen.queryByRole('dialog', { name: nombre })).toBeNull();

      await menuImportar();
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(opcion.replace(/[()]/g, '\\$&')) }),
      );
      fireEvent.click(await screen.findByRole('button', { name: `${nombre}: cerrar` }));
      expect(screen.queryByRole('dialog', { name: nombre })).toBeNull();
    });

    it.each([
      ['Reporte del SUM (PDF)', 'Reporte SUM'],
      ['Libro de carga (Excel)', 'Libro'],
      ['Alumnos matriculados (PDF)', 'Matrículas PDF'],
    ])('“%s”: “Deshacer” cierra el asistente y pide confirmar', async (opcion, nombre) => {
      montar();
      await menuImportar();
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(opcion.replace(/[()]/g, '\\$&')) }),
      );
      fireEvent.click(await screen.findByRole('button', { name: `${nombre}: deshacer` }));
      expect(
        await screen.findByRole('alertdialog', { name: '¿Deshacer esta importación?' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: nombre })).toBeNull();
    });

    it('el asistente de una tabla también puede pedir deshacer', async () => {
      montar();
      await menuImportar();
      fireEvent.click(screen.getByRole('button', { name: /^Horarios/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'deshacer desde asistente' }));
      expect(
        await screen.findByRole('alertdialog', { name: '¿Deshacer esta importación?' }),
      ).toBeInTheDocument();
    });
  });

  describe('guía de carga', () => {
    async function abrirGuia() {
      await menuImportar();
      fireEvent.click(screen.getByRole('button', { name: 'Plantillas y guía' }));
      return screen.findByRole('dialog', { name: 'Plantillas y guía' });
    }

    it('desde la guía se abre el asistente de una tabla', async () => {
      montar();
      const guia = await abrirGuia();
      fireEvent.click(within(guia).getByRole('button', { name: 'Horarios' }));
      expect(await screen.findByRole('dialog', { name: 'Asistente horarios' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Plantillas y guía' })).toBeNull();
    });

    it('desde la guía se abre el reporte del SUM o el libro', async () => {
      montar();
      let guia = await abrirGuia();
      const botones = within(guia)
        .getAllByRole('button')
        .filter((b) => /PDF|Excel|libro|reporte/i.test(b.textContent ?? ''));
      expect(botones.length).toBeGreaterThan(0);
      fireEvent.click(botones[0]);
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Reporte SUM' }) ??
            screen.queryByRole('dialog', { name: 'Libro' }),
        ).not.toBeNull(),
      );
      guia = screen.queryByRole('dialog', { name: 'Plantillas y guía' }) as HTMLElement;
      expect(guia).toBeNull();
    });
  });

  describe('deshacer', () => {
    const deshecho = (o: Partial<ResultadoDeshacerDTO> = {}): ResultadoDeshacerDTO => ({
      lote: { ...LOTE, deshecho: { fecha: '2026-11-21T15:00:00.000Z', cuenta: null } },
      revertidos: { horarios: 2 },
      omitidos: [],
      requiereAsignacion: false,
      ...o,
    });

    async function pedirDeshacer() {
      const tabla = await screen.findByRole('list', { name: 'Importaciones' });
      fireEvent.click(
        within(tabla).getByRole('button', { name: /^Ver el detalle de la importación/ }),
      );
      fireEvent.click(await within(tabla).findByRole('button', { name: 'Deshacer' }));
      return screen.findByRole('alertdialog', { name: '¿Deshacer esta importación?' });
    }

    it('el diálogo describe el lote y Cancelar no deshace nada', async () => {
      montar();
      const dialogo = await pedirDeshacer();
      expect(within(dialogo).getByText(/Horarios del/)).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/ }));
      expect(deshacer).not.toHaveBeenCalled();
    });

    it('si cambió algo después, lista lo que se dejó como estaba y ofrece reasignar aulas', async () => {
      deshacer.mockResolvedValue(
        deshecho({
          omitidos: ['Sección A', 'Sección B'],
          requiereAsignacion: true,
        }),
      );
      montar();
      const dialogo = await pedirDeshacer();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Deshacer' }));
      expect(await screen.findByText(/2 datos se dejaron como estaban/)).toBeInTheDocument();
      expect(screen.getByText('Sección A')).toBeInTheDocument();
      expect(screen.getByText(/Conviene volver a asignar las aulas/)).toBeInTheDocument();

      // El del panel del periodo va antes; el del aviso de “Deshacer”, al final.
      fireEvent.click(screen.getAllByRole('button', { name: 'Asignar aulas' }).at(-1)!);
      expect(
        await screen.findByRole('alertdialog', { name: '¿Asignar las aulas del periodo?' }),
      ).toBeInTheDocument();
    });

    it('si falla cierra el diálogo y no muestra el resultado', async () => {
      deshacer.mockRejectedValue(new Error('falló'));
      montar();
      const dialogo = await pedirDeshacer();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Deshacer' }));
      await waitFor(() => expect(deshacer).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(screen.queryByText(/Se deshizo la importación/)).toBeNull();
    });
  });
});
