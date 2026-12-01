import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DetalleSolicitudSoftware } from './DetalleSolicitudSoftware';
import { ProveedorAvisos } from '../../ui/Avisos';
import { aprobarSolicitud, rechazarSolicitud } from '../../../services/solicitudesSoftware';
import type { SolicitudSoftwareDTO } from '../../../types/solicitudesSoftware';
import { elegirEnDesplegable } from '../../../test/desplegable';

vi.mock('../../../services/solicitudesSoftware', () => ({
  aprobarSolicitud: vi.fn(),
  rechazarSolicitud: vi.fn(),
}));
// El efecto de aprobar tiene su propia prueba: aquí solo importa cuándo y con qué regla se muestra.
vi.mock('../EfectoAprobacion', () => ({
  EfectoAprobacion: ({
    solicitudId,
    comparacion,
  }: {
    solicitudId: string;
    comparacion: string;
  }) => (
    <p>
      Efecto de {solicitudId} con {comparacion}
    </p>
  ),
}));

const aprobar = vi.mocked(aprobarSolicitud);
const rechazar = vi.mocked(rechazarSolicitud);

const solicitud = (o: Partial<SolicitudSoftwareDTO> = {}): SolicitudSoftwareDTO => ({
  id: 'sol-1',
  nombre: 'Octave',
  version: '9',
  categoria: null,
  justificacion: 'Lo pide el sílabo',
  estado: 'PENDIENTE',
  fechaSolicitud: '2026-11-20T10:00:00Z',
  fechaResolucion: null,
  motivoRechazo: null,
  docente: { id: 'doc-1', nombre: 'DOCENTE UNO', codigoDocente: '0A0690' },
  seccion: {
    id: 'sec-1',
    codigoSeccion: '1-LAB',
    periodo: '2026-2',
    codigoCurso: 'IS101',
    nombreCurso: 'ALGORITMOS',
    docenteSeccion: { id: 'doc-1', nombre: 'DOCENTE UNO' },
  },
  software: null,
  ...o,
});

const montar = (s: SolicitudSoftwareDTO) => {
  const onCambio = vi.fn();
  render(
    <ProveedorAvisos>
      <DetalleSolicitudSoftware solicitud={s} onCambio={onCambio} />
    </ProveedorAvisos>,
  );
  return onCambio;
};

const abrirAprobacion = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
  return screen.findByRole('alertdialog');
};

describe('DetalleSolicitudSoftware (Issue 4.29 y DO-09)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    aprobar.mockResolvedValue({ agregadaASeccion: true } as never);
    rechazar.mockResolvedValue({} as never);
  });

  describe('pendiente', () => {
    it('para una sección dice que pasa a ser su requisito y muestra el efecto', () => {
      montar(solicitud());
      expect(screen.getByText('Lo pide el sílabo')).toBeInTheDocument();
      expect(screen.getByText(/pasa a ser requisito de/)).toBeInTheDocument();
      expect(screen.getByText('Efecto de sol-1 con CUALQUIERA')).toBeInTheDocument();
    });

    it('sin sección dice que solo entra al catálogo y no muestra efecto', () => {
      montar(solicitud({ seccion: null }));
      expect(
        screen.getByText(/entra al catálogo, sin que ninguna sección lo pida/),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Efecto de/)).toBeNull();
    });

    it('lista las otras versiones que ya hay en el catálogo, con dónde están instaladas', () => {
      montar(
        solicitud({
          mismoNombre: [
            { id: 'sw-8', nombre: 'Octave', version: '8', laboratorios: 3 },
            { id: 'sw-7', nombre: 'Octave', version: '7', laboratorios: 0 },
            { id: 'sw-1', nombre: 'Octave', version: '1', laboratorios: 1 },
          ],
        }),
      );
      expect(
        screen.getByText(
          /Octave 8 \(en 3 laboratorios\), Octave 7 \(sin instalar\), Octave 1 \(en 1 laboratorio\)/,
        ),
      ).toBeInTheDocument();
    });

    it('si el programa ya estaba en el catálogo no ofrece otras versiones', () => {
      montar(
        solicitud({
          software: { id: 'sw-9', nombre: 'Octave', version: '9' },
          mismoNombre: [{ id: 'sw-8', nombre: 'Octave', version: '8', laboratorios: 3 }],
        }),
      );
      expect(screen.queryByText(/En el catálogo ya está/)).toBeNull();
    });
  });

  describe('aprobar', () => {
    it('para una sección propone añadirlo a sus requerimientos y lo envía con la regla elegida', async () => {
      const onCambio = montar(solicitud());
      const dialogo = await abrirAprobacion();
      expect(within(dialogo).getByText('¿Aprobar Octave 9?')).toBeInTheDocument();
      expect(within(dialogo).getByText(/Se agrega al catálogo de software/)).toBeInTheDocument();
      const casilla = within(dialogo).getByRole('checkbox');
      expect(casilla).toBeChecked();
      expect(within(dialogo).getByText(/Sección del mismo docente/i)).toBeInTheDocument();

      elegirEnDesplegable('Versión que sirve', /9 o superior/, dialogo);
      expect(within(dialogo).getByText('Efecto de sol-1 con MINIMA')).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar la solicitud' }));

      await waitFor(() =>
        expect(aprobar).toHaveBeenCalledWith('sol-1', {
          agregarASeccion: true,
          comparacionVersion: 'MINIMA',
        }),
      );
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    });

    it('al desmarcar la sección desaparecen la regla de versión y el efecto', async () => {
      montar(solicitud());
      const dialogo = await abrirAprobacion();
      fireEvent.click(within(dialogo).getByRole('checkbox'));
      expect(within(dialogo).queryByText(/Efecto de/)).toBeNull();
      expect(within(dialogo).queryByRole('combobox')).toBeNull();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar la solicitud' }));
      await waitFor(() =>
        expect(aprobar).toHaveBeenCalledWith('sol-1', {
          agregarASeccion: false,
          comparacionVersion: 'CUALQUIERA',
        }),
      );
    });

    it('una solicitud sin versión no pide elegir regla de versión', async () => {
      montar(solicitud({ version: '' }));
      const dialogo = await abrirAprobacion();
      expect(within(dialogo).queryByRole('combobox')).toBeNull();
      expect(within(dialogo).getByText('Efecto de sol-1 con CUALQUIERA')).toBeInTheDocument();
    });

    it('sin sección no ofrece añadirlo a ninguna', async () => {
      montar(solicitud({ seccion: null }));
      const dialogo = await abrirAprobacion();
      expect(within(dialogo).queryByRole('checkbox')).toBeNull();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar la solicitud' }));
      await waitFor(() =>
        expect(aprobar).toHaveBeenCalledWith('sol-1', {
          agregarASeccion: false,
          comparacionVersion: 'CUALQUIERA',
        }),
      );
    });

    it('indica de quién es la sección: sin docente, de otro docente', async () => {
      const { unmount } = (() => {
        const onCambio = vi.fn();
        return {
          unmount: render(
            <ProveedorAvisos>
              <DetalleSolicitudSoftware
                solicitud={solicitud({
                  seccion: { ...solicitud().seccion!, docenteSeccion: null },
                })}
                onCambio={onCambio}
              />
            </ProveedorAvisos>,
          ).unmount,
        };
      })();
      let dialogo = await abrirAprobacion();
      expect(within(dialogo).getByText(/sección sin docente asignado/i)).toBeInTheDocument();
      unmount();

      montar(
        solicitud({
          seccion: {
            ...solicitud().seccion!,
            docenteSeccion: { id: 'doc-2', nombre: 'PEREZ GARCIA, LUIS' },
          },
        }),
      );
      dialogo = await abrirAprobacion();
      expect(within(dialogo).getByText(/sección de otro docente: /i)).toBeInTheDocument();
    });

    it('si el programa ya estaba en el catálogo lo dice', async () => {
      montar(solicitud({ software: { id: 'sw-9', nombre: 'Octave', version: '9' } }));
      const dialogo = await abrirAprobacion();
      expect(within(dialogo).getByText(/Ya está en el catálogo\./)).toBeInTheDocument();
    });

    it('ofrece usar otra versión del catálogo en vez de crear una entrada nueva', async () => {
      montar(
        solicitud({
          mismoNombre: [
            { id: 'sw-8', nombre: 'Octave', version: '8', laboratorios: 2 },
            { id: 'sw-7', nombre: 'Octave', version: '7', laboratorios: 0 },
          ],
        }),
      );
      const dialogo = await abrirAprobacion();
      expect(within(dialogo).getByText('En el catálogo ya está Octave')).toBeInTheDocument();
      const [crear, usar8, usar7] = within(dialogo).getAllByRole('radio');
      expect(crear).toBeChecked();
      expect(within(dialogo).getByText(/instalado en 2 laboratorios/)).toBeInTheDocument();
      expect(within(dialogo).getByText(/sin instalar/)).toBeInTheDocument();

      fireEvent.click(usar8);
      expect(usar8).toBeChecked();
      fireEvent.click(usar7);
      fireEvent.click(crear);
      fireEvent.click(usar8);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar la solicitud' }));
      await waitFor(() =>
        expect(aprobar).toHaveBeenCalledWith(
          'sol-1',
          expect.objectContaining({ softwareExistenteId: 'sw-8' }),
        ),
      );
    });

    it('si se aprueba sin sección el aviso dice que falta instalarlo', async () => {
      aprobar.mockResolvedValue({ agregadaASeccion: false } as never);
      const onCambio = montar(solicitud({ seccion: null }));
      const dialogo = await abrirAprobacion();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar la solicitud' }));
      await waitFor(() => expect(onCambio).toHaveBeenCalled());
    });

    it('cancelar no aprueba nada', async () => {
      montar(solicitud());
      const dialogo = await abrirAprobacion();
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(aprobar).not.toHaveBeenCalled();
    });

    it('si falla la aprobación no avisa al listado', async () => {
      aprobar.mockRejectedValue(new Error('falló'));
      const onCambio = montar(solicitud());
      const dialogo = await abrirAprobacion();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, aprobar la solicitud' }));
      await waitFor(() => expect(aprobar).toHaveBeenCalled());
      expect(onCambio).not.toHaveBeenCalled();
    });
  });

  describe('rechazar', () => {
    const abrirRechazo = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
      return screen.findByRole('alertdialog');
    };

    it('exige un motivo y lo envía recortado', async () => {
      const onCambio = montar(solicitud());
      const dialogo = await abrirRechazo();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la solicitud' }));
      expect(await within(dialogo).findByRole('alert')).toHaveTextContent(/Escribe el motivo/);
      expect(rechazar).not.toHaveBeenCalled();

      fireEvent.change(within(dialogo).getByRole('textbox'), {
        target: { value: '  Ya está instalado  ' },
      });
      expect(within(dialogo).queryByRole('alert')).toBeNull();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la solicitud' }));
      await waitFor(() => expect(rechazar).toHaveBeenCalledWith('sol-1', 'Ya está instalado'));
      await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(1));
    });

    it('un motivo vacío no se puede enviar y cancelar cierra el diálogo', async () => {
      montar(solicitud());
      const dialogo = await abrirRechazo();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: '   ' } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la solicitud' }));
      expect(rechazar).not.toHaveBeenCalled();
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });

    it('si falla el rechazo no avisa al listado', async () => {
      rechazar.mockRejectedValue(new Error('falló'));
      const onCambio = montar(solicitud());
      const dialogo = await abrirRechazo();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'No procede' } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar la solicitud' }));
      await waitFor(() => expect(rechazar).toHaveBeenCalled());
      expect(onCambio).not.toHaveBeenCalled();
    });
  });

  describe('resuelta', () => {
    it('una aprobada dice que está en el catálogo y que instalarlo es de Jefatura', () => {
      montar(solicitud({ estado: 'APROBADA', fechaResolucion: '2026-11-25T10:00:00Z' }));
      expect(screen.getByText(/Aprobada por Coordinación/)).toBeInTheDocument();
      expect(screen.getByText(/está en el catálogo de software, pedido para/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    });

    it('una aprobada sin sección no nombra ninguna', () => {
      montar(solicitud({ estado: 'APROBADA', seccion: null }));
      expect(screen.queryByText(/pedido para/)).toBeNull();
      expect(screen.getByText(/Instalarlo es tarea de/)).toBeInTheDocument();
    });

    it('una rechazada muestra el motivo y que no se agregó', () => {
      montar(solicitud({ estado: 'RECHAZADA', motivoRechazo: 'Ya está instalado' }));
      expect(screen.getByText('Ya está instalado')).toBeInTheDocument();
      expect(screen.getByText('No se agregó al catálogo.')).toBeInTheDocument();
    });

    it('una rechazada sin motivo solo dice que no se agregó', () => {
      montar(solicitud({ estado: 'RECHAZADA' }));
      expect(screen.queryByText('Motivo:')).toBeNull();
      expect(screen.getByText('No se agregó al catálogo.')).toBeInTheDocument();
    });
  });
});
