import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ClasesDeUnDia } from './ClasesDeUnDia';
import { ProveedorAvisos } from '../ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  obtenerMisClasesEnFecha,
  obtenerSeccionesParaClase,
  retirarClaseEnFecha,
} from '../../services/clasesEnFecha';
import type { ClaseEnFechaDTO, SeccionParaClaseDTO } from '../../types/clasesEnFecha';
import { elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../services/clasesEnFecha', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/clasesEnFecha')>()),
  obtenerMisClasesEnFecha: vi.fn(),
  obtenerSeccionesParaClase: vi.fn(),
  retirarClaseEnFecha: vi.fn(),
}));

// El selector de espacio tiene sus propias pruebas: aquí solo importa qué franja recibe.
vi.mock('../clases/ElegirEspacio', () => ({
  default: ({
    franja,
    tipoInicial,
    onCreada,
  }: {
    franja: Record<string, string>;
    tipoInicial: string;
    onCreada: () => void;
  }) => (
    <div data-testid="elegir-espacio">
      <span>{JSON.stringify(franja)}</span>
      <span>tipo:{tipoInicial}</span>
      <button type="button" onClick={onCreada}>
        Enviar pedido
      </button>
    </div>
  ),
}));

// Campos simples en lugar de los calendarios y relojes propios.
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
vi.mock('../ui/fechas/SelectorHora', () => ({
  SelectorHora: ({
    etiqueta,
    valor,
    onCambiar,
  }: {
    etiqueta: string;
    valor: string;
    onCambiar: (v: string) => void;
  }) => <input aria-label={etiqueta} value={valor} onChange={(e) => onCambiar(e.target.value)} />,
}));

const listarSecciones = vi.mocked(obtenerSeccionesParaClase);
const listarMias = vi.mocked(obtenerMisClasesEnFecha);
const retirar = vi.mocked(retirarClaseEnFecha);

const franja = (o: Partial<SeccionParaClaseDTO['franjas'][number]> = {}) => ({
  horarioId: 'h1',
  diaSemana: 'JUEVES' as const,
  horaInicio: '18:00',
  horaFin: '20:00',
  fechas: ['2026-12-03', '2026-12-10'],
  ...o,
});

const seccion = (o: Partial<SeccionParaClaseDTO> = {}): SeccionParaClaseDTO => ({
  seccionId: 'sec-teo',
  codigoCurso: '202SW0805',
  nombreCurso: 'GESTIÓN DE LA CONFIGURACIÓN',
  codigoSeccion: '2',
  tipoEspacioRequerido: 'AULA_TEORICA',
  alumnos: 30,
  primeraFecha: '2026-08-10',
  ultimaFecha: '2026-12-10',
  franjas: [franja()],
  ...o,
});

const laboratorio = seccion({
  seccionId: 'sec-lab',
  codigoSeccion: '2-LAB',
  tipoEspacioRequerido: 'LABORATORIO',
  alumnos: 25,
  franjas: [franja({ horarioId: 'h2', horaInicio: '20:00', horaFin: '22:00' })],
});

const espacio = (nombre: string) => ({
  id: nombre,
  identificador: nombre,
  pabellon: 'Nuevo Pabellón',
  piso: 2,
  tipo: 'AULA_TEORICA' as const,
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
    seccionId: 'sec-teo',
    curso: { codigo: '202SW0805', nombre: 'GESTIÓN DE LA CONFIGURACIÓN' },
    codigoSeccion: '2',
    docente: 'Docente Uno',
    pedidaPorDocente: true,
    alumnos: 30,
    holgado: true,
    espacios: [espacio('Aula 201')],
    espaciosHabituales: [espacio('Aula 101')],
    ...o,
  }) as ClaseEnFechaDTO;

const montar = (props: { soloFormulario?: boolean; onEnviado?: () => void } = {}) =>
  render(
    <ProveedorAvisos>
      <ClasesDeUnDia {...props} />
    </ProveedorAvisos>,
  );

describe('ClasesDeUnDia: cambiar el aula o recuperar una clase (DO-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    listarSecciones.mockResolvedValue([seccion(), laboratorio]);
    listarMias.mockResolvedValue([]);
  });

  describe('carga', () => {
    it('muestra esqueletos mientras cargan las secciones y los pedidos', () => {
      listarSecciones.mockReturnValue(new Promise(() => {}));
      listarMias.mockReturnValue(new Promise(() => {}));
      montar();
      expect(screen.getByText('Cargando tus clases…')).toBeInTheDocument();
      expect(screen.getByText('Cargando tus pedidos…')).toBeInTheDocument();
    });

    it('si fallan las secciones muestra el error y permite reintentar', async () => {
      listarSecciones.mockRejectedValue(new Error('falló'));
      // La lista de pedidos no responde: así no hay un segundo render que relance la carga.
      listarMias.mockReturnValue(new Promise(() => {}));
      montar();
      expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
      // Al reintentar, el servicio ya responde.
      listarSecciones.mockResolvedValue([seccion()]);
      fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
      expect(await screen.findByRole('combobox', { name: /^Sección/ })).toBeInTheDocument();
    });

    it('sin secciones en el periodo lo avisa', async () => {
      listarSecciones.mockResolvedValue([]);
      montar();
      expect(
        await screen.findByText('No tienes secciones en el periodo vigente.'),
      ).toBeInTheDocument();
    });

    it('si fallan los pedidos muestra el error de la lista', async () => {
      listarMias.mockRejectedValue(new Error('falló'));
      montar();
      expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
    });

    it('sin pedidos muestra el estado vacío', async () => {
      montar();
      expect(
        await screen.findByText('Aún no has pedido clases de un solo día'),
      ).toBeInTheDocument();
    });

    it('con soloFormulario no muestra la lista de pedidos', async () => {
      montar({ soloFormulario: true });
      await screen.findByRole('combobox', { name: /^Sección/ });
      expect(screen.queryByText('Mis clases de un solo día')).toBeNull();
      expect(listarMias).toHaveBeenCalled();
    });
  });

  describe('lista de pedidos', () => {
    it('muestra el pedido con su estado, motivo y el antes y después', async () => {
      listarMias.mockResolvedValue([clase()]);
      montar();
      expect(await screen.findByText('Proyector malogrado', { exact: false })).toBeInTheDocument();
      expect(screen.getByText(/Cambio de aula/)).toBeInTheDocument();
      expect(screen.getByText(/Aula 101.*→.*Aula 201/)).toBeInTheDocument();
    });

    it('un pedido pendiente que ya pasó figura como vencido y no se puede retirar', async () => {
      listarMias.mockResolvedValue([clase({ finalizada: true })]);
      montar();
      expect(await screen.findByText('Venció')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Más acciones del pedido' })).toBeNull();
    });

    it('muestra el motivo de rechazo y el de anulación', async () => {
      listarMias.mockResolvedValue([
        clase({ id: 'c1', estado: 'RECHAZADA', motivoRechazo: 'No hay aulas libres' }),
        clase({ id: 'c2', estado: 'ANULADA', motivoRechazo: 'La clase se canceló' }),
      ]);
      montar();
      expect(await screen.findByText(/Coordinación lo rechazó/)).toBeInTheDocument();
      expect(screen.getByText(/No hay aulas libres/)).toBeInTheDocument();
      expect(screen.getByText(/Se anuló/)).toBeInTheDocument();
      expect(screen.getByText(/La clase se canceló/)).toBeInTheDocument();
    });

    it('avisa cuando el pedido se quedó sin aula', async () => {
      listarMias.mockResolvedValue([clase({ sinAula: true })]);
      montar();
      expect(
        await screen.findByText('Se quedó sin aula; Coordinación la está buscando.'),
      ).toBeInTheDocument();
    });

    it('un cambio hecho por la administración lo dice y no se puede retirar', async () => {
      listarMias.mockResolvedValue([clase({ pedidaPorDocente: false })]);
      montar();
      expect(await screen.findByText(/Cambio hecho por la administración/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Más acciones del pedido' })).toBeNull();
    });

    it('una recuperación muestra solo el aula nueva', async () => {
      listarMias.mockResolvedValue([clase({ tipo: 'RECUPERACION', espaciosHabituales: [] })]);
      montar();
      expect(await screen.findByText(/Recuperación/)).toBeInTheDocument();
      expect(screen.queryByText(/→/)).toBeNull();
    });
  });

  describe('retirar un pedido', () => {
    const abrirDialogo = async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Más acciones del pedido' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Retirar el pedido' }));
      return screen.findByRole('alertdialog');
    };

    it('cancelar el diálogo no retira nada', async () => {
      listarMias.mockResolvedValue([clase()]);
      montar();
      const dialogo = await abrirDialogo();
      expect(within(dialogo).getByText('¿Retirar el pedido?')).toBeInTheDocument();
      fireEvent.click(within(dialogo).getByRole('button', { name: /Cancelar/i }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(retirar).not.toHaveBeenCalled();
    });

    it('confirmar retira el pedido y recarga la lista', async () => {
      listarMias.mockResolvedValue([clase()]);
      retirar.mockResolvedValue(undefined as never);
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Retirar el pedido' }));
      await waitFor(() => expect(retirar).toHaveBeenCalledWith('c1'));
      await waitFor(() => expect(listarMias).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });

    it('si falla el retiro no recarga la lista', async () => {
      listarMias.mockResolvedValue([clase()]);
      retirar.mockRejectedValue(new Error('falló'));
      montar();
      const dialogo = await abrirDialogo();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Retirar el pedido' }));
      await waitFor(() => expect(retirar).toHaveBeenCalledWith('c1'));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(listarMias).toHaveBeenCalledTimes(1);
    });
  });

  describe('formulario: cambiar de aula', () => {
    it('al elegir una sección con una sola parte ya se sabe cuál es y pide la clase y la fecha', async () => {
      listarSecciones.mockResolvedValue([seccion()]);
      montar();
      await screen.findByRole('combobox', { name: /^Sección/ });
      expect(screen.getByRole('combobox', { name: /^Clase/ })).toBeDisabled();
      expect(screen.getByRole('combobox', { name: /^Fecha/ })).toBeDisabled();

      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      expect(screen.getByRole('combobox', { name: /^Clase/ })).toBeEnabled();
      elegirEnDesplegable('Clase', /18:00/);
      expect(screen.getByRole('combobox', { name: /^Fecha/ })).toBeEnabled();
    });

    it('con teoría y laboratorio ofrece las horas de las dos partes en una lista', async () => {
      montar();
      await screen.findByRole('combobox', { name: /^Sección/ });
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      fireEvent.click(screen.getByRole('combobox', { name: /^Clase/ }));
      const opciones = screen.getAllByRole('option');
      expect(opciones).toHaveLength(2);
      expect(opciones[0]).toHaveTextContent(/Teoría/);
      expect(opciones[1]).toHaveTextContent(/Laboratorio/);
    });

    it('al completar clase y fecha muestra el selector de espacio con la franja pedida', async () => {
      listarSecciones.mockResolvedValue([seccion()]);
      montar();
      await screen.findByRole('combobox', { name: /^Sección/ });
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      elegirEnDesplegable('Clase', /18:00/);
      expect(screen.queryByTestId('elegir-espacio')).toBeNull();
      fireEvent.click(screen.getByRole('combobox', { name: /^Fecha/ }));
      fireEvent.click(screen.getAllByRole('option')[0]);

      const selector = await screen.findByTestId('elegir-espacio');
      expect(selector).toHaveTextContent('"seccionId":"sec-teo"');
      expect(selector).toHaveTextContent('"horarioId":"h1"');
      expect(selector).toHaveTextContent('"fecha":"2026-12-03"');
      expect(selector).toHaveTextContent('tipo:AULA_TEORICA');
    });

    it('cambiar de sección borra la clase y la fecha ya elegidas', async () => {
      const otra = seccion({
        seccionId: 'sec-otra',
        codigoCurso: '202SW0900',
        nombreCurso: 'ARQUITECTURA DE SOFTWARE',
        codigoSeccion: '1',
        franjas: [franja({ horarioId: 'h9', horaInicio: '08:00', horaFin: '10:00' })],
      });
      listarSecciones.mockResolvedValue([seccion(), otra]);
      montar();
      await screen.findByRole('combobox', { name: /^Sección/ });
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      elegirEnDesplegable('Clase', /18:00/);
      fireEvent.click(screen.getByRole('combobox', { name: /^Fecha/ }));
      fireEvent.click(screen.getAllByRole('option')[0]);
      expect(await screen.findByTestId('elegir-espacio')).toBeInTheDocument();

      elegirEnDesplegable('Sección', /Arquitectura de Software/i);
      expect(screen.queryByTestId('elegir-espacio')).toBeNull();
      expect(screen.getByRole('combobox', { name: /^Fecha/ })).toBeDisabled();
    });

    it('al crearse el pedido el formulario vuelve a empezar, recarga la lista y avisa', async () => {
      const onEnviado = vi.fn();
      listarSecciones.mockResolvedValue([seccion()]);
      montar({ onEnviado });
      await screen.findByRole('combobox', { name: /^Sección/ });
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      elegirEnDesplegable('Clase', /18:00/);
      fireEvent.click(screen.getByRole('combobox', { name: /^Fecha/ }));
      fireEvent.click(screen.getAllByRole('option')[0]);
      fireEvent.click(await screen.findByRole('button', { name: 'Enviar pedido' }));

      expect(onEnviado).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(listarMias).toHaveBeenCalledTimes(2));
      expect(screen.queryByTestId('elegir-espacio')).toBeNull();
      expect(screen.getByRole('combobox', { name: /^Clase/ })).toBeDisabled();
    });
  });

  describe('formulario: recuperar una clase', () => {
    const irARecuperar = async () => {
      await screen.findByRole('combobox', { name: /^Sección/ });
      fireEvent.click(screen.getByRole('button', { name: 'Recuperar clase' }));
    };

    it('pide fecha y horas, y solo muestra el espacio con un rango válido', async () => {
      listarSecciones.mockResolvedValue([seccion()]);
      montar();
      await irARecuperar();
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);

      fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-05' } });
      fireEvent.change(screen.getByLabelText('Empieza'), { target: { value: '10:00' } });
      fireEvent.change(screen.getByLabelText('Termina'), { target: { value: '09:00' } });
      expect(screen.queryByTestId('elegir-espacio')).toBeNull();

      fireEvent.change(screen.getByLabelText('Termina'), { target: { value: '12:00' } });
      const selector = await screen.findByTestId('elegir-espacio');
      expect(selector).toHaveTextContent('"seccionId":"sec-teo"');
      expect(selector).toHaveTextContent('"horaInicio":"10:00"');
      expect(selector).toHaveTextContent('"horaFin":"12:00"');
      expect(selector).not.toHaveTextContent('horarioId');
    });

    it('con teoría y laboratorio pregunta qué horas se recuperan y usa el tipo de aula de esa parte', async () => {
      montar();
      await irARecuperar();
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      elegirEnDesplegable('¿Qué horas recuperas?', /Laboratorio/);

      fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-05' } });
      fireEvent.change(screen.getByLabelText('Empieza'), { target: { value: '10:00' } });
      fireEvent.change(screen.getByLabelText('Termina'), { target: { value: '12:00' } });

      const selector = await screen.findByTestId('elegir-espacio');
      expect(selector).toHaveTextContent('"seccionId":"sec-lab"');
      expect(selector).toHaveTextContent('tipo:LABORATORIO');
    });

    it('con una sola parte no pregunta qué horas se recuperan', async () => {
      listarSecciones.mockResolvedValue([seccion()]);
      montar();
      await irARecuperar();
      elegirEnDesplegable('Sección', /Gestión de la Configuración/i);
      expect(screen.queryByRole('combobox', { name: /^¿Qué horas recuperas\?/ })).toBeNull();
    });
  });
});
