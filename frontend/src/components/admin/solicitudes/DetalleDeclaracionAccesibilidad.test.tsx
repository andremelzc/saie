import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DetalleDeclaracionAccesibilidad } from './DetalleDeclaracionAccesibilidad';
import { ProveedorAvisos } from '../../ui/Avisos';
import { resolverAccesibilidad } from '../../../services/accesibilidad';
import type {
  SeccionAccesibilidadDTO,
  SolicitudAccesibilidadAdminDTO,
} from '../../../types/accesibilidad';

vi.mock('../../../services/accesibilidad', () => ({
  resolverAccesibilidad: vi.fn(),
}));

const resolver = vi.mocked(resolverAccesibilidad);

const clase = (o: Partial<SeccionAccesibilidadDTO> = {}): SeccionAccesibilidadDTO => ({
  seccionId: 's1',
  codigoCurso: 'IS101',
  nombreCurso: 'ALGORITMOS',
  codigoSeccion: '1',
  espacios: [{ identificador: 'Aula 101', pabellon: 'Antiguo', piso: 1 }],
  fueraDePiso1: false,
  sinAula: false,
  ...o,
});

const fuera = (id: string, nombre: string) =>
  clase({
    seccionId: id,
    nombreCurso: nombre,
    espacios: [{ identificador: 'Aula 301', pabellon: 'Nuevo', piso: 3 }],
    fueraDePiso1: true,
  });

const solicitud = (
  o: Partial<SolicitudAccesibilidadAdminDTO> = {},
): SolicitudAccesibilidadAdminDTO => ({
  id: 'acc-1',
  estado: 'PENDIENTE',
  fechaSolicitud: '2026-11-20T10:00:00Z',
  fechaResolucion: null,
  motivoRechazo: null,
  resultado: null,
  tipo: 'ALUMNO',
  fechaFin: null,
  comentario: 'No puedo subir escaleras',
  alumno: { codigo: '20200001', nombre: 'PEREZ GARCIA, ANA' },
  secciones: [clase()],
  ...o,
});

const montar = (s: SolicitudAccesibilidadAdminDTO) => {
  const onCambio = vi.fn();
  render(
    <ProveedorAvisos>
      <DetalleDeclaracionAccesibilidad solicitud={s} onCambio={onCambio} />
    </ProveedorAvisos>,
  );
  return onCambio;
};

describe('DetalleDeclaracionAccesibilidad (Issue 3.60)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolver.mockResolvedValue({ resultado: 'Todas quedaron en el piso 1' } as never);
  });

  describe('pendiente', () => {
    it('cita el comentario de quien la pide', () => {
      montar(solicitud());
      expect(screen.getByText('No puedo subir escaleras')).toBeInTheDocument();
      expect(screen.getByText(/Por qué lo pide el alumno/)).toBeInTheDocument();
    });

    it('una declaración de docente cita al docente', () => {
      montar(solicitud({ tipo: 'DOCENTE' }));
      expect(screen.getByText(/Por qué lo pide el docente/)).toBeInTheDocument();
    });

    it('sin clases en el periodo lo dice y no muestra tabla', () => {
      montar(solicitud({ secciones: [] }));
      expect(screen.getByText('No tiene clases en el periodo vigente.')).toBeInTheDocument();
      expect(screen.queryByRole('list')).toBeNull();
    });

    it('con todas sus clases en el piso 1, aprobarla las mantiene ahí', () => {
      montar(solicitud());
      expect(screen.getByText(/Todas sus clases ya están en el piso 1/)).toBeInTheDocument();
      expect(screen.getByText('Piso 1')).toBeInTheDocument();
    });

    it('cuenta las clases que se moverán y las lista primero, plegando las que ya están bien', () => {
      montar(solicitud({ secciones: [fuera('s2', 'REDES'), fuera('s3', 'BASES'), clase()] }));
      expect(screen.getByText('2 clases se moverán al piso 1.')).toBeInTheDocument();
      expect(screen.getAllByText('Pasará al piso 1')).toHaveLength(2);
      expect(screen.queryByText('Piso 1')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Ver la que ya está en el piso 1' }));
      expect(screen.getByText('Piso 1')).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: 'Ocultar las que ya están en el piso 1' }),
      );
      expect(screen.queryByText('Piso 1')).toBeNull();
    });

    it('con varias clases ya en el piso 1 el botón dice cuántas son', () => {
      montar(
        solicitud({
          secciones: [fuera('s2', 'REDES'), clase({ seccionId: 'a' }), clase({ seccionId: 'b' })],
        }),
      );
      expect(screen.getByText('1 clase se moverá al piso 1.')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Ver las 2 que ya están en el piso 1' }),
      ).toBeInTheDocument();
    });

    it('una clase sin aula figura “Sin aula” y no cuenta como clase que se moverá', () => {
      montar(solicitud({ secciones: [clase({ sinAula: true, espacios: [] })] }));
      expect(screen.getByText('Sin aula asignada')).toBeInTheDocument();
      expect(screen.getByText('Sin aula')).toBeInTheDocument();
      expect(screen.getByText(/Todas sus clases ya están en el piso 1/)).toBeInTheDocument();
    });

    it('si es temporal dice hasta cuándo', () => {
      montar(solicitud({ fechaFin: '2026-12-20' }));
      expect(screen.getByText(/Es temporal: hasta el/)).toBeInTheDocument();
    });

    it('aprobar pide confirmar, resuelve y avisa al listado', async () => {
      const onCambio = montar(solicitud());
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      const dialogo = await screen.findByRole('alertdialog');
      expect(within(dialogo).getByText(/Aprobar la declaración de/)).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar y reasignar' }));
      await waitFor(() => expect(resolver).toHaveBeenCalledWith('acc-1', { decision: 'APROBAR' }));
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    });

    it('cancelar la aprobación no resuelve nada', async () => {
      montar(solicitud());
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(resolver).not.toHaveBeenCalled();
    });

    it('si falla la aprobación no avisa al listado', async () => {
      resolver.mockRejectedValue(new Error('falló'));
      const onCambio = montar(solicitud());
      fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar y reasignar' }));
      await waitFor(() => expect(resolver).toHaveBeenCalled());
      expect(onCambio).not.toHaveBeenCalled();
    });

    it('rechazar exige un motivo y lo envía', async () => {
      const onCambio = montar(solicitud());
      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la declaración' }));
      expect(await within(dialogo).findByRole('alert')).toBeInTheDocument();
      expect(resolver).not.toHaveBeenCalled();

      fireEvent.change(within(dialogo).getByRole('textbox'), {
        target: { value: 'Sin certificado' },
      });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la declaración' }));
      await waitFor(() =>
        expect(resolver).toHaveBeenCalledWith('acc-1', {
          decision: 'RECHAZAR',
          motivo: 'Sin certificado',
        }),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
    });

    it('cancelar el rechazo cierra el diálogo', async () => {
      montar(solicitud());
      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });
  });

  describe('aprobada', () => {
    const aprobada = (o: Partial<SolicitudAccesibilidadAdminDTO> = {}) =>
      solicitud({ estado: 'APROBADA', fechaResolucion: '2026-11-25T10:00:00Z', ...o });

    it('con una sola clase en el piso 1 usa el singular', () => {
      montar(aprobada());
      expect(screen.getByText(/Aprobada por Coordinación/)).toBeInTheDocument();
      expect(screen.getByText('Su clase quedó en el piso 1.')).toBeInTheDocument();
    });

    it('con varias clases en el piso 1 dice cuántas', () => {
      montar(aprobada({ secciones: [clase(), clase({ seccionId: 's2' })] }));
      expect(screen.getByText('Sus 2 clases quedaron en el piso 1.')).toBeInTheDocument();
    });

    it('si alguna sigue fuera lo dice, la marca en rojo y avisa de la alerta', () => {
      montar(aprobada({ secciones: [clase(), fuera('s2', 'REDES')] }));
      const resumen = screen.getByText(/1 de 2 clases quedaron en el piso 1; 1 sigue fuera/);
      expect(resumen).toHaveClass('text-saie-danger-strong');
      expect(screen.getByText('Fuera del piso 1')).toBeInTheDocument();
    });

    it('no ofrece aprobar ni rechazar', () => {
      montar(aprobada());
      expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Rechazar' })).toBeNull();
    });
  });

  describe('rechazada', () => {
    it('muestra el motivo y que sus clases siguen donde estaban', () => {
      montar(solicitud({ estado: 'RECHAZADA', motivoRechazo: 'Sin certificado' }));
      expect(screen.getByText('Sin certificado')).toBeInTheDocument();
      expect(screen.getByText('Sus clases siguen donde estaban.')).toBeInTheDocument();
      expect(screen.queryByRole('list')).toBeNull();
    });

    it('sin motivo solo dice que sus clases siguen igual', () => {
      montar(solicitud({ estado: 'RECHAZADA' }));
      expect(screen.queryByText('Motivo:')).toBeNull();
      expect(screen.getByText('Sus clases siguen donde estaban.')).toBeInTheDocument();
    });
  });
});
