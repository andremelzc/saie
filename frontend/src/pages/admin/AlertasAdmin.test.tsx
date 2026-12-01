import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthProvider';
import AppRoutes from '../../AppRoutes';
import api from '../../services/api';
import { ordenarAlertasPorFecha } from '../../services/admin';
import { borrarSesion, guardarSesion } from '../../services/sesion';
import TarjetaAlerta from '../../components/admin/TarjetaAlerta';
import { ahoraEnSegundos, crearToken } from '../../test/helpers';
import type { AlertaDTO } from '../../types/admin';
import { desplegable } from '../../test/desplegable';
import { vaciarCacheCarga } from '../../hooks/useCarga';

/**
 * Responde cada GET según su ruta: las alertas, las secciones sin aula (ninguna) y la simulación
 * de la reubicación (no disponible, así se confirma sin ella).
 */
function responderGet(alertas: AlertaDTO[]) {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url.includes('simulacion')) throw new Error('sin simulación');
    if (url.includes('secciones-escaladas')) {
      return { data: { success: true, data: { periodo: null, total: 0, secciones: [] } } };
    }
    return { data: { success: true, data: alertas } };
  });
}

/** Cada alerta es una fila desplegable; su tarjeta se ve al abrirla. La pantalla es diferida. */
async function abrirAlerta(espacio = 'LAB-301') {
  fireEvent.click(
    await screen.findByRole(
      'button',
      { name: new RegExp(`^${espacio} .*Ver detalle$`) },
      { timeout: 3000 },
    ),
  );
  return screen.findByRole('article');
}

const base: AlertaDTO = {
  id: 'a1',
  tipo: 'SOFTWARE',
  estado: 'PENDIENTE',
  motivo: 'Falta MATLAB R2024a',
  fechaDeteccion: '2026-10-10T10:00:00.000Z',
  espacio: { id: 'e1', identificador: 'LAB-301', pabellon: 'A', piso: 3 },
  asignacionesAfectadas: [
    {
      asignacionId: 's1',
      codigoCurso: 'IS101',
      nombreCurso: 'Algoritmos',
      codigoSeccion: '01',
      faltantes: [{ nombre: 'MATLAB', version: 'R2024a' }],
    },
  ],
};

describe('Tarjeta de alerta (Issue 4.9)', () => {
  it('muestra laboratorio, tipo, motivo, cursos afectados, fecha y estado', () => {
    render(<TarjetaAlerta alerta={base} onResolver={() => {}} />);
    expect(screen.getByText('LAB-301 · Pabellón A')).toBeInTheDocument();
    // El tipo va en el nombre de la tarjeta, que es lo que anuncia el lector de pantalla.
    expect(screen.getByRole('article')).toHaveAccessibleName(/alerta de software/i);
    expect(screen.getByText('1 sección da clase sin el software que pide.')).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Algoritmos · Grupo 01');
    expect(screen.getByRole('listitem')).toHaveTextContent('Falta MATLAB R2024a');
    expect(screen.getByText(/Detectada el/)).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('distingue software de capacidad por texto e ícono, no solo por color', () => {
    const { container } = render(
      <>
        <TarjetaAlerta alerta={base} />
        <TarjetaAlerta alerta={{ ...base, id: 'a2', tipo: 'CAPACIDAD' }} />
      </>,
    );
    const [sw, cap] = container.querySelectorAll('article');
    expect(sw).toHaveAccessibleName(/alerta de software/i);
    expect(cap).toHaveAccessibleName(/alerta de capacidad/i);
    expect(sw.querySelector('svg path')?.getAttribute('d')).not.toEqual(
      cap.querySelector('svg path')?.getAttribute('d'),
    );
  });

  it('pide confirmación y expone la acción solo si está pendiente', () => {
    const onResolver = vi.fn();
    const { rerender } = render(<TarjetaAlerta alerta={base} onResolver={onResolver} />);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resuelta' }));
    expect(onResolver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, marcar como resuelta' }));
    expect(onResolver).toHaveBeenCalledWith('a1');
    rerender(<TarjetaAlerta alerta={{ ...base, estado: 'RESUELTA' }} onResolver={onResolver} />);
    expect(screen.queryByRole('button', { name: 'Marcar como resuelta' })).toBeNull();
  });
});

describe('Lista de alertas (Issue 4.10)', () => {
  beforeEach(() => {
    borrarSesion();
    // Cada prueba parte sin las alertas que dejó la anterior en la caché.
    vaciarCacheCarga();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('ordena por fecha, de la más reciente a la más antigua', () => {
    const vieja = { ...base, id: 'v', fechaDeteccion: '2026-01-01T00:00:00Z' };
    const nueva = { ...base, id: 'n', fechaDeteccion: '2026-09-01T00:00:00Z' };
    expect(ordenarAlertasPorFecha([vieja, nueva]).map((a) => a.id)).toEqual(['n', 'v']);
  });

  it('sin sesión no muestra la lista (redirige al login)', () => {
    render(
      <MemoryRouter initialEntries={['/admin/alertas']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('heading', { name: 'Alertas' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Panel Administrativo' })).toBeInTheDocument();
  });

  it('marcar como resuelta llama al backend y actualiza sin recargar', async () => {
    guardarSesion({
      token: crearToken(ahoraEnSegundos() + 3600, 'COORDINACION_ACADEMICA'),
      rol: 'COORDINACION_ACADEMICA',
      debeCambiarClave: false,
      expiresIn: '8h',
    });
    responderGet([base]);
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { success: true } } as never);

    render(
      <MemoryRouter initialEntries={['/admin/alertas']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const tarjeta = await abrirAlerta();
    fireEvent.click(within(tarjeta).getByRole('button', { name: 'Marcar como resuelta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, marcar como resuelta' }));

    await waitFor(() => expect(patch).toHaveBeenCalledWith('/v1/admin/alertas/a1/resolver'));
    expect(
      await screen.findByText('Alerta de LAB-301 · Pabellón A marcada como resuelta.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Alertas' })).toBeNull());
  });

  it('muestra el total y filtra por motivo con sus cifras', async () => {
    guardarSesion({
      token: crearToken(ahoraEnSegundos() + 3600, 'COORDINACION_ACADEMICA'),
      rol: 'COORDINACION_ACADEMICA',
      debeCambiarClave: false,
      expiresIn: '8h',
    });
    responderGet([base, { ...base, id: 'a2', tipo: 'CAPACIDAD', motivo: 'Aforo excedido' }]);

    render(
      <MemoryRouter initialEntries={['/admin/alertas']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const lista = await screen.findByRole('list', { name: 'Alertas' }, { timeout: 3000 });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('2 alertas')).toBeInTheDocument();

    // El motivo es un desplegable con la cifra de cada opción.
    fireEvent.click(desplegable('Motivo'));
    expect(screen.getByRole('option', { name: /Todos los motivos.*2/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Falta software.*1/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /No caben.*1/ }));

    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);
    expect(within(lista).getByText('No caben')).toBeInTheDocument();
    expect(screen.getByText('1 de 2 alertas')).toBeInTheDocument();
  });

  it('muestra el error al resolver y permite reintentar la acción', async () => {
    guardarSesion({
      token: crearToken(ahoraEnSegundos() + 3600, 'COORDINACION_ACADEMICA'),
      rol: 'COORDINACION_ACADEMICA',
      debeCambiarClave: false,
      expiresIn: '8h',
    });
    responderGet([base]);
    const patch = vi
      .spyOn(api, 'patch')
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValueOnce({ data: { success: true } } as never);

    render(
      <MemoryRouter initialEntries={['/admin/alertas']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const tarjeta = await abrirAlerta();
    fireEvent.click(within(tarjeta).getByRole('button', { name: 'Marcar como resuelta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, marcar como resuelta' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Inténtalo de nuevo en unos minutos.');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText('Alerta de LAB-301 · Pabellón A marcada como resuelta.'),
    ).toBeInTheDocument();
  });

  describe('reubicar secciones (Issue 2.22)', () => {
    /** El diálogo primero simula la reubicación: se confirma cuando termina de calcular. */
    async function confirmarReubicacion() {
      const confirmar = screen.getByRole('button', { name: 'Sí, reubicar' });
      await waitFor(() => expect(confirmar).toBeEnabled());
      fireEvent.click(confirmar);
    }

    function montarCon(rol: 'COORDINACION_ACADEMICA' | 'JEFATURA_LABORATORIOS') {
      guardarSesion({
        token: crearToken(ahoraEnSegundos() + 3600, rol),
        rol,
        debeCambiarClave: false,
        expiresIn: '8h',
      });
      responderGet([base]);
      render(
        <MemoryRouter initialEntries={['/admin/alertas']}>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>,
      );
    }

    it('Coordinación reubica las secciones y la alerta deja la lista', async () => {
      const post = vi.spyOn(api, 'post').mockResolvedValue({
        data: {
          success: true,
          data: {
            alertaId: 'a1',
            alertaResuelta: true,
            secciones: [
              {
                seccionId: 's1',
                codigoSeccion: '01',
                codigoCurso: 'IS101',
                estado: 'VIGENTE',
                espacioIds: ['e2'],
                motivoEscalamiento: null,
                conservada: false,
              },
            ],
          },
        },
      } as never);
      montarCon('COORDINACION_ACADEMICA');

      const tarjeta = await abrirAlerta();
      fireEvent.click(within(tarjeta).getByRole('button', { name: 'Reubicar secciones' }));
      await confirmarReubicacion();

      await waitFor(() =>
        expect(post).toHaveBeenCalledWith('/v1/admin/alertas/a1/reubicar', {}, { timeout: 60000 }),
      );
      expect(await screen.findByText('Alerta resuelta: 1 sección reubicada.')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('list', { name: 'Alertas' })).toBeNull());
    });

    it('muestra el error si la reubicación falla', async () => {
      vi.spyOn(api, 'post').mockRejectedValue(new Error('fallo de red'));
      montarCon('COORDINACION_ACADEMICA');

      const tarjeta = await abrirAlerta();
      fireEvent.click(within(tarjeta).getByRole('button', { name: 'Reubicar secciones' }));
      await confirmarReubicacion();

      expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
      expect(screen.getByRole('article')).toBeInTheDocument();
    });

    it('Jefatura no ve la acción de reubicar', async () => {
      montarCon('JEFATURA_LABORATORIOS');

      const tarjeta = await abrirAlerta();
      expect(within(tarjeta).queryByRole('button', { name: 'Reubicar secciones' })).toBeNull();
    });
  });
});
