import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EspaciosAdmin from './EspaciosAdmin';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import {
  crearEspacio,
  editarEspacio,
  obtenerCatalogoActivo,
  obtenerEspacios,
} from '../../services/admin';
import type { EspacioAdminDTO } from '../../types/admin';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'COORDINACION_ACADEMICA' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', () => ({
  obtenerEspacios: vi.fn(),
  editarEspacio: vi.fn(),
  crearEspacio: vi.fn(),
  obtenerCatalogoActivo: vi.fn(),
}));

const obtener = vi.mocked(obtenerEspacios);
const editar = vi.mocked(editarEspacio);
const crear = vi.mocked(crearEspacio);
const catalogo = vi.mocked(obtenerCatalogoActivo);

const espacio = (o: Partial<EspacioAdminDTO>): EspacioAdminDTO => ({
  id: 'e1',
  identificador: 'AULA-101',
  tipo: 'AULA_TEORICA',
  pabellon: 'A',
  piso: 1,
  aforoNominal: 40,
  softwareInstalado: null,
  pcsMalogradas: null,
  habilitado: true,
  descripcionUso: null,
  contiguos: [],
  camposEditables: [],
  ...o,
});

/** La tabla de espacios; sin tabla (vacío) se busca en todo el DOM. */
const enLista = () => within(screen.queryByRole('list', { name: 'Espacios' }) ?? document.body);

/** Cada espacio es una fila desplegable; el lápiz de la fila abre la edición. */
const abrirFila = (codigo: string) =>
  fireEvent.click(enLista().getByRole('button', { name: `Ver detalle de ${codigo}` }));

const montar = (ruta = '/admin/espacios') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <ProveedorAvisos>
        <EspaciosAdmin />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

describe('Gestión de espacios (Issue 4.15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    catalogo.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
    obtener.mockResolvedValue([
      espacio({}),
      espacio({
        id: 'e2',
        identificador: 'LAB-301',
        tipo: 'LABORATORIO',
        pcsMalogradas: 3,
        habilitado: false,
      }),
    ]);
  });

  it('un enlace con ?espacio= abre el detalle de ese espacio (Issue 4.51)', async () => {
    montar('/admin/espacios?espacio=LAB-301');
    expect(
      await screen.findByRole('button', { name: 'Cerrar detalle de LAB-301' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Ningún programa registrado.')).toBeInTheDocument();
  });

  it('un código inexistente en la URL muestra un aviso y la lista sigue visible (Issue 4.51)', async () => {
    montar('/admin/espacios?espacio=NO-EXISTE');
    expect(await screen.findByText(/No encontramos el espacio «NO-EXISTE»/)).toBeInTheDocument();
    expect(screen.queryByText('Ningún programa registrado.')).not.toBeInTheDocument();
    expect(enLista().getByText('AULA-101')).toBeInTheDocument();
  });

  it('lista los espacios con tipo, ubicación, capacidad y estado', async () => {
    montar();
    expect((await screen.findAllByText('AULA-101')).length).toBeGreaterThan(0);
    expect(enLista().getByText('Aula teórica')).toBeInTheDocument();
    expect(enLista().getByText('Laboratorio')).toBeInTheDocument();
    // El pabellón se muestra tal como viene en la base, sin prefijos.
    expect(enLista().getAllByText(/^A · Piso 1$/)).toHaveLength(2);
    expect(screen.queryByText(/Pab\./)).toBeNull();
    expect(enLista().getAllByText('40')).toHaveLength(2);
    expect(enLista().getByText('En servicio')).toBeInTheDocument();
    expect(enLista().getByText('Fuera de servicio')).toBeInTheDocument();
    expect(screen.getByText('2 espacios')).toBeInTheDocument();
    // Los totales por tipo y por estado están en sus filtros (Issue 4.40, DEN-09).
    fireEvent.click(desplegable('Tipo de espacio'));
    expect(screen.getByRole('option', { name: /^Todos los tipos\s*2/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^Aulas teóricas\s*1/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^Laboratorios\s*1/ })).toBeInTheDocument();
  });

  it('filtra por tipo de espacio', async () => {
    montar();
    await screen.findAllByText('AULA-101');
    elegirEnDesplegable('Tipo de espacio', /^Laboratorios/);
    expect(enLista().queryByText('AULA-101')).toBeNull();
    expect(enLista().getByText('LAB-301')).toBeInTheDocument();
  });

  it('filtra por texto sin distinguir mayúsculas y muestra el estado vacío', async () => {
    montar();
    await screen.findAllByText('AULA-101');
    fireEvent.change(screen.getByLabelText('Buscar espacio'), { target: { value: ' lab' } });
    expect(enLista().queryByText('AULA-101')).toBeNull();
    expect(enLista().getByText('LAB-301')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar espacio'), { target: { value: 'zzz' } });
    expect(screen.getByText('Ningún espacio coincide con los filtros.')).toBeInTheDocument();
  });

  it('filtra por pabellón y piso, y limpia los filtros', async () => {
    obtener.mockResolvedValue([
      espacio({}),
      espacio({
        id: 'e2',
        identificador: 'LAB-301',
        tipo: 'LABORATORIO',
        pabellon: 'B',
        piso: 3,
        pcsMalogradas: 3,
      }),
    ]);
    montar();
    await screen.findAllByText('AULA-101');

    elegirEnDesplegable('Pabellón', 'B');
    expect(enLista().queryByText('AULA-101')).toBeNull();
    expect(enLista().getByText('LAB-301')).toBeInTheDocument();
    expect(screen.getByText('1 de 2 espacios')).toBeInTheDocument();

    elegirEnDesplegable('Piso', 'Piso 3');
    expect(enLista().getByText('LAB-301')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();
    expect(enLista().getByText('AULA-101')).toBeInTheDocument();
    expect(enLista().getByText('LAB-301')).toBeInTheDocument();
  });

  it('filtra solo los espacios fuera de servicio', async () => {
    montar();
    await screen.findAllByText('AULA-101');

    elegirEnDesplegable('Estado', /^Fuera de servicio/);
    expect(enLista().queryByText('AULA-101')).toBeNull();
    expect(enLista().getByText('LAB-301')).toBeInTheDocument();
    expect(screen.getByText('1 de 2 espacios')).toBeInTheDocument();
  });

  it('distingue las PCs sin registrar de las malogradas en un laboratorio', async () => {
    obtener.mockResolvedValue([
      espacio({ id: 'e2', identificador: 'LAB-301', tipo: 'LABORATORIO', pcsMalogradas: null }),
      espacio({ id: 'e3', identificador: 'LAB-302', tipo: 'LABORATORIO', pcsMalogradas: 3 }),
    ]);
    montar();
    await screen.findAllByText('LAB-301');
    expect(enLista().getByText('PCs sin registrar')).toBeInTheDocument();
    expect(enLista().getByText('3 PCs malogradas')).toBeInTheDocument();
  });

  it('muestra el aforo sin definir como una raya y no como cero', async () => {
    obtener.mockResolvedValue([
      espacio({ id: 'e3', identificador: 'SALON-1', aforoNominal: 0, habilitado: false }),
    ]);
    montar();
    await screen.findAllByText('SALON-1');
    expect(enLista().getByText('—')).toBeInTheDocument();
    expect(enLista().queryByText('0')).toBeNull();
  });

  it('abre el detalle de solo lectura de un espacio', async () => {
    obtener.mockResolvedValue([
      espacio({ id: 'e2', identificador: 'LAB-301', tipo: 'LABORATORIO', pcsMalogradas: 3 }),
    ]);
    montar();
    await screen.findAllByText('LAB-301');

    abrirFila('LAB-301');
    expect(screen.getByText('Ningún programa registrado.')).toBeInTheDocument();
    expect(screen.getByText('3: entran 37 alumnos')).toBeInTheDocument();
    expect(screen.getByText(/Tu rol no puede editar este espacio/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cambio de laboratorio' })).toHaveAttribute(
      'href',
      '/admin/laboratorio',
    );
    // Sin campos editables no hay lápiz.
    expect(enLista().queryByRole('button', { name: 'Editar LAB-301' })).toBeNull();

    fireEvent.click(enLista().getByRole('button', { name: 'Cerrar detalle de LAB-301' }));
    expect(screen.queryByText('Ningún programa registrado.')).toBeNull();
  });

  it('muestra el error y permite reintentar', async () => {
    obtener.mockRejectedValueOnce(new Error('fallo'));
    montar();
    expect(await screen.findByText('Inténtalo de nuevo en unos minutos.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect((await screen.findAllByText('AULA-101')).length).toBeGreaterThan(0);
    expect(obtener).toHaveBeenCalledTimes(2);
  });

  /** El lápiz de la fila abre la edición en un modal. */
  const abrirEdicion = async () => {
    obtener.mockResolvedValue([espacio({ camposEditables: ['identificador', 'aforoNominal'] })]);
    montar();
    await screen.findAllByText('AULA-101');
    fireEvent.click(enLista().getByRole('button', { name: 'Editar AULA-101' }));
    return screen.getByRole('dialog', { name: /Editar AULA-101/ });
  };

  it('abre el formulario de edición con los campos del rol', async () => {
    const dialogo = await abrirEdicion();
    expect(within(dialogo).getByLabelText(/Código del espacio/)).toHaveValue('AULA-101');
    expect(within(dialogo).getByLabelText(/^Capacidad/)).toHaveValue(40);
    // Un campo que el rol no puede editar no aparece en el formulario.
    expect(within(dialogo).queryByLabelText(/PCs fuera de servicio/)).toBeNull();
  });

  it('guarda los cambios, avisa y refresca la lista', async () => {
    const dialogo = await abrirEdicion();
    fireEvent.change(within(dialogo).getByLabelText(/^Capacidad/), { target: { value: '45' } });

    editar.mockResolvedValue({
      espacio: espacio({ camposEditables: ['identificador', 'aforoNominal'], aforoNominal: 45 }),
      alertas: [],
    });

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(editar).toHaveBeenCalledWith('e1', { aforoNominal: 45 }));
    expect(await screen.findByText(/Espacio AULA-101 .*actualizado/)).toBeInTheDocument();
    // La lista se recarga: los contiguos son bidireccionales y pueden haber cambiado.
    await waitFor(() => expect(obtener).toHaveBeenCalledTimes(2));
  });

  it('informa en el detalle del espacio de las alertas que generó el cambio', async () => {
    const dialogo = await abrirEdicion();
    fireEvent.change(within(dialogo).getByLabelText(/^Capacidad/), { target: { value: '20' } });

    editar.mockResolvedValue({
      espacio: espacio({ camposEditables: ['identificador', 'aforoNominal'], aforoNominal: 20 }),
      alertas: [
        {
          id: 'a1',
          tipo: 'CAPACIDAD',
          espacioId: 'e1',
          motivo: '30 alumnos para aforo 20',
          asignacionesAfectadas: 1,
          creada: true,
        },
      ],
    });

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('30 alumnos para aforo 20')).toBeInTheDocument();
    expect(screen.getByText('El cambio generó una alerta:')).toBeInTheDocument();
  });

  it('crea un espacio nuevo desde el panel', async () => {
    montar();
    await screen.findAllByText('AULA-101');

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo espacio' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo espacio' });

    fireEvent.change(within(dialogo).getByLabelText(/Código del espacio/), {
      target: { value: 'AULA-202' },
    });
    elegirEnDesplegable('Pabellón', 'A', dialogo);
    elegirEnDesplegable('Piso', '2', dialogo);
    fireEvent.change(within(dialogo).getByLabelText(/^Capacidad/), { target: { value: '30' } });

    crear.mockResolvedValue(espacio({ id: 'e9', identificador: 'AULA-202', piso: 2 }));

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear espacio' }));

    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    expect(crear).toHaveBeenCalledWith(
      expect.objectContaining({
        identificador: 'AULA-202',
        pabellon: 'A',
        piso: 2,
        aforoNominal: 30,
      }),
    );
    expect(await screen.findByText(/Espacio AULA-202 .*creado/)).toBeInTheDocument();
  });
});
