import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  explorarEspacios,
  obtenerHorarioDocente,
  obtenerMisIncidencias,
  reportarIncidencia,
} from '../../services/docente';
import { horarioDocente, incidencia } from '../../test/fixtures/docente';
import { esperarSinViolacionesGraves } from '../../test/axe';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';
import InicioDocentePage from './InicioDocentePage';
import HorarioDocentePage from './HorarioDocentePage';
import EspaciosDocentePage from './EspaciosDocentePage';
import IncidenciasDocentePage from './IncidenciasDocentePage';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'DOCENTE' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/docente', () => ({
  CLAVE_HORARIO_DOCENTE: 'docente:horario',
  CLAVE_INCIDENCIAS_DOCENTE: 'docente:incidencias',
  obtenerHorarioDocente: vi.fn(),
  explorarEspacios: vi.fn(),
  obtenerEstadoLaboratorio: vi.fn(),
  reportarIncidencia: vi.fn(),
  obtenerMisIncidencias: vi.fn(),
  obtenerHorarioEspacio: vi.fn(),
  obtenerImagenIncidenciaDocente: vi.fn(),
  subirImagenIncidencia: vi.fn(),
  obtenerMapaOcupacionDocente: vi.fn().mockResolvedValue({ espacios: [] }),
  obtenerFichaEspacio: vi.fn(),
}));
// Issue 3.61: el inicio también muestra la declaración de accesibilidad del docente.
vi.mock('../../services/accesibilidad', () => ({
  obtenerAccesibilidadDocente: vi
    .fn()
    .mockResolvedValue({ aprobada: false, vigenteHasta: null, solicitud: null }),
  declararAccesibilidadDocente: vi.fn(),
}));

const horario = vi.mocked(obtenerHorarioDocente);
const explorar = vi.mocked(explorarEspacios);
const reportar = vi.mocked(reportarIncidencia);
const misIncidencias = vi.mocked(obtenerMisIncidencias);

/** Lunes 09:30 (hora local): IS101 está en curso hasta las 10:00. */
const LUNES_930 = new Date(2026, 10, 9, 9, 30);

/** El formulario va en un modal que se abre con «Reportar incidencia». */
async function abrirFormulario() {
  fireEvent.click(await screen.findByRole('button', { name: 'Reportar incidencia' }));
  return screen.findByRole('button', { name: 'Enviar reporte' });
}

const montar = (nodo: React.ReactNode) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>{nodo}</ProveedorAvisos>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vaciarCacheCarga();
  horario.mockResolvedValue(horarioDocente());
  misIncidencias.mockResolvedValue([]);
});

describe('Inicio del docente (Issue 7.8)', () => {
  it('muestra la clase de ahora con su cuenta regresiva', async () => {
    montar(<InicioDocentePage ahora={LUNES_930} />);
    const tarjeta = await screen.findByRole('region', { name: 'Tu clase de ahora' });
    expect(await within(tarjeta).findByText('Algoritmos')).toBeInTheDocument();
    expect(within(tarjeta).getByText(/^En curso/)).toBeInTheDocument();
    expect(within(tarjeta).getByText(/Termina en 30 min/)).toBeInTheDocument();
  });

  it('muestra las cifras del periodo y la barra de navegación del portal', async () => {
    montar(<InicioDocentePage ahora={LUNES_930} />);
    const periodo = await screen.findByRole('region', { name: 'Tu periodo' });
    // Teoría y laboratorio del mismo grupo son una sola sección.
    expect(within(periodo).getByText('secciones')).toBeInTheDocument();
    expect(within(periodo).getByText('alumnos')).toBeInTheDocument();
    expect(within(periodo).getByText('33')).toBeInTheDocument(); // alumnos distintos
    const nav = screen.getByRole('navigation', { name: 'Navegación del portal docente' });
    expect(within(nav).getByRole('link', { name: 'Horario' })).toHaveAttribute(
      'href',
      '/docente/horario',
    );
    expect(within(nav).getByRole('link', { name: 'Incidencias' })).toHaveAttribute(
      'href',
      '/docente/incidencias',
    );
  });

  it('lista el resto de las clases de hoy y la semana de un vistazo', async () => {
    montar(<InicioDocentePage ahora={LUNES_930} />);
    const hoy = await screen.findByRole('region', { name: 'El resto de tu día' });
    expect(within(hoy).getByText('Bases de datos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lunes, hoy, 2 clases' })).toBeInTheDocument();
  });

  it('si el horario falla muestra el error con «Reintentar»', async () => {
    horario.mockRejectedValue(new Error('Sin conexión'));
    montar(<InicioDocentePage ahora={LUNES_930} />);
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });
});

describe('Aviso de cambio de aula (Issue 7.18)', () => {
  const cambio = {
    id: 'asg-nueva',
    seccionId: 'sec-1',
    codigoCurso: 'IS101',
    nombreCurso: 'Algoritmos',
    codigoSeccion: '1-LAB',
    tipoEspacioRequerido: 'LABORATORIO' as const,
    fecha: '2026-11-08T15:00:00.000Z',
    espaciosAnteriores: [
      { identificador: 'L-204', tipo: 'LABORATORIO' as const, pabellon: 'L', piso: 2 },
    ],
    espaciosNuevos: [
      { identificador: 'L-301', tipo: 'LABORATORIO' as const, pabellon: 'L', piso: 3 },
    ],
  };

  beforeEach(() => window.localStorage.clear());

  it('muestra el aula anterior y la nueva, y se cierra con «Entendido»', async () => {
    horario.mockResolvedValue(horarioDocente({ cambiosDeAula: [cambio] }));
    montar(<InicioDocentePage ahora={LUNES_930} />);

    const aviso = await screen.findByRole('region', { name: 'Cambio de aula' });
    expect(within(aviso).getByText('Algoritmos')).toBeInTheDocument();
    expect(within(aviso).getByText(/Grupo 1 · Laboratorio/)).toBeInTheDocument();
    expect(within(aviso).getByText(/L-204 · Pabellón L, piso 2/)).toBeInTheDocument();
    expect(within(aviso).getByText(/L-301 · Pabellón L, piso 3/)).toBeInTheDocument();

    fireEvent.click(within(aviso).getByRole('button', { name: /Entendido/ }));
    expect(screen.queryByRole('region', { name: 'Cambio de aula' })).toBeNull();
  });

  it('no vuelve a mostrar un aviso ya leído', async () => {
    window.localStorage.setItem('saie:docente:cambiosAulaVistos', JSON.stringify(['asg-nueva']));
    horario.mockResolvedValue(horarioDocente({ cambiosDeAula: [cambio] }));
    montar(<HorarioDocentePage ahora={LUNES_930} />);

    await screen.findByRole('heading', { name: 'Mi horario' });
    expect(screen.queryByRole('region', { name: 'Cambio de aula' })).toBeNull();
  });

  it('sin cambios no muestra nada', async () => {
    montar(<InicioDocentePage ahora={LUNES_930} />);
    await screen.findByRole('region', { name: 'Tu clase de ahora' });
    expect(screen.queryByRole('region', { name: /Cambios? de aula/ })).toBeNull();
  });
});

describe('Horario del docente (Issue 7.8)', () => {
  it('alterna entre la vista de día y la de semana', async () => {
    montar(<HorarioDocentePage ahora={LUNES_930} />);
    expect((await screen.findAllByText(/Algoritmos/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('button', { name: 'Semana' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('lista las clases del día con su grupo, horario y espacio', async () => {
    montar(<HorarioDocentePage ahora={LUNES_930} />);
    expect(await screen.findByRole('heading', { name: 'Algoritmos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bases de datos' })).toBeInTheDocument();
    expect(screen.getByText('Grupo 1 · IS101')).toBeInTheDocument();
    expect(screen.getByText('Grupo 2 · IS202')).toBeInTheDocument();
    expect(screen.getByText('L-204')).toBeInTheDocument();
    expect(screen.getByText('A-101')).toBeInTheDocument();
  });
});

describe('Mapa del docente (Issue 7.9)', () => {
  it('ofrece explorar espacios o ver cómo llegar, y empieza explorando', async () => {
    montar(<EspaciosDocentePage />);
    const modos = await screen.findByRole('radiogroup', { name: '¿Qué quieres hacer en el mapa?' });
    const explorarModo = within(modos).getByRole('radio', { name: /Explorar espacios/ });
    const ruta = within(modos).getByRole('radio', { name: /Cómo llegar/ });
    expect(explorarModo).toHaveAttribute('aria-checked', 'true');
    expect(ruta).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(ruta);
    expect(ruta).toHaveAttribute('aria-checked', 'true');
    expect(explorarModo).toHaveAttribute('aria-checked', 'false');
  });
});

describe('Reportar incidencia (Issue 7.10)', () => {
  it('exige tipo y descripción antes de habilitar el envío', async () => {
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    const enviar = await abrirFormulario();
    expect(enviar).toBeDisabled();

    elegirEnDesplegable('Tipo de incidencia', 'Equipo que no funciona');
    expect(enviar).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Descripción/), {
      target: { value: 'Las PCs 5 y 6 no encienden.' },
    });
    expect(enviar).toBeEnabled();
  });

  it('envía el reporte y muestra el identificador, la prioridad y la ubicación', async () => {
    reportar.mockResolvedValue({
      id: 'inc-1',
      identificadorSeguimiento: 'INC-1A2B3C4D',
      estado: 'PENDIENTE',
      fechaReporte: '2026-11-09T14:30:00Z',
      mensaje: 'Incidencia registrada',
    });
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    await abrirFormulario();
    elegirEnDesplegable('Tipo de incidencia', 'Falta software');
    elegirEnDesplegable('Prioridad', /^Alta/);
    fireEvent.change(screen.getByLabelText(/Descripción/), {
      target: { value: '  Falta Docker en todas las PCs.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));

    const confirmacion = await screen.findByRole('status', { name: 'Incidencia registrada' });
    expect(reportar).toHaveBeenCalledWith({
      asignacionId: 'asg-1',
      espacioId: 'esp-l204',
      tipo: 'SOFTWARE_FALTANTE',
      prioridad: 'ALTA',
      descripcion: 'Falta Docker en todas las PCs.',
      evidencia: undefined,
    });
    expect(within(confirmacion).getByText('INC-1A2B3C4D')).toBeInTheDocument();
    expect(within(confirmacion).getByText('Prioridad alta')).toBeInTheDocument();
    expect(within(confirmacion).getByText(/^L-204 · .+, piso 2$/)).toBeInTheDocument();
  });

  it('al cambiar de clase ofrece el espacio de esa clase', async () => {
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    await abrirFormulario();
    elegirEnDesplegable('Clase afectada', /^Bases de datos · Grupo 2/);
    expect(desplegable('Espacio')).toHaveTextContent(/A-101|Aula 101/);
  });

  it('sin clases asignadas explica por qué no puede reportar', async () => {
    horario.mockResolvedValue(horarioDocente({ asignacionesActivas: [] }));
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reportar incidencia' }));
    expect(await screen.findByText('No tienes clases con aula asignada')).toBeInTheDocument();
  });
});

describe('Mis incidencias (Issue 7.14)', () => {
  it('lista el código, el espacio, la clase y el estado de cada incidencia', async () => {
    misIncidencias.mockResolvedValue([
      incidencia({ id: 'inc-1', identificadorSeguimiento: 'INC-AAAA1111' }),
      incidencia({
        id: 'inc-2',
        identificadorSeguimiento: 'INC-BBBB2222',
        estado: 'RESUELTA',
        comentarioCierre: 'Se reemplazaron las PCs 5 y 6.',
        fechaCierre: '2026-11-03T15:00:00Z',
      }),
    ]);
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);

    const seccion = await screen.findByRole('region', { name: 'Mis incidencias' });
    expect(await within(seccion).findByText('INC-AAAA1111')).toBeInTheDocument();
    expect(within(seccion).getByText('INC-BBBB2222')).toBeInTheDocument();
    expect(within(seccion).getByText('Pendiente')).toBeInTheDocument();
    expect(within(seccion).getByText('Resuelta')).toBeInTheDocument();
    expect(within(seccion).getAllByText(/L-204/).length).toBeGreaterThan(0);
    // La clase y el comentario de cierre están en el detalle de cada fila, que se abre aparte.
    fireEvent.click(
      within(seccion).getByRole('button', { name: /^Ver el detalle de INC-AAAA1111/ }),
    );
    expect(await screen.findByText('Algoritmos · Grupo 1')).toBeInTheDocument();
    fireEvent.click(
      within(seccion).getByRole('button', { name: /^Ver el detalle de INC-BBBB2222/ }),
    );
    expect(await screen.findByText('Se reemplazaron las PCs 5 y 6.')).toBeInTheDocument();
  });

  it('sin incidencias muestra el estado vacío', async () => {
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    expect(await screen.findByText('Aún no has reportado incidencias')).toBeInTheDocument();
  });

  it('si la consulta falla muestra solo el error, sin el estado vacío', async () => {
    misIncidencias.mockRejectedValue(new Error('Error de servidor'));
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    const seccion = await screen.findByRole('region', { name: 'Mis incidencias' });
    await waitFor(() => expect(within(seccion).getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByText('Aún no has reportado incidencias')).not.toBeInTheDocument();
  });

  it('tras reportar una incidencia vuelve a consultar la lista', async () => {
    reportar.mockResolvedValue({
      id: 'inc-1',
      identificadorSeguimiento: 'INC-1A2B3C4D',
      estado: 'PENDIENTE',
      fechaReporte: '2026-11-09T14:30:00Z',
      mensaje: 'Incidencia registrada',
    });
    montar(<IncidenciasDocentePage ahora={LUNES_930} />);
    await abrirFormulario();
    await waitFor(() => expect(misIncidencias).toHaveBeenCalledTimes(1));
    elegirEnDesplegable('Tipo de incidencia', 'Otro problema');
    fireEvent.change(screen.getByLabelText(/Descripción/), {
      target: { value: 'El proyector no enciende.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));

    await screen.findByRole('status', { name: 'Incidencia registrada' });
    await waitFor(() => expect(misIncidencias).toHaveBeenCalledTimes(2));
  });
});

describe('Accesibilidad del portal docente con axe', () => {
  it('las cuatro pantallas no tienen violaciones de accesibilidad grave', async () => {
    explorar.mockResolvedValue({
      franja: { diaSemana: 'LUNES', horaInicio: '09:30', horaFin: '09:31' },
      espacios: [],
    });
    const pantallas = [
      {
        nombre: 'InicioDocentePage',
        nodo: <InicioDocentePage ahora={LUNES_930} />,
        texto: 'Algoritmos',
      },
      {
        nombre: 'HorarioDocentePage',
        nodo: <HorarioDocentePage ahora={LUNES_930} />,
        texto: 'Algoritmos',
      },
      {
        nombre: 'EspaciosDocentePage',
        nodo: <EspaciosDocentePage />,
        texto: 'Explorar espacios',
      },
      {
        nombre: 'IncidenciasDocentePage',
        nodo: <IncidenciasDocentePage ahora={LUNES_930} />,
        texto: 'Reportar incidencia',
      },
    ];
    for (const p of pantallas) {
      const { container, unmount } = montar(p.nodo);
      await screen.findAllByText(p.texto);
      await esperarSinViolacionesGraves(container, { nombre: p.nombre });
      unmount();
    }
  });
});
