import type React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HorarioMisCursos from './HorarioMisCursos';
import { AuthProvider } from '../context/AuthProvider';
import { guardarSesion } from '../services/sesion';
import { ahoraEnSegundos, crearToken } from '../test/helpers';
import { HORARIO_FIXTURE } from '../test/fixtures/horario';

/** Martes 13/10/2026, 10:30 (hora local). */
const MARTES_10_30 = new Date(2026, 9, 13, 10, 30);

type Props = Partial<React.ComponentProps<typeof HorarioMisCursos>>;

function renderizar(props: Props = {}) {
  guardarSesion({
    token: crearToken(ahoraEnSegundos() + 3600, 'ALUMNO'),
    rol: 'ALUMNO',
    debeCambiarClave: false,
    expiresIn: '8h',
  });
  return render(
    <MemoryRouter>
      <AuthProvider>
        <HorarioMisCursos horario={HORARIO_FIXTURE} ahora={MARTES_10_30} {...props} />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('HorarioMisCursos (Issue #145 / 3.16)', () => {
  it('muestra el título, el periodo y el selector de vista', () => {
    renderizar();

    expect(screen.getByRole('heading', { level: 1, name: 'Mi horario' })).toBeVisible();
    expect(screen.getByText('Periodo 2026-II')).toBeVisible();
    // La lista aparte de “Mis cursos” repetía el horario y se quitó: no hay pestañas.
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByRole('group', { name: 'Tipo de vista del horario' })).toBeVisible();
  });

  describe('vista diaria', () => {
    it('abre en el día actual con las clases en orden cronológico', () => {
      renderizar();

      expect(screen.getByRole('heading', { level: 3, name: 'Martes' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Martes, hoy, 3 clases' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      const clases = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
      expect(clases).toEqual(['Cálculo II', 'Física General', 'Bases de Datos']);
    });

    it('marca las clases como finalizada, en curso y próxima según la hora', () => {
      renderizar();

      expect(screen.getByText('Finalizada')).toBeVisible();
      expect(screen.getByText('En curso')).toBeVisible();
      expect(screen.getByText('Próxima')).toBeVisible();
    });

    it('muestra la hora, el docente y la ubicación de cada clase', () => {
      renderizar();

      // “Docente:” y el nombre van en el mismo párrafo, con el nombre resaltado.
      expect(
        screen.getByText(
          (_, el) => el?.tagName === 'P' && el.textContent === 'Docente: Dr. Luis Paredes Vega',
        ),
      ).toBeVisible();
      expect(screen.getByText('A-208')).toBeVisible();
      expect(screen.getByText('L-301')).toBeVisible();
      expect(screen.getByText('14:00')).toBeVisible();
      expect(screen.getByText('16:00')).toBeVisible();
    });

    it('cambia de día y muestra un estado vacío cuando no hay clases', () => {
      const soloMartes = {
        ...HORARIO_FIXTURE,
        dias: { MARTES: HORARIO_FIXTURE.dias.MARTES ?? [] },
      };
      renderizar({ horario: soloMartes });

      fireEvent.click(screen.getByRole('button', { name: /^Lunes/ }));
      expect(screen.getByRole('heading', { level: 3, name: 'Lunes' })).toBeVisible();
      expect(screen.getByText('El lunes no tienes clases')).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Ir a hoy' }));
      expect(screen.getByRole('heading', { level: 3, name: 'Martes' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Ir a hoy' })).not.toBeInTheDocument();
    });
  });

  describe('vista semanal', () => {
    it('alterna a la semana con las columnas de lunes a sábado', () => {
      renderizar();

      fireEvent.click(screen.getByRole('button', { name: 'Semana' }));

      const grilla = screen.getByRole('region', { name: 'Horario semanal de lunes a sábado' });
      const dias = within(grilla).getAllByRole('region');
      expect(dias.map((d) => d.getAttribute('aria-label'))).toEqual([
        'Lunes',
        'Martes',
        'Miércoles',
        'Jueves',
        'Viernes',
        'Sábado',
      ]);
      expect(screen.queryByRole('group', { name: 'Seleccionar día de la semana' })).toBeNull();
    });

    it('muestra en cada bloque el curso, el tipo de clase, el tipo de espacio y el aula', () => {
      renderizar();

      fireEvent.click(screen.getByRole('button', { name: 'Semana' }));

      const martes = screen.getByRole('region', { name: 'Martes' });
      expect(within(martes).getByText('MA-201 · Teoría')).toBeVisible();
      expect(within(martes).getByText(/^A-105 · /)).toBeVisible();
      expect(within(martes).getByText('CC-305 · Teoría')).toBeVisible();
      expect(within(martes).getByText(/^L-301 · /)).toBeVisible();

      const viernes = screen.getByRole('region', { name: 'Viernes' });
      expect(within(viernes).getByText('Por asignar')).toBeVisible();
    });

    it('puede volver a la vista diaria', () => {
      renderizar();

      fireEvent.click(screen.getByRole('button', { name: 'Semana' }));
      fireEvent.click(screen.getByRole('button', { name: 'Día' }));

      expect(screen.getByRole('group', { name: 'Seleccionar día de la semana' })).toBeVisible();
    });
  });

  describe('estados de la pantalla', () => {
    it('muestra el esqueleto mientras carga', () => {
      renderizar({ cargando: true });

      expect(screen.getByText('Cargando tu horario…')).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Tipo de vista del horario' })).toBeNull();
    });

    it('muestra el error con el botón «Reintentar»', () => {
      const onReintentar = vi.fn();
      renderizar({ error: 'Inténtalo de nuevo.', onReintentar });

      expect(screen.getByText('No pudimos cargar tu horario. Inténtalo de nuevo.')).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      expect(onReintentar).toHaveBeenCalledTimes(1);
    });

    it('muestra un estado vacío si el horario no tiene clases', () => {
      renderizar({ horario: { periodo: '2026-II', vista: 'semana', dias: {} } });

      expect(screen.getByText('Aún no tienes clases programadas')).toBeVisible();
    });
  });
});
