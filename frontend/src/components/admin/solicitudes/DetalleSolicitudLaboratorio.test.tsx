import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DetalleSolicitudLaboratorio } from './DetalleSolicitudLaboratorio';
import { ProveedorAvisos } from '../../ui/Avisos';
import {
  resolverSolicitudLaboratorio,
  simularSolicitudLaboratorio,
} from '../../../services/fusionLaboratorio';
import type { SolicitudLaboratorioDTO } from '../../../types/fusionLaboratorio';

vi.mock('../../../services/fusionLaboratorio', () => ({
  resolverSolicitudLaboratorio: vi.fn(),
  simularSolicitudLaboratorio: vi.fn(),
}));

const simular = vi.mocked(simularSolicitudLaboratorio);
const resolver = vi.mocked(resolverSolicitudLaboratorio);

const solicitud = (o: Partial<SolicitudLaboratorioDTO> = {}): SolicitudLaboratorioDTO => ({
  id: 'sol-1',
  estado: 'PENDIENTE',
  sentido: 'A_LABORATORIO',
  periodo: '2026-2',
  grupo: '2',
  justificacion: 'Todo el curso es práctico',
  curso: { codigo: '202SW0805', nombre: 'GESTIÓN DE LA CONFIGURACIÓN' },
  docente: { codigoDocente: '0A0690', nombre: 'DOCENTE UNO' },
  fechaSolicitud: '2026-11-20T10:00:00Z',
  seccionTeoria: {
    id: 'sec-teo',
    codigoSeccion: '2',
    horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' }],
    espacios: [{ identificador: 'Aula 201', pabellon: 'Nuevo', piso: 2 }],
    software: [],
  },
  seccionLaboratorio: {
    id: 'sec-lab',
    codigoSeccion: '2-LAB',
    horarios: [{ diaSemana: 'JUEVES', horaInicio: '20:00', horaFin: '22:00' }],
    espacios: [],
    software: ['Python'],
  },
  fechaResolucion: null,
  motivoRechazo: null,
  resultado: null,
  ...o,
});

const montar = (s: SolicitudLaboratorioDTO, onCambio = vi.fn()) => {
  render(
    <ProveedorAvisos>
      <DetalleSolicitudLaboratorio solicitud={s} onCambio={onCambio} />
    </ProveedorAvisos>,
  );
  return onCambio;
};

describe('DetalleSolicitudLaboratorio (DO-11 y DO-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    simular.mockResolvedValue({ cabe: true, resultado: 'Quedará en el Laboratorio 03' });
  });

  describe('pendiente', () => {
    it('muestra lo que escribió el docente y calcula dónde quedará', async () => {
      montar(solicitud());
      expect(screen.getByText('Todo el curso es práctico')).toBeInTheDocument();
      expect(screen.getByText('Calculando dónde quedará…')).toBeInTheDocument();
      expect(await screen.findByText('Quedará en el Laboratorio 03.')).toBeInTheDocument();
      expect(simular).toHaveBeenCalledWith('sol-1');
      expect(screen.getByText('Todo en laboratorio')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Aprobar' })).toBeEnabled();
    });

    it('mientras calcula, Aprobar está deshabilitado', () => {
      simular.mockReturnValue(new Promise(() => {}));
      montar(solicitud());
      expect(screen.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    });

    it('si no hay lugar lo dice en rojo y no deja aprobar', async () => {
      simular.mockResolvedValue({ cabe: false, resultado: 'No hay laboratorio libre el jueves' });
      montar(solicitud());
      expect(
        await screen.findByText(/No hay laboratorio libre el jueves\. Puedes rechazarla/),
      ).toBeInTheDocument();
      expect(screen.getByText('No se puede aprobar:')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    });

    it('si la simulación falla lo avisa y no deja aprobar', async () => {
      simular.mockRejectedValue(new Error('falló'));
      montar(solicitud());
      expect(await screen.findByText('No se pudo calcular dónde quedará.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    });

    it('pasar a aula teórica avisa si el curso pide software que allí no habrá', async () => {
      montar(solicitud({ sentido: 'A_TEORIA' }));
      expect(await screen.findByText('Todo en aula teórica')).toBeInTheDocument();
      expect(
        screen.getByText('El curso pide Python: en un aula teórica no habrá PCs.'),
      ).toBeInTheDocument();
    });

    it('pasar a laboratorio no avisa de software', async () => {
      montar(solicitud());
      await screen.findByText('Quedará en el Laboratorio 03.');
      expect(screen.queryByText(/no habrá PCs/)).toBeNull();
    });

    it('aprobar pide confirmar, resuelve la solicitud y avisa al listado', async () => {
      resolver.mockResolvedValue({ resultado: 'Quedó en el Laboratorio 03' } as never);
      const onCambio = montar(solicitud());
      await screen.findByText('Quedará en el Laboratorio 03.');

      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      const dialogo = await screen.findByRole('alertdialog');
      expect(
        within(dialogo).getByText(/Las horas de teoría pasan a laboratorio/),
      ).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar y reasignar' }));

      await waitFor(() => expect(resolver).toHaveBeenCalledWith('sol-1', { decision: 'APROBAR' }));
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    });

    it('cancelar la confirmación no resuelve nada', async () => {
      montar(solicitud());
      await screen.findByText('Quedará en el Laboratorio 03.');
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(resolver).not.toHaveBeenCalled();
    });

    it('rechazar exige un motivo y lo envía', async () => {
      resolver.mockResolvedValue({} as never);
      const onCambio = montar(solicitud());
      await screen.findByText('Quedará en el Laboratorio 03.');

      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la solicitud' }));
      expect(await within(dialogo).findByRole('alert')).toHaveTextContent(/al menos 5 caracteres/);
      expect(resolver).not.toHaveBeenCalled();

      fireEvent.change(within(dialogo).getByRole('textbox'), {
        target: { value: ' No hay laboratorios ' },
      });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la solicitud' }));
      await waitFor(() =>
        expect(resolver).toHaveBeenCalledWith('sol-1', {
          decision: 'RECHAZAR',
          motivo: 'No hay laboratorios',
        }),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
    });

    it('si falla la resolución no avisa al listado', async () => {
      resolver.mockRejectedValue(new Error('falló'));
      const onCambio = montar(solicitud());
      await screen.findByText('Quedará en el Laboratorio 03.');
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar y reasignar' }));
      await waitFor(() => expect(resolver).toHaveBeenCalled());
      expect(onCambio).not.toHaveBeenCalled();
    });
  });

  describe('resuelta', () => {
    it('una aprobada muestra dónde quedó y no calcula nada', () => {
      montar(
        solicitud({
          estado: 'APROBADA',
          fechaResolucion: '2026-11-25T10:00:00Z',
          resultado: 'Quedó en el Laboratorio 03',
        }),
      );
      expect(simular).not.toHaveBeenCalled();
      expect(screen.getByText(/Aprobada por Coordinación/)).toBeInTheDocument();
      expect(screen.getByText(/Quedó en el Laboratorio 03\./)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    });

    it('una rechazada muestra el motivo y que la sección sigue igual', () => {
      montar(solicitud({ estado: 'RECHAZADA', motivoRechazo: 'No hay laboratorios' }));
      expect(screen.getByText('No hay laboratorios')).toBeInTheDocument();
      expect(screen.getByText('La sección sigue como estaba.')).toBeInTheDocument();
    });

    it('una rechazada sin motivo solo dice que la sección sigue igual', () => {
      montar(solicitud({ estado: 'RECHAZADA' }));
      expect(screen.queryByText('Motivo:')).toBeNull();
      expect(screen.getByText('La sección sigue como estaba.')).toBeInTheDocument();
    });
  });
});
