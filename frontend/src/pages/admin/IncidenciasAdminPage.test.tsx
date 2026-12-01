import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  cerrarIncidencia,
  obtenerEspacio,
  obtenerImagenIncidencia,
  obtenerIncidencias,
} from '../../services/admin';
import { incidencia } from '../../test/fixtures/docente';
import IncidenciasAdminPage from './IncidenciasAdminPage';
import { esperarSinViolacionesGraves } from '../../test/axe';
import { elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'JEFATURA_LABORATORIOS' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', () => ({
  obtenerIncidencias: vi.fn(),
  cerrarIncidencia: vi.fn(),
  obtenerEspacio: vi.fn(),
  obtenerImagenIncidencia: vi.fn(),
}));

const listar = vi.mocked(obtenerIncidencias);
const cerrar = vi.mocked(cerrarIncidencia);
const espacio = vi.mocked(obtenerEspacio);

const montar = () =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <IncidenciasAdminPage />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

describe('Revisión de incidencias por Jefatura (Issues 7.11 y 7.12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    listar.mockResolvedValue([
      incidencia(),
      incidencia({
        id: 'inc-2',
        identificadorSeguimiento: 'INC-0000FFFF',
        tipo: 'SOFTWARE_FALTANTE',
        prioridad: 'BAJA',
      }),
    ]);
    espacio.mockResolvedValue({
      id: 'esp-l204',
      identificador: 'L-204',
      tipo: 'LABORATORIO',
      pabellon: 'Nuevo',
      piso: 2,
      aforoNominal: 30,
      softwareInstalado: [{ id: 's1', nombre: 'Python', version: '3.12' }],
      pcsMalogradas: 4,
      habilitado: true,
      descripcionUso: null,
      contiguos: [],
      camposEditables: [],
    });
  });

  /** Cada incidencia es una fila desplegable; el detalle se abre en la misma lista. */
  const abrirDetalle = async (codigo = 'INC-1A2B3C4D') =>
    fireEvent.click(
      await screen.findByRole('button', { name: `Ver el detalle de la incidencia ${codigo}` }),
    );

  /** El cierre va en un modal que se abre desde el detalle. */
  const abrirCierre = async () => {
    await abrirDetalle();
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar incidencia' }));
    return screen.findByRole('dialog', { name: /Cerrar incidencia/ });
  };

  it('lista las pendientes con su prioridad, tipo y espacio', async () => {
    montar();
    const lista = await screen.findByRole('list', { name: 'Incidencias' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    expect(within(lista).getByText('Prioridad alta')).toBeInTheDocument();
    expect(within(lista).getByText('Equipo que no funciona')).toBeInTheDocument();
    expect(within(lista).getAllByText(/L-204/).length).toBeGreaterThan(0);
    expect(listar).toHaveBeenCalledWith({ estado: 'PENDIENTE', prioridad: undefined });
  });

  it('muestra cómo está el laboratorio junto a la incidencia', async () => {
    montar();
    await abrirDetalle();
    expect(
      screen.getByText('Las PCs 5 y 6 no encienden.', { selector: 'blockquote' }),
    ).toBeInTheDocument();
    const lugar = (await screen.findByText('El laboratorio hoy')).closest('section')!;
    expect(lugar).toHaveTextContent('26 de 30 · 4 malogradas');
    expect(lugar).toHaveTextContent('Python 3.12');
    expect(espacio).toHaveBeenCalledWith('esp-l204');
  });

  it('muestra la foto adjunta en el detalle (Issue 7.19)', async () => {
    listar.mockResolvedValue([incidencia({ tieneImagen: true })]);
    vi.mocked(obtenerImagenIncidencia).mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    const crear = vi.fn(() => 'blob:foto');
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: vi.fn() });
    montar();

    await abrirDetalle();
    const foto = await screen.findByRole('img', { name: 'Foto de la incidencia INC-1A2B3C4D' });
    expect(foto).toHaveAttribute('src', 'blob:foto');
    expect(obtenerImagenIncidencia).toHaveBeenCalledWith('inc-1');
  });

  it('resolver exige un comentario y quita la incidencia sin recargar', async () => {
    cerrar.mockResolvedValue(
      incidencia({ estado: 'RESUELTA', comentarioCierre: 'Se cambiaron las fuentes.' }),
    );
    montar();
    const modal = await abrirCierre();
    const resolver = within(modal).getByRole('button', { name: 'Marcar como resuelta' });
    expect(resolver).toBeDisabled();

    fireEvent.change(within(modal).getByLabelText(/Comentario de cierre/), {
      target: { value: 'Se cambiaron las fuentes.' },
    });
    fireEvent.click(resolver);

    await waitFor(() =>
      expect(cerrar).toHaveBeenCalledWith('inc-1', {
        estado: 'RESUELTA',
        comentario: 'Se cambiaron las fuentes.',
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Ver el detalle de la incidencia INC-1A2B3C4D' }),
      ).toBeNull(),
    );
    expect(screen.getByText('1 incidencia')).toBeInTheDocument();
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('descartar pide escribir el código y envía el estado DESCARTADA', async () => {
    cerrar.mockResolvedValue(incidencia({ estado: 'DESCARTADA', comentarioCierre: 'Duplicada' }));
    montar();
    const modal = await abrirCierre();
    fireEvent.change(within(modal).getByLabelText(/Comentario de cierre/), {
      target: { value: 'Duplicada' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Descartar' }));

    const confirmar = await screen.findByRole('alertdialog');
    fireEvent.change(within(confirmar).getByLabelText(/Escribe/), {
      target: { value: 'INC-1A2B3C4D' },
    });
    fireEvent.click(within(confirmar).getByRole('button', { name: 'Descartar la incidencia' }));
    await waitFor(() =>
      expect(cerrar).toHaveBeenCalledWith('inc-1', {
        estado: 'DESCARTADA',
        comentario: 'Duplicada',
      }),
    );
  });

  it('si el cierre falla, avisa y deja la incidencia abierta', async () => {
    // 409 del backend: la incidencia ya estaba cerrada (Issue 7.6).
    cerrar.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: { success: false, message: 'La incidencia ya estaba cerrada' },
      },
    });
    montar();
    const modal = await abrirCierre();
    fireEvent.change(within(modal).getByLabelText(/Comentario de cierre/), {
      target: { value: 'Listo' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Marcar como resuelta' }));
    expect(await within(modal).findByText(/ya estaba cerrada/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Cerrar incidencia/ })).toBeInTheDocument();
  });

  it('filtra por estado y prioridad', async () => {
    montar();
    await screen.findByRole('list', { name: 'Incidencias' });
    listar.mockResolvedValue([]);
    elegirEnDesplegable('Estado', 'Resueltas');
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith({ estado: 'RESUELTA', prioridad: undefined }),
    );
    expect(await screen.findByText('Sin incidencias resueltas')).toBeInTheDocument();

    elegirEnDesplegable('Prioridad', 'Prioridad alta');
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith({ estado: 'RESUELTA', prioridad: 'ALTA' }),
    );
    expect(
      await screen.findByText('Ninguna incidencia coincide con los filtros.'),
    ).toBeInTheDocument();
  });

  it('la bandeja y el cierre no tienen violaciones de accesibilidad grave', async () => {
    const { container } = montar();
    await abrirDetalle();
    await screen.findByText('El laboratorio hoy');
    await esperarSinViolacionesGraves(container, { nombre: 'IncidenciasAdminPage' });
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar incidencia' }));
    await esperarSinViolacionesGraves(
      await screen.findByRole('dialog', { name: /Cerrar incidencia/ }),
      {
        nombre: 'IncidenciasAdminPage (cierre)',
      },
    );
  });
});
