import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SeccionesAdmin from './SeccionesAdmin';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  obtenerCatalogoActivo,
  obtenerDocentes,
  obtenerEscaladas,
  obtenerPeriodos,
  obtenerSecciones,
  reintentarSeccion,
} from '../../services/admin';
import type { SeccionAdminDTO } from '../../types/admin';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'COORDINACION_ACADEMICA' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  obtenerSecciones: vi.fn(),
  obtenerDocentes: vi.fn(),
  obtenerCatalogoActivo: vi.fn(),
  obtenerPeriodos: vi.fn(),
  obtenerEscaladas: vi.fn(),
  reintentarSeccion: vi.fn(),
  obtenerCandidatosSeccion: vi.fn().mockResolvedValue({
    seccionId: 's2',
    alumnosMatriculados: 30,
    programas: [],
    libres: [],
    ocupadosConSoftware: [],
  }),
  obtenerHistorial: vi.fn().mockResolvedValue({ items: [], total: 0, pagina: 1, limite: 200 }),
}));

// Los paneles que se abren desde el menú de la fila se sustituyen por botones que disparan sus
// devoluciones de llamada: aquí se prueba cómo la pantalla reacciona, no los paneles.
vi.mock('../../components/admin/BuscarMejorAula', () => ({
  default: ({ onAplicado }: { onAplicado: (m: string) => void }) => (
    <button onClick={() => onAplicado('Aula mejor aplicada.')}>Aplicar mejor aula</button>
  ),
}));
vi.mock('../../components/admin/CambiarSalonUnDia', () => ({
  default: ({ onCambiado }: { onCambiado: () => void }) => (
    <button onClick={onCambiado}>Confirmar cambio de salón</button>
  ),
}));
vi.mock('../../components/admin/DetalleSinAula', () => ({
  default: ({
    onResultado,
    onCambio,
  }: {
    onResultado: (t: string) => void;
    onCambio: () => void;
  }) => (
    <button
      onClick={() => {
        onResultado('Aula asignada a mano.');
        onCambio();
      }}
    >
      Asignar a mano
    </button>
  ),
}));
vi.mock('../../components/admin/datos/ActivacionSeccion', () => ({
  default: ({ onCerrar, onCambio }: { onCerrar: () => void; onCambio: () => void }) => (
    <div role="alertdialog" aria-label="Activación">
      <button onClick={onCerrar}>Cerrar activación</button>
      <button onClick={onCambio}>Confirmar activación</button>
    </div>
  ),
}));
vi.mock('../../components/admin/datos/NuevaSeccion', () => ({
  default: ({ onCreada }: { onCreada: (s: SeccionAdminDTO, avisos: string[]) => void }) => (
    <button
      onClick={() =>
        onCreada(
          {
            id: 's9',
            codigoCurso: 'IS909',
            nombreCurso: 'Nueva',
            codigoSeccion: '9',
          } as SeccionAdminDTO,
          ['Aviso de creación'],
        )
      }
    >
      Crear sección de prueba
    </button>
  ),
}));

const listar = vi.mocked(obtenerSecciones);
const docentes = vi.mocked(obtenerDocentes);
const catalogo = vi.mocked(obtenerCatalogoActivo);
const periodos = vi.mocked(obtenerPeriodos);
const escaladas = vi.mocked(obtenerEscaladas);
const reintentar = vi.mocked(reintentarSeccion);

const seccion = (o: Partial<SeccionAdminDTO>): SeccionAdminDTO => ({
  id: 's1',
  codigoCurso: 'IS101',
  nombreCurso: 'Algoritmos',
  codigoSeccion: '1',
  periodo: '2026-2',
  tipoEspacioRequerido: 'LABORATORIO',
  docente: { id: 'd1', codigoDocente: 'D001', nombre: 'Dra. García' },
  alumnosMatriculados: 30,
  horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' }],
  softwareRequerido: [],
  asignacion: null,
  camposEditables: ['tipoEspacioRequerido', 'docenteId', 'softwareRequerido'],
  ...o,
});

const ESCALADA = {
  id: 'a2',
  estado: 'ESCALADA' as const,
  fechaAsignacion: '2026-10-01T10:00:00Z',
  corridaId: 'c1',
  motivoEscalamiento: '[CAPACIDAD_INSUFICIENTE] No hay un aula con capacidad',
  espacios: [],
};
const VIGENTE_DOS = {
  id: 'a1',
  estado: 'VIGENTE' as const,
  fechaAsignacion: '2026-10-01T10:00:00Z',
  corridaId: 'c1',
  motivoEscalamiento: null,
  espacios: [
    { id: 'e1', identificador: 'Lab 03', pabellon: 'A', piso: 2, tipo: 'LABORATORIO' as const },
    { id: 'e2', identificador: 'Lab 04', pabellon: 'A', piso: 2, tipo: 'LABORATORIO' as const },
  ],
};

const ALGORITMOS = 'Algoritmos · Grupo 1 · Laboratorio';

const montar = (url = '/admin/secciones') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ProveedorAvisos>
        <SeccionesAdmin />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

const responder = (items: SeccionAdminDTO[]) =>
  listar.mockResolvedValue({ items, total: items.length, pagina: 1, limite: 50 });

async function elegirOpcion(nombre: string, opcion: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Opciones de ${nombre}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: opcion }));
}

describe('SeccionesAdmin: casos adicionales', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    window.localStorage.clear();
    periodos.mockResolvedValue({ vigente: '2026-2', periodos: ['2026-2'], registrados: [] });
    docentes.mockResolvedValue([]);
    catalogo.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
    escaladas.mockResolvedValue({ periodo: '2026-2', total: 0, secciones: [] });
    responder([seccion({})]);
  });

  it('muestra «Inactiva» y el software requerido en la fila', async () => {
    responder([
      seccion({
        activa: false,
        softwareRequerido: [
          { id: 'sw1', nombre: 'Docker', version: '24.0', comparacionVersion: 'CUALQUIERA' },
          { id: 'sw2', nombre: 'Git', version: '', comparacionVersion: 'CUALQUIERA' },
        ],
      }),
    ]);
    montar();
    const fila = within(await screen.findByRole('list', { name: 'Secciones' })).getAllByRole(
      'listitem',
    )[0];
    expect(within(fila).getByText('Inactiva')).toBeInTheDocument();
    expect(fila).toHaveTextContent('Docker 24.0, Git');
  });

  it('una sección sin horario lo marca en su estado', async () => {
    responder([seccion({ horarios: [] })]);
    montar();
    const lista = await screen.findByRole('list', { name: 'Secciones' });
    expect((await within(lista).findAllByText('Sin horario')).length).toBeGreaterThan(0);
  });

  it('los filtros de estado y de lo que falta piden el listado con ese valor y se pueden quitar', async () => {
    montar();
    await screen.findByRole('button', { name: `Opciones de ${ALGORITMOS}` });

    elegirEnDesplegable('Estado', /En revisión/);
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith(expect.objectContaining({ estado: 'EN_REVISION' })),
    );
    elegirEnDesplegable('Le falta', 'Sin docente');
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith(
        expect.objectContaining({ estado: 'EN_REVISION', pendiente: 'SIN_DOCENTE' }),
      ),
    );

    elegirEnDesplegable('Estado', 'Todos los estados');
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith(
        expect.objectContaining({ estado: undefined, pendiente: 'SIN_DOCENTE' }),
      ),
    );
    elegirEnDesplegable('Le falta', 'Datos que faltan');
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith(
        expect.objectContaining({ estado: undefined, pendiente: undefined }),
      ),
    );
    expect(desplegable('Estado')).toHaveTextContent('Todos los estados');
  });

  it('al crear una sección avisa y la busca por su curso', async () => {
    montar();
    await screen.findByRole('button', { name: `Opciones de ${ALGORITMOS}` });
    fireEvent.click(screen.getByRole('button', { name: 'Crear sección de prueba' }));

    expect(await screen.findByText(/Se creó/)).toBeInTheDocument();
    expect(screen.getByLabelText('Buscar sección')).toHaveValue('IS909');
  });

  describe('Sección en revisión', () => {
    beforeEach(() => responder([seccion({ asignacion: ESCALADA })]));

    const abrirRevision = async () => {
      await elegirOpcion(ALGORITMOS, 'Ver por qué está en revisión');
      const region = await screen.findByRole('region', { name: 'Por qué está en revisión' });
      return within(region).findByRole('button', { name: 'Reintentar' });
    };

    it('reintentar con éxito cierra el panel y avisa que quedó asignada', async () => {
      reintentar.mockResolvedValue({
        resultados: [{ estado: 'VIGENTE', motivoEscalamiento: null }],
      } as never);
      montar();
      fireEvent.click(await abrirRevision());

      expect(await screen.findByText('La sección quedó asignada.')).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Por qué está en revisión' })).toBeNull(),
      );
    });

    it('reintentar sin cambios dice que nada cambió', async () => {
      reintentar.mockResolvedValue({
        resultados: [{ estado: 'ESCALADA', motivoEscalamiento: ESCALADA.motivoEscalamiento }],
      } as never);
      montar();
      fireEvent.click(await abrirRevision());

      expect(
        await screen.findByText('Sigue en revisión: nada cambió desde el último intento.'),
      ).toBeInTheDocument();
    });

    it('reintentar con otro motivo lo dice', async () => {
      reintentar.mockResolvedValue({
        resultados: [{ estado: 'ESCALADA', motivoEscalamiento: '[SIN_SOFTWARE] Falta Docker' }],
      } as never);
      montar();
      fireEvent.click(await abrirRevision());

      expect(
        await screen.findByText('Sigue en revisión, ahora por otro motivo.'),
      ).toBeInTheDocument();
    });

    it('con el detalle de Alertas, asignar a mano muestra el resultado cuando la sección ya no está escalada', async () => {
      escaladas.mockResolvedValueOnce({
        periodo: '2026-2',
        total: 1,
        secciones: [{ seccion: { id: 's1' } }] as never,
      });
      escaladas.mockResolvedValue({ periodo: '2026-2', total: 0, secciones: [] });
      montar();
      await elegirOpcion(ALGORITMOS, 'Ver por qué está en revisión');
      fireEvent.click(await screen.findByRole('button', { name: 'Asignar a mano' }));

      expect(await screen.findByText('Aula asignada a mano.')).toBeInTheDocument();
      expect(escaladas.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('«Buscar un aula mejor» aplica, cierra el panel y avisa', async () => {
    responder([seccion({ asignacion: VIGENTE_DOS })]);
    montar();
    await elegirOpcion(ALGORITMOS, 'Buscar un aula mejor');
    fireEvent.click(await screen.findByRole('button', { name: 'Aplicar mejor aula' }));

    expect(await screen.findByText('Aula mejor aplicada.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('«Cambiar de salón por un día» cierra el panel al confirmar y recarga', async () => {
    responder([seccion({ asignacion: { ...VIGENTE_DOS, espacios: [VIGENTE_DOS.espacios[0]] } })]);
    montar();
    await elegirOpcion(ALGORITMOS, 'Cambiar de salón por un día');
    const llamadas = listar.mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar cambio de salón' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(listar.mock.calls.length).toBeGreaterThan(llamadas));
  });

  it('el panel de la fila se cierra con la equis', async () => {
    montar();
    await elegirOpcion(ALGORITMOS, 'Ver historial');
    const modal = await screen.findByRole('dialog', { name: 'Historial de la sección' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Cerrar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('desactivar una sección: cerrar y confirmar cierran el diálogo', async () => {
    montar();
    await elegirOpcion(ALGORITMOS, 'Desactivar sección');
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar activación' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    await elegirOpcion(ALGORITMOS, 'Desactivar sección');
    const llamadas = listar.mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar activación' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(listar.mock.calls.length).toBeGreaterThan(llamadas));
  });

  describe('Edición con el catálogo caído', () => {
    beforeEach(() => {
      docentes.mockRejectedValue(new Error('Sin docentes'));
      catalogo.mockRejectedValue(new Error('Sin catálogo'));
    });

    it('muestra el error, permite reintentar y se cierra con la equis', async () => {
      montar();
      fireEvent.click(await screen.findByRole('button', { name: `Editar ${ALGORITMOS}` }));
      const modal = await screen.findByRole('dialog', { name: `Editar ${ALGORITMOS}` });
      const boton = await within(modal).findByRole('button', { name: 'Reintentar' });

      const antes = docentes.mock.calls.length;
      fireEvent.click(boton);
      await waitFor(() => expect(docentes.mock.calls.length).toBeGreaterThan(antes));

      fireEvent.click(within(modal).getByRole('button', { name: 'Cerrar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
  });
});
