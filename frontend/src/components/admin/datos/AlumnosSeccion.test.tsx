import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProveedorAvisos } from '../../ui/Avisos';
import { vaciarCacheCarga } from '../../../hooks/useCarga';
import { matricular, obtenerMatriculados, retirar } from '../../../services/datosAcademicos';
import { pegarListaMatriculas } from '../../../services/importaciones';
import type { AlumnoMatriculadoDTO, ResultadoMatriculaDTO } from '../../../types/datosAcademicos';
import { AlumnosSeccion } from './AlumnosSeccion';

vi.mock('../../../services/importaciones', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/importaciones')>()),
  pegarListaMatriculas: vi.fn(),
}));
vi.mock('../../../services/datosAcademicos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/datosAcademicos')>()),
  obtenerMatriculados: vi.fn(),
  matricular: vi.fn(),
  retirar: vi.fn(),
}));

const listar = vi.mocked(obtenerMatriculados);
const matricularMock = vi.mocked(matricular);
const retirarMock = vi.mocked(retirar);

const alumno = (o: Partial<AlumnoMatriculadoDTO> = {}): AlumnoMatriculadoDTO => ({
  alumnoId: 'a1',
  codigo: '20200001',
  nombre: 'PEREZ GARCIA, ANA',
  correo: 'ana@uni.edu',
  movilidadReducida: false,
  estadoCuenta: 'ACTIVA',
  ...o,
});

const ANA = alumno();
const LUIS = alumno({
  alumnoId: 'a2',
  codigo: '20200002',
  nombre: 'LOPEZ DIAZ, LUIS',
  movilidadReducida: true,
});

const resultado = (
  a: AlumnoMatriculadoDTO,
  advertencias: string[] = [],
): ResultadoMatriculaDTO => ({
  seccionId: 's1',
  alumno: a,
  alumnosMatriculados: 3,
  advertencias,
});

const onCambio = vi.fn();

const montar = (activa = true) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <AlumnosSeccion seccionId="s1" activa={activa} onCambio={onCambio} />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

describe('AlumnosSeccion (alumnos de una sección)', () => {
  beforeEach(() => {
    vaciarCacheCarga();
    vi.clearAllMocks();
    listar.mockResolvedValue([ANA, LUIS]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lista a los alumnos con su código y la marca de piso 1', async () => {
    montar();
    expect(screen.getByText('Cargando alumnos…')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Alumnos (2)' })).toBeInTheDocument();
    expect(screen.getByText('20200001')).toBeInTheDocument();
    expect(screen.getByText('Piso 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retirar a .*Ana/i })).toBeInTheDocument();
    expect(listar).toHaveBeenCalledWith('s1');
  });

  it('sin alumnos muestra el estado vacío', async () => {
    listar.mockResolvedValue([]);
    montar();
    expect(await screen.findByText('Aún no hay alumnos matriculados.')).toBeInTheDocument();
  });

  it('si falla la carga muestra el error y permite reintentar', async () => {
    listar.mockRejectedValueOnce(new Error('falló')).mockResolvedValueOnce([ANA]);
    montar();
    const reintentar = await screen.findByRole('button', { name: /reintentar/i });
    fireEvent.click(reintentar);
    expect(await screen.findByRole('heading', { name: 'Alumnos (1)' })).toBeInTheDocument();
  });

  it('una sección desactivada no ofrece matricular', async () => {
    montar(false);
    await screen.findByText('20200001');
    expect(
      screen.getByText('La sección está desactivada: no admite matrículas nuevas.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Matricular' })).not.toBeInTheDocument();
  });

  it('un código que no tiene 8 dígitos se rechaza sin llamar al servicio', async () => {
    montar();
    await screen.findByText('20200001');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    fireEvent.change(screen.getByLabelText('Códigos de los alumnos'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    expect(
      await screen.findByText('El código del alumno tiene 8 dígitos (ej. 20200001).'),
    ).toBeInTheDocument();
    expect(matricularMock).not.toHaveBeenCalled();
  });

  it('matricula un código, recarga la lista y muestra las advertencias del aula', async () => {
    matricularMock.mockResolvedValue(
      resultado(alumno({ alumnoId: 'a3', codigo: '20200003', nombre: 'RAMOS SOTO, MARIA' }), [
        'El aula ya no alcanza para 31 alumnos.',
      ]),
    );
    montar();
    await screen.findByText('20200001');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    fireEvent.change(screen.getByLabelText('Códigos de los alumnos'), {
      target: { value: ' 20200003 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    expect(await screen.findByText('Revisa el aula de la sección:')).toBeInTheDocument();
    expect(screen.getByText('El aula ya no alcanza para 31 alumnos.')).toBeInTheDocument();
    expect(matricularMock).toHaveBeenCalledWith('s1', '20200003');
    expect(onCambio).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
  });

  it('si el servicio rechaza la matrícula, el error queda junto al cuadro', async () => {
    matricularMock.mockRejectedValue(new Error('falló'));
    montar();
    await screen.findByText('20200001');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    fireEvent.change(screen.getByLabelText('Códigos de los alumnos'), {
      target: { value: '20200009' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Códigos de los alumnos')).toHaveAttribute(
        'aria-invalid',
        'true',
      ),
    );
    expect(onCambio).not.toHaveBeenCalled();
  });

  it('Cancelar cierra el cuadro de matrícula y vuelve el botón', async () => {
    montar();
    await screen.findByText('20200001');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    expect(screen.queryByRole('button', { name: /^Matricular$/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Códigos de los alumnos')).not.toBeInTheDocument();
  });

  it('varios códigos pegados se matriculan por la lista y recargan al terminar', async () => {
    const pegar = vi.mocked(pegarListaMatriculas);
    pegar.mockResolvedValue({
      seccion: {
        id: 's1',
        codigoCurso: 'IS101',
        nombreCurso: 'A',
        codigoSeccion: '1',
        periodo: 'p',
      },
      seMatriculan: [{ codigo: '20200004', nombre: 'DIAZ, JUAN' }],
      yaEstaban: [],
      noExisten: [],
      invalidos: [],
      guardado: false,
      loteId: null,
    });
    montar();
    await screen.findByText('20200001');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    fireEvent.change(screen.getByLabelText('Códigos de los alumnos'), {
      target: { value: '20200004 20200005' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Matricular a 1' }));
    await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
  });

  describe('retirar', () => {
    const abrirRetiro = async () => {
      montar();
      await screen.findByText('20200001');
      fireEvent.click(screen.getByRole('button', { name: /Retirar a .*Ana/i }));
      return screen.findByRole('alertdialog');
    };

    it('pide confirmación y Cancelar no retira a nadie', async () => {
      const dialogo = await abrirRetiro();
      expect(within(dialogo).getByText('¿Retirar de la sección?')).toBeInTheDocument();
      expect(within(dialogo).getByText(/dejará de estar matriculado/)).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(retirarMock).not.toHaveBeenCalled();
    });

    it('retira, avisa y permite deshacer matriculándolo de nuevo', async () => {
      retirarMock.mockResolvedValue(undefined as never);
      matricularMock.mockResolvedValue(resultado(ANA));
      const dialogo = await abrirRetiro();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Retirar' }));
      expect(await screen.findByText(/Se retiró a/)).toBeInTheDocument();
      expect(retirarMock).toHaveBeenCalledWith('s1', 'a1');
      expect(onCambio).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
      await waitFor(() => expect(matricularMock).toHaveBeenCalledWith('s1', '20200001'));
      await waitFor(() => expect(screen.queryByText(/Se retiró a/)).not.toBeInTheDocument());
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(2));
    });

    it('si falla al retirar, no hay aviso de retiro ni cambio', async () => {
      retirarMock.mockRejectedValue(new Error('falló'));
      const dialogo = await abrirRetiro();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Retirar' }));
      await waitFor(() => expect(retirarMock).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(screen.queryByText(/Se retiró a/)).not.toBeInTheDocument();
      expect(onCambio).not.toHaveBeenCalled();
    });

    it('el aviso con Deshacer desaparece solo pasados 10 segundos', async () => {
      retirarMock.mockResolvedValue(undefined as never);
      const dialogo = await abrirRetiro();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Retirar' }));
      await screen.findByText(/Se retiró a/);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_500);
      });
      expect(screen.queryByText(/Se retiró a/)).not.toBeInTheDocument();
    });
  });
});
