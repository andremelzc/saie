import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Desplegable, type EntradaDesplegable } from './Desplegable';
import { desplegable } from '../../test/desplegable';

const MOTIVOS: EntradaDesplegable[] = [
  { valor: 'TODOS', etiqueta: 'Todos los motivos' },
  { valor: 'SIN_AULA', etiqueta: 'Sin aula', detalle: 4 },
  { valor: 'SIN_DOCENTE', etiqueta: 'Sin docente', detalle: 0 },
];

const AGRUPADAS: EntradaDesplegable[] = [
  {
    grupo: 'Pabellón A',
    opciones: [
      { valor: 'a1', etiqueta: 'Aula A1', descripcion: 'Lunes y miércoles' },
      { valor: 'a2', etiqueta: 'Aula A2' },
    ],
  },
  { grupo: 'Pabellón B', opciones: [{ valor: 'b1', etiqueta: 'Laboratorio B1', detalle: 3 }] },
];

const MUCHAS: EntradaDesplegable[] = [
  'Química',
  'Física',
  'Álgebra',
  'Cálculo',
  'Historia',
  'Lengua',
  'Música',
  'Redes',
].map((n) => ({ valor: n.toLowerCase(), etiqueta: n }));

function montar(extra: Partial<React.ComponentProps<typeof Desplegable>> = {}) {
  const onCambiar = vi.fn();
  const r = render(
    <Desplegable
      etiqueta="Motivo"
      valor="TODOS"
      onCambiar={onCambiar}
      opciones={MOTIVOS}
      {...extra}
    />,
  );
  return { onCambiar, ...r };
}

afterEach(() => {
  // @ts-expect-error se limpia el simulacro de matchMedia
  delete window.matchMedia;
});

describe('Desplegable', () => {
  it('muestra la etiqueta y la opción elegida, cerrado', () => {
    montar();
    const caja = desplegable('Motivo');
    expect(caja).toHaveTextContent('Todos los motivos');
    expect(caja).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('abre con clic, marca la elegida con ✓ y muestra la cifra de cada opción', () => {
    montar({ valor: 'SIN_AULA' });
    fireEvent.click(desplegable('Motivo'));
    const lista = screen.getByRole('listbox');
    const opciones = within(lista).getAllByRole('option');
    expect(opciones).toHaveLength(3);
    expect(opciones[1]).toHaveAttribute('aria-selected', 'true');
    expect(opciones[1]).toHaveTextContent('✓');
    expect(within(opciones[1]).getByText('4')).toBeInTheDocument();
    expect(desplegable('Motivo')).toHaveAttribute('aria-expanded', 'true');
    // Con pocas opciones no hay campo de filtro.
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('elegir una opción llama a onCambiar y cierra; la misma opción no llama', () => {
    const { onCambiar } = montar();
    fireEvent.click(desplegable('Motivo'));
    fireEvent.click(screen.getByRole('option', { name: /Todos los motivos/ }));
    expect(onCambiar).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.click(desplegable('Motivo'));
    fireEvent.click(screen.getByRole('option', { name: /Sin docente/ }));
    expect(onCambiar).toHaveBeenCalledWith('SIN_DOCENTE');
    expect(desplegable('Motivo')).toHaveFocus();
  });

  it('un segundo clic en el botón la cierra', () => {
    montar();
    fireEvent.click(desplegable('Motivo'));
    fireEvent.click(desplegable('Motivo'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('un clic fuera la cierra, pero uno dentro de la lista no', () => {
    montar();
    fireEvent.click(desplegable('Motivo'));
    fireEvent.mouseDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('se marca como filtrado cuando el valor no es el neutro', () => {
    montar({ valorNeutro: 'TODOS', valor: 'SIN_AULA' });
    expect(desplegable('Motivo').className).toContain('text-saie-primary');
  });

  it('no se marca como filtrado con el valor neutro', () => {
    montar({ valorNeutro: 'TODOS' });
    expect(desplegable('Motivo').className).not.toContain('font-semibold');
  });

  it('con etiquetaVisible=false la etiqueta queda solo para lectores', () => {
    montar({ etiquetaVisible: false });
    expect(screen.getByText('Motivo')).toHaveClass('sr-only');
  });

  it('traslada los atributos de validación al control', () => {
    montar({ obligatorio: true, invalido: true, descritoPor: 'ayuda-1', id: 'mi-motivo' });
    const caja = desplegable('Motivo');
    expect(caja).toHaveAttribute('aria-required', 'true');
    expect(caja).toHaveAttribute('aria-invalid', 'true');
    expect(caja).toHaveAttribute('aria-describedby', 'ayuda-1');
    expect(caja).toHaveAttribute('id', 'mi-motivo');
  });

  it('deshabilitado no se abre', () => {
    montar({ deshabilitado: true });
    expect(desplegable('Motivo')).toBeDisabled();
  });

  it('con valor desconocido y placeholder muestra el texto de ejemplo', () => {
    montar({ valor: '', placeholder: 'Elige un motivo…' });
    expect(desplegable('Motivo')).toHaveTextContent('Elige un motivo…');
  });

  it('con valor desconocido y sin placeholder muestra la primera opción', () => {
    montar({ valor: 'otro' });
    expect(desplegable('Motivo')).toHaveTextContent('Todos los motivos');
  });

  describe('teclado', () => {
    it.each(['ArrowDown', 'ArrowUp', 'Enter', ' '])('%s abre la lista cerrada', (tecla) => {
      montar();
      fireEvent.keyDown(desplegable('Motivo'), { key: tecla });
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    it('otra tecla no la abre', () => {
      montar();
      fireEvent.keyDown(desplegable('Motivo'), { key: 'a' });
      expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('las flechas, Inicio y Fin mueven la opción activa y Enter la elige', () => {
      const { onCambiar } = montar();
      const caja = desplegable('Motivo');
      fireEvent.keyDown(caja, { key: 'Enter' });
      const opciones = screen.getAllByRole('option');
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[0].id);

      fireEvent.keyDown(caja, { key: 'ArrowDown' });
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[1].id);
      fireEvent.keyDown(caja, { key: 'End' });
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[2].id);
      fireEvent.keyDown(caja, { key: 'ArrowDown' });
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[2].id);
      fireEvent.keyDown(caja, { key: 'Home' });
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[0].id);
      fireEvent.keyDown(caja, { key: 'ArrowUp' });
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[0].id);

      fireEvent.keyDown(caja, { key: 'End' });
      fireEvent.keyDown(caja, { key: 'Enter' });
      expect(onCambiar).toHaveBeenCalledWith('SIN_DOCENTE');
      expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('Espacio elige la opción activa cuando no hay filtro', () => {
      const { onCambiar } = montar();
      const caja = desplegable('Motivo');
      fireEvent.keyDown(caja, { key: ' ' });
      fireEvent.keyDown(caja, { key: 'ArrowDown' });
      fireEvent.keyDown(caja, { key: ' ' });
      expect(onCambiar).toHaveBeenCalledWith('SIN_AULA');
    });

    it('Escape cierra y devuelve el foco al botón', () => {
      montar();
      const caja = desplegable('Motivo');
      fireEvent.keyDown(caja, { key: 'Enter' });
      fireEvent.keyDown(caja, { key: 'Escape' });
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(caja).toHaveFocus();
    });

    it('Tab cierra la lista', () => {
      montar();
      const caja = desplegable('Motivo');
      fireEvent.keyDown(caja, { key: 'Enter' });
      fireEvent.keyDown(caja, { key: 'Tab' });
      expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('escribir letras salta a la opción que empieza por ellas', () => {
      montar();
      const caja = desplegable('Motivo');
      fireEvent.keyDown(caja, { key: 'Enter' });
      const opciones = screen.getAllByRole('option');
      fireEvent.keyDown(caja, { key: 's' });
      fireEvent.keyDown(caja, { key: 'i' });
      fireEvent.keyDown(caja, { key: 'n' });
      // “sin” coincide con las dos; la primera es “Sin aula”.
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[1].id);
      // Reabierta, una letra empieza una búsqueda nueva.
      fireEvent.keyDown(caja, { key: 'Escape' });
      fireEvent.keyDown(caja, { key: 'Enter' });
      fireEvent.keyDown(caja, { key: 't' });
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[0].id);
    });

    it('una letra sin coincidencia no mueve nada', () => {
      montar();
      const caja = desplegable('Motivo');
      fireEvent.keyDown(caja, { key: 'Enter' });
      const antes = caja.getAttribute('aria-activedescendant');
      fireEvent.keyDown(caja, { key: 'z' });
      fireEvent.keyDown(caja, { key: 'c', ctrlKey: true });
      expect(caja.getAttribute('aria-activedescendant')).toBe(antes);
    });

    it('Enter o Espacio sobre una opción enfocada la eligen', () => {
      const { onCambiar } = montar();
      fireEvent.click(desplegable('Motivo'));
      const opcion = screen.getByRole('option', { name: /Sin aula/ });
      fireEvent.keyDown(opcion, { key: 'Enter' });
      expect(onCambiar).toHaveBeenCalledWith('SIN_AULA');
    });

    it('el ratón sobre una opción la hace la activa', () => {
      montar();
      const caja = desplegable('Motivo');
      fireEvent.click(caja);
      const opciones = screen.getAllByRole('option');
      fireEvent.mouseEnter(opciones[2]);
      expect(caja.getAttribute('aria-activedescendant')).toBe(opciones[2].id);
    });
  });

  describe('búsqueda', () => {
    it('con más de 6 opciones muestra el campo de filtro y filtra sin tildes ni mayúsculas', () => {
      montar({ opciones: MUCHAS, valor: 'redes', etiqueta: 'Curso' });
      fireEvent.click(desplegable('Curso'));
      const filtro = screen.getByRole('textbox', { name: 'Filtrar: Curso' });
      expect(filtro).toHaveAttribute('placeholder', 'Escribe para filtrar…');
      expect(screen.getAllByRole('option')).toHaveLength(8);

      fireEvent.change(filtro, { target: { value: 'quimica' } });
      expect(screen.getAllByRole('option')).toHaveLength(1);
      expect(screen.getByRole('option', { name: /Química/ })).toBeInTheDocument();

      fireEvent.change(filtro, { target: { value: 'calc' } });
      expect(screen.getByRole('option', { name: /Cálculo/ })).toBeInTheDocument();
    });

    it('dice cuando nada coincide y vuelve a mostrar todo al borrar', () => {
      montar({ opciones: MUCHAS, valor: 'redes', etiqueta: 'Curso' });
      fireEvent.click(desplegable('Curso'));
      const filtro = screen.getByRole('textbox', { name: 'Filtrar: Curso' });
      fireEvent.change(filtro, { target: { value: 'zzz' } });
      expect(screen.getByText('Sin coincidencias.')).toBeInTheDocument();
      expect(screen.queryAllByRole('option')).toHaveLength(0);
      expect(filtro).not.toHaveAttribute('aria-activedescendant');

      fireEvent.change(filtro, { target: { value: '' } });
      expect(screen.getAllByRole('option')).toHaveLength(8);
    });

    it('desde el filtro, Enter elige la primera coincidencia y el espacio se escribe', () => {
      const { onCambiar } = montar({
        opciones: MUCHAS,
        valor: 'redes',
        etiqueta: 'Curso',
        placeholderFiltro: 'Busca un curso',
      });
      fireEvent.click(desplegable('Curso'));
      const filtro = screen.getByPlaceholderText('Busca un curso');
      fireEvent.change(filtro, { target: { value: 'fis' } });
      fireEvent.keyDown(filtro, { key: ' ' });
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      fireEvent.keyDown(filtro, { key: 'Enter' });
      expect(onCambiar).toHaveBeenCalledWith('física');
    });

    it('Tab desde el filtro devuelve el foco al control', () => {
      montar({ opciones: MUCHAS, valor: 'redes', etiqueta: 'Curso' });
      fireEvent.click(desplegable('Curso'));
      fireEvent.keyDown(screen.getByRole('textbox', { name: 'Filtrar: Curso' }), { key: 'Tab' });
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(desplegable('Curso')).toHaveFocus();
    });

    it('filtrable=true fuerza el campo aunque haya pocas opciones', () => {
      montar({ filtrable: true });
      fireEvent.click(desplegable('Motivo'));
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });

    it('filtrable=false lo quita aunque haya muchas', () => {
      montar({ opciones: MUCHAS, valor: 'redes', filtrable: false });
      fireEvent.click(desplegable('Motivo'));
      expect(screen.queryByRole('textbox')).toBeNull();
    });
  });

  describe('grupos y descripciones', () => {
    it('muestra los títulos de grupo, las descripciones y las cifras', () => {
      montar({ opciones: AGRUPADAS, valor: 'a1' });
      fireEvent.click(desplegable('Motivo'));
      const grupos = screen.getAllByRole('group');
      expect(grupos).toHaveLength(2);
      expect(within(grupos[0]).getByText('Pabellón A')).toBeInTheDocument();
      expect(within(grupos[0]).getByText('Lunes y miércoles')).toBeInTheDocument();
      expect(within(grupos[1]).getByText('3')).toBeInTheDocument();
      expect(desplegable('Motivo')).toHaveTextContent('Aula A1');
    });

    it('al filtrar solo quedan los grupos con coincidencias (también por descripción)', () => {
      montar({ opciones: AGRUPADAS, valor: 'a1', filtrable: true });
      fireEvent.click(desplegable('Motivo'));
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'miercoles lunes' } });
      expect(screen.getAllByRole('group')).toHaveLength(1);
      expect(screen.getAllByRole('option')).toHaveLength(1);
      expect(screen.queryByText('Pabellón B')).toBeNull();
    });

    it('elige una opción dentro de un grupo', () => {
      const { onCambiar } = montar({ opciones: AGRUPADAS, valor: 'a1' });
      fireEvent.click(desplegable('Motivo'));
      fireEvent.click(screen.getByRole('option', { name: /Laboratorio B1/ }));
      expect(onCambiar).toHaveBeenCalledWith('b1');
    });
  });

  it('en la parte baja de la ventana abre la lista hacia arriba', () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      return { top: 700, bottom: 740, left: 10, right: 210, width: 200, height: 40 } as DOMRect;
    };
    try {
      montar();
      fireEvent.click(desplegable('Motivo'));
      const lista = screen.getByRole('listbox');
      expect(lista.style.bottom).not.toBe('');
      expect(lista.style.top).toBe('');
      fireEvent(window, new Event('resize'));
      fireEvent.scroll(window);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }
  });

  describe('con puntero táctil', () => {
    function tactil() {
      window.matchMedia = vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as typeof window.matchMedia;
    }

    it('usa el select nativo con las mismas opciones y grupos', () => {
      tactil();
      const { onCambiar } = montar({ opciones: AGRUPADAS, valor: 'a1', className: 'ancho' });
      const select = screen.getByRole('combobox', { name: 'Motivo' });
      expect(select.tagName).toBe('SELECT');
      expect(within(select).getAllByRole('option')).toHaveLength(3);
      expect(screen.getByRole('option', { name: 'Aula A1 · Lunes y miércoles' })).toBeTruthy();
      expect(screen.getByRole('option', { name: 'Laboratorio B1 (3)' })).toBeTruthy();
      fireEvent.change(select, { target: { value: 'b1' } });
      expect(onCambiar).toHaveBeenCalledWith('b1');
    });

    it('ofrece el placeholder como opción inactiva y opciones planas', () => {
      tactil();
      montar({
        valor: '',
        placeholder: 'Elige…',
        obligatorio: true,
        invalido: true,
        descritoPor: 'e',
        deshabilitado: true,
        id: 'sel',
      });
      const select = screen.getByRole('combobox');
      expect(select).toBeDisabled();
      expect(select).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByRole('option', { name: 'Elige…' })).toBeDisabled();
      expect(screen.getByRole('option', { name: 'Sin aula (4)' })).toBeInTheDocument();
    });

    it('reacciona al cambio del tipo de puntero', () => {
      let cambiar: () => void = () => {};
      const mq = {
        matches: false,
        addEventListener: vi.fn((_: string, f: () => void) => {
          cambiar = f;
        }),
        removeEventListener: vi.fn(),
      };
      window.matchMedia = vi.fn().mockReturnValue(mq) as unknown as typeof window.matchMedia;
      const { unmount } = montar();
      expect(screen.getByRole('combobox').tagName).toBe('BUTTON');
      mq.matches = true;
      act(() => cambiar());
      expect(screen.getByRole('combobox').tagName).toBe('SELECT');
      unmount();
      expect(mq.removeEventListener).toHaveBeenCalled();
    });
  });
});
