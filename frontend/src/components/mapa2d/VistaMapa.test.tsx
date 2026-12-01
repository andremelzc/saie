import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import VistaMapa from './VistaMapa';
import type { EspacioMapa2D } from './etiquetas';

const mapa3d = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));

vi.mock('../mapa3d/Mapa3DLazy', () => ({
  default: (props: Record<string, unknown>) => {
    mapa3d.props = props;
    return <div data-testid="mapa-3d">maqueta</div>;
  },
}));

const ESPACIOS: EspacioMapa2D[] = [
  { id: 'NUE-101', tipo: 'AULA_TEORICA', estado: 'DISPONIBLE', nombre: 'Aula 101' },
];

/**
 * El piso se elige en un desplegable: se abre y se pulsa la opción. La lista es flotante (se pinta
 * fuera de la ventana ampliada), así que la opción se busca en todo el documento.
 */
const elegirPiso = (piso: number, dentro: HTMLElement = document.body) => {
  fireEvent.click(within(dentro).getByRole('combobox', { name: /^Piso / }));
  fireEvent.click(screen.getByRole('option', { name: `Piso ${piso}` }));
};

const montar = (seleccionado: string | null = null, onSeleccionar = vi.fn()) =>
  render(
    <VistaMapa espacios={ESPACIOS} seleccionado={seleccionado} onSeleccionar={onSeleccionar} />,
  );

describe('VistaMapa', () => {
  it('muestra el plano 2D por defecto y no carga la maqueta 3D', () => {
    montar();

    expect(screen.getByRole('group', { name: /Plano del piso 1/ })).toBeInTheDocument();
    expect(screen.queryByTestId('mapa-3d')).toBeNull();
    expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('al elegir la maqueta 3D le pasa los planos, los espacios, la selección y el plano 2D de respaldo', () => {
    const onSeleccionar = vi.fn();
    montar('NUE-101', onSeleccionar);

    fireEvent.click(screen.getByRole('button', { name: '3D' }));

    expect(screen.getByTestId('mapa-3d')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Plano del piso 1/ })).toBeNull();
    expect(mapa3d.props).toMatchObject({
      espacios: ESPACIOS,
      seleccionado: 'NUE-101',
      onSeleccionar,
      pisoInicial: 'todos',
    });
    expect(Object.keys(mapa3d.props?.planos as object)).toEqual(['1', '2', '3']);
    expect(mapa3d.props?.fallback).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '2D' }));
    expect(screen.getByRole('group', { name: /Plano del piso 1/ })).toBeInTheDocument();
  });

  it('la maqueta 3D trae una lista de espacios para el teclado; elegir uno lo selecciona', () => {
    const onSeleccionar = vi.fn();
    montar(null, onSeleccionar);

    fireEvent.click(screen.getByRole('button', { name: '3D' }));
    const lista = screen.getByRole('region', { name: 'Lista de espacios' });
    fireEvent.click(within(lista).getByRole('button', { name: /Aula 101/ }));

    expect(onSeleccionar).toHaveBeenCalledWith('NUE-101');
    // Y la cámara recibe la orden de volar hasta ese espacio.
    expect(mapa3d.props?.ordenCamara).toMatchObject({ tipo: 'enfocar', id: 'NUE-101' });
  });

  it('el piso elegido se conserva al cambiar de vista', () => {
    montar();

    elegirPiso(2);
    fireEvent.click(screen.getByRole('button', { name: '3D' }));
    expect(mapa3d.props?.pisoInicial).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: '2D' }));
    expect(screen.getByRole('group', { name: /Plano del piso 2/ })).toBeInTheDocument();
  });

  describe('ventana ampliada', () => {
    it('«Ampliar mapa» abre una ventana modal solo con el mapa, y el mapa deja de estar en la página', () => {
      montar();

      fireEvent.click(screen.getByRole('button', { name: 'Ampliar mapa' }));

      const ventana = screen.getByRole('dialog', { name: 'Mapa de ocupación' });
      expect(ventana).toHaveAttribute('aria-modal', 'true');
      expect(within(ventana).getByRole('group', { name: /Plano del piso 1/ })).toBeInTheDocument();
      expect(within(ventana).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
      // Un solo mapa a la vez: el de la página se sustituye mientras la ventana está abierta.
      expect(screen.getAllByRole('group', { name: /Plano del piso 1/ })).toHaveLength(1);
      expect(screen.getByText('El mapa está ampliado.')).toBeInTheDocument();
    });

    it('repite dentro de la ventana la misma fila de controles y la leyenda', () => {
      montar();
      fireEvent.click(screen.getByRole('button', { name: 'Ampliar mapa' }));
      const ventana = screen.getByRole('dialog');

      expect(
        within(ventana).getByRole('combobox', { name: 'Buscar aula o laboratorio' }),
      ).toBeInTheDocument();
      expect(within(ventana).getByRole('list', { name: 'Leyenda del mapa' })).toBeInTheDocument();
      // Dentro de la ventana no se ofrece volver a ampliar.
      expect(within(ventana).queryByRole('button', { name: 'Ampliar mapa' })).toBeNull();

      elegirPiso(2, ventana);
      expect(within(ventana).getByRole('group', { name: /Plano del piso 2/ })).toBeInTheDocument();

      fireEvent.click(within(ventana).getByRole('button', { name: '3D' }));
      expect(within(ventana).getByRole('list', { name: 'Leyenda del mapa' })).toBeInTheDocument();
      expect(within(ventana).getByTestId('mapa-3d')).toBeInTheDocument();
    });

    it('se cierra con «Cerrar», con Escape y al pulsar fuera, y el mapa vuelve a la página', () => {
      montar();
      const abrir = () => fireEvent.click(screen.getByRole('button', { name: 'Ampliar mapa' }));

      abrir();
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('group', { name: /Plano del piso 1/ })).toBeInTheDocument();

      abrir();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();

      abrir();
      const velo = screen.getByRole('dialog').previousElementSibling as HTMLElement;
      fireEvent.click(velo);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('conserva la selección y la vista dentro de la ventana', () => {
      montar('NUE-101');

      fireEvent.click(screen.getByRole('button', { name: 'Ampliar mapa' }));
      const ventana = screen.getByRole('dialog');
      expect(
        within(ventana).getByRole('button', { name: 'Aula 101, pabellón nuevo, libre' }),
      ).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(within(ventana).getByRole('button', { name: '3D' }));
      expect(within(ventana).getByTestId('mapa-3d')).toBeInTheDocument();
    });
  });
});
