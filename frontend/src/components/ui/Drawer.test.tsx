import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Drawer, type DrawerProps } from './Drawer';
import { useMediaQuery } from '../../hooks/useMediaQuery';

vi.mock('../../hooks/useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../hooks/useMediaQuery')>()),
  useMediaQuery: vi.fn(),
}));

const ancha = vi.mocked(useMediaQuery);

const montar = (props: Partial<DrawerProps> = {}) => {
  const onCerrar = vi.fn();
  const resultado = render(
    <>
      <input aria-label="Buscar en la lista" />
      <Drawer abierto onCerrar={onCerrar} titulo="Laboratorio 01" {...props}>
        <label>
          Nombre
          <input defaultValue="Lab" />
        </label>
        <button type="button">Guardar</button>
      </Drawer>
    </>,
  );
  return { onCerrar, ...resultado };
};

describe('Drawer (panel lateral)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ancha.mockReturnValue(false);
    document.body.className = '';
  });

  describe('como cajón modal', () => {
    it('cerrado no muestra nada', () => {
      render(
        <Drawer abierto={false} onCerrar={vi.fn()} titulo="Laboratorio 01">
          <p>contenido</p>
        </Drawer>,
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('abierto muestra título, subtítulo, insignia y contenido, y enfoca el primer campo', () => {
      montar({ subtitulo: 'Pabellón Nuevo · piso 2', insignia: <span>En servicio</span> });
      const dialogo = screen.getByRole('dialog');
      expect(dialogo).toHaveAttribute('aria-modal', 'true');
      expect(within(dialogo).getByRole('heading', { name: 'Laboratorio 01' })).toBeInTheDocument();
      expect(within(dialogo).getByText('Pabellón Nuevo · piso 2')).toBeInTheDocument();
      expect(within(dialogo).getByText('En servicio')).toBeInTheDocument();
      expect(within(dialogo).getByLabelText('Nombre')).toHaveFocus();
    });

    it('sin campos, el foco va al título', () => {
      render(
        <Drawer abierto onCerrar={vi.fn()} titulo="Detalle">
          <p>Solo texto</p>
        </Drawer>,
      );
      expect(screen.getByRole('heading', { name: 'Detalle' })).toHaveFocus();
    });

    it.each([
      ['sm', 'max-w-md'],
      ['md', 'max-w-xl'],
      ['lg', 'max-w-3xl'],
    ] as const)('el tamaño %s usa el ancho %s', (tamano, clase) => {
      montar({ tamano });
      expect(screen.getByRole('dialog')).toHaveClass(clase);
    });

    it('la × cierra el panel', () => {
      const { onCerrar } = montar();
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
      expect(onCerrar).toHaveBeenCalledTimes(1);
    });

    it('Escape cierra el panel', () => {
      const { onCerrar } = montar();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCerrar).toHaveBeenCalledTimes(1);
    });

    it('un clic en el fondo cierra el panel', () => {
      const { onCerrar, container } = montar();
      const fondo = document.querySelector('.saie-velo') as HTMLElement;
      expect(fondo).not.toBeNull();
      fireEvent.click(fondo);
      expect(onCerrar).toHaveBeenCalledTimes(1);
      expect(container).toBeTruthy();
    });

    it('sin navegación no muestra las flechas de fila', () => {
      montar();
      expect(screen.queryByRole('button', { name: 'Anterior' })).toBeNull();
    });
  });

  describe('con cambios sin guardar', () => {
    it('cerrar pide confirmar y seguir editando no cierra', async () => {
      const { onCerrar } = montar({ hayCambios: true });
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
      expect(onCerrar).not.toHaveBeenCalled();
      const confirmacion = await screen.findByRole('alertdialog');
      expect(within(confirmacion).getByText('¿Descartar los cambios?')).toBeInTheDocument();

      fireEvent.click(within(confirmacion).getByRole('button', { name: 'Seguir editando' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(onCerrar).not.toHaveBeenCalled();
    });

    it('descartar cierra el panel', async () => {
      const { onCerrar } = montar({ hayCambios: true });
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
      const confirmacion = await screen.findByRole('alertdialog');
      fireEvent.click(within(confirmacion).getByRole('button', { name: 'Descartar cambios' }));
      expect(onCerrar).toHaveBeenCalledTimes(1);
    });

    it('si se cierra desde fuera con la confirmación abierta, no reaparece al reabrirlo', async () => {
      const onCerrar = vi.fn();
      const hijos = <button type="button">Guardar</button>;
      const { rerender } = render(
        <Drawer abierto hayCambios onCerrar={onCerrar} titulo="Lab">
          {hijos}
        </Drawer>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
      await screen.findByRole('alertdialog');
      rerender(
        <Drawer abierto={false} hayCambios onCerrar={onCerrar} titulo="Lab">
          {hijos}
        </Drawer>,
      );
      rerender(
        <Drawer abierto hayCambios onCerrar={onCerrar} titulo="Lab">
          {hijos}
        </Drawer>,
      );
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('las flechas de fila quedan deshabilitadas', () => {
      montar({
        hayCambios: true,
        navegacion: { onAnterior: vi.fn(), onSiguiente: vi.fn(), posicion: '3 de 25' },
      });
      expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    });
  });

  describe('navegación entre filas', () => {
    it('muestra la posición y las flechas llaman a anterior y siguiente', () => {
      const onAnterior = vi.fn();
      const onSiguiente = vi.fn();
      montar({ navegacion: { onAnterior, onSiguiente, posicion: '3 de 25' } });
      expect(screen.getByText('3 de 25')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
      fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
      expect(onAnterior).toHaveBeenCalledTimes(1);
      expect(onSiguiente).toHaveBeenCalledTimes(1);
    });

    it('sin anterior o sin siguiente (primera o última fila) el botón está deshabilitado', () => {
      montar({ navegacion: { onSiguiente: vi.fn() } });
      expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();
    });
  });

  describe('al cambiar de vista', () => {
    it('el foco vuelve al primer campo del nuevo contenido', () => {
      const props = { abierto: true, onCerrar: vi.fn(), titulo: 'Lab' };
      const { rerender } = render(
        <Drawer {...props} vista="detalle">
          <button type="button">Editar</button>
        </Drawer>,
      );
      screen.getByRole('button', { name: 'Editar' }).focus();
      rerender(
        <Drawer {...props} vista="edicion">
          <input aria-label="Nombre" />
        </Drawer>,
      );
      expect(screen.getByLabelText('Nombre')).toHaveFocus();
    });

    it('si no hay campos, el foco pasa al título', () => {
      const props = { abierto: true, onCerrar: vi.fn(), titulo: 'Lab' };
      const { rerender } = render(
        <Drawer {...props} vista="a">
          <input aria-label="Nombre" />
        </Drawer>,
      );
      rerender(
        <Drawer {...props} vista="b">
          <p>Solo texto</p>
        </Drawer>,
      );
      expect(screen.getByRole('heading', { name: 'Lab' })).toHaveFocus();
    });
  });

  describe('fijo en pantalla ancha (L-04)', () => {
    beforeEach(() => ancha.mockReturnValue(true));

    it('es un panel lateral sin fondo ni diálogo modal, y marca el body', () => {
      const { unmount } = montar({ fijoEnPantallaAncha: true, subtitulo: 'Piso 2' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('complementary')).toBeInTheDocument();
      expect(document.querySelector('.saie-velo')).toBeNull();
      expect(document.body).toHaveClass('saie-con-detalle');
      unmount();
      expect(document.body).not.toHaveClass('saie-con-detalle');
    });

    it('en pantalla angosta sigue siendo el cajón modal', () => {
      ancha.mockReturnValue(false);
      montar({ fijoEnPantallaAncha: true });
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(document.body).not.toHaveClass('saie-con-detalle');
    });

    it('anuncia el título al cambiar de fila', () => {
      montar({ fijoEnPantallaAncha: true });
      expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('Laboratorio 01');
    });

    it('↑ y ↓ pasan de fila cuando el foco está en la lista', () => {
      const onAnterior = vi.fn();
      const onSiguiente = vi.fn();
      montar({ fijoEnPantallaAncha: true, navegacion: { onAnterior, onSiguiente } });
      fireEvent.keyDown(document.body, { key: 'ArrowDown' });
      fireEvent.keyDown(document.body, { key: 'ArrowUp' });
      expect(onSiguiente).toHaveBeenCalledTimes(1);
      expect(onAnterior).toHaveBeenCalledTimes(1);
    });

    it('las flechas no cambian de fila mientras se escribe, dentro del panel o con modificadores', () => {
      const onSiguiente = vi.fn();
      montar({ fijoEnPantallaAncha: true, navegacion: { onSiguiente } });
      fireEvent.keyDown(screen.getByLabelText('Buscar en la lista'), { key: 'ArrowDown' });
      fireEvent.keyDown(screen.getByRole('button', { name: 'Guardar' }), { key: 'ArrowDown' });
      fireEvent.keyDown(document.body, { key: 'ArrowDown', shiftKey: true });
      fireEvent.keyDown(document.body, { key: 'ArrowDown', ctrlKey: true });
      expect(onSiguiente).not.toHaveBeenCalled();
    });

    it('con cambios sin guardar las flechas no cambian de fila', () => {
      const onSiguiente = vi.fn();
      montar({ fijoEnPantallaAncha: true, hayCambios: true, navegacion: { onSiguiente } });
      fireEvent.keyDown(document.body, { key: 'ArrowDown' });
      expect(onSiguiente).not.toHaveBeenCalled();
    });

    it('sin la función de esa dirección, la flecha no hace nada', () => {
      montar({ fijoEnPantallaAncha: true, navegacion: { onSiguiente: vi.fn() } });
      expect(() => fireEvent.keyDown(document.body, { key: 'ArrowUp' })).not.toThrow();
      expect(() => fireEvent.keyDown(document.body, { key: 'a' })).not.toThrow();
    });

    it('Escape cierra el panel si no se está escribiendo', () => {
      const { onCerrar } = montar({ fijoEnPantallaAncha: true });
      fireEvent.keyDown(screen.getByLabelText('Buscar en la lista'), { key: 'Escape' });
      expect(onCerrar).not.toHaveBeenCalled();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(onCerrar).toHaveBeenCalledTimes(1);
    });

    it('Escape con cambios sin guardar pide confirmar', async () => {
      const { onCerrar } = montar({ fijoEnPantallaAncha: true, hayCambios: true });
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
      expect(onCerrar).not.toHaveBeenCalled();
    });
  });
});
