import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DetallePersona } from './DetallePersona';
import type { DetallePersonaProps } from './DetallePersona';
import { ProveedorAvisos } from '../../ui/Avisos';
import { vaciarCacheCarga } from '../../../hooks/useCarga';
import { restablecerClave } from '../../../services/admin';
import {
  desactivarAcceso,
  editarAlumno,
  editarDocente,
  obtenerAlumnoDetalle,
  obtenerDocenteDetalle,
  reactivarAcceso,
} from '../../../services/datosAcademicos';
import type {
  AlumnoDetalleDTO,
  CuentaPersonaDTO,
  DocenteDetalleDTO,
  SeccionDePersonaDTO,
} from '../../../types/datosAcademicos';

vi.mock('../../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/admin')>()),
  restablecerClave: vi.fn(),
}));
vi.mock('../../../services/datosAcademicos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/datosAcademicos')>()),
  obtenerDocenteDetalle: vi.fn(),
  obtenerAlumnoDetalle: vi.fn(),
  editarDocente: vi.fn(),
  editarAlumno: vi.fn(),
  desactivarAcceso: vi.fn(),
  reactivarAcceso: vi.fn(),
}));

const docenteDet = vi.mocked(obtenerDocenteDetalle);
const alumnoDet = vi.mocked(obtenerAlumnoDetalle);
const editarDoc = vi.mocked(editarDocente);
const editarAlu = vi.mocked(editarAlumno);
const desactivar = vi.mocked(desactivarAcceso);
const reactivar = vi.mocked(reactivarAcceso);
const restablecer = vi.mocked(restablecerClave);

const cuentaActiva: CuentaPersonaDTO = {
  estado: 'ACTIVA',
  usuarioLogin: 'D0001',
  fechaCreacion: '2026-03-01',
  fechaBaja: null,
  motivoBaja: null,
};

const seccion = (o: Partial<SeccionDePersonaDTO>): SeccionDePersonaDTO => ({
  seccionId: 'sec-teo',
  codigoCurso: '202SW0805',
  nombreCurso: 'GESTIÓN DE LA CONFIGURACIÓN',
  codigoSeccion: '1',
  periodo: '2026-2',
  tipoEspacioRequerido: 'AULA_TEORICA',
  activa: true,
  horarios: [{ diaSemana: 'LUNES', horaInicio: '09:00', horaFin: '11:00' }],
  ...o,
});

const docente = (o: Partial<DocenteDetalleDTO> = {}): DocenteDetalleDTO => ({
  id: 'doc-1',
  rol: 'DOCENTE',
  codigo: 'D0001',
  nombre: 'ROJAS PEREZ, MARIA',
  correo: 'maria.rojas@unmsm.edu.pe',
  departamento: 'Ingeniería de Software',
  seccionesQueDicta: 2,
  estadoCuenta: 'ACTIVA',
  cuenta: cuentaActiva,
  secciones: [
    seccion({}),
    seccion({
      seccionId: 'sec-lab',
      codigoSeccion: '1-LAB',
      tipoEspacioRequerido: 'LABORATORIO',
      activa: false,
      horarios: [{ diaSemana: 'MARTES', horaInicio: '14:00', horaFin: '16:00' }],
    }),
  ],
  accesibilidad: { condicionAccesible: false, condicionAccesibleHasta: null },
  ...o,
});

const alumno = (o: Partial<AlumnoDetalleDTO> = {}): AlumnoDetalleDTO => ({
  id: 'alu-1',
  rol: 'ALUMNO',
  codigo: '20200001',
  nombre: 'QUISPE RAMOS, LUIS',
  correo: 'luis.quispe@unmsm.edu.pe',
  seccionesMatriculadas: 1,
  estadoCuenta: 'ACTIVA',
  cuenta: { ...cuentaActiva, usuarioLogin: '20200001' },
  matriculas: [{ ...seccion({}), docente: 'ROJAS PEREZ, MARIA' }],
  accesibilidad: { condicionAccesible: false, condicionAccesibleHasta: null },
  ...o,
});

const montar = (props: Partial<DetallePersonaProps> = {}) => {
  const onCambio = vi.fn();
  const utilidades = render(
    <MemoryRouter>
      <ProveedorAvisos>
        <DetallePersona tipo="docentes" id="doc-1" onCambio={onCambio} {...props} />
      </ProveedorAvisos>
    </MemoryRouter>,
  );
  return { onCambio, ...utilidades };
};

describe('DetallePersona: detalle de un docente o un alumno', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    docenteDet.mockResolvedValue(docente());
    alumnoDet.mockResolvedValue(alumno());
  });

  it('muestra un esqueleto mientras carga', () => {
    docenteDet.mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
  });

  it('si falla la carga, muestra el error y permite reintentar', async () => {
    docenteDet.mockRejectedValueOnce(new Error('boom'));
    montar();
    const reintentar = await screen.findByRole('button', { name: /reintentar/i });
    fireEvent.click(reintentar);
    expect(await screen.findByText('Departamento')).toBeInTheDocument();
    expect(docenteDet).toHaveBeenCalledTimes(2);
  });

  it('muestra los datos del docente, sus secciones agrupadas por grupo y la cuenta', async () => {
    const onCabecera = vi.fn();
    montar({ onCabecera });

    expect(await screen.findByText('maria.rojas@unmsm.edu.pe')).toBeInTheDocument();
    expect(screen.getByText('Ingeniería de Software')).toBeInTheDocument();
    // La teoría y el laboratorio del grupo 1 cuentan como una sola sección.
    expect(screen.getByText('Secciones que dicta (1)')).toBeInTheDocument();
    expect(screen.getByText(/Grupo 1/)).toBeInTheDocument();
    const teoria = screen.getByRole('link', { name: 'Teoría' });
    expect(teoria.getAttribute('href')).toContain('202SW0805');
    expect(teoria.getAttribute('href')).toContain('sec-teo');
    expect(screen.getByRole('link', { name: 'Laboratorio (desactivada)' })).toBeInTheDocument();
    expect(screen.getByText(/Entra con el usuario D0001\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restablecer clave' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desactivar acceso' })).toBeInTheDocument();
    await waitFor(() =>
      expect(onCabecera).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'doc-1', codigo: 'D0001' }),
      ),
    );
  });

  it('indica la condición accesible con su fecha límite', async () => {
    docenteDet.mockResolvedValue(
      docente({
        accesibilidad: { condicionAccesible: true, condicionAccesibleHasta: '2026-12-15' },
      }),
    );
    montar();
    expect(await screen.findByText(/Clases en el piso 1 hasta el/)).toBeInTheDocument();
  });

  it('indica la condición accesible sin fecha límite', async () => {
    docenteDet.mockResolvedValue(
      docente({ accesibilidad: { condicionAccesible: true, condicionAccesibleHasta: null } }),
    );
    montar();
    expect(await screen.findByText('Clases en el piso 1')).toBeInTheDocument();
  });

  it('un docente sin secciones lo dice', async () => {
    docenteDet.mockResolvedValue(docente({ secciones: [] }));
    montar();
    expect(await screen.findByText('Ninguna sección en el periodo vigente.')).toBeInTheDocument();
    expect(screen.getByText('Secciones que dicta (0)')).toBeInTheDocument();
  });

  it('una sección sin franjas dice "sin horario"', async () => {
    docenteDet.mockResolvedValue(docente({ secciones: [seccion({ horarios: [] })] }));
    montar();
    expect(await screen.findByText('sin horario')).toBeInTheDocument();
  });

  it('muestra las matrículas del alumno con su docente', async () => {
    montar({ tipo: 'alumnos', id: 'alu-1' });
    expect(await screen.findByText('Matrículas (1)')).toBeInTheDocument();
    expect(screen.getByText(/Rojas Perez/i)).toBeInTheDocument();
    expect(screen.queryByText('Departamento')).toBeNull();
    expect(alumnoDet).toHaveBeenCalledWith('alu-1');
  });

  it('un alumno sin matrículas explica cómo matricularlo', async () => {
    alumnoDet.mockResolvedValue(alumno({ matriculas: [] }));
    montar({ tipo: 'alumnos', id: 'alu-1' });
    expect(await screen.findByText(/Para matricularlo, abre la sección/)).toBeInTheDocument();
  });

  describe('editar datos', () => {
    it('guarda solo lo que cambió en un docente y avisa a la lista', async () => {
      editarDoc.mockResolvedValue(docente({ nombre: 'ROJAS PEREZ, MARIA ELENA' }));
      const onCambiosPendientes = vi.fn();
      const { onCambio } = montar({ onCambiosPendientes });

      fireEvent.click(await screen.findByRole('button', { name: 'Editar datos' }));
      const guardar = screen.getByRole('button', { name: 'Guardar cambios' });
      expect(guardar).toBeDisabled();

      fireEvent.change(screen.getByLabelText(/Nombre completo/), {
        target: { value: 'ROJAS PEREZ, MARIA ELENA' },
      });
      expect(guardar).toBeEnabled();
      await waitFor(() => expect(onCambiosPendientes).toHaveBeenCalledWith(true));
      fireEvent.change(screen.getByLabelText(/Correo institucional/), {
        target: { value: 'NUEVO@unmsm.edu.pe' },
      });
      fireEvent.change(screen.getByLabelText(/Departamento académico/), {
        target: { value: 'Sistemas' },
      });
      fireEvent.click(guardar);

      await waitFor(() =>
        expect(editarDoc).toHaveBeenCalledWith('doc-1', {
          nombre: 'ROJAS PEREZ, MARIA ELENA',
          correoInstitucional: 'nuevo@unmsm.edu.pe',
          departamento: 'Sistemas',
        }),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
      expect(await screen.findByText('Se guardaron los datos.')).toBeInTheDocument();
    });

    it('en un alumno no pide departamento y envía el correo como "correo"', async () => {
      editarAlu.mockResolvedValue(alumno({ correo: 'otro@unmsm.edu.pe' }));
      const { onCambio } = montar({ tipo: 'alumnos', id: 'alu-1' });

      fireEvent.click(await screen.findByRole('button', { name: 'Editar datos' }));
      expect(screen.queryByLabelText(/Departamento académico/)).toBeNull();
      expect(screen.getByText('20200001', { selector: '.saie-codigo' })).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Correo institucional/), {
        target: { value: 'otro@unmsm.edu.pe' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() =>
        expect(editarAlu).toHaveBeenCalledWith('alu-1', { correo: 'otro@unmsm.edu.pe' }),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
    });

    it('si el servidor rechaza el cambio, muestra el error y sigue editando', async () => {
      editarAlu.mockRejectedValue(new Error('El correo ya existe'));
      const { onCambio } = montar({ tipo: 'alumnos', id: 'alu-1' });
      fireEvent.click(await screen.findByRole('button', { name: 'Editar datos' }));
      fireEvent.change(screen.getByLabelText(/Nombre completo/), { target: { value: 'Otro' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => expect(editarAlu).toHaveBeenCalled());
      expect(await screen.findByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument();
      expect(onCambio).not.toHaveBeenCalled();
    });

    it('cancelar vuelve a los datos sin guardar', async () => {
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Editar datos' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.getByText('maria.rojas@unmsm.edu.pe')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Editar datos' })).toBeInTheDocument();
      expect(editarDoc).not.toHaveBeenCalled();
    });

    it('con editarAlAbrir empieza editando', async () => {
      montar({ editarAlAbrir: true });
      expect(await screen.findByLabelText(/Nombre completo/)).toHaveValue('ROJAS PEREZ, MARIA');
      expect(screen.queryByRole('button', { name: 'Editar datos' })).toBeNull();
    });
  });

  describe('la cuenta', () => {
    it('restablecer la clave muestra la clave nueva una sola vez y refresca al terminar', async () => {
      restablecer.mockResolvedValue({
        codigo: 'D0001',
        nombre: 'ROJAS PEREZ, MARIA',
        rol: 'DOCENTE',
        claveInicial: 'Abc-1234',
        debeCambiarClave: true,
      });
      const { onCambio } = montar();

      fireEvent.click(await screen.findByRole('button', { name: 'Restablecer clave' }));
      expect(screen.getByText('¿Restablecer la clave?')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Sí, restablecer' }));

      expect(await screen.findByTestId('clave-inicial')).toHaveTextContent('Abc-1234');
      expect(restablecer).toHaveBeenCalledWith('D0001');
      expect(onCambio).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Listo, ya la anoté' }));
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId('clave-inicial')).toBeNull();
    });

    it('si falla el restablecimiento, no muestra ninguna clave', async () => {
      restablecer.mockRejectedValue(new Error('fallo'));
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Restablecer clave' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sí, restablecer' }));
      await waitFor(() => expect(restablecer).toHaveBeenCalled());
      expect(screen.queryByTestId('clave-inicial')).toBeNull();
    });

    it('cancelar el restablecimiento no llama al servicio', async () => {
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Restablecer clave' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      await waitFor(() => expect(screen.queryByText('¿Restablecer la clave?')).toBeNull());
      expect(restablecer).not.toHaveBeenCalled();
    });

    it('desactivar exige un motivo de al menos 3 letras y lo envía limpio', async () => {
      desactivar.mockResolvedValue({ id: 'doc-1' } as never);
      const { onCambio } = montar();

      fireEvent.click(await screen.findByRole('button', { name: 'Desactivar acceso' }));
      const dialogo = screen.getByRole('alertdialog');
      const confirmar = within(dialogo as HTMLElement).getByRole('button', {
        name: 'Desactivar acceso',
      });
      expect(confirmar).toBeDisabled();
      fireEvent.change(screen.getByLabelText('Motivo'), {
        target: { value: '  Dejó la Facultad ' },
      });
      expect(confirmar).toBeEnabled();
      fireEvent.click(confirmar);

      await waitFor(() =>
        expect(desactivar).toHaveBeenCalledWith('docentes', 'doc-1', 'Dejó la Facultad'),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
      expect(await screen.findByText(/Se desactivó el acceso de/)).toBeInTheDocument();
    });

    it('si falla la desactivación, no avisa a la lista', async () => {
      desactivar.mockRejectedValue(new Error('fallo'));
      const { onCambio } = montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Desactivar acceso' }));
      fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Renunció' } });
      const dialogo = screen.getByRole('alertdialog');
      fireEvent.click(
        within(dialogo as HTMLElement).getByRole('button', { name: 'Desactivar acceso' }),
      );
      await waitFor(() => expect(desactivar).toHaveBeenCalled());
      expect(onCambio).not.toHaveBeenCalled();
    });

    it('una cuenta desactivada muestra desde cuándo y por qué, y se reactiva', async () => {
      docenteDet.mockResolvedValue(
        docente({
          cuenta: {
            ...cuentaActiva,
            estado: 'DESACTIVADA',
            fechaBaja: '2026-11-20',
            motivoBaja: 'Dejó la Facultad',
          },
        }),
      );
      reactivar.mockResolvedValue({ id: 'doc-1' } as never);
      const { onCambio } = montar();

      expect(await screen.findByText(/Desde el .* · Dejó la Facultad/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Restablecer clave' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Reactivar acceso' }));
      fireEvent.click(screen.getByRole('button', { name: 'Reactivar' }));

      await waitFor(() => expect(reactivar).toHaveBeenCalledWith('docentes', 'doc-1'));
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
      expect(await screen.findByText(/vuelve a tener acceso/)).toBeInTheDocument();
    });

    it('una cuenta desactivada sin datos dice que no hay motivo registrado', async () => {
      docenteDet.mockResolvedValue(
        docente({
          cuenta: { ...cuentaActiva, estado: 'DESACTIVADA', fechaBaja: null, motivoBaja: null },
        }),
      );
      montar();
      expect(await screen.findByText('Sin motivo registrado.')).toBeInTheDocument();
    });

    it('sin cuenta no puede iniciar sesión y no ofrece acciones', async () => {
      docenteDet.mockResolvedValue(
        docente({
          cuenta: { ...cuentaActiva, estado: 'SIN_CUENTA', usuarioLogin: null },
        }),
      );
      montar();
      expect(await screen.findByText('No puede iniciar sesión.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Restablecer clave' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Desactivar acceso' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Reactivar acceso' })).toBeNull();
    });
  });
});
