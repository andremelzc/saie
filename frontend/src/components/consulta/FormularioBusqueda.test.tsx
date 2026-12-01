import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FormularioBusqueda } from './FormularioBusqueda';
import { detectarTipoCodigo } from '../../utils/consulta';
import api from '../../services/api';
import type { ConsultaAlumnoResponseDTO, ConsultaCursoResponseDTO } from '../../types/consulta';

// F-20: el alumno se consulta con POST (código y DNI) y el curso con GET. Las
// dos llamadas comparten el mock, así cada prueba prepara la respuesta una sola vez.
const consultar = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({
  default: { get: consultar, post: consultar },
  api: { get: consultar, post: consultar },
}));

describe('detectarTipoCodigo (Issue #134 / 3.5)', () => {
  it('detecta correctamente un código de alumno de 8 dígitos', () => {
    expect(detectarTipoCodigo('20200001')).toBe('ALUMNO');
    expect(detectarTipoCodigo('22200101')).toBe('ALUMNO');
  });

  it('detecta correctamente un código de curso con letras, números y guion', () => {
    expect(detectarTipoCodigo('CC-101')).toBe('CURSO');
    expect(detectarTipoCodigo('SI-201')).toBe('CURSO');
    expect(detectarTipoCodigo('is-301')).toBe('CURSO');
    expect(detectarTipoCodigo('202SW0104')).toBe('CURSO');
    expect(detectarTipoCodigo('202sw0806')).toBe('CURSO');
  });

  it('rechaza entradas vacías, con espacios o longitudes incorrectas', () => {
    expect(detectarTipoCodigo('')).toBeNull();
    expect(detectarTipoCodigo('   ')).toBeNull();
    expect(detectarTipoCodigo('2020 0001')).toBeNull();
    expect(detectarTipoCodigo('CC 101')).toBeNull();
    expect(detectarTipoCodigo('1234567')).toBeNull(); // 7 dígitos
    expect(detectarTipoCodigo('123456789')).toBeNull(); // 9 dígitos
    expect(detectarTipoCodigo('ALUMNO')).toBeNull();
    expect(detectarTipoCodigo('CC--101')).toBeNull();
  });
});

const CAMPO = /Código de alumno, o nombre o código del curso/i;
const ERROR_FORMATO =
  'Escribe 8 dígitos (alumno), un código de curso como 202SW0104 o al menos 3 letras del nombre del curso.';

const escribirDni = (dni = '45678912') =>
  fireEvent.change(screen.getByLabelText(/^DNI/), { target: { value: dni } });

describe('FormularioBusqueda (Issue #134 / 3.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza el campo accesible y el botón habilitado desde el inicio', () => {
    render(<FormularioBusqueda />);

    const input = screen.getByLabelText(CAMPO);
    const boton = screen.getByRole('button', { name: /buscar/i });

    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('placeholder', 'Ej. 20200001, Minería de datos o 202SW0104');
    expect(boton).toBeEnabled();

    // Sin errores al empezar y sin campo de DNI hasta que se escribe un código de alumno.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByLabelText(/^DNI/)).not.toBeInTheDocument();
  });

  it('mantiene el botón habilitado y valida el formato al intentar enviar', () => {
    render(<FormularioBusqueda />);

    const input = screen.getByLabelText(CAMPO);
    const boton = screen.getByRole('button', { name: /buscar/i });

    // El botón no se deshabilita por el formato: al pulsarlo se explica qué corregir.
    fireEvent.change(input, { target: { value: '1234' } });
    expect(boton).toBeEnabled();
    fireEvent.click(boton);
    expect(screen.getByText(ERROR_FORMATO)).toBeInTheDocument();

    // Entrada válida de alumno (8 dígitos)
    fireEvent.change(input, { target: { value: '20200001' } });
    expect(boton).toBeEnabled();
    expect(screen.getByText('Estudiante detectado')).toBeInTheDocument();

    // Entrada válida de curso (CC-101)
    fireEvent.change(input, { target: { value: 'CC-101' } });
    expect(boton).toBeEnabled();
    expect(screen.getByText('Curso detectado')).toBeInTheDocument();
  });

  it('no muestra error de formato mientras el usuario escribe, pero sí al salir del campo (onBlur)', () => {
    render(<FormularioBusqueda />);

    const input = screen.getByLabelText(CAMPO);

    // Usuario escribe formato incompleto: no debe haber alerta visible aún
    fireEvent.change(input, { target: { value: '12345' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Usuario sale del campo (onBlur): debe aparecer el mensaje con icono
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(ERROR_FORMATO)).toBeInTheDocument();

    // Si el usuario vuelve a escribir, el error desaparece inmediatamente
    fireEvent.change(input, { target: { value: '123456' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('muestra mensaje de error de formato al intentar enviar con formato inválido', () => {
    render(<FormularioBusqueda />);

    const form = screen.getByLabelText('Formulario de consulta de espacios');
    const input = screen.getByLabelText(CAMPO);

    // Dos letras no son un código ni bastan para buscar un curso por nombre.
    fireEvent.change(input, { target: { value: 'AB' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Intento de envío del formulario
    fireEvent.submit(form);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(ERROR_FORMATO)).toBeInTheDocument();
  });

  it('consulta endpoint de alumno cuando el código es de 8 dígitos y ejecuta onBuscar', async () => {
    const mockAlumnoData: ConsultaAlumnoResponseDTO = {
      alumno: {
        codigo: '20200001',
        nombre: 'Valeria',
      },
      asignaciones: [],
    };

    vi.mocked(api.get).mockResolvedValueOnce({
      data: { success: true, data: mockAlumnoData },
    });

    const onBuscarMock = vi.fn();
    render(<FormularioBusqueda onBuscar={onBuscarMock} />);

    const input = screen.getByLabelText(CAMPO);

    fireEvent.change(input, { target: { value: '20200001' } });
    // F-20: el código de alumno pide además el DNI; el botón va tras él.
    escribirDni();
    fireEvent.click(screen.getByRole('button', { name: /buscar/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/v1/consulta/alumno', {
        codigo: '20200001',
        dni: '45678912',
      });
    });

    expect(onBuscarMock).toHaveBeenCalledWith(
      { tipo: 'ALUMNO', datos: mockAlumnoData },
      '20200001',
      'ALUMNO',
    );
  });

  it('consulta endpoint de curso cuando el código tiene guion y normaliza a mayúsculas', async () => {
    const mockCursoData: ConsultaCursoResponseDTO = {
      curso: {
        codigo: 'CC-101',
        nombre: 'Ciencias de la Computación I',
      },
      secciones: [],
    };

    vi.mocked(api.get).mockResolvedValueOnce({
      data: { success: true, data: mockCursoData },
    });

    const onBuscarMock = vi.fn();
    render(<FormularioBusqueda onBuscar={onBuscarMock} />);

    const input = screen.getByLabelText(CAMPO);
    const boton = screen.getByRole('button', { name: /buscar/i });

    fireEvent.change(input, { target: { value: 'cc-101' } });
    fireEvent.click(boton);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/v1/consulta/curso/CC-101');
    });

    expect(onBuscarMock).toHaveBeenCalledWith(
      { tipo: 'CURSO', datos: mockCursoData },
      'CC-101',
      'CURSO',
    );
  });

  it('muestra un mensaje de conexión cuando el servidor no responde', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Network Error'));

    const onErrorMock = vi.fn();
    render(<FormularioBusqueda onError={onErrorMock} />);

    fireEvent.change(screen.getByLabelText(CAMPO), {
      target: { value: '20200001' },
    });
    // F-20: el código de alumno pide además el DNI; el botón va tras él.
    escribirDni();
    fireEvent.click(screen.getByRole('button', { name: /buscar/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo conectar/i);
    expect(onErrorMock).toHaveBeenCalledWith(
      'No se pudo conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.',
      undefined,
    );
  });

  it('muestra mensaje de error cuando el backend responde 404', async () => {
    vi.mocked(api.get).mockRejectedValueOnce({
      response: {
        status: 404,
        data: {
          success: false,
          message: 'No se encontró ningún estudiante con el código 20200001',
        },
      },
    });

    const onErrorMock = vi.fn();
    render(<FormularioBusqueda onError={onErrorMock} />);

    const input = screen.getByLabelText(CAMPO);

    fireEvent.change(input, { target: { value: '20200001' } });
    // F-20: el código de alumno pide además el DNI; el botón va tras él.
    escribirDni();
    fireEvent.click(screen.getByRole('button', { name: /buscar/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(
      screen.getByText('No se encontró ningún estudiante con el código 20200001'),
    ).toBeInTheDocument();
    expect(onErrorMock).toHaveBeenCalledWith(
      'No se encontró ningún estudiante con el código 20200001',
      404,
    );

    // Al volver a escribir, el error debe desaparecer
    fireEvent.change(input, { target: { value: '20200002' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('un campo vacío no se marca como error al salir de él', () => {
    render(<FormularioBusqueda />);
    const input = screen.getByLabelText(CAMPO);

    fireEvent.focus(input);
    fireEvent.blur(input);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('si se intenta enviar vacío pide el código con un mensaje propio', () => {
    render(<FormularioBusqueda />);

    fireEvent.submit(screen.getByLabelText('Formulario de consulta de espacios'));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escribe tu código de alumno, o el nombre o código de un curso.',
    );
  });

  it('un código de alumno sin DNI pide el DNI y no consulta', () => {
    render(<FormularioBusqueda />);

    fireEvent.change(screen.getByLabelText(CAMPO), { target: { value: '20200001' } });
    fireEvent.click(screen.getByRole('button', { name: /buscar/i }));

    expect(screen.getByText('Escribe tu DNI para ver tus aulas.')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('por el nombre del curso muestra los que coinciden y busca el elegido', async () => {
    const mockCursoData: ConsultaCursoResponseDTO = {
      curso: { codigo: '202SW0804', nombre: 'Minería de Datos' },
      secciones: [],
    };
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        data: { success: true, data: [{ codigo: '202SW0804', nombre: 'Minería de Datos' }] },
      })
      .mockResolvedValueOnce({ data: { success: true, data: mockCursoData } });

    const onBuscarMock = vi.fn();
    render(<FormularioBusqueda onBuscar={onBuscarMock} />);

    const input = screen.getByLabelText(CAMPO);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'minería' } });

    fireEvent.click(await screen.findByRole('option', { name: /Minería de Datos/ }));

    expect(api.get).toHaveBeenCalledWith('/v1/consulta/cursos', { params: { q: 'minería' } });
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/v1/consulta/curso/202SW0804');
    });
    expect(onBuscarMock).toHaveBeenCalledWith(
      { tipo: 'CURSO', datos: mockCursoData },
      '202SW0804',
      'CURSO',
    );
  });

  it('avisa a la vista cuando se edita el campo', () => {
    const onCambio = vi.fn();
    render(<FormularioBusqueda onCambio={onCambio} />);

    fireEvent.change(screen.getByLabelText(CAMPO), {
      target: { value: '2' },
    });

    expect(onCambio).toHaveBeenCalledTimes(1);
  });

  it('con mostrarErrorServidor desactivado no repite el error bajo el campo pero sí avisa por onError', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Network Error'));
    const onError = vi.fn();
    render(<FormularioBusqueda mostrarErrorServidor={false} onError={onError} />);

    fireEvent.change(screen.getByLabelText(CAMPO), {
      target: { value: '20200001' },
    });
    // F-20: el código de alumno pide además el DNI; el botón va tras él.
    escribirDni();
    fireEvent.click(screen.getByRole('button', { name: /buscar/i }));

    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
