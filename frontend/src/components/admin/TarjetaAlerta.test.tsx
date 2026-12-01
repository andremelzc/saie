import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TarjetaAlerta } from './TarjetaAlerta';
import type { AlertaDTO } from '../../types/admin';

const alerta: AlertaDTO = {
  id: '1',
  tipo: 'CAPACIDAD',
  motivo: 'Exceso de aforo detectado',
  estado: 'PENDIENTE',
  fechaDeteccion: '2026-10-19T10:00:00.000Z',
  espacio: { id: 'e1', identificador: 'Lab 1', pabellon: 'A', piso: 1 },
  asignacionesAfectadas: [],
};

const cursos = [
  {
    asignacionId: 'a1',
    codigoCurso: 'IS101',
    nombreCurso: 'Algoritmos',
    codigoSeccion: '01',
  },
  {
    asignacionId: 'a2',
    codigoCurso: 'IS102',
    nombreCurso: 'Estructuras',
    codigoSeccion: '02',
  },
  {
    asignacionId: 'a3',
    codigoCurso: 'IS103',
    nombreCurso: 'Redes',
    codigoSeccion: '03',
  },
  {
    asignacionId: 'a4',
    codigoCurso: 'IS104',
    nombreCurso: 'Compiladores',
    codigoSeccion: '04',
  },
  {
    asignacionId: 'a5',
    codigoCurso: 'IS105',
    nombreCurso: 'Bases de datos',
    codigoSeccion: '05',
  },
];

describe('TarjetaAlerta', () => {
  it('muestra los datos y pide confirmación antes de resolver', () => {
    const onResolver = vi.fn();
    render(<TarjetaAlerta alerta={alerta} onResolver={onResolver} />);

    expect(screen.getByText('Exceso de aforo detectado')).toBeInTheDocument();
    expect(screen.getByText('Lab 1 · Pabellón A')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resuelta' }));
    expect(onResolver).not.toHaveBeenCalled();
    expect(screen.getByText('¿Marcar como resuelta?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sí, marcar como resuelta' }));
    expect(onResolver).toHaveBeenCalledWith('1');
  });

  it('permite cancelar la resolución sin llamar al backend', () => {
    const onResolver = vi.fn();
    render(<TarjetaAlerta alerta={alerta} onResolver={onResolver} />);

    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resuelta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByText('¿Marcar como resuelta?')).toBeNull();
    expect(onResolver).not.toHaveBeenCalled();
  });

  it('pliega los cursos afectados después de los 4 primeros y los expande', () => {
    render(<TarjetaAlerta alerta={{ ...alerta, asignacionesAfectadas: cursos }} />);

    expect(screen.getByText(/Algoritmos · Grupo 01/)).toBeInTheDocument();
    expect(screen.getByText(/Estructuras · Grupo 02/)).toBeInTheDocument();
    expect(screen.getByText(/Compiladores · Grupo 04/)).toBeInTheDocument();
    expect(screen.queryByText(/Bases de datos · Grupo 05/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '+1 sección más' }));
    expect(screen.getByText(/Bases de datos · Grupo 05/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver menos' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  describe('reubicar secciones (Issue 2.22)', () => {
    it('pide confirmación y reubica las secciones afectadas', () => {
      const onReubicar = vi.fn();
      render(
        <TarjetaAlerta
          alerta={{ ...alerta, asignacionesAfectadas: cursos }}
          onReubicar={onReubicar}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Reubicar secciones' }));
      expect(onReubicar).not.toHaveBeenCalled();
      expect(screen.getByText('¿Reubicar las secciones afectadas?')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Sí, reubicar' }));
      expect(onReubicar).toHaveBeenCalledWith('1');
    });

    it('no ofrece reubicar si la alerta no tiene secciones afectadas', () => {
      render(<TarjetaAlerta alerta={alerta} onReubicar={vi.fn()} />);
      expect(screen.queryByRole('button', { name: 'Reubicar secciones' })).toBeNull();
    });

    it('no ofrece reubicar en una alerta de accesibilidad: el motor no movería nada', () => {
      render(
        <TarjetaAlerta
          alerta={{ ...alerta, tipo: 'ACCESIBILIDAD', asignacionesAfectadas: cursos }}
          onReubicar={vi.fn()}
          onResolver={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Reubicar secciones' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Marcar como resuelta' })).toBeInTheDocument();
    });

    it('no ofrece reubicar sin el permiso (Jefatura)', () => {
      render(
        <TarjetaAlerta
          alerta={{ ...alerta, asignacionesAfectadas: cursos }}
          onResolver={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Reubicar secciones' })).toBeNull();
    });

    it('mientras reubica, desactiva las dos acciones', () => {
      render(
        <TarjetaAlerta
          alerta={{ ...alerta, asignacionesAfectadas: cursos }}
          onResolver={vi.fn()}
          onReubicar={vi.fn()}
          reubicando
        />,
      );
      expect(screen.getByRole('button', { name: 'Marcar como resuelta' })).toBeDisabled();
    });
  });

  it('muestra las alertas de accesibilidad con su propia etiqueta (Issue 3.59)', () => {
    render(
      <TarjetaAlerta
        alerta={{
          ...alerta,
          tipo: 'ACCESIBILIDAD',
          motivo:
            'Accesibilidad en Lab 1: IS101 sec. 01 tiene alumnos con movilidad reducida y quedó en el piso 3 porque no había lugar en el piso 1',
        }}
      />,
    );
    // El tipo va en el nombre de la tarjeta, que es lo que anuncia el lector de pantalla.
    expect(screen.getByRole('article')).toHaveAccessibleName(/alerta de accesibilidad/i);
  });
});
