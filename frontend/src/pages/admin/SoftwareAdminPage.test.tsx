import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SoftwareAdminPage from './SoftwareAdminPage';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  cambiarEstadoSoftwareCatalogo,
  crearSoftwareCatalogo,
  editarSoftwareCatalogo,
  listarCatalogo,
} from '../../services/catalogoSoftware';
import type { SoftwareCatalogoDTO } from '../../types/catalogoSoftware';
import { admiteVersionMinima } from '../../utils/catalogoSoftware';
import { elegirEnDesplegable } from '../../test/desplegable';

// J-27: Jefatura administra el catálogo; Coordinación lo consulta.
let rol = 'JEFATURA_LABORATORIOS';
vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/catalogoSoftware', () => ({
  CLAVE_CATALOGO: 'catalogo-software',
  listarCatalogo: vi.fn(),
  crearSoftwareCatalogo: vi.fn(),
  editarSoftwareCatalogo: vi.fn(),
  cambiarEstadoSoftwareCatalogo: vi.fn(),
  obtenerUsoSoftware: vi.fn().mockResolvedValue({
    software: { id: 'sw1', nombre: 'Python', version: '3.12' },
    periodo: null,
    laboratorios: [],
    secciones: [],
  }),
}));

const listar = vi.mocked(listarCatalogo);
const crear = vi.mocked(crearSoftwareCatalogo);
const cambiarEstado = vi.mocked(cambiarEstadoSoftwareCatalogo);
const editar = vi.mocked(editarSoftwareCatalogo);

const sw = (o: Partial<SoftwareCatalogoDTO> = {}): SoftwareCatalogoDTO => ({
  id: 'sw1',
  nombre: 'Python',
  version: '3.12',
  categoria: 'LENGUAJE',
  tipoLicencia: 'LIBRE',
  descripcion: null,
  fabricante: 'PSF',
  activo: true,
  fechaCreacion: '2026-10-01T10:00:00Z',
  uso: { laboratorios: 2, secciones: 5 },
  ...o,
});

const montar = () =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <SoftwareAdminPage />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

describe('Catálogo de software (Issue 4.30)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    rol = 'JEFATURA_LABORATORIOS';
    listar.mockResolvedValue({ items: [sw()], total: 1, page: 1, limit: 50 });
  });

  it('lista el software con su categoría, licencia y uso', async () => {
    montar();
    expect((await screen.findAllByText('Python 3.12')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2 laboratorios · 5 secciones/).length).toBeGreaterThan(0);
    expect(listar).toHaveBeenCalledWith(expect.objectContaining({ activo: true }));
  });

  it('filtra por categoría y por estado (activo o de baja)', async () => {
    montar();
    await screen.findAllByText('Python 3.12');
    elegirEnDesplegable('Categoría', 'Entorno de desarrollo (IDE)');
    await waitFor(() =>
      expect(listar).toHaveBeenCalledWith(expect.objectContaining({ categoria: 'IDE' })),
    );
    elegirEnDesplegable('Estado', 'Dados de baja');
    await waitFor(() =>
      expect(listar).toHaveBeenCalledWith(
        expect.objectContaining({ categoria: 'IDE', activo: false }),
      ),
    );
  });

  it('dar de baja avisa cuántos laboratorios y secciones lo usan', async () => {
    cambiarEstado.mockResolvedValue(sw({ activo: false }));
    montar();
    // Dar de baja vive en el detalle de la fila.
    fireEvent.click(await screen.findByRole('button', { name: 'Ver el detalle de Python 3.12' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Dar de baja' }));

    const dialogo = screen.getByRole('alertdialog');
    expect(dialogo).toHaveTextContent('2 laboratorios · 5 secciones');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, dar de baja' }));
    await waitFor(() => expect(cambiarEstado).toHaveBeenCalledWith('sw1', false));
  });

  it('el alta valida los campos y envía el software nuevo', async () => {
    crear.mockResolvedValue(sw({ id: 'sw2', nombre: 'Docker', version: '' }));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar software' }));
    const panel = await screen.findByRole('dialog', { name: 'Agregar software' });

    fireEvent.click(within(panel).getByRole('button', { name: 'Agregar al catálogo' }));
    expect(within(panel).getByRole('alert')).toHaveTextContent('Corrige 2 datos');
    expect(within(panel).getByLabelText(/^Nombre/)).toHaveFocus();
    expect(crear).not.toHaveBeenCalled();

    fireEvent.change(within(panel).getByLabelText(/^Nombre/), { target: { value: 'Docker' } });
    elegirEnDesplegable('Categoría', 'Otro', panel);
    fireEvent.click(within(panel).getByRole('button', { name: 'Agregar al catálogo' }));
    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        nombre: 'Docker',
        version: '',
        categoria: 'OTRO',
        tipoLicencia: 'LIBRE',
      }),
    );
  });

  it('en edición la versión no se puede cambiar', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Python 3.12' }));
    const panel = await screen.findByRole('dialog', { name: /Editar software/ });
    expect(within(panel).getByLabelText(/^Versión/)).toBeDisabled();
  });

  it('edita los datos y envía el fabricante vacío como null', async () => {
    editar.mockResolvedValue(sw({ nombre: 'Python 3' }));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Python 3.12' }));
    const panel = await screen.findByRole('dialog', { name: /Editar software/ });

    fireEvent.change(within(panel).getByLabelText(/^Fabricante/), { target: { value: '' } });
    fireEvent.change(within(panel).getByLabelText(/^Descripción/), {
      target: { value: 'Intérprete' },
    });
    elegirEnDesplegable('Licencia', 'Educativa', panel);
    fireEvent.click(within(panel).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(editar).toHaveBeenCalledWith('sw1', {
        nombre: 'Python',
        categoria: 'LENGUAJE',
        tipoLicencia: 'EDUCATIVA',
        fabricante: null,
        descripcion: 'Intérprete',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('valida al salir del campo y muestra el error del servidor (409) sin cerrar', async () => {
    crear.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { success: false, message: 'Ese software ya existe' } },
    });
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar software' }));
    const panel = await screen.findByRole('dialog', { name: 'Agregar software' });

    const nombre = within(panel).getByLabelText(/^Nombre/);
    fireEvent.blur(nombre);
    expect(nombre).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(nombre, { target: { value: 'Python' } });
    expect(nombre).not.toHaveAttribute('aria-invalid');

    fireEvent.change(within(panel).getByLabelText(/^Versión/), { target: { value: '3.12' } });
    elegirEnDesplegable('Categoría', 'Lenguaje o compilador', panel);
    fireEvent.change(within(panel).getByLabelText(/^Fabricante/), { target: { value: 'PSF' } });
    fireEvent.change(within(panel).getByLabelText(/^Descripción/), {
      target: { value: 'Lenguaje' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Agregar al catálogo' }));

    expect(await within(panel).findByText(/ya existe/)).toBeInTheDocument();
    expect(crear).toHaveBeenCalledWith({
      nombre: 'Python',
      version: '3.12',
      categoria: 'LENGUAJE',
      tipoLicencia: 'LIBRE',
      fabricante: 'PSF',
      descripcion: 'Lenguaje',
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancelar' }));
  });

  it('reactiva un software dado de baja', async () => {
    listar.mockResolvedValue({ items: [sw({ activo: false })], total: 1, page: 1, limit: 50 });
    cambiarEstado.mockResolvedValue(sw());
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver el detalle de Python 3.12' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reactivar' }));
    const dialogo = screen.getByRole('alertdialog');
    expect(dialogo).toHaveTextContent('Se podrá volver a elegir');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, reactivar' }));
    await waitFor(() => expect(cambiarEstado).toHaveBeenCalledWith('sw1', true));
  });

  it('sin coincidencias lo dice dentro de la tabla y «Quitar filtros» los limpia', async () => {
    montar();
    await screen.findAllByText('Python 3.12');
    listar.mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    fireEvent.change(screen.getByLabelText('Buscar por nombre'), { target: { value: 'zzz' } });
    elegirEnDesplegable('Estado', 'Activos y de baja');
    elegirEnDesplegable('Categoría', 'Redes');

    expect(
      await screen.findByText('Ningún software coincide con los filtros.'),
    ).toBeInTheDocument();
    expect(listar).toHaveBeenLastCalledWith(
      expect.objectContaining({ activo: undefined, categoria: 'REDES' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith(
        expect.objectContaining({ activo: true, categoria: undefined }),
      ),
    );
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();
  });

  it('con el catálogo vacío lo dice y se puede agregar software', async () => {
    listar.mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    montar();
    expect(await screen.findByText('El catálogo está vacío')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar software' }));
    expect(await screen.findByRole('dialog', { name: 'Agregar software' })).toBeInTheDocument();
  });

  it('Coordinación consulta el catálogo sin controles de alta, edición ni baja', async () => {
    rol = 'COORDINACION_ACADEMICA';
    montar();
    await screen.findAllByText('Python 3.12');
    expect(screen.queryByRole('button', { name: 'Agregar software' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver el detalle de Python 3.12' }));
    expect(screen.queryByRole('button', { name: /Dar de baja/ })).toBeNull();
    // Y llega a los pedidos de software de los docentes.
    expect(screen.getByRole('link', { name: 'Solicitudes de docentes' })).toBeInTheDocument();
  });

  it('la versión mínima solo se permite con versiones numéricas', () => {
    expect(admiteVersionMinima('3.12')).toBe(true);
    expect(admiteVersionMinima('2024.1')).toBe(true);
    expect(admiteVersionMinima('R2023b')).toBe(false);
    expect(admiteVersionMinima('')).toBe(false);
  });
});
