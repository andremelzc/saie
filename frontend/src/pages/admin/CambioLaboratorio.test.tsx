import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CambioLaboratorio from './CambioLaboratorio';
import {
  guardarCambioLaboratorio,
  obtenerCatalogoActivo,
  obtenerIncidencias,
  obtenerLaboratorios,
  simularCambioLaboratorio,
} from '../../services/admin';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import type { EspacioAdminDTO } from '../../types/admin';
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
const catalogo = vi.mocked(obtenerCatalogoActivo);
const guardar = vi.mocked(guardarCambioLaboratorio);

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

const GUARDADO = { cambioRegistrado: true, alertas: [], reasignadas: [] };

const montar = (ruta = '/admin/laboratorio') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <CambioLaboratorio />
    </MemoryRouter>,
  );

/** El desplegable se habilita cuando llega la lista de laboratorios. */
const esperarLaboratorios = () => waitFor(() => expect(desplegable('Laboratorio')).toBeEnabled());

async function montarYElegir() {
  montar();
  await esperarLaboratorios();
  elegirEnDesplegable('Laboratorio', /LAB-301/);
}

const botonGuardar = () => screen.getByRole('button', { name: 'Guardar cambios' });
const irAPcs = () => fireEvent.click(screen.getByRole('tab', { name: /^PCs/ }));
const campoPcs = () => screen.getByLabelText(/Número total de PCs/);

describe('Formulario de cambio de laboratorio (Issue 4.19)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    labs.mockResolvedValue([lab]);
    catalogo.mockResolvedValue({
      items: [
        { id: 's1', nombre: 'MATLAB', version: 'R2024a', activo: true },
        { id: 's2', nombre: 'Python', version: '', activo: true },
      ],
      total: 2,
      page: 1,
      limit: 100,
    });
    vi.mocked(obtenerIncidencias).mockResolvedValue([]);
    // Sin la simulación del efecto se puede guardar igual.
    vi.mocked(simularCambioLaboratorio).mockRejectedValue(new Error('sin simulación'));
  });

  it('deshabilita los controles hasta elegir un laboratorio y explica por qué', async () => {
    montar();
    await esperarLaboratorios();

    expect(botonGuardar()).toBeDisabled();
    expect(screen.getByRole('tab', { name: /^Software/ })).toBeDisabled();
    expect(screen.getByRole('tab', { name: /^PCs/ })).toBeDisabled();
    expect(screen.getByText('El software y las PCs se guardan juntos.')).toBeInTheDocument();
    expect(screen.getByText('Elige un laboratorio primero.')).toBeInTheDocument();
  });

  it('precarga software instalado y PCs fuera de servicio del laboratorio elegido', async () => {
    await montarYElegir();
    expect(
      screen.getByText('Capacidad 30 · 2 PCs fuera de servicio registradas'),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText(/MATLAB/)).toBeChecked();
    expect(screen.getByLabelText(/Python/)).not.toBeChecked();

    irAPcs();
    expect(campoPcs()).toHaveValue(2);
  });

  it('guarda la selección de software con el botón único', async () => {
    guardar.mockResolvedValue(GUARDADO);
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    fireEvent.click(screen.getByLabelText(/MATLAB/));
    expect(screen.getByText(/cambios? sin guardar/)).toBeInTheDocument();

    fireEvent.click(botonGuardar());

    expect(await screen.findByText('Cambios guardados: software.')).toBeInTheDocument();
    expect(guardar).toHaveBeenCalledWith('l1', { softwareIds: ['s2'] });
    await waitFor(() => expect(labs).toHaveBeenCalledTimes(2));
  });

  it('guarda software y PCs juntos en una sola acción', async () => {
    guardar.mockResolvedValue(GUARDADO);
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    irAPcs();
    fireEvent.change(campoPcs(), { target: { value: '5' } });

    fireEvent.click(botonGuardar());

    expect(await screen.findByText('Cambios guardados: software y PCs.')).toBeInTheDocument();
    expect(guardar).toHaveBeenCalledTimes(1);
    expect(guardar).toHaveBeenCalledWith('l1', { softwareIds: ['s1', 's2'], pcsMalogradas: 5 });
  });

  it('si el guardado falla no guarda nada y lo dice', async () => {
    guardar.mockRejectedValue(new Error('x'));
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    fireEvent.click(botonGuardar());
    expect(await screen.findByText(/No se guardó ningún cambio/)).toBeInTheDocument();
  });

  it('guarda el número de PCs fuera de servicio', async () => {
    guardar.mockResolvedValue(GUARDADO);
    await montarYElegir();
    irAPcs();
    fireEvent.change(campoPcs(), { target: { value: '5' } });
    fireEvent.click(botonGuardar());

    expect(await screen.findByText('Cambios guardados: PCs.')).toBeInTheDocument();
    expect(guardar).toHaveBeenCalledWith('l1', { pcsMalogradas: 5 });
  });

  it('rechaza valores de PCs inválidos', async () => {
    await montarYElegir();
    irAPcs();
    const input = campoPcs();

    fireEvent.change(input, { target: { value: '-1' } });
    expect(screen.getByText(/entero mayor o igual a 0/)).toBeInTheDocument();
    expect(botonGuardar()).toBeDisabled();

    fireEvent.change(input, { target: { value: '' } });
    expect(botonGuardar()).toBeDisabled();

    fireEvent.change(input, { target: { value: '1.5' } });
    expect(botonGuardar()).toBeDisabled();

    // AC-05: tampoco más PCs de las que tiene el laboratorio.
    fireEvent.change(input, { target: { value: '31' } });
    expect(botonGuardar()).toBeDisabled();

    fireEvent.change(input, { target: { value: '5' } });
    expect(botonGuardar()).toBeEnabled();
  });

  it('distingue «sin registrar» de 0 y permite registrar el valor', async () => {
    labs.mockResolvedValueOnce([{ ...lab, pcsMalogradas: null }]);
    labs.mockResolvedValue([{ ...lab, pcsMalogradas: 0 }]);
    guardar.mockResolvedValue(GUARDADO);
    await montarYElegir();

    expect(screen.getByText(/PCs fuera de servicio sin registrar/)).toBeInTheDocument();
    irAPcs();
    const input = campoPcs();
    expect(input).toHaveValue(null);
    expect(input).toHaveAttribute('placeholder', 'Sin registrar');
    expect(screen.getByText(/aún no tiene un valor registrado/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.click(botonGuardar());

    expect(await screen.findByText('Cambios guardados: PCs.')).toBeInTheDocument();
    expect(guardar).toHaveBeenCalledWith('l1', { pcsMalogradas: 0 });
  });

  it('borra el mensaje de éxito en cuanto se edita de nuevo', async () => {
    guardar.mockResolvedValue(GUARDADO);
    await montarYElegir();
    fireEvent.click(await screen.findByLabelText(/Python/));
    fireEvent.click(botonGuardar());
    await screen.findByText('Cambios guardados: software.');

    fireEvent.click(screen.getByLabelText(/MATLAB/));

    expect(screen.queryByText('Cambios guardados: software.')).toBeNull();
    expect(screen.getByText(/cambios? sin guardar/)).toBeInTheDocument();
  });

  it('busca en el catálogo de software y conserva el contador de seleccionados', async () => {
    await montarYElegir();
    fireEvent.change(await screen.findByLabelText('Buscar software'), {
      target: { value: 'python' },
    });

    expect(screen.getByLabelText(/Python/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/MATLAB/)).toBeNull();
    expect(screen.getByText(/de 2/)).toHaveTextContent('1 de 2 seleccionados');
  });

  it('muestra el error de carga de laboratorios y del catálogo', async () => {
    labs.mockRejectedValue(new Error('x'));
    catalogo.mockRejectedValue(new Error('y'));
    montar();
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(2));
  });

  it('avisa cuando no hay laboratorios ni software activo', async () => {
    labs.mockResolvedValue([]);
    catalogo.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
    montar();
    expect(await screen.findByText('No hay laboratorios registrados todavía.')).toBeInTheDocument();
    expect(await screen.findByText(/No hay software activo en el catálogo/)).toBeInTheDocument();
  });

  it('llega con el laboratorio elegido cuando la URL trae ?lab=', async () => {
    montar('/admin/laboratorio?lab=l1');
    await waitFor(() => expect(desplegable('Laboratorio')).toHaveTextContent(/LAB-301/));
    // Sin tocar nada no hay cambios que guardar.
    expect(botonGuardar()).toBeDisabled();
  });

  it('avisa de un ?lab= que no existe y deja el formulario sin laboratorio', async () => {
    montar('/admin/laboratorio?lab=otro');
    expect(
      await screen.findByText('No encontramos ese laboratorio; elige uno de la lista.'),
    ).toBeInTheDocument();
    expect(desplegable('Laboratorio')).toHaveTextContent('Selecciona un laboratorio');
  });
});
