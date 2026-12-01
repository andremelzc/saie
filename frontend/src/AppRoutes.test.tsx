import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, configure, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import AppRoutes from './AppRoutes';
import api from './services/api';
import { borrarSesion, guardarSesion, obtenerToken } from './services/sesion';
import type { RolCuenta } from './types/auth';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { ahoraEnSegundos, crearToken } from './test/helpers';

// Las páginas se cargan diferidas: con la instrumentación de cobertura tardan más de 1 s.
configure({ asyncUtilTimeout: 3000 });

function renderizar(ruta: string) {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function iniciarSesionDePrueba(rol: RolCuenta, segundosDeVida = 3600, debeCambiarClave = false) {
  guardarSesion({
    token: crearToken(ahoraEnSegundos() + segundosDeVida, rol),
    rol,
    debeCambiarClave,
    expiresIn: '8h',
  });
}

const aviso = /Tu sesión venció/i;

/** Los inicios del alumno y del docente saludan según la hora del día. */
const SALUDO = /^Buen(os días|as tardes|as noches)$/;

describe('Rutas, sesión y roles (Issue #217 / 4.25)', () => {
  const adapterOriginal = api.defaults.adapter;

  beforeEach(() => {
    borrarSesion();
    sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    api.defaults.adapter = adapterOriginal;
    vi.restoreAllMocks();
  });

  describe('rutas públicas', () => {
    it('la consulta de espacios no requiere sesión (Issue 3.7)', async () => {
      renderizar('/consulta');

      expect(
        await screen.findByRole('heading', { name: 'Consulta de espacios' }),
      ).toBeInTheDocument();
    });
  });

  describe('rutas privadas', () => {
    it('rechaza a un usuario sin sesión y lo lleva al login', async () => {
      renderizar('/admin');

      expect(
        await screen.findByRole('heading', { name: 'Panel Administrativo' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Inicio' })).not.toBeInTheDocument();
    });

    it('cada área privada redirige al login de su rol cuando no hay sesión', async () => {
      const { unmount } = renderizar('/estudiante');
      expect(
        await screen.findByRole('heading', { name: 'Portal del Estudiante' }),
      ).toBeInTheDocument();
      unmount();

      renderizar('/docente');
      expect(
        await screen.findByRole('heading', { name: 'Portal del Docente' }),
      ).toBeInTheDocument();
    });

    it('rechaza con un mensaje claro a un usuario con un rol no autorizado', async () => {
      iniciarSesionDePrueba('ALUMNO');
      renderizar('/admin');

      expect(
        await screen.findByRole('heading', { name: 'Acceso no autorizado' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/no tiene permiso/i);
      expect(screen.queryByRole('heading', { name: 'Inicio' })).not.toBeInTheDocument();
    });

    it('permite el acceso a un rol autorizado (Jefatura al panel administrativo)', async () => {
      iniciarSesionDePrueba('JEFATURA_LABORATORIOS');
      vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } } as never);
      renderizar('/admin');

      expect(await screen.findByRole('heading', { name: 'Inicio' })).toBeInTheDocument();
    });
  });

  describe('portal docente, incidencias y laboratorios (Issues 7.8 a 7.12 y 4.16)', () => {
    it.each([
      ['DOCENTE', '/docente', SALUDO],
      ['DOCENTE', '/docente/horario', 'Mi horario'],
      ['DOCENTE', '/docente/espacios', 'Mapa'],
      ['DOCENTE', '/docente/incidencias', 'Mis incidencias'],
      ['JEFATURA_LABORATORIOS', '/admin/incidencias', 'Incidencias'],
      ['COORDINACION_ACADEMICA', '/admin/laboratorios', 'Laboratorios'],
      ['JEFATURA_LABORATORIOS', '/admin/laboratorios', 'Laboratorios'],
      ['COORDINACION_ACADEMICA', '/admin/software', 'Catálogo de software'],
      ['JEFATURA_LABORATORIOS', '/admin/software', 'Catálogo de software'],
    ] as const)('%s autorizado ve "%s"', async (rol, ruta, titulo) => {
      iniciarSesionDePrueba(rol);
      renderizar(ruta);

      expect(
        await screen.findByRole('heading', { name: titulo }, { timeout: 3000 }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/próximamente/i)).toBeNull();
    });
  });

  describe('pantallas en desarrollo', () => {
    it.each([['COORDINACION_ACADEMICA', '/admin/proximamente', 'Hoja de ruta']] as const)(
      '%s autorizado ve "%s"',
      async (rol, ruta, titulo) => {
        iniciarSesionDePrueba(rol);
        renderizar(ruta);

        expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(/próximamente/i);
      },
    );

    // E-02 y E-03: las altas y las claves viven en «Docentes y alumnos» (o en el cambio de la
    // clave propia, para Jefatura); las rutas antiguas llevan allí.
    it.each([
      ['COORDINACION_ACADEMICA', '/admin/alumnos/nuevo', 'Nuevo alumno'],
      ['COORDINACION_ACADEMICA', '/admin/docentes/nuevo', 'Nuevo docente'],
      ['COORDINACION_ACADEMICA', '/admin/claves', 'Docentes y alumnos'],
      ['JEFATURA_LABORATORIOS', '/admin/claves', 'Cambia tu clave'],
    ] as const)('%s entra a "%s"', async (rol, ruta, titulo) => {
      iniciarSesionDePrueba(rol);
      renderizar(ruta);

      expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
    });

    it('Jefatura no entra a las altas de Coordinación', async () => {
      iniciarSesionDePrueba('JEFATURA_LABORATORIOS');
      renderizar('/admin/alumnos/nuevo');

      expect(
        await screen.findByRole('heading', { name: 'Acceso no autorizado' }),
      ).toBeInTheDocument();
    });

    it.each(['ALUMNO', 'DOCENTE', 'COORDINACION_ACADEMICA', 'JEFATURA_LABORATORIOS'] as const)(
      '%s con la clave inicial pendiente ve la pantalla de cambio de clave (Issues 4.21 y 4.45)',
      async (rol) => {
        iniciarSesionDePrueba(rol, 3600, true);
        renderizar('/cambiar-clave');

        expect(await screen.findByRole('heading', { name: 'Cambia tu clave' })).toBeInTheDocument();
      },
    );

    it('con la clave inicial pendiente, el resto de las rutas llevan al cambio de clave', async () => {
      iniciarSesionDePrueba('ALUMNO', 3600, true);
      renderizar('/estudiante');

      expect(await screen.findByRole('heading', { name: 'Cambia tu clave' })).toBeInTheDocument();
    });

    it('sin sesión, el cambio de clave lleva al login', async () => {
      renderizar('/cambiar-clave');

      expect(
        await screen.findByRole('heading', { name: 'Portal del Estudiante' }),
      ).toBeInTheDocument();
    });

    it('Coordinación entra al mapa de ocupación por piso', async () => {
      iniciarSesionDePrueba('COORDINACION_ACADEMICA');
      // El mapa pide la ocupación real de cada pabellón y piso: se responde un piso vacío.
      api.defaults.adapter = async (
        config: InternalAxiosRequestConfig,
      ): Promise<AxiosResponse> => ({
        data: { success: true, data: { ...config.params, espacios: [] } },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      });
      renderizar('/admin/mapa');
      expect(
        await screen.findByRole('heading', { name: 'Espacios' }, { timeout: 5000 }),
      ).toBeInTheDocument();
      // El mapa pide seis consultas y dibuja los planos: con la máquina cargada pasa de 1 s.
      expect(
        await screen.findByRole('group', { name: /Plano del piso 1/ }, { timeout: 5000 }),
      ).toBeInTheDocument();
    }, 10000);

    // D-03: los pedidos de software llegan a la bandeja única de «Solicitudes».
    it('Coordinación entra a la bandeja de solicitudes', async () => {
      iniciarSesionDePrueba('COORDINACION_ACADEMICA');
      vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } } as never);
      renderizar('/admin/solicitudes');
      expect(await screen.findByRole('heading', { name: 'Solicitudes' })).toBeInTheDocument();
    });

    it('el docente entra a sus solicitudes de software', async () => {
      iniciarSesionDePrueba('DOCENTE');
      renderizar('/docente/solicitudes-software');
      expect(await screen.findByRole('heading', { name: 'Mis solicitudes' })).toBeInTheDocument();
    });

    it('un alumno no entra a las solicitudes de software del docente', async () => {
      iniciarSesionDePrueba('ALUMNO');
      renderizar('/docente/solicitudes-software');
      expect(
        await screen.findByRole('heading', { name: 'Acceso no autorizado' }),
      ).toBeInTheDocument();
    });

    it('un alumno no entra a las pantallas del panel', async () => {
      iniciarSesionDePrueba('ALUMNO');
      renderizar('/admin/mapa');

      expect(
        await screen.findByRole('heading', { name: 'Acceso no autorizado' }),
      ).toBeInTheDocument();
    });

    it('Coordinación no entra a la revisión de incidencias de Jefatura', async () => {
      iniciarSesionDePrueba('COORDINACION_ACADEMICA');
      renderizar('/admin/incidencias');

      expect(
        await screen.findByRole('heading', { name: 'Acceso no autorizado' }),
      ).toBeInTheDocument();
    });
  });

  describe('inicio de sesión', () => {
    function iniciarSesionPorFormulario(
      respuesta: { rol: RolCuenta; debeCambiarClave: boolean },
      usuario: string,
      etiqueta: RegExp,
    ) {
      vi.spyOn(api, 'post').mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            token: crearToken(ahoraEnSegundos() + 3600, respuesta.rol),
            expiresIn: '8h',
            ...respuesta,
          },
        },
      } as never);

      fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: usuario } });
      fireEvent.change(screen.getByLabelText(/^Contraseña/i, { selector: 'input' }), {
        target: { value: 'clave-de-prueba' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Iniciar sesión/i }));
    }

    it('guarda el token y entra al área del rol (Coordinación)', async () => {
      renderizar('/login/admin');
      iniciarSesionPorFormulario(
        { rol: 'COORDINACION_ACADEMICA', debeCambiarClave: false },
        'coordinacion',
        /Usuario/i,
      );

      expect(await screen.findByRole('heading', { name: 'Inicio' })).toBeVisible();
      expect(obtenerToken()).not.toBeNull();
    });

    it('un usuario que ya tiene sesión no ve el login: va directo a su área', async () => {
      iniciarSesionDePrueba('ALUMNO');
      renderizar('/login/alumno');

      expect(await screen.findByRole('heading', { name: SALUDO })).toBeInTheDocument();
    });
  });

  describe('cerrar sesión', () => {
    it.each([
      ['ALUMNO', '/estudiante', 'Portal del Estudiante'],
      ['DOCENTE', '/docente', 'Portal del Docente'],
      ['COORDINACION_ACADEMICA', '/admin', 'Panel Administrativo'],
      ['JEFATURA_LABORATORIOS', '/admin', 'Panel Administrativo'],
    ] as const)('borra el token y vuelve al login (%s)', async (rol, ruta, tituloLogin) => {
      iniciarSesionDePrueba(rol);
      renderizar(ruta);

      // «Cerrar sesión» va en el menú de la cuenta.
      fireEvent.click(await screen.findByRole('button', { name: /Mi cuenta/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

      expect(await screen.findByRole('heading', { name: tituloLogin })).toBeInTheDocument();
      expect(obtenerToken()).toBeNull();
      expect(sessionStorage.getItem('saie.sesion')).toBeNull();
      // Cerrar sesión por decisión propia no muestra el aviso de sesión vencida.
      expect(screen.queryByText(aviso)).not.toBeInTheDocument();
    });
  });

  describe('sesión vencida', () => {
    it('un token ya vencido al abrir la app redirige al login con un mensaje claro', async () => {
      iniciarSesionDePrueba('DOCENTE', -60);
      renderizar('/docente');

      expect(
        await screen.findByRole('heading', { name: 'Portal del Docente' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(aviso);
      expect(obtenerToken()).toBeNull();
    });

    it('un token que vence con la app abierta cierra la sesión sin esperar al 401', async () => {
      // El reloj avanza solo para que las búsquedas asíncronas (pantallas diferidas) no se queden
      // esperando; el salto de 61 s es el que dispara el vencimiento.
      vi.useFakeTimers({ shouldAdvanceTime: true });
      iniciarSesionDePrueba('ALUMNO', 60);
      renderizar('/estudiante');
      expect(await screen.findByRole('heading', { name: SALUDO })).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(61_000);
      });

      expect(
        await screen.findByRole('heading', { name: 'Portal del Estudiante' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(aviso);
      expect(obtenerToken()).toBeNull();
    });

    it('un 401 del servidor en una petición autenticada cierra la sesión y avisa', async () => {
      iniciarSesionDePrueba('COORDINACION_ACADEMICA');
      renderizar('/admin');
      expect(await screen.findByRole('heading', { name: 'Inicio' })).toBeInTheDocument();

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        const respuesta = { data: {}, status: 401, statusText: '', headers: {}, config };
        throw new AxiosError('no autorizado', 'ERR_BAD_REQUEST', config, null, respuesta);
      };

      await act(async () => {
        await api.get('/v1/alertas').catch(() => undefined);
      });

      // Vuelve al login del mismo rol (administrativo) con el mensaje de sesión vencida.
      expect(
        await screen.findByRole('heading', { name: 'Panel Administrativo' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(aviso);
      expect(obtenerToken()).toBeNull();
    });
  });
});
