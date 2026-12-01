import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DialogosPeriodo, FormularioRegistroPeriodo, type AccionPeriodo } from './GestionPeriodos';
import { ProveedorAvisos } from '../../ui/Avisos';
import { activarPeriodo, cerrarPeriodo, registrarPeriodo } from '../../../services/admin';
import type { PeriodoListadoDTO } from '../../../types/admin';

vi.mock('../../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/admin')>()),
  activarPeriodo: vi.fn(),
  cerrarPeriodo: vi.fn(),
  registrarPeriodo: vi.fn(),
}));
vi.mock('../../ui/fechas/SelectorFecha', () => ({
  SelectorFecha: ({
    etiqueta,
    valor,
    onCambiar,
  }: {
    etiqueta: string;
    valor: string;
    onCambiar: (v: string) => void;
  }) => <input aria-label={etiqueta} value={valor} onChange={(e) => onCambiar(e.target.value)} />,
}));

const activar = vi.mocked(activarPeriodo);
const cerrar = vi.mocked(cerrarPeriodo);
const registrar = vi.mocked(registrarPeriodo);

const periodo = (o: Partial<PeriodoListadoDTO> = {}): PeriodoListadoDTO =>
  ({
    codigo: '2027-1',
    fechaInicio: null,
    fechaFin: null,
    estado: 'EN_PREPARACION',
    conteos: { secciones: 1200, horarios: 3000, matriculas: 45000 },
    listo: true,
    ...o,
  }) as PeriodoListadoDTO;

describe('DialogosPeriodo (Issue 4.64 / F-01)', () => {
  const montar = (pendiente: AccionPeriodo | null, vigente: string | null = '2026-2') => {
    const onCancelar = vi.fn();
    const onHecho = vi.fn();
    render(
      <ProveedorAvisos>
        <DialogosPeriodo
          pendiente={pendiente}
          vigente={vigente}
          onCancelar={onCancelar}
          onHecho={onHecho}
        />
      </ProveedorAvisos>,
    );
    return { onCancelar, onHecho };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    activar.mockResolvedValue({} as never);
    cerrar.mockResolvedValue({} as never);
  });

  it('sin acción pendiente no muestra nada', () => {
    montar(null);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  describe('activar', () => {
    it('muestra los conteos y dice cuál queda concluido', async () => {
      montar({ tipo: 'activar', periodo: periodo() });
      const dialogo = await screen.findByRole('alertdialog');
      expect(within(dialogo).getByText('¿Activar el periodo 2027-1?')).toBeInTheDocument();
      expect(within(dialogo).getByText('secciones')).toBeInTheDocument();
      expect(within(dialogo).getByText('horarios')).toBeInTheDocument();
      expect(within(dialogo).getByText('matrículas')).toBeInTheDocument();
      expect(
        within(dialogo).getByText(/Alumnos, docentes y Telegram verán el 2027-1/),
      ).toBeInTheDocument();
      expect(within(dialogo).getByText(/2026-2 quedará concluido/)).toBeInTheDocument();
    });

    it('sin periodo vigente o si es el mismo no menciona ningún concluido', async () => {
      montar({ tipo: 'activar', periodo: periodo() }, null);
      const dialogo = await screen.findByRole('alertdialog');
      expect(within(dialogo).queryByText(/quedará concluido/)).toBeNull();
    });

    it('si falta algo explica que no se puede activar y no deja confirmar', async () => {
      montar({ tipo: 'activar', periodo: periodo({ listo: false }) });
      const dialogo = await screen.findByRole('alertdialog');
      expect(within(dialogo).getByText(/No se puede activar todavía/)).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Activar' })).toBeDisabled();
    });

    it('confirmar activa el periodo y avisa que terminó', async () => {
      const p = periodo();
      const { onCancelar, onHecho } = montar({ tipo: 'activar', periodo: p });
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Activar' }));
      await waitFor(() => expect(activar).toHaveBeenCalledWith('2027-1'));
      await waitFor(() => expect(onHecho).toHaveBeenCalledWith({ tipo: 'activar', periodo: p }));
      expect(onCancelar).toHaveBeenCalled();
    });

    it('si falla no avisa que terminó', async () => {
      activar.mockRejectedValue(new Error('falló'));
      const { onHecho } = montar({ tipo: 'activar', periodo: periodo() });
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Activar' }));
      await waitFor(() => expect(activar).toHaveBeenCalled());
      expect(onHecho).not.toHaveBeenCalled();
    });
  });

  describe('cerrar', () => {
    it('explica las consecuencias y pide escribir el código del periodo', async () => {
      montar({ tipo: 'cerrar', periodo: periodo({ estado: 'VIGENTE' }) });
      const dialogo = await screen.findByRole('alertdialog');
      expect(within(dialogo).getByText('¿Cerrar el periodo 2027-1?')).toBeInTheDocument();
      expect(within(dialogo).getByText(/no se podrán cambiar secciones/)).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Cerrar periodo' })).toBeDisabled();
    });

    it('solo se habilita al escribir exactamente el código', async () => {
      montar({ tipo: 'cerrar', periodo: periodo() });
      const dialogo = await screen.findByRole('alertdialog');
      const campo = within(dialogo).getByRole('textbox');
      fireEvent.change(campo, { target: { value: '2027' } });
      expect(within(dialogo).getByRole('button', { name: 'Cerrar periodo' })).toBeDisabled();
      fireEvent.change(campo, { target: { value: ' 2027-1 ' } });
      expect(within(dialogo).getByRole('button', { name: 'Cerrar periodo' })).toBeEnabled();
    });

    it('confirmar cierra el periodo enviando el código escrito', async () => {
      const p = periodo();
      const { onHecho } = montar({ tipo: 'cerrar', periodo: p });
      const dialogo = await screen.findByRole('alertdialog');
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: '2027-1' } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar periodo' }));
      await waitFor(() => expect(cerrar).toHaveBeenCalledWith('2027-1', '2027-1'));
      await waitFor(() => expect(onHecho).toHaveBeenCalledWith({ tipo: 'cerrar', periodo: p }));
    });
  });

  it('cancelar avisa y descarta lo escrito', async () => {
    const { onCancelar } = montar({ tipo: 'cerrar', periodo: periodo() });
    const dialogo = await screen.findByRole('alertdialog');
    fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: '2027-1' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(activar).not.toHaveBeenCalled();
    expect(cerrar).not.toHaveBeenCalled();
  });
});

describe('FormularioRegistroPeriodo (alta de un periodo)', () => {
  const montar = () => {
    const onCerrar = vi.fn();
    const onRegistrado = vi.fn();
    render(
      <ProveedorAvisos>
        <FormularioRegistroPeriodo onCerrar={onCerrar} onRegistrado={onRegistrado} />
      </ProveedorAvisos>,
    );
    return { onCerrar, onRegistrado };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    registrar.mockResolvedValue({ codigo: '2027-1' } as never);
  });

  it('empieza con el botón deshabilitado hasta que haya un código', () => {
    montar();
    expect(screen.getByText('Registrar periodo', { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar periodo' })).toBeDisabled();
  });

  it('registra con el código recortado y las fechas, y avisa el código registrado', async () => {
    const { onRegistrado } = montar();
    fireEvent.change(screen.getByRole('textbox', { name: /Código/ }), {
      target: { value: ' 2027-1 ' },
    });
    fireEvent.change(screen.getByLabelText('Inicio (opcional)'), {
      target: { value: '2027-03-15' },
    });
    fireEvent.change(screen.getByLabelText('Fin (opcional)'), { target: { value: '2027-07-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar periodo' }));
    await waitFor(() =>
      expect(registrar).toHaveBeenCalledWith({
        codigo: '2027-1',
        fechaInicio: '2027-03-15',
        fechaFin: '2027-07-20',
      }),
    );
    await waitFor(() => expect(onRegistrado).toHaveBeenCalledWith('2027-1'));
  });

  it('sin fechas solo manda el código', async () => {
    montar();
    fireEvent.change(screen.getByRole('textbox', { name: /Código/ }), {
      target: { value: '2027-2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar periodo' }));
    await waitFor(() => expect(registrar).toHaveBeenCalledWith({ codigo: '2027-2' }));
  });

  it('si el servidor lo rechaza muestra el motivo y no avisa', async () => {
    registrar.mockRejectedValue(new Error('falló'));
    const { onRegistrado } = montar();
    fireEvent.change(screen.getByRole('textbox', { name: /Código/ }), {
      target: { value: '2027-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar periodo' }));
    expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
    expect(onRegistrado).not.toHaveBeenCalled();
  });

  it('Cancelar cierra el formulario', () => {
    const { onCerrar } = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });
});
