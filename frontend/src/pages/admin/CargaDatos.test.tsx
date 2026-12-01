import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CargaDatos from './CargaDatos';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { ejecutarCorrida, obtenerPeriodos } from '../../services/admin';
import {
  deshacerImportacion,
  importarTabla,
  leerTablaImportacion,
  obtenerEstadoPeriodo,
  obtenerHistorialImportaciones,
  obtenerImportacion,
  obtenerVistaPreviaTabla,
} from '../../services/importaciones';
import type {
  EstadoPeriodoDTO,
  LoteImportacionDTO,
  ResultadoImportacionDTO,
  TablaImportacionDTO,
  VistaPreviaImportacionDTO,
} from '../../types/admin';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'COORDINACION_ACADEMICA' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', async (original) => ({
  ...(await original<typeof import('../../services/admin')>()),
  obtenerPeriodos: vi.fn(),
  ejecutarCorrida: vi.fn(),
}));
vi.mock('../../services/importaciones', async (original) => ({
  ...(await original<typeof import('../../services/importaciones')>()),
  leerTablaImportacion: vi.fn(),
  obtenerVistaPreviaTabla: vi.fn(),
  importarTabla: vi.fn(),
  obtenerHistorialImportaciones: vi.fn(),
  obtenerImportacion: vi.fn(),
  deshacerImportacion: vi.fn(),
  obtenerEstadoPeriodo: vi.fn(),
}));

const leer = vi.mocked(leerTablaImportacion);
const vistaPrevia = vi.mocked(obtenerVistaPreviaTabla);
const importar = vi.mocked(importarTabla);
const historial = vi.mocked(obtenerHistorialImportaciones);
const estadoPeriodo = vi.mocked(obtenerEstadoPeriodo);
const corrida = vi.mocked(ejecutarCorrida);

const ESTADO: EstadoPeriodoDTO = {
  periodo: '2026-2',
  estadoPeriodo: 'VIGENTE',
  conteos: {
    cursos: 12,
    secciones: 30,
    seccionesInactivas: 0,
    seccionesSinHorario: 0,
    seccionesSinDocente: 2,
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
  avisos: [
    {
      clave: 'sin-docente',
      mensaje: '2 secciones sin docente',
      cantidad: 2,
      bloquea: false,
      filtro: { pestana: 'secciones', valor: 'SIN_DOCENTE' },
    },
  ],
  ultimaImportacion: null,
  listoParaAsignar: true,
};

const LOTE: LoteImportacionDTO = {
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
};

/** El archivo leído en el servidor: dos filas con las columnas ya reconocidas. */
const TABLA: TablaImportacionDTO = {
  hojas: [],
  hoja: '',
  encabezados: ['seccion', 'dia', 'inicio', 'fin'],
  filas: [
    ['IS101-1', 'LUNES', '08:00', '10:00'],
    ['IS101-1', 'MIERCOLES', '08:00', '10:00'],
  ],
  campos: [
    { campo: 'seccion', etiqueta: 'Sección', requerido: true },
    { campo: 'dia', etiqueta: 'Día', requerido: true },
  ],
  columnasSugeridas: { seccion: 'seccion', dia: 'dia' },
  columnasRecordadas: false,
};

const VISTA: VistaPreviaImportacionDTO = {
  tipo: 'horarios',
  filasRecibidas: 2,
  errores: [],
  advertencias: [],
  cambios: { horariosNuevos: 2 },
  frases: [],
  retiros: [],
  filas: [
    { fila: 2, clave: 'IS101-1 · Lunes', estado: 'nueva', cambios: [] },
    { fila: 3, clave: 'IS101-1 · Miércoles', estado: 'nueva', cambios: [] },
  ],
  conteos: { nuevas: 2, conCambios: 0, sinCambios: 0, conErrores: 0, seRetiran: 0 },
};

const RESULTADO: ResultadoImportacionDTO = {
  tipo: 'horarios',
  filasRecibidas: 2,
  procesados: { bloques: 2 },
  errores: [],
  exitosa: true,
  asignacion: null,
  modo: 'agregar',
  loteId: 'lote-2',
};

const montar = (ruta = '/admin/carga') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <ProveedorAvisos>
        <CargaDatos />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

/** «Importar ▾» abre el menú; cada tipo abre su asistente. */
async function abrirAsistente(tipo: string) {
  fireEvent.click(await screen.findByRole('button', { name: /^Importar/ }));
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${tipo}`) }));
  return screen.findByRole('dialog', { name: new RegExp(`Importar ${tipo.toLowerCase()}`) });
}

function elegirArchivo(dialogo: HTMLElement, nombre = 'horarios.csv', contenido = 'a,b\n1,2') {
  const input = dialogo.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([contenido], nombre)] } });
}

describe('Datos académicos: estado del periodo e importaciones (A-02 a A-05, DA-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    vi.mocked(obtenerPeriodos).mockResolvedValue({
      vigente: '2026-2',
      periodos: ['2026-2'],
      registrados: [
        {
          codigo: '2026-2',
          fechaInicio: null,
          fechaFin: null,
          estado: 'VIGENTE',
          conteos: { secciones: 30, horarios: 60, matriculas: 900 },
          listo: true,
        },
      ],
    });
    estadoPeriodo.mockResolvedValue(ESTADO);
    historial.mockResolvedValue({ lotes: [LOTE], total: 1, pagina: 1, porPagina: 100 });
    leer.mockResolvedValue(TABLA);
    vistaPrevia.mockResolvedValue(VISTA);
    importar.mockResolvedValue(RESULTADO);
  });

  it('muestra el periodo vigente con sus cifras y lo que falta revisar', async () => {
    montar();
    expect(await screen.findByRole('combobox', { name: /^Periodo/ })).toHaveTextContent(
      'Periodo 2026-2',
    );
    expect(await screen.findByText('Vigente')).toBeInTheDocument();
    const falta = await screen.findByRole('list', { name: 'Lo que falta revisar' });
    expect(within(falta).getByText(/2 secciones sin docente/)).toBeInTheDocument();
    expect(estadoPeriodo).toHaveBeenCalledWith('2026-2');
  });

  it('asigna las aulas del periodo tras confirmarlo', async () => {
    corrida.mockResolvedValue({ asignadas: 3, mantenidas: 20, escaladas: 1 } as never);
    montar();
    const asignar = await screen.findByRole('button', { name: 'Asignar aulas' });
    await waitFor(() => expect(asignar).toBeEnabled());
    fireEvent.click(asignar);

    const dialogo = await screen.findByRole('alertdialog', {
      name: '¿Asignar las aulas del periodo?',
    });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar aulas' }));

    await waitFor(() => expect(corrida).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/Aulas asignadas: 3 secciones con aula nueva/),
    ).toBeInTheDocument();
  });

  it('lista las importaciones y dice cuando todavía no hay ninguna', async () => {
    const { unmount } = montar();
    const tabla = await screen.findByRole('list', { name: 'Importaciones' });
    expect(within(tabla).getAllByRole('listitem')).toHaveLength(1);
    expect(within(tabla).getByText('Horarios')).toBeInTheDocument();
    unmount();

    vaciarCacheCarga();
    historial.mockResolvedValue({ lotes: [], total: 0, pagina: 1, porPagina: 100 });
    montar();
    expect(await screen.findByText('Todavía no hay importaciones')).toBeInTheDocument();
  });

  it('importa un archivo en tres pasos: columnas, revisión y confirmación', async () => {
    montar();
    const dialogo = await abrirAsistente('Horarios');

    elegirArchivo(dialogo);
    expect(await within(dialogo).findByText(/2 filas leídas/)).toBeInTheDocument();
    expect(leer).toHaveBeenCalledWith('horarios', 'a,b\n1,2', undefined);

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Revisar cambios' }));
    await waitFor(() => expect(vistaPrevia).toHaveBeenCalledTimes(1));
    expect(vistaPrevia.mock.calls[0][1]).toMatchObject({
      tabla: { encabezados: TABLA.encabezados, filas: TABLA.filas },
      columnas: { seccion: 'seccion', dia: 'dia' },
      modo: 'agregar',
      origen: 'csv',
      nombreArchivo: 'horarios.csv',
    });

    fireEvent.click(await within(dialogo).findByRole('button', { name: 'Continuar' }));
    expect(within(dialogo).getByText(/Se crearán/)).toHaveTextContent(
      'Se crearán 2, se actualizarán 0.',
    );
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Importar' }));

    expect(await within(dialogo).findByText('Importación guardada.')).toBeInTheDocument();
    expect(importar).toHaveBeenCalledWith(
      'horarios',
      expect.any(Object),
      expect.any(Function),
      true,
    );
    // El resultado queda en Importaciones: la tabla se vuelve a pedir.
    await waitFor(() => expect(historial).toHaveBeenCalledTimes(2));
    expect(
      within(dialogo).getByRole('button', { name: 'Deshacer esta importación' }),
    ).toBeInTheDocument();
  });

  it('pide indicar las columnas obligatorias que no reconoció', async () => {
    leer.mockResolvedValue({ ...TABLA, columnasSugeridas: { seccion: 'seccion' } });
    montar();
    const dialogo = await abrirAsistente('Horarios');
    elegirArchivo(dialogo);

    await within(dialogo).findByText(/2 filas leídas/);
    expect(within(dialogo).getByRole('button', { name: 'Revisar cambios' })).toBeDisabled();
    expect(within(dialogo).getByText('Indica la columna de: Día.')).toBeInTheDocument();
  });

  it('rechaza un archivo que no es CSV ni Excel antes de enviarlo', async () => {
    montar();
    const dialogo = await abrirAsistente('Horarios');
    elegirArchivo(dialogo, 'horarios.pdf');

    expect(
      await within(dialogo).findByText('El archivo debe ser un CSV (.csv) o un Excel (.xlsx).'),
    ).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('no deja continuar mientras haya filas con errores', async () => {
    vistaPrevia.mockResolvedValue({
      ...VISTA,
      errores: ['Fila 3: el día no es válido'],
      filas: [
        { fila: 2, clave: 'IS101-1 · Lunes', estado: 'nueva', cambios: [] },
        {
          fila: 3,
          clave: 'IS101-1 · Mircoles',
          estado: 'con-errores',
          cambios: [],
          errores: ['El día no es válido'],
        },
      ],
      conteos: { nuevas: 1, conCambios: 0, sinCambios: 0, conErrores: 1, seRetiran: 0 },
    });
    montar();
    const dialogo = await abrirAsistente('Horarios');
    elegirArchivo(dialogo);
    await within(dialogo).findByText(/2 filas leídas/);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Revisar cambios' }));

    const continuar = await within(dialogo).findByRole('button', { name: 'Continuar' });
    expect(continuar).toBeDisabled();
    expect(
      within(dialogo).getByText('Corrige o excluye las filas con errores.'),
    ).toBeInTheDocument();
  });

  it('si la importación falla lo dice dentro del asistente', async () => {
    importar.mockRejectedValue(new Error('La importación falló. Revisa el archivo.'));
    montar();
    const dialogo = await abrirAsistente('Horarios');
    elegirArchivo(dialogo);
    await within(dialogo).findByText(/2 filas leídas/);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Revisar cambios' }));
    fireEvent.click(await within(dialogo).findByRole('button', { name: 'Continuar' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Importar' }));

    await waitFor(() => expect(importar).toHaveBeenCalledTimes(1));
    expect(within(dialogo).queryByText('Importación guardada.')).toBeNull();
    expect(within(dialogo).getByRole('button', { name: 'Importar' })).toBeInTheDocument();
  });

  it('un enlace #carga-<tipo> abre el asistente de ese tipo', async () => {
    montar('/admin/carga#carga-matriculas');
    expect(await screen.findByRole('dialog', { name: /Importar matrículas/ })).toBeInTheDocument();
  });

  it('deshace una importación desde su fila, tras confirmarlo', async () => {
    vi.mocked(obtenerImportacion).mockResolvedValue({
      ...LOTE,
      errores: [],
      deshacerOmitidos: [],
    });
    vi.mocked(deshacerImportacion).mockResolvedValue({
      lote: { ...LOTE, deshecho: { fecha: '2026-11-21T15:00:00.000Z', cuenta: null } },
      revertidos: { horarios: 2 },
      omitidos: [],
      requiereAsignacion: false,
    });
    montar();
    const tabla = await screen.findByRole('list', { name: 'Importaciones' });
    fireEvent.click(
      within(tabla).getByRole('button', { name: /^Ver el detalle de la importación/ }),
    );
    fireEvent.click(await within(tabla).findByRole('button', { name: 'Deshacer' }));

    const dialogo = await screen.findByRole('alertdialog', {
      name: '¿Deshacer esta importación?',
    });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Deshacer' }));

    await waitFor(() => expect(deshacerImportacion).toHaveBeenCalledWith('lote-1'));
    expect(await screen.findByText(/Se deshizo la importación de horarios/)).toBeInTheDocument();
  });

  it('abre las plantillas y la guía desde el menú de importar', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /^Importar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Plantillas y guía' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Plantillas y guía' });
    expect(within(dialogo).getByRole('tab', { name: 'Guía' })).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('tab', { name: 'Plantillas' }));
    expect(within(dialogo).getByRole('tab', { name: 'Plantillas' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
