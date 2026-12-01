import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MenuAcciones, type AccionMenu } from './MenuAcciones';

const acciones = (o: Partial<Record<string, Partial<AccionMenu>>> = {}): AccionMenu[] => [
  { etiqueta: 'Editar', onSeleccionar: vi.fn(), ...o.editar },
  { etiqueta: 'Duplicar', onSeleccionar: vi.fn(), ...o.duplicar },
  { etiqueta: 'Eliminar', onSeleccionar: vi.fn(), peligro: true, ...o.eliminar },
];

const montar = (
  props: Partial<React.ComponentProps<typeof MenuAcciones>> = {},
  lista: AccionMenu[] = acciones(),
) =>
  render(
    <div>
      <MenuAcciones etiqueta="Más acciones de Python" acciones={lista} {...props} />
      <button type="button">Otro botón</button>
    </div>,
  );

const boton = () => screen.getByRole('button', { name: 'Más acciones de Python' });
const abrir = () => fireEvent.click(boton());
const items = () => screen.getAllByRole('menuitem');

describe('MenuAcciones (T-08 / T-14)', () => {
  it('no muestra nada si no hay acciones', () => {
    const { container } = render(<MenuAcciones etiqueta="Más" acciones={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe('apertura', () => {
    it('empieza cerrado y se abre y cierra con el botón', () => {
      montar();
      expect(boton()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('menu')).toBeNull();
      abrir();
      expect(boton()).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('menu', { name: 'Más acciones de Python' })).toBeInTheDocument();
      abrir();
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('al abrirse enfoca la primera opción habilitada', () => {
      montar({}, acciones({ editar: { deshabilitada: true } }));
      abrir();
      expect(items()[1]).toHaveFocus();
    });

    it('la flecha abajo sobre el botón cerrado abre el menú', () => {
      montar();
      fireEvent.keyDown(boton(), { key: 'ArrowDown' });
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('la flecha abajo con el menú abierto no vuelve a abrirlo ni lo cierra', () => {
      montar();
      abrir();
      fireEvent.keyDown(boton(), { key: 'ArrowDown' });
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('la variante “boton” muestra el texto y sin título; la de fila lleva título', () => {
      const { unmount } = montar({ variante: 'boton' });
      expect(screen.getByText('Más acciones')).toBeInTheDocument();
      expect(boton()).not.toHaveAttribute('title');
      unmount();
      montar();
      expect(boton()).toHaveAttribute('title', 'Más acciones');
    });

    it('con la flecha de fila el título es “Opciones”', () => {
      montar({ icono: 'flecha' });
      expect(boton()).toHaveAttribute('title', 'Opciones');
    });
  });

  describe('opciones', () => {
    it('las destructivas van al final, separadas y en rojo', () => {
      montar({}, [
        { etiqueta: 'Eliminar', onSeleccionar: vi.fn(), peligro: true },
        { etiqueta: 'Editar', onSeleccionar: vi.fn() },
      ]);
      abrir();
      expect(items().map((i) => i.textContent)).toEqual(['Editar', 'Eliminar']);
      expect(screen.getByRole('separator')).toBeInTheDocument();
    });

    it('sin acciones destructivas no hay separador', () => {
      montar({}, [{ etiqueta: 'Editar', onSeleccionar: vi.fn() }]);
      abrir();
      expect(screen.queryByRole('separator')).toBeNull();
    });

    it('elegir una opción cierra el menú y ejecuta su acción', () => {
      const lista = acciones();
      montar({}, lista);
      abrir();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicar' }));
      expect(lista[1].onSeleccionar).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('una opción deshabilitada no se puede elegir', () => {
      const lista = acciones({ duplicar: { deshabilitada: true } });
      montar({}, lista);
      abrir();
      expect(screen.getByRole('menuitem', { name: 'Duplicar' })).toBeDisabled();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicar' }));
      expect(lista[1].onSeleccionar).not.toHaveBeenCalled();
    });
  });

  describe('teclado dentro del menú', () => {
    const teclear = (key: string) => fireEvent.keyDown(screen.getByRole('menu'), { key });

    it('las flechas recorren las opciones y dan la vuelta', () => {
      montar();
      abrir();
      expect(items()[0]).toHaveFocus();
      teclear('ArrowDown');
      expect(items()[1]).toHaveFocus();
      teclear('ArrowDown');
      expect(items()[2]).toHaveFocus();
      teclear('ArrowDown');
      expect(items()[0]).toHaveFocus();
      teclear('ArrowUp');
      expect(items()[2]).toHaveFocus();
    });

    it('Inicio y Fin van a los extremos', () => {
      montar();
      abrir();
      teclear('End');
      expect(items()[2]).toHaveFocus();
      teclear('Home');
      expect(items()[0]).toHaveFocus();
    });

    it('las opciones deshabilitadas se saltan al recorrer', () => {
      montar({}, acciones({ duplicar: { deshabilitada: true } }));
      abrir();
      teclear('ArrowDown');
      expect(screen.getByRole('menuitem', { name: 'Eliminar' })).toHaveFocus();
    });

    it('Escape cierra el menú y devuelve el foco al botón', () => {
      montar();
      abrir();
      teclear('Escape');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(boton()).toHaveFocus();
    });

    it('Tab cierra el menú sin robar el foco', () => {
      montar();
      abrir();
      teclear('Tab');
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('otras teclas no hacen nada', () => {
      montar();
      abrir();
      teclear('a');
      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(items()[0]).toHaveFocus();
    });

    it('si todas las opciones están deshabilitadas, las flechas no fallan', () => {
      montar({}, [
        { etiqueta: 'Editar', onSeleccionar: vi.fn(), deshabilitada: true },
        { etiqueta: 'Borrar', onSeleccionar: vi.fn(), deshabilitada: true },
      ]);
      abrir();
      expect(() => teclear('ArrowDown')).not.toThrow();
    });
  });

  describe('cierre por foco o clic fuera', () => {
    it('un clic fuera del menú lo cierra', () => {
      montar();
      abrir();
      fireEvent.mouseDown(document.body);
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('un clic dentro del menú no lo cierra por sí solo', () => {
      montar();
      abrir();
      fireEvent.mouseDown(screen.getByRole('menu'));
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('si el foco sale del menú hacia otro elemento, se cierra', async () => {
      montar();
      abrir();
      const otro = screen.getByRole('button', { name: 'Otro botón' });
      fireEvent.blur(items()[0], { relatedTarget: otro });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    });

    it('si el foco pasa a otro elemento del mismo menú, sigue abierto', () => {
      montar();
      abrir();
      fireEvent.blur(items()[0], { relatedTarget: items()[1] });
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });
  });

  describe('dentro de una fila', () => {
    it('los clics y Enter o espacio no llegan a la fila que contiene el menú', () => {
      const alClicFila = vi.fn();
      const alTeclaFila = vi.fn();
      render(
        <div onClick={alClicFila} onKeyDown={alTeclaFila} role="presentation">
          <MenuAcciones etiqueta="Más acciones de Python" acciones={acciones()} />
        </div>,
      );
      abrir();
      fireEvent.keyDown(boton(), { key: 'Enter' });
      fireEvent.keyDown(boton(), { key: ' ' });
      fireEvent.click(screen.getByRole('menuitem', { name: 'Editar' }));
      expect(alClicFila).not.toHaveBeenCalled();
      expect(alTeclaFila).not.toHaveBeenCalled();
    });
  });
});
