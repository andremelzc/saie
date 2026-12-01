import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { obtenerLaboratoriosConEstado } from '../../services/admin';
import type { LaboratorioConEstadoDTO } from '../../services/admin';
import { esperarSinViolacionesGraves } from '../../test/axe';
import { elegirEnDesplegable } from '../../test/desplegable';
import LaboratoriosAdminPage from './LaboratoriosAdminPage';

let rol = 'JEFATURA_LABORATORIOS';
vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', () => ({
  CLAVE_LABORATORIOS_ESTADO: 'laboratorios-estado',
  obtenerLaboratoriosConEstado: vi.fn(),
}));

const laboratorios = vi.mocked(obtenerLaboratoriosConEstado);

const montar = (nodo: React.ReactNode) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>{nodo}</ProveedorAvisos>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vaciarCacheCarga();
});

const lab = (o: Partial<LaboratorioConEstadoDTO>): LaboratorioConEstadoDTO => ({
  id: 'l1',
  identificador: 'Lab 04',
  tipo: 'LABORATORIO',
  pabellon: 'Nuevo Pabellón',
  piso: 2,
  aforoNominal: 30,
  softwareInstalado: [{ id: 's1', nombre: 'Python', version: '3.12' }],
  pcsMalogradas: 3,
  habilitado: true,
  descripcionUso: null,
  contiguos: [],
  camposEditables: [],
  estado: 'ALERTA_ACTIVA',
  capacidadReal: 27,
  asignacion: null,
  alertas: [{ id: 'al1', tipo: 'SOFTWARE', motivo: 'Falta Docker 24' }],
  ...o,
});

describe('Listado de laboratorios (Issue 4.16)', () => {
  beforeEach(() => {
    rol = 'JEFATURA_LABORATORIOS';
    laboratorios.mockResolvedValue([
      lab({}),
      lab({
        id: 'l2',
        identificador: 'Lab 01',
        piso: 3,
        estado: 'DISPONIBLE',
        pcsMalogradas: 0,
        capacidadReal: 25,
        aforoNominal: 25,
        alertas: [],
      }),
      lab({ id: 'l3', identificador: 'Lab 02', estado: 'OCUPADO', alertas: [] }),
    ]);
  });

  /** Cada laboratorio es una fila desplegable; su nombre está en el botón «Ver el detalle de …». */
  const filas = async () =>
    within(await screen.findByRole('list', { name: 'Laboratorios' })).queryAllByRole('listitem');
  const nombres = async () =>
    (await filas()).map((f) =>
      within(f)
        .getByRole('button', { name: /^Ver el detalle de / })
        .getAttribute('aria-label')!
        .replace('Ver el detalle de ', ''),
    );

  it('muestra los puestos, los equipos fuera de servicio y el estado de cada laboratorio', async () => {
    montar(<LaboratoriosAdminPage />);
    const lab04 = (await filas()).find((f) =>
      within(f).queryByRole('button', { name: 'Ver el detalle de Lab 04 · Nuevo' }),
    )!;
    expect(lab04).toHaveTextContent('30');
    expect(lab04).toHaveTextContent('3 fuera de servicio');
    expect(lab04).toHaveTextContent('1 programa');
    expect(within(lab04).getByText('Con alerta')).toBeInTheDocument();
    // Jefatura edita sus laboratorios con el lápiz de la fila.
    expect(
      within(lab04).getByRole('button', { name: 'Editar Lab 04 · Nuevo' }),
    ).toBeInTheDocument();
  });

  it('filtra por piso y por estado', async () => {
    montar(<LaboratoriosAdminPage />);
    expect(await filas()).toHaveLength(3);
    elegirEnDesplegable('Piso', 'Piso 3');
    expect(await nombres()).toEqual(['Lab 01 · Nuevo']);
    elegirEnDesplegable('Piso', 'Todos los pisos');
    elegirEnDesplegable('Estado', /^Con alerta/);
    expect(await nombres()).toEqual(['Lab 04 · Nuevo']);
    elegirEnDesplegable('Estado', /^Libres ahora/);
    expect(await nombres()).toEqual(['Lab 01 · Nuevo']);
  });

  it('busca por nombre y permite limpiar los filtros', async () => {
    montar(<LaboratoriosAdminPage />);
    await filas();
    fireEvent.change(screen.getByLabelText('Buscar laboratorio'), { target: { value: 'lab 02' } });
    await waitFor(async () => expect(await filas()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    await waitFor(async () => expect(await filas()).toHaveLength(3));
  });

  it('no tiene violaciones de accesibilidad grave', async () => {
    const { container } = montar(<LaboratoriosAdminPage />);
    await filas();
    await esperarSinViolacionesGraves(container, { nombre: 'LaboratoriosAdminPage' });
  });
});
