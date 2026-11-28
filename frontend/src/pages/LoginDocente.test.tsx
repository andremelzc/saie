import type React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LoginDocente } from './LoginDocente';
import api from '../services/api';
import type { LoginResponseDTO } from '../types/auth';

vi.mock('../services/api', () => ({
  default: {
    post: vi.fn(),
  },
  api: {
    post: vi.fn(),
  },
}));

/** Los logins incluyen enlaces del router (volver al inicio, otros portales). */
function renderizar(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('LoginDocente (Issue #204 / 7.7)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza el formulario con código de docente y clave, sin opción de crear cuenta', () => {
    renderizar(<LoginDocente />);

    expect(screen.getByRole('heading', { name: /Portal del Docente/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Código de docente/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Contraseña/i, { selector: 'input' })).toBeInTheDocument();

    const botonSubmit = screen.getByRole('button', { name: /Iniciar sesión/i });
    expect(botonSubmit).toBeInTheDocument();
    expect(botonSubmit).toBeEnabled();

    // Verificación crítica: NO debe existir opción para crear cuenta o registrarse
    expect(screen.queryByText(/crear cuenta/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/registrarse/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /crear cuenta/i })).not.toBeInTheDocument();
  });

  it('muestra el label "Código de docente" con su ayuda y sin ejemplo', () => {
    renderizar(<LoginDocente />);

    const inputCodigo = screen.getByLabelText(/Código de docente/i);
    expect(inputCodigo).toHaveAttribute('placeholder', '');
    expect(inputCodigo).toHaveAccessibleDescription('Tu código de docente, el mismo del SUM');
  });

  it('permite alternar la visibilidad de la contraseña con el botón de ojo', () => {
    renderizar(<LoginDocente />);

    const inputClave = screen.getByLabelText(/^Contraseña/i, { selector: 'input' });
    const botonToggle = screen.getByRole('button', { name: /Mostrar contraseña/i });

    expect(inputClave).toHaveAttribute('type', 'password');

    fireEvent.click(botonToggle);
    expect(inputClave).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /Ocultar contraseña/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ocultar contraseña/i }));
    expect(inputClave).toHaveAttribute('type', 'password');
  });

  it('valida al salir del campo y al enviar muestra un resumen con foco en el primer error (Issue 3.41)', () => {
    renderizar(<LoginDocente />);

    const inputCodigo = screen.getByLabelText(/Código de docente/i);
    const inputClave = screen.getByLabelText(/^Contraseña/i, { selector: 'input' });

    fireEvent.blur(inputCodigo);
    expect(inputCodigo).toHaveAttribute('aria-invalid', 'true');
    expect(inputCodigo).toHaveAccessibleDescription(/Ingresa tu/);

    fireEvent.change(inputCodigo, { target: { value: 'D001' } });
    expect(inputCodigo).not.toHaveAttribute('aria-invalid');

    fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/i }));
    const resumen = screen.getByRole('alert');
    expect(resumen).toHaveTextContent('Corrige 1 dato para continuar');
    expect(resumen).toHaveTextContent('Ingresa tu contraseña.');
    expect(inputClave).toHaveFocus();
  });

  it('envía "codigo" (no correo) a /v1/auth/docente/login y ejecuta onLoginExitoso al autenticar con éxito', async () => {
    const mockRespuesta: LoginResponseDTO = {
      token: 'jwt-token-ficticio',
      rol: 'DOCENTE',
      debeCambiarClave: false,
      expiresIn: '8h',
    };

    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        success: true,
        data: mockRespuesta,
      },
    });

    const onLoginExitosoMock = vi.fn();
    renderizar(<LoginDocente onLoginExitoso={onLoginExitosoMock} />);

    fireEvent.change(screen.getByLabelText(/Código de docente/i), {
      target: { value: 'D001' },
    });
    fireEvent.change(screen.getByLabelText(/^Contraseña/i, { selector: 'input' }), {
      target: { value: 'claveSegura123' },
    });

    const botonSubmit = screen.getByRole('button', { name: /Iniciar sesión/i });
    fireEvent.click(botonSubmit);

    await waitFor(() => {
      // Verifica que el campo enviado es "codigo", no "usuario" ni "correo"
      expect(api.post).toHaveBeenCalledWith('/v1/auth/docente/login', {
        codigo: 'D001',
        clave: 'claveSegura123',
      });
    });

    expect(onLoginExitosoMock).toHaveBeenCalledWith(mockRespuesta);
  });

  it('muestra mensaje claro cuando el backend responde 401, indicando gestión por Coordinación Académica', async () => {
    vi.mocked(api.post).mockRejectedValueOnce({
      response: {
        status: 401,
        data: {
          success: false,
          message: 'Credenciales inválidas',
        },
      },
    });

    renderizar(<LoginDocente />);

    fireEvent.change(screen.getByLabelText(/Código de docente/i), {
      target: { value: 'D001' },
    });
    fireEvent.change(screen.getByLabelText(/^Contraseña/i, { selector: 'input' }), {
      target: { value: 'claveErronea' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        /Credenciales inválidas. Las cuentas de acceso son administradas por Coordinación Académica/i,
      ),
    ).toBeInTheDocument();

    expect(screen.queryByText(/crear cuenta/i)).not.toBeInTheDocument();
  });

  it('muestra estado de carga (spinner) mientras se procesa el login y deshabilita el formulario', async () => {
    // Promesa que nunca resuelve para mantener el estado cargando
    vi.mocked(api.post).mockReturnValueOnce(new Promise(() => {}));

    renderizar(<LoginDocente />);

    fireEvent.change(screen.getByLabelText(/Código de docente/i), {
      target: { value: 'D001' },
    });
    fireEvent.change(screen.getByLabelText(/^Contraseña/i, { selector: 'input' }), {
      target: { value: 'claveSegura123' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/i }));

    await waitFor(() => {
      expect(screen.getByText(/Iniciando sesión/i)).toBeInTheDocument();
    });

    expect(screen.getByLabelText(/Código de docente/i)).toBeDisabled();
    expect(screen.getByLabelText(/^Contraseña/i, { selector: 'input' })).toBeDisabled();
  });
});
