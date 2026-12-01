import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ElegirEspacio from './ElegirEspacio';
import { ProveedorAvisos } from '../ui/Avisos';
import { buscarOpcionesDeClase, crearClaseEnFecha } from '../../services/clasesEnFecha';
import type { OpcionesClaseEnFechaDTO } from '../../types/clasesEnFecha';
import { elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../services/clasesEnFecha', () => ({
  buscarOpcionesDeClase: vi.fn(),
  crearClaseEnFecha: vi.fn(),
}));

const buscar = vi.mocked(buscarOpcionesDeClase);
const crear = vi.mocked(crearClaseEnFecha);

const aula = (identificador: string) => ({
  id: identificador,
  identificador,
  tipo: 'AULA_TEORICA' as const,
  pabellon: 'Nuevo',
  piso: 2,
});

const opciones = (o: Partial<OpcionesClaseEnFechaDTO> = {}): OpcionesClaseEnFechaDTO => ({
  alumnos: 30,
  urgente: false,
  docenteOcupado: null,
  alumnosConOtraClase: 0,
  opciones: [
    { espacioIds: ['e1'], espacios: [aula('Aula 201')], capacidad: 35, holgado: false },
    {
      espacioIds: ['e2', 'e3'],
      espacios: [aula('Aula 301'), aula('Aula 302')],
      capacidad: 80,
      holgado: true,
    },
  ],
  ...o,
});

const franja = { seccionId: 'sec-1', horarioId: 'h1', fecha: '2026-12-03' };

const montar = (props: Partial<React.ComponentProps<typeof ElegirEspacio>> = {}) => {
  const onCreada = vi.fn();
  render(
    <ProveedorAvisos>
      <ElegirEspacio
        ambito="docente"
        franja={franja}
        tipoInicial="AULA_TEORICA"
        onCreada={onCreada}
        {...props}
      />
    </ProveedorAvisos>,
  );
  return onCreada;
};

const esperarOpciones = () => screen.findByText('Espacios libres para 30 alumnos');

describe('ElegirEspacio (DO-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buscar.mockResolvedValue(opciones());
    crear.mockResolvedValue({} as never);
  });

  describe('búsqueda', () => {
    it('busca al abrir con el tipo inicial y muestra un esqueleto mientras tanto', async () => {
      buscar.mockReturnValue(new Promise(() => {}));
      montar({ tipoInicial: 'LABORATORIO' });
      expect(screen.getByText('Buscando espacios libres…')).toBeInTheDocument();
      expect(buscar).toHaveBeenCalledWith('docente', { ...franja, tipo: 'LABORATORIO' });
    });

    it('lista los espacios libres con sus lugares y marca los muy grandes', async () => {
      montar();
      await esperarOpciones();
      expect(screen.getAllByRole('radio')).toHaveLength(2);
      expect(screen.getByText('35 lugares')).toBeInTheDocument();
      expect(screen.getByText(/80 lugares · mucho más grande que el grupo/)).toBeInTheDocument();
    });

    it('sin espacios libres lo explica y no pide motivo', async () => {
      buscar.mockResolvedValue(opciones({ opciones: [] }));
      montar();
      expect(await screen.findByText(/No hay espacios libres de ese tipo/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Reservar/ })).toBeNull();
    });

    it('si falla la búsqueda muestra el error', async () => {
      buscar.mockRejectedValue(new Error('falló'));
      montar();
      expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
    });

    it('cambiar el tipo vuelve a buscar y borra la elección', async () => {
      montar();
      await esperarOpciones();
      fireEvent.click(screen.getAllByRole('radio')[0]);
      elegirEnDesplegable('Tipo de espacio', 'Laboratorio');
      await waitFor(() =>
        expect(buscar).toHaveBeenLastCalledWith('docente', { ...franja, tipo: 'LABORATORIO' }),
      );
      await esperarOpciones();
      expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(
        true,
      );
    });

    it('elegir el mismo tipo no repite la búsqueda', async () => {
      montar();
      await esperarOpciones();
      elegirEnDesplegable('Tipo de espacio', 'Aula teórica');
      expect(buscar).toHaveBeenCalledTimes(1);
    });
  });

  describe('avisos', () => {
    it('si el docente tiene otra clase a esa hora, lo dice y no ofrece espacios', async () => {
      buscar.mockResolvedValue(opciones({ docenteOcupado: 'Bases de datos' }));
      montar();
      expect(
        await screen.findByText(/El docente tiene clase a esa hora \(Bases de datos\)/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('radio')).toBeNull();
    });

    it('avisa cuántos alumnos tienen otra clase a esa hora', async () => {
      buscar.mockResolvedValue(opciones({ alumnosConOtraClase: 4 }));
      montar();
      expect(
        await screen.findByText(/4 de 30 alumnos tienen otra clase a esa hora/),
      ).toBeInTheDocument();
    });

    it('una clase que empieza en menos de 2 horas avisa que será urgente, salvo para Coordinación', async () => {
      buscar.mockResolvedValue(opciones({ urgente: true }));
      const { unmount } = render(
        <ProveedorAvisos>
          <ElegirEspacio
            ambito="docente"
            franja={franja}
            tipoInicial="AULA_TEORICA"
            onCreada={vi.fn()}
          />
        </ProveedorAvisos>,
      );
      expect(await screen.findByText(/se marcará como urgente/)).toBeInTheDocument();
      unmount();
      montar({ ambito: 'admin' });
      await esperarOpciones();
      expect(screen.queryByText(/se marcará como urgente/)).toBeNull();
    });
  });

  describe('enviar', () => {
    it('sin elegir espacio pide elegir uno', async () => {
      const onCreada = montar();
      await esperarOpciones();
      fireEvent.click(screen.getByRole('button', { name: 'Reservar y enviar' }));
      expect(await screen.findByText('Elige un espacio.')).toBeInTheDocument();
      expect(crear).not.toHaveBeenCalled();
      expect(onCreada).not.toHaveBeenCalled();
    });

    it('con un motivo corto lo pide más largo', async () => {
      montar();
      await esperarOpciones();
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ab' } });
      fireEvent.click(screen.getByRole('button', { name: 'Reservar y enviar' }));
      expect(await screen.findByText(/Explica el motivo/)).toBeInTheDocument();
      expect(crear).not.toHaveBeenCalled();
    });

    it('reserva el espacio elegido con el motivo recortado y avisa a quien lo abrió', async () => {
      const onCreada = montar();
      await esperarOpciones();
      fireEvent.click(screen.getAllByRole('radio')[1]);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Examen práctico  ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Reservar y enviar' }));
      await waitFor(() =>
        expect(crear).toHaveBeenCalledWith('docente', {
          ...franja,
          espacioIds: ['e2', 'e3'],
          motivo: 'Examen práctico',
        }),
      );
      await waitFor(() => expect(onCreada).toHaveBeenCalledTimes(1));
    });

    it('Coordinación aplica el cambio directamente', async () => {
      const onCreada = montar({ ambito: 'admin' });
      await esperarOpciones();
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Cambio de aula' } });
      fireEvent.click(screen.getByRole('button', { name: 'Aplicar el cambio' }));
      await waitFor(() => expect(crear).toHaveBeenCalledWith('admin', expect.anything()));
      await waitFor(() => expect(onCreada).toHaveBeenCalled());
    });

    it('si el servidor rechaza la reserva muestra el motivo y no avisa', async () => {
      crear.mockRejectedValue(new Error('falló'));
      const onCreada = montar();
      await esperarOpciones();
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Examen práctico' } });
      fireEvent.click(screen.getByRole('button', { name: 'Reservar y enviar' }));
      expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
      expect(onCreada).not.toHaveBeenCalled();
    });
  });
});
