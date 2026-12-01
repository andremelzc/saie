import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BuscarMejorAula } from './BuscarMejorAula';
import { ProveedorAvisos } from '../ui/Avisos';
import { buscarMejorAula } from '../../services/admin';
import type { ComparacionAsignacionDTO } from '../../types/admin';

vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  buscarMejorAula: vi.fn(),
}));

const buscar = vi.mocked(buscarMejorAula);

const espacio = (identificador: string, capacidad: number) => ({
  id: identificador,
  identificador,
  pabellon: 'Nuevo',
  piso: 2,
  capacidad,
});

const comparacion = (o: Partial<ComparacionAsignacionDTO> = {}): ComparacionAsignacionDTO =>
  ({
    alumnos: 30,
    mejora: true,
    antes: [espacio('Aula 301', 20), espacio('Aula 302', 20)],
    despues: [espacio('Aula 201', 35)],
    ...o,
  }) as ComparacionAsignacionDTO;

const montar = () => {
  const onAplicado = vi.fn();
  render(
    <ProveedorAvisos>
      <BuscarMejorAula seccionId="sec-1" onAplicado={onAplicado} />
    </ProveedorAvisos>,
  );
  return onAplicado;
};

const pulsarBuscar = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Buscar una mejor aula' }));

describe('BuscarMejorAula (F-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buscar.mockResolvedValue({ comparacion: comparacion() } as never);
  });

  it('empieza con el botón y su explicación, sin buscar nada', () => {
    montar();
    expect(screen.getByRole('button', { name: 'Buscar una mejor aula' })).toBeInTheDocument();
    expect(screen.getByText(/sin mover a las demás/)).toBeInTheDocument();
    expect(buscar).not.toHaveBeenCalled();
  });

  it('buscar corre el motor en modo de prueba y muestra el antes y la propuesta', async () => {
    montar();
    pulsarBuscar();
    expect(await screen.findByText('Propuesta')).toBeInTheDocument();
    expect(buscar).toHaveBeenCalledWith('sec-1', true);
    expect(screen.getByText('Hoy')).toBeInTheDocument();
    // Antes: dos espacios con 40 lugares; después: uno con 35.
    expect(screen.getByText(/2 espacios, 40 lugares para 30 alumnos/)).toBeInTheDocument();
    expect(screen.getByText(/1 espacio, 35 lugares para 30 alumnos/)).toBeInTheDocument();
  });

  it('si la sección no tenía aula, “Hoy” dice “Sin aula”', async () => {
    buscar.mockResolvedValue({ comparacion: comparacion({ antes: [] }) } as never);
    montar();
    pulsarBuscar();
    expect(await screen.findByText(/Sin aula \(0 espacios, 0 lugares/)).toBeInTheDocument();
  });

  it('si ya es la mejor posible lo dice y se puede cerrar', async () => {
    buscar.mockResolvedValue({ comparacion: comparacion({ mejora: false }) } as never);
    montar();
    pulsarBuscar();
    expect(
      await screen.findByText(/La asignación actual ya es la mejor posible/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.getByRole('button', { name: 'Buscar una mejor aula' })).toBeInTheDocument();
  });

  it('una respuesta sin comparación vuelve al inicio', async () => {
    buscar.mockResolvedValue({} as never);
    montar();
    pulsarBuscar();
    await waitFor(() => expect(buscar).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Buscar una mejor aula' })).toBeInTheDocument();
  });

  it('si la búsqueda falla se queda en el inicio', async () => {
    buscar.mockRejectedValue(new Error('falló'));
    montar();
    pulsarBuscar();
    await waitFor(() => expect(buscar).toHaveBeenCalled());
    expect(screen.queryByText('Propuesta')).toBeNull();
    expect(screen.getByRole('button', { name: 'Buscar una mejor aula' })).toBeInTheDocument();
  });

  it('Cancelar descarta la propuesta sin aplicar nada', async () => {
    montar();
    pulsarBuscar();
    await screen.findByText('Propuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Propuesta')).toBeNull();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('aplicar reasigna la sección y avisa a quien lo abrió', async () => {
    const onAplicado = montar();
    pulsarBuscar();
    await screen.findByText('Propuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(buscar).toHaveBeenLastCalledWith('sec-1', false));
    await waitFor(() => expect(onAplicado).toHaveBeenCalledTimes(1));
    expect(onAplicado.mock.calls[0][0]).toMatch(
      /^Sección reasignada a .*Aula 201.*Se avisó a los alumnos y al docente\.$/,
    );
    expect(screen.queryByText('Propuesta')).toBeNull();
  });

  it('si al aplicar ya no hay mejora, lo dice y no cambia nada', async () => {
    const onAplicado = montar();
    pulsarBuscar();
    await screen.findByText('Propuesta');
    buscar.mockResolvedValue({ comparacion: comparacion({ mejora: false }) } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() =>
      expect(onAplicado).toHaveBeenCalledWith(
        'La asignación actual ya es la mejor posible; no se cambió nada.',
      ),
    );
  });

  it('si falla al aplicar no avisa y conserva la propuesta', async () => {
    const onAplicado = montar();
    pulsarBuscar();
    await screen.findByText('Propuesta');
    buscar.mockRejectedValue(new Error('falló'));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(buscar).toHaveBeenCalledTimes(2));
    expect(onAplicado).not.toHaveBeenCalled();
    expect(screen.getByText('Propuesta')).toBeInTheDocument();
  });
});
