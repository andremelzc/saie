import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DetalleClaseEnFecha } from './DetalleClaseEnFecha';
import { ProveedorAvisos } from '../../ui/Avisos';
import { anularClaseEnFecha, resolverClaseEnFecha } from '../../../services/clasesEnFecha';
import type { ClaseEnFechaDTO } from '../../../types/clasesEnFecha';

vi.mock('../../../services/clasesEnFecha', () => ({
  anularClaseEnFecha: vi.fn(),
  resolverClaseEnFecha: vi.fn(),
}));

const resolver = vi.mocked(resolverClaseEnFecha);
const anular = vi.mocked(anularClaseEnFecha);

const espacio = (identificador: string) => ({
  id: identificador,
  identificador,
  tipo: 'AULA_TEORICA' as const,
  pabellon: 'Nuevo',
  piso: 2,
});

const clase = (o: Partial<ClaseEnFechaDTO> = {}): ClaseEnFechaDTO =>
  ({
    id: 'c1',
    tipo: 'CAMBIO',
    estado: 'PENDIENTE',
    fecha: '2026-12-03',
    horaInicio: '18:00',
    horaFin: '20:00',
    motivo: 'Proyector malogrado',
    motivoRechazo: null,
    sinAula: false,
    finalizada: false,
    urgente: false,
    creadaEn: '2026-11-30T10:00:00Z',
    seccionId: 'sec-1',
    curso: { codigo: '202SW0805', nombre: 'GESTIÓN DE LA CONFIGURACIÓN' },
    codigoSeccion: '2',
    docente: 'DOCENTE UNO',
    pedidaPorDocente: true,
    alumnos: 30,
    holgado: false,
    espacios: [espacio('Aula 301')],
    espaciosHabituales: [espacio('Aula 101')],
    ...o,
  }) as ClaseEnFechaDTO;

const montar = (c: ClaseEnFechaDTO, aprobadas?: number) => {
  const onCambio = vi.fn();
  render(
    <ProveedorAvisos>
      <DetalleClaseEnFecha clase={c} aprobadasDelDocente={aprobadas} onCambio={onCambio} />
    </ProveedorAvisos>,
  );
  return onCambio;
};

describe('DetalleClaseEnFecha (DO-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolver.mockResolvedValue({} as never);
    anular.mockResolvedValue({} as never);
  });

  describe('pendiente', () => {
    it('muestra el motivo del docente y el antes y el después', () => {
      montar(clase());
      expect(screen.getByText('Proyector malogrado')).toBeInTheDocument();
      expect(screen.getByText(/Aula 101/)).toBeInTheDocument();
      expect(screen.getByText(/Aula 301/)).toBeInTheDocument();
      expect(screen.getByText('Su aula de siempre')).toBeInTheDocument();
    });

    it('un pedido de la administración cita a la administración', () => {
      montar(clase({ pedidaPorDocente: false }));
      expect(screen.getByText(/Por qué lo pide la administración/)).toBeInTheDocument();
    });

    it('una recuperación dice que ese día no tiene clase', () => {
      montar(clase({ tipo: 'RECUPERACION', espaciosHabituales: [] }));
      expect(screen.getByText('Ese día no tiene clase')).toBeInTheDocument();
    });

    it('aprobar resuelve el pedido con APROBAR y avisa al listado', async () => {
      const onCambio = montar(clase());
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      await waitFor(() => expect(resolver).toHaveBeenCalledWith('c1', { decision: 'APROBAR' }));
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    });

    it('si falla al aprobar igual refresca el listado, porque pudo cambiar', async () => {
      resolver.mockRejectedValue(new Error('falló'));
      const onCambio = montar(clase());
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      await waitFor(() => expect(resolver).toHaveBeenCalled());
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    });

    it('rechazar pide un motivo de al menos 5 caracteres y lo envía', async () => {
      const onCambio = montar(clase());
      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(
        within(dialogo).getByRole('button', { name: 'Rechazar y liberar el espacio' }),
      );
      expect(await within(dialogo).findByRole('alert')).toBeInTheDocument();
      expect(resolver).not.toHaveBeenCalled();

      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'No hay aulas' } });
      fireEvent.click(
        within(dialogo).getByRole('button', { name: 'Rechazar y liberar el espacio' }),
      );
      await waitFor(() =>
        expect(resolver).toHaveBeenCalledWith('c1', {
          decision: 'RECHAZAR',
          motivo: 'No hay aulas',
        }),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
    });

    it('cancelar el rechazo cierra el diálogo', async () => {
      montar(clase());
      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });

    it('avisa si el espacio es más del doble de grande y cuántas clases ya aprobó', () => {
      montar(clase({ holgado: true }), 2);
      expect(
        screen.getByText(/más del doble de grande que la clase \(30 alumnos\)/),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Ya le aprobaste 2 clases de un día este periodo/),
      ).toBeInTheDocument();
    });

    it('con una sola clase aprobada usa el singular', () => {
      montar(clase(), 1);
      expect(
        screen.getByText(/Ya le aprobaste 1 clase de un día este periodo/),
      ).toBeInTheDocument();
    });

    it('sin datos de aprobadas ni espacio holgado no muestra la nota', () => {
      montar(clase());
      expect(screen.queryByText(/más del doble/)).toBeNull();
      expect(screen.queryByText(/Ya le aprobaste/)).toBeNull();
    });
  });

  describe('sin aula', () => {
    it('pendiente: explica el problema, no deja aprobar y sugiere rechazar', () => {
      montar(clase({ sinAula: true, espacios: [] }));
      expect(screen.getByText(/Se quedó sin aula para el/)).toBeInTheDocument();
      expect(screen.getByText(/Por eso no se puede aprobar así/)).toBeInTheDocument();
      expect(screen.getByText(/Recházala con el motivo/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    });

    it('aprobada: sugiere anularla con motivo', () => {
      montar(clase({ sinAula: true, estado: 'APROBADA', espacios: [] }));
      expect(screen.getByText(/Anúlala con el motivo/)).toBeInTheDocument();
    });
  });

  describe('aprobada', () => {
    it('muestra dónde será y que se avisó a los alumnos', () => {
      montar(clase({ estado: 'APROBADA' }));
      expect(screen.getByText(/Aprobada por Coordinación/)).toBeInTheDocument();
      expect(screen.getByText('Se avisó a los alumnos.')).toBeInTheDocument();
    });

    it('anular exige un motivo y avisa al listado', async () => {
      const onCambio = montar(clase({ estado: 'APROBADA' }));
      fireEvent.click(screen.getByRole('button', { name: 'Anular la clase' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.change(within(dialogo).getByRole('textbox'), {
        target: { value: 'El docente faltó' },
      });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Anular y avisar' }));
      await waitFor(() => expect(anular).toHaveBeenCalledWith('c1', 'El docente faltó'));
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
    });

    it('cancelar la anulación cierra el diálogo sin anular', async () => {
      montar(clase({ estado: 'APROBADA' }));
      fireEvent.click(screen.getByRole('button', { name: 'Anular la clase' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(anular).not.toHaveBeenCalled();
    });
  });

  describe('rechazada o anulada', () => {
    it('una rechazada muestra el motivo y que la clase sigue en su aula', () => {
      montar(clase({ estado: 'RECHAZADA', motivoRechazo: 'No hay aulas' }));
      expect(screen.getByText('No hay aulas')).toBeInTheDocument();
      expect(screen.getByText(/La clase sigue en .*Aula 101/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    });

    it('una recuperación rechazada dice que no habrá clase', () => {
      montar(clase({ tipo: 'RECUPERACION', estado: 'RECHAZADA', espaciosHabituales: [] }));
      expect(screen.getByText('No habrá clase de recuperación.')).toBeInTheDocument();
    });
  });
});
