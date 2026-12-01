import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SeccionesAdmin from './SeccionesAdmin';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  editarSeccion,
  obtenerCatalogoActivo,
  obtenerPeriodos,
  obtenerDocentes,
  obtenerSecciones,
} from '../../services/admin';
import type { SeccionAdminDTO } from '../../types/admin';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'COORDINACION_ACADEMICA' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  obtenerSecciones: vi.fn(),
  editarSeccion: vi.fn(),
  obtenerDocentes: vi.fn(),
  obtenerCatalogoActivo: vi.fn(),
  obtenerPeriodos: vi.fn(),
  obtenerCandidatosSeccion: vi.fn().mockResolvedValue({
    seccionId: 's2',
    alumnosMatriculados: 30,
    programas: [],
    libres: [],
    ocupadosConSoftware: [],
  }),
  obtenerHistorial: vi.fn().mockResolvedValue({ items: [], total: 0, pagina: 1, limite: 200 }),
}));

const listar = vi.mocked(obtenerSecciones);
const editar = vi.mocked(editarSeccion);
const docentes = vi.mocked(obtenerDocentes);
const catalogo = vi.mocked(obtenerCatalogoActivo);
const periodos = vi.mocked(obtenerPeriodos);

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

const GUARDADO = { seccion: seccion({}), alertas: [], advertencias: [], reasignacion: null };

const montar = (url = '/admin/secciones') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ProveedorAvisos>
        <SeccionesAdmin />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

const ALGORITMOS = 'Algoritmos · Grupo 1 · Laboratorio';
const BASES = 'Bases de datos · Grupo 2 · Laboratorio';

const lista = () => screen.getByRole('list', { name: 'Secciones' });
const esperarLista = () => screen.findByRole('button', { name: `Opciones de ${ALGORITMOS}` });

/** Abre el menú de opciones de una fila y elige una. */
async function elegirOpcion(seccion: string, opcion: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Opciones de ${seccion}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: opcion }));
}

/** Abre la edición de Algoritmos desde el lápiz de su fila y espera el formulario. */
async function abrirEdicion(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: `Editar ${ALGORITMOS}` }));
  const modal = await screen.findByRole('dialog', { name: `Editar ${ALGORITMOS}` });
  await within(modal).findByRole('button', { name: 'Guardar cambios' });
  return modal;
}

const guardar = (modal: HTMLElement) =>
  fireEvent.click(within(modal).getByRole('button', { name: 'Guardar cambios' }));

describe('Gestión individual de secciones (Issue 4.31)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Sin caché entre pruebas: cada una debe pedir sus datos.
    vaciarCacheCarga();
    window.localStorage.clear();
    periodos.mockResolvedValue({
      vigente: '2026-2',
      periodos: ['2026-2', '2026-1'],
      registrados: [],
    });
    listar.mockResolvedValue({
      items: [
        seccion({
          asignacion: {
            id: 'a1',
            estado: 'VIGENTE',
            fechaAsignacion: '2026-10-01T10:00:00Z',
            corridaId: 'c1',
            motivoEscalamiento: null,
            espacios: [
              { id: 'e1', identificador: 'Lab 03', pabellon: 'A', piso: 2, tipo: 'LABORATORIO' },
            ],
          },
        }),
        seccion({
          id: 's2',
          codigoCurso: 'IS202',
          nombreCurso: 'Bases de datos',
          codigoSeccion: '2',
          asignacion: {
            id: 'a2',
            estado: 'ESCALADA',
            fechaAsignacion: '2026-10-01T10:00:00Z',
            corridaId: 'c1',
            motivoEscalamiento: '[CAPACIDAD_INSUFICIENTE] No hay un aula con capacidad',
            espacios: [],
          },
        }),
      ],
      total: 2,
      pagina: 1,
      limite: 50,
    });
    docentes.mockResolvedValue([
      { id: 'd1', codigoDocente: 'D001', nombre: 'Dra. García', departamento: 'Software' },
      { id: 'd2', codigoDocente: 'D002', nombre: 'Mg. Torres', departamento: 'Software' },
    ]);
    catalogo.mockResolvedValue({
      items: [{ id: 'sw1', nombre: 'Docker', version: '24.0', activo: true }],
      total: 1,
      page: 1,
      limit: 100,
    });
  });

  it('lista las secciones con su curso, su aula y su estado', async () => {
    montar();
    await esperarLista();
    const filas = within(lista()).getAllByRole('listitem');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent(ALGORITMOS);
    expect(filas[0]).toHaveTextContent('IS101');
    expect(filas[0]).toHaveTextContent(/Lab 03/);
    expect(filas[0]).toHaveTextContent('Dra. García');
    expect(within(filas[0]).getByText('Vigente')).toBeInTheDocument();
    expect(filas[1]).toHaveTextContent(BASES);
    expect(within(filas[1]).getByText('En revisión')).toBeInTheDocument();
    // Cada fila es una clase: la teoría y el laboratorio de un grupo van por separado.
    expect(screen.getByText('2 clases')).toBeInTheDocument();
  });

  it('filtra por búsqueda y por tipo de espacio', async () => {
    montar();
    await esperarLista();

    fireEvent.change(screen.getByLabelText('Buscar sección'), { target: { value: 'bases' } });
    await waitFor(() =>
      expect(listar).toHaveBeenCalledWith(expect.objectContaining({ q: 'bases' })),
    );

    elegirEnDesplegable('Tipo de espacio', 'Aulas teóricas');
    await waitFor(() =>
      expect(listar).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'bases', tipo: 'AULA_TEORICA' }),
      ),
    );
  });

  it('la fila muestra todos los bloques del horario y su historial va en un modal (Issue 4.44)', async () => {
    listar.mockResolvedValue({
      items: [
        seccion({
          horarios: [
            { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
            { diaSemana: 'MIERCOLES', horaInicio: '14:00', horaFin: '16:00' },
            { diaSemana: 'VIERNES', horaInicio: '10:00', horaFin: '12:00' },
          ],
        }),
      ],
      total: 1,
      pagina: 1,
      limite: 50,
    });
    montar();
    await esperarLista();
    const fila = within(lista()).getAllByRole('listitem')[0];
    expect(within(fila).getByText('Lunes 08:00–10:00')).toBeInTheDocument();
    expect(within(fila).getByText('Miércoles 14:00–16:00')).toBeInTheDocument();
    expect(within(fila).getByText('Viernes 10:00–12:00')).toBeInTheDocument();

    await elegirOpcion(ALGORITMOS, 'Ver historial');
    expect(
      await screen.findByRole('dialog', { name: 'Historial de la sección' }),
    ).toBeInTheDocument();
  });

  it('una sección en revisión explica el motivo desde sus opciones', async () => {
    montar();
    await elegirOpcion(BASES, 'Ver por qué está en revisión');
    expect(
      await screen.findByRole('region', { name: 'Por qué está en revisión' }),
    ).toHaveTextContent(/En revisión desde el/);
  });

  it('el lápiz abre la edición con tipo de aula, docente y software requerido', async () => {
    montar();
    const modal = await abrirEdicion();

    expect(desplegable('Tipo de espacio', modal)).toHaveTextContent('Laboratorio');
    expect(desplegable('Docente', modal)).toHaveTextContent(/García/);
    expect(within(modal).getByRole('group', { name: 'Software requerido' })).toBeInTheDocument();
    expect(within(modal).getByRole('checkbox', { name: /Docker/ })).not.toBeChecked();
  });

  it('envía el software requerido seleccionado al backend', async () => {
    editar.mockResolvedValue(GUARDADO);
    montar();
    const modal = await abrirEdicion();

    fireEvent.click(within(modal).getByRole('checkbox', { name: /Docker/ }));
    guardar(modal);

    await waitFor(() =>
      expect(editar).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({
          softwareRequerido: [{ softwareId: 'sw1', comparacionVersion: 'CUALQUIERA' }],
        }),
      ),
    );
    expect(await screen.findByText('Sección actualizada.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('no ofrece «versión mínima» para versiones no numéricas (Issue 4.30)', async () => {
    catalogo.mockResolvedValue({
      items: [
        { id: 'sw1', nombre: 'Docker', version: '24.0', activo: true },
        { id: 'sw3', nombre: 'MATLAB', version: 'R2023b', activo: true },
      ],
      total: 2,
      page: 1,
      limit: 100,
    });
    montar();
    const modal = await abrirEdicion();
    fireEvent.click(within(modal).getByRole('checkbox', { name: /MATLAB/ }));
    fireEvent.click(within(modal).getByRole('checkbox', { name: /Docker/ }));

    fireEvent.click(desplegable('Regla de versión para MATLAB', modal));
    expect(screen.queryByRole('option', { name: 'Versión mínima o superior' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Versión exacta' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'Cualquier versión' }));

    fireEvent.click(desplegable('Regla de versión para Docker', modal));
    expect(screen.getByRole('option', { name: 'Versión mínima o superior' })).toBeInTheDocument();
  });

  it('no guarda software para un aula teórica y lo resume (Issue 3.41)', async () => {
    montar();
    const modal = await abrirEdicion();

    fireEvent.click(within(modal).getByRole('checkbox', { name: /Docker/ }));
    elegirEnDesplegable('Tipo de espacio', 'Aula teórica', modal);
    guardar(modal);

    expect(
      within(modal).getAllByText(
        'Un aula teórica no tiene software: elige “Laboratorio” o quita el software marcado.',
      ).length,
    ).toBeGreaterThan(0);
    expect(desplegable('Tipo de espacio', modal)).toHaveFocus();
    expect(editar).not.toHaveBeenCalled();
  });

  it('avisa cuando el cambio genera alertas en el panel', async () => {
    editar.mockResolvedValue({
      ...GUARDADO,
      alertas: [{ id: 'al1', tipo: 'SOFTWARE', motivo: 'Lab 03 no tiene Docker' }],
    });
    montar();
    const modal = await abrirEdicion();
    fireEvent.click(within(modal).getByRole('checkbox', { name: /Docker/ }));
    guardar(modal);

    expect(
      await screen.findByText('La sección se guardó y generó 1 alerta en el panel.'),
    ).toBeInTheDocument();
  });

  it('marca la sección sin asignación', async () => {
    listar.mockResolvedValue({
      items: [seccion({ id: 's3', codigoCurso: 'IS303', asignacion: null })],
      total: 1,
      pagina: 1,
      limite: 50,
    });
    montar();
    expect(
      await within(await screen.findByRole('list', { name: 'Secciones' })).findByText(
        'Sin aula asignada',
      ),
    ).toBeInTheDocument();
  });

  it('con muchos programas ofrece buscar en el catálogo', async () => {
    const nombres = ['Docker', 'Python', 'Java', 'Node', 'Go', 'Rust', 'MySQL', 'Git', 'R'];
    catalogo.mockResolvedValue({
      items: nombres.map((nombre, i) => ({ id: `sw${i}`, nombre, version: '1.0', activo: true })),
      total: nombres.length,
      page: 1,
      limit: 100,
    });
    montar();
    const modal = await abrirEdicion();

    fireEvent.change(within(modal).getByLabelText('Buscar software del catálogo'), {
      target: { value: 'pyth' },
    });

    expect(within(modal).getByRole('checkbox', { name: /Python/ })).toBeInTheDocument();
    expect(within(modal).queryByRole('checkbox', { name: /Docker/ })).toBeNull();
  });

  it('con pocos programas no muestra el buscador', async () => {
    montar();
    const modal = await abrirEdicion();
    expect(within(modal).queryByLabelText('Buscar software del catálogo')).toBeNull();
  });

  it('el periodo es una lista con el vigente preseleccionado (Issue 4.43)', async () => {
    montar();
    await esperarLista();

    expect(desplegable('Periodo')).toHaveTextContent('2026-2 (vigente)');
    // La primera petición ya lleva el periodo vigente, no un listado sin filtro.
    expect(listar).toHaveBeenCalledWith(expect.objectContaining({ periodo: '2026-2' }));
    expect(listar).not.toHaveBeenCalledWith(expect.objectContaining({ periodo: undefined }));
  });

  it('envía el tipo de aula, el docente y respeta el periodo filtrado', async () => {
    editar.mockResolvedValue(GUARDADO);
    montar();
    await esperarLista();
    elegirEnDesplegable('Periodo', '2026-1');
    await waitFor(() =>
      expect(listar).toHaveBeenCalledWith(expect.objectContaining({ periodo: '2026-1' })),
    );

    const modal = await abrirEdicion();
    elegirEnDesplegable('Tipo de espacio', 'Aula teórica', modal);
    elegirEnDesplegable('Docente', /D002/, modal);
    guardar(modal);

    await waitFor(() =>
      expect(editar).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({ tipoEspacioRequerido: 'AULA_TEORICA', docenteId: 'd2' }),
      ),
    );
  });

  it('desmarcar el software lo quita de la lista a guardar', async () => {
    editar.mockResolvedValue(GUARDADO);
    montar();
    const modal = await abrirEdicion();

    const casilla = within(modal).getByRole('checkbox', { name: /Docker/ });
    fireEvent.click(casilla);
    fireEvent.click(casilla); // marcar y desmarcar
    elegirEnDesplegable('Docente', 'Sin asignar', modal);
    guardar(modal);

    await waitFor(() =>
      expect(editar).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({ softwareRequerido: [], docenteId: null }),
      ),
    );
  });

  it('si el backend rechaza el cambio lo dice y deja el formulario abierto', async () => {
    editar.mockRejectedValue(new Error('El laboratorio no tiene ese software'));
    montar();
    const modal = await abrirEdicion();
    fireEvent.click(within(modal).getByRole('checkbox', { name: /Docker/ }));
    guardar(modal);

    expect(await within(modal).findByRole('alert')).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument();
  });

  it('cancelar cierra la edición sin guardar', async () => {
    montar();
    const modal = await abrirEdicion();
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(editar).not.toHaveBeenCalled();
  });

  it('«Quitar filtros» vuelve a todos los tipos (Issue 4.40)', async () => {
    montar();
    await esperarLista();
    expect(screen.queryByRole('button', { name: /Quitar filtros/ })).toBeNull();

    elegirEnDesplegable('Tipo de espacio', 'Laboratorios');
    fireEvent.click(screen.getByRole('button', { name: /Quitar filtros/ }));

    expect(desplegable('Tipo de espacio')).toHaveTextContent('Todos los tipos');
    expect(screen.queryByRole('button', { name: /Quitar filtros/ })).toBeNull();
  });

  describe('Enlace desde «Datos incompletos» del Inicio', () => {
    it('busca el curso del enlace y abre la sección directamente en edición', async () => {
      montar('/admin/secciones?buscar=IS202&seccion=s2&editar=horario');

      expect(screen.getByLabelText('Buscar sección')).toHaveValue('IS202');
      await waitFor(() =>
        expect(listar).toHaveBeenCalledWith(expect.objectContaining({ q: 'IS202' })),
      );
      const modal = await screen.findByRole('dialog', { name: `Editar ${BASES}` });
      expect(
        await within(modal).findByRole('button', { name: 'Guardar cambios' }),
      ).toBeInTheDocument();
    });

    it('sin `editar` solo señala la fila, sin abrir la edición', async () => {
      montar('/admin/secciones?buscar=IS202&seccion=s2');
      expect(
        await screen.findByRole('button', { name: `Opciones de ${BASES}` }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('no abre la edición si el rol no puede editar la sección', async () => {
      listar.mockResolvedValue({
        items: [
          seccion({
            id: 's2',
            codigoCurso: 'IS202',
            nombreCurso: 'Bases de datos',
            codigoSeccion: '2',
            camposEditables: [],
          }),
        ],
        total: 1,
        pagina: 1,
        limite: 50,
      });
      montar('/admin/secciones?buscar=IS202&seccion=s2&editar=horario');
      expect(
        await screen.findByRole('button', { name: `Opciones de ${BASES}` }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('button', { name: `Editar ${BASES}` })).toBeNull();
    });
  });

  describe('Horario de la sección (Issue 4.62)', () => {
    it('cambia, agrega y quita franjas y envía el horario nuevo', async () => {
      editar.mockResolvedValue({
        ...GUARDADO,
        reasignacion: { estado: 'VIGENTE', motivoEscalamiento: null, conservada: false },
      });
      montar();
      const modal = await abrirEdicion();

      elegirEnDesplegable('Hora de fin de la franja 1', '11:00', modal);
      fireEvent.click(within(modal).getByRole('button', { name: 'Agregar franja' }));
      elegirEnDesplegable('Día de la franja 2', 'Jueves', modal);
      fireEvent.click(within(modal).getByRole('button', { name: 'Agregar franja' }));
      fireEvent.click(within(modal).getByRole('button', { name: 'Quitar la franja 3' }));
      guardar(modal);

      await waitFor(() =>
        expect(editar).toHaveBeenCalledWith(
          's1',
          expect.objectContaining({
            horarios: [
              { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '11:00' },
              { diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' },
            ],
          }),
        ),
      );
      expect(
        await screen.findByText('El horario se guardó y la sección se reasignó.'),
      ).toBeInTheDocument();
    });

    it('no envía el horario si no cambió (no dispara una reasignación)', async () => {
      editar.mockResolvedValue(GUARDADO);
      montar();
      const modal = await abrirEdicion();
      elegirEnDesplegable('Docente', 'Sin asignar', modal);
      guardar(modal);

      await waitFor(() => expect(editar).toHaveBeenCalled());
      expect(editar.mock.calls[0][1]).not.toHaveProperty('horarios');
    });

    it('rechaza un inicio igual o posterior al fin sin llamar al backend', async () => {
      montar();
      const modal = await abrirEdicion();
      elegirEnDesplegable('Hora de inicio de la franja 1', '10:00', modal);
      guardar(modal);

      expect(
        within(modal).getAllByText('La hora de inicio debe ser anterior a la hora de fin.').length,
      ).toBeGreaterThan(0);
      expect(editar).not.toHaveBeenCalled();
    });

    it('rechaza dos franjas de la misma sección que se cruzan', async () => {
      montar();
      const modal = await abrirEdicion();
      fireEvent.click(within(modal).getByRole('button', { name: 'Agregar franja' }));
      elegirEnDesplegable('Día de la franja 2', 'Lunes', modal);
      elegirEnDesplegable('Hora de inicio de la franja 2', '09:00', modal);
      guardar(modal);

      expect(
        within(modal).getAllByText('Se cruza con la franja Lunes 08:00–10:00.').length,
      ).toBeGreaterThan(0);
      expect(editar).not.toHaveBeenCalled();
    });

    it('deja a la vista la advertencia de choque con otra sección del mismo docente', async () => {
      editar.mockResolvedValue({
        ...GUARDADO,
        advertencias: [
          'El docente también dicta IS202-3 el Lunes 09:00–11:00: se cruza con la franja Lunes 08:00–11:00',
        ],
        reasignacion: { estado: 'VIGENTE', motivoEscalamiento: null, conservada: true },
      });
      montar();
      const modal = await abrirEdicion();
      elegirEnDesplegable('Hora de fin de la franja 1', '11:00', modal);
      guardar(modal);

      expect(
        await screen.findByText('El horario se guardó y la sección conserva su aula.'),
      ).toBeInTheDocument();
      // El aviso queda a la vista sobre la lista.
      expect(await screen.findByText(`Revisa ${ALGORITMOS} antes de seguir:`)).toBeInTheDocument();
      expect(screen.getByText(/El docente también dicta IS202-3/)).toBeInTheDocument();
    });
  });

  describe('Paginación (Issue 4.38)', () => {
    beforeEach(() => {
      listar.mockImplementation(async (filtros = {}) => ({
        items: [seccion({ id: `s-${filtros.pagina}`, codigoCurso: `P${filtros.pagina}` })],
        total: 312,
        pagina: filtros.pagina ?? 1,
        limite: filtros.limite ?? 50,
      }));
    });

    it('pide 50 por página y muestra el total real', async () => {
      montar();
      const nav = await screen.findByRole('navigation', { name: 'Paginación de secciones' });
      expect(listar).toHaveBeenCalledWith(expect.objectContaining({ pagina: 1, limite: 50 }));
      await waitFor(() => expect(nav).toHaveTextContent('Mostrando 1–50 de 312 clases'));
      expect(screen.getByText('312 clases')).toBeInTheDocument();
    });

    it('navega de página y vuelve a la 1 al filtrar', async () => {
      montar();
      await screen.findByText('312 clases');
      fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
      await waitFor(() =>
        expect(listar).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 2 })),
      );
      elegirEnDesplegable('Tipo de espacio', 'Laboratorios');
      await waitFor(() =>
        expect(listar).toHaveBeenLastCalledWith(
          expect.objectContaining({ pagina: 1, tipo: 'LABORATORIO' }),
        ),
      );
    });

    it('recuerda el tamaño de página elegido', async () => {
      montar();
      fireEvent.change(await screen.findByLabelText('Por página'), { target: { value: '100' } });
      await waitFor(() =>
        expect(listar).toHaveBeenLastCalledWith(expect.objectContaining({ limite: 100 })),
      );
      expect(window.localStorage.getItem('saie:secciones:tamanoPagina')).toBe('100');
    });
  });
});
