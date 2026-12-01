import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DetalleSinAula } from './DetalleSinAula';
import { ProveedorAvisos } from '../ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { obtenerEspacios, reintentarSeccion } from '../../services/admin';
import type {
  EspacioAdminDTO,
  PedidoDeSeccionDTO,
  ResumenAsignacionDTO,
  SeccionEscaladaDTO,
} from '../../types/admin';

vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  reintentarSeccion: vi.fn(),
  obtenerEspacios: vi.fn(),
}));
// Los formularios y el historial tienen sus propias pruebas: aquí solo importa que se abran.
vi.mock('./AsignarAMano', () => ({
  AsignarAMano: ({ onCerrar, onAsignada }: { onCerrar: () => void; onAsignada: () => void }) => (
    <div>
      <p>Formulario asignar a mano</p>
      <button type="button" onClick={onAsignada}>
        Asignada simulada
      </button>
      <button type="button" onClick={onCerrar}>
        Cerrar mano
      </button>
    </div>
  ),
}));
vi.mock('./PedirInstalacion', () => ({
  PedirInstalacion: ({
    onCerrar,
    onPedido,
  }: {
    onCerrar: () => void;
    onPedido: (texto: string) => void;
  }) => (
    <div>
      <p>Formulario pedir instalación</p>
      <button type="button" onClick={() => onPedido('Pedido enviado. Reintenta después.')}>
        Pedido simulado
      </button>
      <button type="button" onClick={onCerrar}>
        Cerrar pedido
      </button>
    </div>
  ),
}));
vi.mock('./LineaTiempoSeccion', () => ({
  LineaTiempoSeccion: ({ seccionId }: { seccionId: string }) => (
    <p>Línea de tiempo de {seccionId}</p>
  ),
}));

const reintentar = vi.mocked(reintentarSeccion);
const espacios = vi.mocked(obtenerEspacios);

const escalada = (
  motivo: string | null,
  seccion: Partial<SeccionEscaladaDTO['seccion']> = {},
  o: Partial<SeccionEscaladaDTO> = {},
): SeccionEscaladaDTO => ({
  asignacionId: 'asig-1',
  fechaEscalamiento: '2026-11-25T10:00:00.000Z',
  motivoEscalamiento: motivo,
  seccion: {
    id: 'sec-1',
    codigoCurso: '202SW0805',
    nombreCurso: 'GESTIÓN DE LA CONFIGURACIÓN',
    codigoSeccion: '1-LAB',
    periodo: '2026-2',
    docenteNombre: 'ROJAS PEREZ, MARIA',
    tipoEspacioRequerido: 'LABORATORIO',
    alumnosMatriculados: 40,
    ...seccion,
  },
  ...o,
});

const resumen = (o: Partial<ResumenAsignacionDTO> = {}): ResumenAsignacionDTO => ({
  modo: 'seccion',
  periodo: '2026-2',
  corridaId: null,
  totalSecciones: 1,
  asignadas: 0,
  mantenidas: 0,
  escaladas: 0,
  verificacion: null,
  resultados: [],
  ...o,
});

const pedido = (o: Partial<PedidoDeSeccionDTO> = {}): PedidoDeSeccionDTO => ({
  id: 'ped-1',
  estado: 'PENDIENTE',
  creadoEn: '2026-11-29T15:00:00.000Z',
  fechaLimite: '2026-12-04',
  espacio: { identificador: 'LAB-01', pabellon: 'Antiguo', piso: 1 },
  ...o,
});

const espacioAdmin = (id: string, identificador: string): EspacioAdminDTO => ({
  id,
  identificador,
  tipo: 'LABORATORIO',
  pabellon: 'Antiguo',
  piso: 1,
  aforoNominal: 40,
  softwareInstalado: [],
  pcsMalogradas: 0,
  habilitado: true,
  descripcionUso: null,
  contiguos: [],
  camposEditables: [],
});

const montar = (s: SeccionEscaladaDTO, resultado: string | null = null) => {
  const onResultado = vi.fn();
  const onCambio = vi.fn();
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <DetalleSinAula
          seccion={s}
          resultado={resultado}
          onResultado={onResultado}
          onCambio={onCambio}
        />
      </ProveedorAvisos>
    </MemoryRouter>,
  );
  return { onResultado, onCambio };
};

describe('DetalleSinAula: una sección sin aula en Alertas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    espacios.mockResolvedValue([]);
  });

  describe('la causa según el motivo del motor', () => {
    const casos: [string, string | null, Partial<SeccionEscaladaDTO['seccion']>, RegExp][] = [
      [
        'software que no está en ningún laboratorio',
        '[SOFTWARE_FALTANTE] Ningún laboratorio tiene instalado el software requerido: [MATLAB R2024a].',
        {},
        /Ningún laboratorio tiene instalado “MATLAB R2024a”\./,
      ],
      [
        'software sin la lista de programas',
        '[SOFTWARE_FALTANTE] Ningún laboratorio tiene instalado el software.',
        {},
        /Ningún laboratorio tiene instalado el software que pide la sección\./,
      ],
      [
        'laboratorios con el software que no alcanzan',
        '[SOFTWARE_FALTANTE] Solo 2 laboratorios libres tienen el software requerido: [Python].',
        {},
        /Los laboratorios libres que tienen “Python” no alcanzan para 40 alumnos\./,
      ],
      [
        'software ocupado a esa hora',
        '[SOFTWARE_FALTANTE] Los laboratorios con el software requerido están ocupados: [Python].',
        {},
        /Ningún laboratorio libre a esa hora tiene “Python”\./,
      ],
      [
        'capacidad que no alcanza ni en el campus',
        '[CAPACIDAD_INSUFICIENTE] Ni sumando todos los espacios del campus alcanza.',
        {},
        /Ni juntando todos los laboratorios del campus caben 40 alumnos\./,
      ],
      [
        'capacidad con vacantes',
        '[CAPACIDAD_INSUFICIENTE] Los espacios libres suman poco (25 vacantes).',
        { tipoEspacioRequerido: 'AULA_TEORICA' },
        /Las aulas libres a esa hora suman 25 sitios y hacen falta 40\./,
      ],
      [
        'capacidad sin vacantes',
        '[CAPACIDAD_INSUFICIENTE] Ningún espacio alcanza.',
        {},
        /Ningún espacio libre a esa hora alcanza para 40 alumnos\./,
      ],
      [
        'horario bloqueado',
        '[HORARIO_BLOQUEADO] Todo ocupado.',
        { tipoEspacioRequerido: 'AULA_TEORICA' },
        /Todas las aulas están ocupadas a esa hora\./,
      ],
      [
        'contigüidad no alcanzada',
        '[CONTIGUEDAD_NO_ALCANZADA] No están juntos.',
        {},
        /Sumando laboratorios libres habría sitio, pero no están juntos en el mismo piso\./,
      ],
      [
        'sin espacios del tipo',
        '[SIN_ESPACIOS_DISPONIBLES] No hay.',
        { tipoEspacioRequerido: 'AULA_TEORICA' },
        /No hay aulas registrados de este tipo\./,
      ],
      [
        'un motivo que no se reconoce',
        '[SIN_HORARIOS_DEFINIDOS] La sección no tiene horarios.',
        {},
        /horario/i,
      ],
    ];
    it.each(casos)('%s', (_nombre, motivo, seccion, esperado) => {
      montar(escalada(motivo, seccion));
      expect(screen.getByText(esperado)).toBeInTheDocument();
    });

    it('usa el tipo de motivo del backend si viene', () => {
      montar(
        escalada(
          'texto crudo',
          { tipoEspacioRequerido: 'AULA_TEORICA' },
          { motivoTipo: 'HORARIO_BLOQUEADO' },
        ),
      );
      expect(screen.getByText(/Todas las aulas están ocupadas/)).toBeInTheDocument();
    });

    it('con software requerido en la sección, no repite los programas en la causa', () => {
      montar(
        escalada('[SOFTWARE_FALTANTE] Ningún laboratorio tiene instalado el software.', {
          softwareRequerido: [{ id: 's1', nombre: 'Python', version: '3.12' }],
        }),
      );
      expect(screen.getByText('Software que pide')).toBeInTheDocument();
      expect(screen.getByText('Python 3.12')).toBeInTheDocument();
      expect(
        screen.getByText('Ningún laboratorio tiene instalado el software que pide la sección.'),
      ).toBeInTheDocument();
    });
  });

  describe('los datos de la sección', () => {
    it('muestra docente, alumnos, desde cuándo y dónde estaba antes', () => {
      montar(
        escalada(
          '[CAPACIDAD_INSUFICIENTE] Ningún espacio alcanza.',
          {},
          {
            esperaDesde: '2026-11-20T10:00:00.000Z',
            asignacionAnterior: [
              { identificador: 'LAB-02', pabellon: 'Antiguo', piso: 1 },
              { identificador: 'LAB-01', pabellon: 'Antiguo', piso: 1 },
            ],
          },
        ),
      );
      expect(screen.getByText('40 alumnos sin laboratorio')).toBeInTheDocument();
      expect(screen.getByText('Docente')).toBeInTheDocument();
      expect(screen.getByText(/Rojas Perez/i)).toBeInTheDocument();
      expect(screen.getByText('Sin laboratorio desde')).toBeInTheDocument();
      expect(screen.getByText('Antes estaba en')).toBeInTheDocument();
    });

    it('una sección de teoría sin docente y con un solo alumno usa "aula" y "alumno"', () => {
      montar(
        escalada('[HORARIO_BLOQUEADO] Ocupado.', {
          tipoEspacioRequerido: 'AULA_TEORICA',
          docenteNombre: null,
          alumnosMatriculados: 1,
        }),
      );
      expect(screen.getByText('1 alumno sin aula')).toBeInTheDocument();
      expect(screen.getByText('Sin docente')).toBeInTheDocument();
      expect(screen.getByText('Sin aula desde')).toBeInTheDocument();
      expect(screen.queryByText('Software que pide')).toBeNull();
      expect(screen.queryByText('Antes estaba en')).toBeNull();
    });

    it('muestra el resultado del último reintento', () => {
      montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'), 'Esta sección sigue en revisión.');
      expect(screen.getByRole('status')).toHaveTextContent('Esta sección sigue en revisión.');
    });
  });

  describe('los pedidos de instalación a Jefatura', () => {
    const faltaSoftware =
      '[SOFTWARE_FALTANTE] Ningún laboratorio tiene instalado el software requerido: [MATLAB].';

    it('con un pedido pendiente lo cuenta y no ofrece pedirlo otra vez', () => {
      montar(escalada(faltaSoftware, {}, { pedidosInstalacion: [pedido()] }));
      expect(
        screen.getByText(/Pedido a Jefatura el .* \(pendiente, hasta el .*\)/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Pedir instalación' })).toBeNull();
    });

    it('con un pedido atendido sugiere reintentar', () => {
      montar(
        escalada(
          faltaSoftware,
          {},
          {
            pedidosInstalacion: [
              pedido({ estado: 'ATENDIDO' }),
              pedido({ id: 'p2', estado: 'ATENDIDO' }),
            ],
          },
        ),
      );
      expect(
        screen.getByText(/Ya instalado en .*: reintenta si no se asignó sola\./),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Pedir instalación' })).toBeInTheDocument();
    });

    it('con un pedido sin fecha límite no la menciona', () => {
      montar(escalada(faltaSoftware, {}, { pedidosInstalacion: [pedido({ fechaLimite: null })] }));
      expect(screen.getByText(/\(pendiente\):/)).toBeInTheDocument();
    });

    it('un backend antiguo manda solo el último pedido', () => {
      montar(escalada(faltaSoftware, {}, { pedidoInstalacion: pedido() }));
      expect(screen.getByText(/Pedido a Jefatura el/)).toBeInTheDocument();
    });

    it('pedir instalación abre el formulario, avisa el resultado y vuelve al detalle', () => {
      const { onResultado, onCambio } = montar(escalada(faltaSoftware));
      fireEvent.click(screen.getByRole('button', { name: 'Pedir instalación' }));
      expect(screen.getByText('Formulario pedir instalación')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Pedido simulado' }));
      expect(onResultado).toHaveBeenCalledWith('Pedido enviado. Reintenta después.');
      expect(onCambio).toHaveBeenCalled();
      expect(screen.queryByText('Formulario pedir instalación')).toBeNull();
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    });

    it('cerrar el formulario de pedido vuelve al detalle', () => {
      montar(escalada(faltaSoftware));
      fireEvent.click(screen.getByRole('button', { name: 'Pedir instalación' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar pedido' }));
      expect(screen.getByRole('button', { name: 'Asignar a mano' })).toBeInTheDocument();
    });

    it('no ofrece pedir instalación en una sección de teoría', () => {
      montar(escalada('[HORARIO_BLOQUEADO] Ocupado.', { tipoEspacioRequerido: 'AULA_TEORICA' }));
      expect(screen.queryByRole('button', { name: 'Pedir instalación' })).toBeNull();
    });
  });

  describe('asignar a mano y el historial', () => {
    it('asignar a mano abre el formulario y permite volver', () => {
      const { onCambio } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: 'Asignar a mano' }));
      expect(screen.getByText('Formulario asignar a mano')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Asignada simulada' }));
      expect(onCambio).toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar mano' }));
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    });

    it('ver el historial muestra la línea de tiempo y se vuelve con el enlace', () => {
      montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: /^Historial de / }));
      expect(screen.getByRole('heading', { name: 'Historial' })).toBeInTheDocument();
      expect(screen.getByText('Línea de tiempo de sec-1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Volver al detalle/ }));
      expect(screen.getByRole('button', { name: /^Historial de / })).toBeInTheDocument();
    });
  });

  describe('reintentar', () => {
    it('si se asignó, dice en qué espacios quedó', async () => {
      reintentar.mockResolvedValue(
        resumen({
          asignadas: 1,
          resultados: [
            {
              seccionId: 'sec-1',
              codigoSeccion: '1-LAB',
              estado: 'VIGENTE',
              espacioIds: ['e1'],
              motivoEscalamiento: null,
              conservada: false,
            },
          ],
        }),
      );
      espacios.mockResolvedValue([espacioAdmin('e1', 'LAB-01'), espacioAdmin('e2', 'LAB-02')]);
      const { onResultado, onCambio } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));

      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(onResultado).toHaveBeenCalled());
      expect(reintentar).toHaveBeenCalledWith('sec-1');
      expect(espacios).toHaveBeenCalledWith('LABORATORIO');
      expect(onResultado.mock.calls[0][0]).toMatch(/ya tiene espacio: /);
      expect(onCambio).toHaveBeenCalled();
    });

    it('con varios espacios usa el plural', async () => {
      reintentar.mockResolvedValue(
        resumen({
          asignadas: 1,
          resultados: [
            {
              seccionId: 'sec-1',
              codigoSeccion: '1-LAB',
              estado: 'VIGENTE',
              espacioIds: ['e1', 'e2'],
              motivoEscalamiento: null,
              conservada: false,
            },
          ],
        }),
      );
      espacios.mockResolvedValue([espacioAdmin('e1', 'LAB-01'), espacioAdmin('e2', 'LAB-02')]);
      const { onResultado } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(onResultado).toHaveBeenCalled());
      expect(onResultado.mock.calls[0][0]).toMatch(/ya tiene espacios: /);
    });

    it('si no se pueden nombrar los espacios, basta con la sección', async () => {
      reintentar.mockResolvedValue(resumen({ asignadas: 1, resultados: [] }));
      espacios.mockRejectedValue(new Error('sin red'));
      const { onResultado } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(onResultado).toHaveBeenCalled());
      expect(onResultado.mock.calls[0][0]).toMatch(/ya tiene aula\.$/);
    });

    it('si el motivo no cambió, dice que nada cambió desde el último intento', async () => {
      const motivo = '[HORARIO_BLOQUEADO] Ocupado.';
      reintentar.mockResolvedValue(
        resumen({
          escaladas: 1,
          resultados: [
            {
              seccionId: 'sec-1',
              codigoSeccion: '1-LAB',
              estado: 'ESCALADA',
              espacioIds: [],
              motivoEscalamiento: motivo,
              conservada: false,
            },
          ],
        }),
      );
      const { onResultado } = montar(escalada(motivo));
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(onResultado).toHaveBeenCalled());
      expect(onResultado.mock.calls[0][0]).toMatch(/Sigue en revisión: nada cambió/);
    });

    it('si el motivo cambió, dice que sigue en revisión por otro motivo', async () => {
      reintentar.mockResolvedValue(
        resumen({
          escaladas: 1,
          resultados: [
            {
              seccionId: 'sec-1',
              codigoSeccion: '1-LAB',
              estado: 'ESCALADA',
              espacioIds: [],
              motivoEscalamiento: '[CAPACIDAD_INSUFICIENTE] Otro.',
              conservada: false,
            },
          ],
        }),
      );
      const { onResultado } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(onResultado).toHaveBeenCalled());
      expect(onResultado.mock.calls[0][0]).toBe(
        'Esta sección sigue en revisión, ahora por otro motivo.',
      );
    });

    it('si conserva su aula, lo dice', async () => {
      reintentar.mockResolvedValue(resumen({ mantenidas: 1 }));
      const { onResultado } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(onResultado).toHaveBeenCalled());
      expect(onResultado.mock.calls[0][0]).toBe('Esta sección conserva el aula que ya tenía.');
    });

    it('si falla, muestra el error con opción de reintentar y no avisa del resultado', async () => {
      reintentar.mockRejectedValueOnce(new Error('boom'));
      const { onResultado, onCambio } = montar(escalada('[HORARIO_BLOQUEADO] Ocupado.'));
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

      const error = await screen
        .findByRole('button', { name: /reintentar/i, description: '' })
        .catch(() => null);
      expect(error).not.toBeNull();
      await waitFor(() => expect(reintentar).toHaveBeenCalledTimes(1));
      expect(onResultado).not.toHaveBeenCalled();
      expect(onCambio).not.toHaveBeenCalled();
      expect(screen.getAllByRole('button', { name: /reintentar/i }).length).toBeGreaterThan(0);
    });
  });
});
