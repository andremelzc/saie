import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NuevaSeccion } from './NuevaSeccion';
import { ProveedorAvisos } from '../../ui/Avisos';
import { vaciarCacheCarga } from '../../../hooks/useCarga';
import { obtenerDocentes } from '../../../services/admin';
import { buscarCursos, crearCurso, crearSeccion } from '../../../services/datosAcademicos';
import { elegirEnDesplegable } from '../../../test/desplegable';
import type { SeccionAdminDTO } from '../../../types/admin';
import type { CursoDTO } from '../../../types/datosAcademicos';

const auth = vi.hoisted(() => ({ rol: 'COORDINACION_ACADEMICA' as string }));

vi.mock('../../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: auth.rol }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../../services/admin', async (original) => ({
  ...(await original<typeof import('../../../services/admin')>()),
  obtenerDocentes: vi.fn(),
}));
vi.mock('../../../services/datosAcademicos', async (original) => ({
  ...(await original<typeof import('../../../services/datosAcademicos')>()),
  buscarCursos: vi.fn(),
  crearCurso: vi.fn(),
  crearSeccion: vi.fn(),
}));

const buscar = vi.mocked(buscarCursos);
const crearElCurso = vi.mocked(crearCurso);
const crear = vi.mocked(crearSeccion);
const docentes = vi.mocked(obtenerDocentes);

const CURSO: CursoDTO = {
  id: 'c1',
  codigo: 'IS101',
  nombre: 'INTRODUCCION A LA INGENIERIA',
  secciones: 1,
};
const CURSO_2: CursoDTO = { id: 'c2', codigo: 'IS102', nombre: 'PROGRAMACION', secciones: 3 };

const DOCENTE = {
  id: 'd1',
  codigoDocente: 'D001',
  nombre: 'PEREZ GARCIA, ANA',
  departamento: 'Sistemas',
  seccionesQueDicta: 2,
};

const SECCION = {
  id: 's1',
  codigoCurso: 'IS101',
  nombreCurso: 'Introducción',
  codigoSeccion: '1',
} as SeccionAdminDTO;

function montar(props: Partial<React.ComponentProps<typeof NuevaSeccion>> = {}) {
  const onCreada = vi.fn();
  render(
    <ProveedorAvisos>
      <NuevaSeccion onCreada={onCreada} {...props} />
    </ProveedorAvisos>,
  );
  return { onCreada };
}

const dialogo = () => screen.getByRole('dialog', { name: 'Nueva sección' });

async function elegirCurso(c = CURSO) {
  buscar.mockResolvedValue({ items: [c], total: 1 } as never);
  fireEvent.change(within(dialogo()).getByLabelText('Curso'), { target: { value: c.codigo } });
  fireEvent.click(await within(dialogo()).findByRole('button', { name: new RegExp(c.codigo) }));
}

describe('NuevaSeccion (DA-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    auth.rol = 'COORDINACION_ACADEMICA';
    buscar.mockResolvedValue({ items: [], total: 0 } as never);
    docentes.mockResolvedValue([]);
  });

  it('no se muestra a quien no es Coordinación', () => {
    auth.rol = 'DOCENTE';
    montar();
    expect(screen.queryByRole('button', { name: 'Nueva sección' })).toBeNull();
  });

  it('empieza cerrada y se abre con el botón', () => {
    montar();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Nueva sección' }));
    expect(dialogo()).toBeInTheDocument();
    expect(
      within(dialogo()).getByText(
        'Sin franjas: la sección no tendrá clases ni aula hasta que agregues una.',
      ),
    ).toBeInTheDocument();
  });

  it('con abiertaAlInicio aparece abierta', () => {
    montar({ abiertaAlInicio: true });
    expect(dialogo()).toBeInTheDocument();
  });

  it('pide el curso y el código al enviar el formulario vacío', () => {
    const { onCreada } = montar({ abiertaAlInicio: true });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear sección' }));
    expect(within(dialogo()).getByText('Elige el curso o créalo.')).toBeInTheDocument();
    expect(within(dialogo()).getByText('Escribe el código de la sección.')).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();
    expect(onCreada).not.toHaveBeenCalled();
  });

  it('busca cursos, elige uno y permite cambiarlo', async () => {
    buscar.mockResolvedValue({ items: [CURSO, CURSO_2], total: 2 } as never);
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText('Curso'), { target: { value: 'IS10' } });

    const lista = await within(dialogo()).findByRole('list', { name: 'Cursos encontrados' });
    expect(buscar).toHaveBeenCalledWith('IS10');
    expect(within(lista).getByText('3 secciones')).toBeInTheDocument();
    fireEvent.click(within(lista).getByRole('button', { name: /IS101/ }));

    expect(within(dialogo()).getByText('1 sección en el periodo')).toBeInTheDocument();
    expect(within(dialogo()).queryByRole('list', { name: 'Cursos encontrados' })).toBeNull();
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Cambiar' }));
    expect(within(dialogo()).getByLabelText('Curso')).toBeInTheDocument();
  });

  it('dice cuando ningún curso coincide y ofrece crearlo con el código ya escrito', async () => {
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText('Curso'), { target: { value: 'is999' } });
    expect(await within(dialogo()).findByText('Ningún curso coincide.')).toBeInTheDocument();

    fireEvent.click(within(dialogo()).getByRole('button', { name: 'El curso no existe: crearlo' }));
    expect(within(dialogo()).getByText('Curso nuevo')).toBeInTheDocument();
    expect(within(dialogo()).getByLabelText(/Código del curso/)).toHaveValue('IS999');
    expect(within(dialogo()).getByRole('button', { name: 'Crear curso' })).toBeDisabled();
  });

  it('crea el curso con su nombre y lo deja elegido', async () => {
    crearElCurso.mockResolvedValue({
      id: 'c9',
      codigo: 'IS999',
      nombre: 'NUEVO CURSO',
      secciones: 0,
    });
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText('Curso'), { target: { value: 'is999' } });
    await within(dialogo()).findByText('Ningún curso coincide.');
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'El curso no existe: crearlo' }));

    fireEvent.change(within(dialogo()).getByLabelText(/Nombre del curso/), {
      target: { value: ' NUEVO CURSO ' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear curso' }));

    await waitFor(() =>
      expect(crearElCurso).toHaveBeenCalledWith({ codigo: 'IS999', nombre: 'NUEVO CURSO' }),
    );
    expect(await within(dialogo()).findByText('0 secciones en el periodo')).toBeInTheDocument();
  });

  it('si el texto buscado es un nombre, lo pasa al campo del nombre', async () => {
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText('Curso'), {
      target: { value: 'Cálculo diferencial' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'El curso no existe: crearlo' }));
    expect(within(dialogo()).getByLabelText(/Nombre del curso/)).toHaveValue('Cálculo diferencial');
    expect(within(dialogo()).getByLabelText(/Código del curso/)).toHaveValue('');
    // Cancelar vuelve a la búsqueda.
    const cancelar = within(dialogo()).getAllByRole('button', { name: 'Cancelar' })[0];
    fireEvent.click(cancelar);
    expect(
      within(dialogo()).getByRole('button', { name: 'El curso no existe: crearlo' }),
    ).toBeInTheDocument();
  });

  it('si crear el curso falla, muestra el error y no elige nada', async () => {
    crearElCurso.mockRejectedValue(new Error('El código ya existe'));
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText('Curso'), { target: { value: 'IS1' } });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'El curso no existe: crearlo' }));
    fireEvent.change(within(dialogo()).getByLabelText(/Nombre del curso/), {
      target: { value: 'Otro' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear curso' }));

    await waitFor(() => expect(crearElCurso).toHaveBeenCalledTimes(1));
    expect(await within(dialogo()).findByText('Curso nuevo')).toBeInTheDocument();
    expect(within(dialogo()).getAllByRole('alert').length).toBeGreaterThan(0);
    expect(within(dialogo()).queryByRole('button', { name: 'Cambiar' })).toBeNull();
  });

  it('busca docentes, los elige con su carga y permite quitarlos', async () => {
    docentes.mockResolvedValue([
      DOCENTE,
      { ...DOCENTE, id: 'd2', codigoDocente: 'D002', nombre: 'LOPEZ, LUIS', seccionesQueDicta: 1 },
      {
        ...DOCENTE,
        id: 'd3',
        codigoDocente: 'D003',
        nombre: 'RAMOS, EVA',
        seccionesQueDicta: undefined,
      },
    ]);
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText(/^Docente/), { target: { value: 'ana' } });

    const lista = await within(dialogo()).findByRole('list', { name: 'Docentes encontrados' });
    expect(docentes).toHaveBeenCalledWith('ana');
    expect(within(lista).getByText('dicta 2 secciones')).toBeInTheDocument();
    expect(within(lista).getByText('dicta 1 sección')).toBeInTheDocument();
    fireEvent.click(within(lista).getAllByRole('button')[0]);

    expect(within(dialogo()).getByText('D001')).toBeInTheDocument();
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Quitar' }));
    expect(within(dialogo()).getByRole('searchbox', { name: /^Docente/ })).toBeInTheDocument();
  });

  it('dice cuando ningún docente coincide', async () => {
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText(/^Docente/), { target: { value: 'zzz' } });
    expect(await within(dialogo()).findByText('Ningún docente coincide.')).toBeInTheDocument();
  });

  it('al elegir laboratorio avisa que el software se agrega después', () => {
    montar({ abiertaAlInicio: true });
    expect(within(dialogo()).queryByText(/El software que necesite/)).toBeNull();
    elegirEnDesplegable('Tipo de aula', 'Laboratorio', dialogo());
    expect(
      within(dialogo()).getByText(
        'El software que necesite se agrega después, al editar la sección.',
      ),
    ).toBeInTheDocument();
  });

  it('agrega y quita franjas, y las valida antes de enviar', async () => {
    montar({ abiertaAlInicio: true });
    await elegirCurso();
    fireEvent.change(within(dialogo()).getByLabelText(/Código de la sección/), {
      target: { value: '1' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Agregar franja' }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Agregar franja' }));
    expect(within(dialogo()).getAllByRole('listitem').length).toBeGreaterThanOrEqual(2);

    elegirEnDesplegable('Hora de fin de la franja 1', '07:00', dialogo());
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear sección' }));
    expect(
      await within(dialogo()).findByText('La hora de inicio debe ser anterior a la hora de fin.'),
    ).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Quitar la franja 1' }));
    expect(
      within(dialogo()).queryByText('La hora de inicio debe ser anterior a la hora de fin.'),
    ).toBeNull();
  });

  it('crea la sección con curso, código, tipo, docente y horario, y avisa a la pantalla', async () => {
    crear.mockResolvedValue({ seccion: SECCION, advertencias: ['Sin matrículas'] });
    docentes.mockResolvedValue([DOCENTE]);
    const { onCreada } = montar({ abiertaAlInicio: true });
    await elegirCurso();
    fireEvent.change(within(dialogo()).getByLabelText(/Código de la sección/), {
      target: { value: ' 1 ' },
    });
    elegirEnDesplegable('Tipo de aula', 'Laboratorio', dialogo());
    fireEvent.change(within(dialogo()).getByLabelText(/^Docente/), { target: { value: 'ana' } });
    fireEvent.click(await within(dialogo()).findByRole('button', { name: /PEREZ|Pérez|Perez/i }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Agregar franja' }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear sección' }));

    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    expect(crear).toHaveBeenCalledWith({
      cursoId: 'c1',
      codigoSeccion: '1',
      tipoEspacioRequerido: 'LABORATORIO',
      docenteId: 'd1',
      horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' }],
    });
    await waitFor(() => expect(onCreada).toHaveBeenCalledWith(SECCION, ['Sin matrículas']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('crea una sección sin docente ni horario enviando docenteId nulo', async () => {
    crear.mockResolvedValue({ seccion: SECCION, advertencias: [] });
    const { onCreada } = montar({ abiertaAlInicio: true });
    await elegirCurso();
    fireEvent.change(within(dialogo()).getByLabelText(/Código de la sección/), {
      target: { value: '2' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear sección' }));
    await waitFor(() => expect(onCreada).toHaveBeenCalledWith(SECCION, []));
    expect(crear).toHaveBeenCalledWith({
      cursoId: 'c1',
      codigoSeccion: '2',
      tipoEspacioRequerido: 'AULA_TEORICA',
      docenteId: null,
      horarios: [],
    });
  });

  it('si el servidor rechaza la sección, deja el formulario abierto con el error', async () => {
    crear.mockRejectedValue(new Error('Ya existe esa sección'));
    const { onCreada } = montar({ abiertaAlInicio: true });
    await elegirCurso();
    fireEvent.change(within(dialogo()).getByLabelText(/Código de la sección/), {
      target: { value: '1' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Crear sección' }));

    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    expect(await within(dialogo()).findByRole('alert')).toBeInTheDocument();
    expect(onCreada).not.toHaveBeenCalled();
    expect(within(dialogo()).getByLabelText(/Código de la sección/)).toHaveValue('1');
  });

  it('Cancelar cierra y descarta lo escrito', async () => {
    montar({ abiertaAlInicio: true });
    fireEvent.change(within(dialogo()).getByLabelText(/Código de la sección/), {
      target: { value: '7' },
    });
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Nueva sección' }));
    expect(within(dialogo()).getByLabelText(/Código de la sección/)).toHaveValue('');
  });
});
