import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PedirInstalacion } from './PedirInstalacion';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { crearPedidoInstalacion, obtenerCandidatosSeccion } from '../../services/admin';
import type {
  CandidatosSeccionDTO,
  LaboratorioCandidatoDTO,
  SeccionEscaladaDTO,
} from '../../types/admin';

vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  crearPedidoInstalacion: vi.fn(),
  obtenerCandidatosSeccion: vi.fn(),
}));
vi.mock('../ui/fechas/SelectorFecha', () => ({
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

const candidatos = vi.mocked(obtenerCandidatosSeccion);
const pedir = vi.mocked(crearPedidoInstalacion);

const seccion = (o: Partial<SeccionEscaladaDTO> = {}): SeccionEscaladaDTO =>
  ({
    asignacionId: 'asig-1',
    fechaEscalamiento: '2026-11-25T10:00:00.000Z',
    motivoEscalamiento: null,
    seccion: {
      id: 'sec-1',
      codigoCurso: '202SW0805',
      nombreCurso: 'GESTIÓN DE LA CONFIGURACIÓN',
      codigoSeccion: '1-LAB',
      periodo: '2026-2',
      docenteNombre: 'ROJAS PEREZ, MARIA',
      tipoEspacioRequerido: 'LABORATORIO',
      alumnosMatriculados: 40,
    },
    ...o,
  }) as SeccionEscaladaDTO;

const lab = (id: string, aforoReal: number, faltan: string[] = ['Docker']) =>
  ({
    id,
    identificador: `Lab ${id}`,
    pabellon: 'Antiguo',
    piso: 1,
    aforoReal,
    alcanza: aforoReal >= 40,
    faltan,
    faltanIds: faltan.map((f) => `sw-${f}`),
  }) as LaboratorioCandidatoDTO;

const datos = (o: Partial<CandidatosSeccionDTO> = {}): CandidatosSeccionDTO =>
  ({
    seccionId: 'sec-1',
    alumnosMatriculados: 40,
    programas: ['Docker'],
    libres: [lab('01', 45), lab('02', 20, ['Docker', 'Git'])],
    ocupadosConSoftware: [],
    ...o,
  }) as CandidatosSeccionDTO;

const montar = (props: Partial<React.ComponentProps<typeof PedirInstalacion>> = {}) => {
  const onCerrar = vi.fn();
  const onPedido = vi.fn();
  render(
    <PedirInstalacion
      seccion={seccion()}
      onCerrar={onCerrar}
      onPedido={onPedido}
      enPagina
      {...props}
    />,
  );
  return { onCerrar, onPedido };
};

const casillas = () => screen.getAllByRole('checkbox');

describe('PedirInstalacion (B-01, caso 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    candidatos.mockResolvedValue(datos());
    pedir.mockResolvedValue({} as never);
  });

  describe('carga de laboratorios', () => {
    it('muestra un esqueleto mientras busca', () => {
      candidatos.mockReturnValue(new Promise(() => {}));
      montar();
      expect(screen.getByText('Buscando laboratorios libres a esa hora…')).toBeInTheDocument();
    });

    it('si falla la búsqueda muestra el error', async () => {
      candidatos.mockRejectedValue(new Error('falló'));
      montar();
      expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
    });

    it('sin laboratorios libres a esa hora lo explica', async () => {
      candidatos.mockResolvedValue(datos({ libres: [] }));
      montar();
      expect(
        await screen.findByText(/Ningún laboratorio está libre a la hora/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('si los libres ya tienen todo, dice que no hace falta instalar y nombra los programas', async () => {
      candidatos.mockResolvedValue(
        datos({ libres: [lab('01', 45, [])], programas: ['Docker', 'Git'] }),
      );
      montar();
      expect(
        await screen.findByText(/ya tienen “Docker”, “Git”: no hace falta instalar/),
      ).toBeInTheDocument();
    });

    it('sin lista de programas usa una frase general', async () => {
      candidatos.mockResolvedValue(datos({ libres: [lab('01', 45, [])], programas: [] }));
      montar();
      expect(await screen.findByText(/ya tienen lo que pide la sección/)).toBeInTheDocument();
    });
  });

  describe('elegir dónde instalar', () => {
    it('lista los laboratorios con lo que falta instalar y sus lugares', async () => {
      montar();
      expect(await screen.findByText('Elige dónde instalarlo')).toBeInTheDocument();
      expect(casillas()).toHaveLength(2);
      expect(screen.getByText('Instalar: Docker, Git')).toBeInTheDocument();
      expect(screen.getByText('45 lugares')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Elige al menos un laboratorio.');
      expect(screen.getByRole('button', { name: 'Pedir a Jefatura' })).toBeDisabled();
    });

    it('ordena primero los que alcanzan y los que menos programas necesitan', async () => {
      montar();
      await screen.findByText('Elige dónde instalarlo');
      const nombres = casillas().map((c) => c.closest('label')?.textContent ?? '');
      expect(nombres[0]).toContain('Lab 01');
      expect(nombres[1]).toContain('Lab 02');
    });

    it('los que la sección usaba van primero, marcados y con la etiqueta “lo usaba”', async () => {
      montar({
        seccion: seccion({
          asignacionAnterior: [{ identificador: 'Lab 02', pabellon: 'Antiguo' }],
        } as Partial<SeccionEscaladaDTO>),
      });
      await screen.findByText('Elige dónde instalarlo');
      expect(casillas()[0]).toBeChecked();
      expect(casillas()[0].closest('label')).toHaveTextContent('Lab 02');
      expect(screen.getByText(/· lo usaba/)).toBeInTheDocument();
      expect(casillas()[1]).not.toBeChecked();
    });

    it('al marcar suma los lugares y avisa si alcanza o cuántos faltan', async () => {
      montar();
      await screen.findByText('Elige dónde instalarlo');
      fireEvent.click(casillas()[1]);
      expect(screen.getByRole('status')).toHaveTextContent(
        'Con este hay 20 lugares para 40 alumnos: faltan 20.',
      );
      fireEvent.click(casillas()[0]);
      expect(screen.getByRole('status')).toHaveTextContent(
        'Con estos hay 65 lugares para 40 alumnos: alcanza.',
      );
      fireEvent.click(casillas()[1]);
      expect(screen.getByRole('status')).toHaveTextContent(
        'Con este hay 45 lugares para 40 alumnos: alcanza.',
      );
    });

    it('los libres que ya tienen el programa suman lugares y se mencionan', async () => {
      candidatos.mockResolvedValue(datos({ libres: [lab('01', 30), lab('03', 15, [])] }));
      montar();
      await screen.findByText('Elige dónde instalarlo');
      expect(
        screen.getByText(/Ya lo tienen y están libres: .*Lab 03.* \(15 lugares\)/),
      ).toBeInTheDocument();
      fireEvent.click(casillas()[0]);
      expect(screen.getByRole('status')).toHaveTextContent(
        'Con los elegidos y los que ya lo tienen hay 45 lugares para 40 alumnos: alcanza.',
      );
    });
  });

  describe('enviar el pedido', () => {
    it('envía un pedido por laboratorio, con fecha y nota recortada, y avisa con la frase', async () => {
      const { onCerrar, onPedido } = montar();
      await screen.findByText('Elige dónde instalarlo');
      fireEvent.click(casillas()[0]);
      fireEvent.click(casillas()[1]);
      fireEvent.change(screen.getByLabelText('Fecha límite (opcional)'), {
        target: { value: '2099-12-30' },
      });
      fireEvent.change(screen.getByRole('textbox', { name: /Nota para Jefatura/ }), {
        target: { value: '  Es urgente  ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Pedir en 2 laboratorios' }));

      await waitFor(() => expect(pedir).toHaveBeenCalledTimes(2));
      expect(pedir).toHaveBeenNthCalledWith(1, 'sec-1', {
        espacioId: '01',
        softwareIds: ['sw-Docker'],
        fechaLimite: '2099-12-30',
        nota: 'Es urgente',
      });
      expect(pedir.mock.calls[1][1].espacioId).toBe('02');
      await waitFor(() => expect(onPedido).toHaveBeenCalledTimes(1));
      expect(onPedido.mock.calls[0][0]).toMatch(
        /Se pidió a Jefatura instalar “Docker” y “Git” en .*Lab 01.* y .*Lab 02.*esos laboratorios/s,
      );
      expect(onCerrar).toHaveBeenCalledTimes(1);
    });

    it('con un solo laboratorio y sin fecha ni nota no manda esos campos', async () => {
      const { onPedido } = montar();
      await screen.findByText('Elige dónde instalarlo');
      fireEvent.click(casillas()[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Pedir a Jefatura' }));
      await waitFor(() =>
        expect(pedir).toHaveBeenCalledWith('sec-1', {
          espacioId: '01',
          softwareIds: ['sw-Docker'],
        }),
      );
      await waitFor(() => expect(onPedido).toHaveBeenCalled());
      expect(onPedido.mock.calls[0][0]).toMatch(/ese laboratorio/);
    });

    it('sin elegir ningún laboratorio no envía nada', async () => {
      montar();
      await screen.findByText('Elige dónde instalarlo');
      fireEvent.submit(screen.getByRole('button', { name: 'Pedir a Jefatura' }).closest('form')!);
      expect(pedir).not.toHaveBeenCalled();
    });

    it('si el servicio falla muestra el error y no cierra', async () => {
      pedir.mockRejectedValue(new Error('falló'));
      const { onCerrar, onPedido } = montar();
      await screen.findByText('Elige dónde instalarlo');
      fireEvent.click(casillas()[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Pedir a Jefatura' }));
      expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
      expect(onCerrar).not.toHaveBeenCalled();
      expect(onPedido).not.toHaveBeenCalled();
    });

    it('Cancelar cierra el formulario', async () => {
      const { onCerrar } = montar();
      await screen.findByText('Elige dónde instalarlo');
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(onCerrar).toHaveBeenCalledTimes(1);
    });
  });

  it('también funciona dentro de un panel lateral', async () => {
    montar({ enPagina: false });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(await screen.findByText('Elige dónde instalarlo')).toBeInTheDocument();
  });
});
