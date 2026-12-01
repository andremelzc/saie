import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CambioLaboratorio, { EditorLaboratorio } from './CambioLaboratorio';
import {
  guardarCambioLaboratorio,
  obtenerCatalogoActivo,
  obtenerIncidencias,
  obtenerLaboratorios,
  simularCambioLaboratorio,
} from '../../services/admin';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import type { EspacioAdminDTO, SimulacionCambioLaboratorioDTO } from '../../types/admin';
import type { IncidenciaAdminDTO } from '../../types/docente';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'JEFATURA_LABORATORIOS' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', () => ({
  obtenerLaboratorios: vi.fn(),
  obtenerCatalogoActivo: vi.fn(),
  obtenerIncidencias: vi.fn(),
  guardarCambioLaboratorio: vi.fn(),
  simularCambioLaboratorio: vi.fn(),
}));

const labs = vi.mocked(obtenerLaboratorios);
const guardar = vi.mocked(guardarCambioLaboratorio);
const simular = vi.mocked(simularCambioLaboratorio);
const incidenciasMock = vi.mocked(obtenerIncidencias);

const lab: EspacioAdminDTO = {
  id: 'l1',
  identificador: 'LAB-301',
  tipo: 'LABORATORIO',
  pabellon: 'A',
  piso: 3,
  aforoNominal: 30,
  softwareInstalado: [{ id: 's1', nombre: 'MATLAB', version: 'R2024a' }],
  pcsMalogradas: 2,
  habilitado: true,
  descripcionUso: null,
  contiguos: [],
  camposEditables: [],
};

const afectada = (id: string, detalle: string) => ({
  asignacionId: id,
  seccionId: `sec-${id}`,
  codigoCurso: 'CS101',
  nombreCurso: 'Algoritmos',
  codigoSeccion: '1',
  detalle,
});

const simulacionVacia: SimulacionCambioLaboratorioDTO = {
  aforoActual: 28,
  aforoNuevo: 28,
  pierdenSoftware: [],
  sinLugar: [],
  podrianAsignarse: [],
  demandaPorSoftware: {},
};

const incidencia: IncidenciaAdminDTO = {
  id: 'i1',
  identificadorSeguimiento: 'INC-001',
  tipo: 'EQUIPO_NO_OPERATIVO',
  prioridad: 'MEDIA',
  estado: 'PENDIENTE',
  descripcion: 'PC 4 no enciende',
  evidencia: null,
  fechaReporte: '2026-11-01T10:00:00.000Z',
  comentarioCierre: null,
  fechaCierre: null,
  espacio: { id: 'l1', identificador: 'LAB-301', pabellon: 'A', piso: 3 },
  docente: { codigo: 'D1', nombre: 'PEREZ GOMEZ, ANA' },
  asignacion: { id: 'a1', codigoCurso: 'CS101', nombreCurso: 'Algoritmos', codigoSeccion: '1' },
};

const GUARDADO = { cambioRegistrado: true, alertas: [], reasignadas: [] };

const montar = (ruta = '/admin/laboratorio') =>
  render(
    <ProveedorAvisos>
      <MemoryRouter initialEntries={[ruta]}>
        <CambioLaboratorio />
      </MemoryRouter>
    </ProveedorAvisos>,
  );

const esperarLaboratorios = () => waitFor(() => expect(desplegable('Laboratorio')).toBeEnabled());

async function montarYElegir(ruta?: string) {
  montar(ruta);
  await esperarLaboratorios();
  elegirEnDesplegable('Laboratorio', /LAB-301/);
}

const botonGuardar = () => screen.getByRole('button', { name: 'Guardar cambios' });
const irAPcs = () => fireEvent.click(screen.getByRole('tab', { name: /^PCs/ }));

describe('Cambio de laboratorio: efecto, incidencias y atajos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    labs.mockResolvedValue([lab]);
    vi.mocked(obtenerCatalogoActivo).mockResolvedValue({
      items: [
        { id: 's1', nombre: 'MATLAB', version: 'R2024a', activo: true },
        { id: 's2', nombre: 'Python', version: '', activo: true },
      ],
      total: 2,
      page: 1,
      limit: 100,
    });
    incidenciasMock.mockResolvedValue([]);
    simular.mockResolvedValue(simulacionVacia);
  });

  it('avisa cuando la búsqueda no coincide con ningún programa', async () => {
    await montarYElegir();
    fireEvent.change(await screen.findByLabelText('Buscar software'), {
      target: { value: ' zzz ' },
    });
    expect(screen.getByText('No hay software que coincida con “zzz”.')).toBeInTheDocument();
  });

  it('filtra los programas por instalados y no instalados', async () => {
    await montarYElegir();
    await screen.findByLabelText(/MATLAB/);

    elegirEnDesplegable('Mostrar programas', 'Instalados');
    expect(screen.getByLabelText(/MATLAB/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Python/)).toBeNull();

    elegirEnDesplegable('Mostrar programas', 'No instalados');
    expect(screen.getByLabelText(/Python/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/MATLAB/)).toBeNull();
  });

  it('ajusta las PCs fuera de servicio con los botones + y −', async () => {
    await montarYElegir();
    irAPcs();
    const campo = screen.getByLabelText(/Número total de PCs/);

    fireEvent.click(screen.getByRole('button', { name: 'Una PC fuera de servicio más' }));
    expect(campo).toHaveValue(3);
    fireEvent.click(screen.getByRole('button', { name: 'Una PC fuera de servicio menos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Una PC fuera de servicio menos' }));
    expect(campo).toHaveValue(1);

    // No pasa del aforo del laboratorio.
    fireEvent.change(campo, { target: { value: '30' } });
    expect(screen.getByRole('button', { name: 'Una PC fuera de servicio más' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Una PC fuera de servicio menos' }));
    expect(campo).toHaveValue(29);
  });

  it('muestra la demanda por programa y el efecto previo, y guarda con el resumen completo', async () => {
    simular.mockResolvedValue({
      ...simulacionVacia,
      pierdenSoftware: [
        afectada('a1', 'Sección sin cupo: no tiene instalado: MATLAB'),
        afectada('a2', 'Otro motivo'),
      ],
      sinLugar: [afectada('a3', 'Capacidad real del bloque 1 < 14 alumnos matriculados')],
      podrianAsignarse: [
        { seccionId: 'x', codigoCurso: 'CS200', nombreCurso: 'Redes', codigoSeccion: '2' },
      ],
      demandaPorSoftware: { s1: 1, s2: 3 },
    });
    guardar.mockResolvedValue({
      cambioRegistrado: true,
      alertas: [
        { id: 'al1', tipo: 'X' },
        { id: 'al2', tipo: 'Y' },
      ],
      reasignadas: [
        {
          seccionId: 'r1',
          codigoCurso: 'CS300',
          nombreCurso: 'Datos',
          codigoSeccion: '1',
          estado: 'VIGENTE',
          espacios: ['LAB-301'],
          motivo: null,
        },
        {
          seccionId: 'r2',
          codigoCurso: 'CS301',
          nombreCurso: 'Bases',
          codigoSeccion: '1',
          estado: 'PENDIENTE',
          espacios: [],
          motivo: 'Sin lugar',
        },
        {
          seccionId: 'r3',
          codigoCurso: 'CS302',
          nombreCurso: 'Web',
          codigoSeccion: '1',
          estado: 'PENDIENTE',
          espacios: [],
          motivo: null,
        },
      ],
    });
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));

    expect(await screen.findByText('Lo pide 1 sección', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('Lo piden 3 secciones')).toBeInTheDocument();
    expect(screen.getByText(/pide MATLAB/)).toBeInTheDocument();
    expect(screen.getByText(/tiene 14 alumnos y quedarían 1 lugar/)).toBeInTheDocument();
    expect(screen.getByText(/Otro motivo/)).toBeInTheDocument();
    expect(screen.getByText(/se intentará asignar aquí/)).toBeInTheDocument();

    fireEvent.click(botonGuardar());
    const dialogo = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, guardar' }));

    expect(await screen.findByText(/Se generaron 2 alertas\./)).toBeInTheDocument();
    expect(screen.getByText(/quedó asignada a LAB-301\./)).toBeInTheDocument();
    expect(screen.getByText(/sigue en revisión: Sin lugar/)).toBeInTheDocument();
  });

  it('narra una sola alerta generada', async () => {
    guardar.mockResolvedValue({
      cambioRegistrado: true,
      alertas: [{ id: 'al1', tipo: 'X' }],
      reasignadas: [],
    });
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    await waitFor(() => expect(botonGuardar()).toBeEnabled());
    fireEvent.click(botonGuardar());
    expect(await screen.findByText(/Se generó 1 alerta\./)).toBeInTheDocument();
  });

  it('permite revisar el cambio en lugar de guardar cuando deja secciones sin lugar', async () => {
    simular.mockResolvedValue({
      ...simulacionVacia,
      sinLugar: [afectada('a3', 'Capacidad real del bloque 1 < 14 alumnos matriculados')],
    });
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    await screen.findByText(/sin lugar:/, {}, { timeout: 3000 });

    fireEvent.click(botonGuardar());
    const dialogo = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Revisar el cambio' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(guardar).not.toHaveBeenCalled();
  });

  it('cierra las incidencias marcadas al guardar, con su comentario', async () => {
    incidenciasMock.mockResolvedValue([incidencia]);
    guardar.mockResolvedValue(GUARDADO);
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));

    const casilla = await screen.findByRole('checkbox', { name: /PC 4 no enciende/ });
    fireEvent.click(casilla);
    expect(screen.getByLabelText('Comentario de cierre')).toBeInTheDocument();
    // Desmarcar y volver a marcar recorre las dos ramas.
    fireEvent.click(casilla);
    expect(screen.queryByLabelText('Comentario de cierre')).toBeNull();
    fireEvent.click(casilla);
    fireEvent.change(screen.getByLabelText('Comentario de cierre'), {
      target: { value: 'Repuesta la PC 4' },
    });

    await waitFor(() => expect(botonGuardar()).toBeEnabled());
    fireEvent.click(botonGuardar());

    expect(await screen.findByText(/Se cerró 1 incidencia\./)).toBeInTheDocument();
    expect(guardar).toHaveBeenCalledWith('l1', {
      softwareIds: ['s1', 's2'],
      cerrarIncidencias: { ids: ['i1'], comentario: 'Repuesta la PC 4' },
    });
  });

  it('marca y resalta los programas que llegan en ?marcar=', async () => {
    montar('/admin/laboratorio?lab=l1&marcar=s2');
    await waitFor(() => expect(desplegable('Laboratorio')).toHaveTextContent(/LAB-301/));
    expect(await screen.findByText('Para la sección en revisión')).toBeInTheDocument();
    expect(screen.getByLabelText(/Python/)).toBeChecked();
    expect(screen.getByLabelText(/MATLAB/)).toBeChecked();
  });

  it('descarta los cambios con Cancelar', async () => {
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    expect(screen.getByLabelText(/Python/)).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.getByLabelText(/Python/)).not.toBeChecked();
    expect(botonGuardar()).toBeDisabled();
  });

  it('el editor de un laboratorio concreto no muestra el selector', async () => {
    render(
      <ProveedorAvisos>
        <MemoryRouter>
          <EditorLaboratorio laboratorioId="l1" onCancelar={vi.fn()} onGuardado={vi.fn()} />
        </MemoryRouter>
      </ProveedorAvisos>,
    );
    expect(await screen.findByLabelText(/MATLAB/)).toBeChecked();
    expect(screen.queryByRole('combobox', { name: /^Laboratorio/ })).toBeNull();
  });
});
