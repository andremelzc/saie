import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PendientesSoftware } from './PendientesSoftware';
import { ProveedorAvisos } from '../ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { anularPedidoInstalacion, obtenerCandidatosSeccion } from '../../services/admin';
import { cargarSeccionesSinSoftware } from '../../services/seccionesSinSoftware';
import type { SeccionSinSoftware } from '../../services/seccionesSinSoftware';
import type {
  CandidatosSeccionDTO,
  LaboratorioCandidatoDTO,
  PedidoInstalacionDTO,
} from '../../types/admin';
import { fechaIsoEnLima, sumarDiasIso } from '../../utils/clasesEnFecha';

vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  obtenerCandidatosSeccion: vi.fn(),
  anularPedidoInstalacion: vi.fn(),
}));
vi.mock('../../services/seccionesSinSoftware', () => ({
  cargarSeccionesSinSoftware: vi.fn(),
}));
// El editor del laboratorio tiene su propia prueba: aquí solo importa que se abra y que guarde.
vi.mock('../../pages/admin/CambioLaboratorio', () => ({
  EditorLaboratorio: ({
    laboratorioId,
    marcar,
    onGuardado,
    onCancelar,
  }: {
    laboratorioId: string;
    marcar: string[];
    onGuardado: (mensaje: string) => void;
    onCancelar: () => void;
  }) => (
    <div>
      <p>
        Editor de {laboratorioId} con {marcar.join(',')}
      </p>
      <button type="button" onClick={() => onGuardado('Software instalado.')}>
        Guardar simulado
      </button>
      <button type="button" onClick={onCancelar}>
        Cancelar simulado
      </button>
    </div>
  ),
}));

const cargar = vi.mocked(cargarSeccionesSinSoftware);
const candidatos = vi.mocked(obtenerCandidatosSeccion);
const anular = vi.mocked(anularPedidoInstalacion);

const HOY = fechaIsoEnLima(new Date());

const lab = (o: Partial<LaboratorioCandidatoDTO> = {}): LaboratorioCandidatoDTO => ({
  id: 'lab-1',
  identificador: 'Aula 104 - Laboratorio 08',
  pabellon: 'Antiguo',
  piso: 1,
  aforoReal: 40,
  alcanza: true,
  faltan: ['Docker'],
  faltanIds: ['sw-1'],
  ...o,
});

const candidatosDe = (o: Partial<CandidatosSeccionDTO> = {}): CandidatosSeccionDTO => ({
  seccionId: 's1',
  alumnosMatriculados: 30,
  programas: ['Docker 24.0'],
  libres: [lab()],
  ocupadosConSoftware: [],
  ...o,
});

const pedido = (o: Partial<PedidoInstalacionDTO> = {}): PedidoInstalacionDTO => ({
  id: 'p1',
  estado: 'PENDIENTE',
  creadoEn: '2026-10-01T10:00:00Z',
  fechaLimite: null,
  fechaAtencion: null,
  nota: null,
  espacio: {
    id: 'lab-1',
    identificador: 'Aula 104 - Laboratorio 08',
    pabellon: 'Antiguo',
    piso: 1,
  },
  seccion: {
    id: 's1',
    codigoCurso: 'IS101',
    nombreCurso: 'ALGORITMOS',
    codigoSeccion: '1-LAB',
    alumnosMatriculados: 30,
    horarios: [{ diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' }],
    enRevision: false,
  },
  software: [{ id: 'sw-1', nombre: 'Docker', version: '24.0', instalado: false }],
  ...o,
});

const seccion = (o: Partial<SeccionSinSoftware> = {}): SeccionSinSoftware =>
  ({
    id: 's1',
    titulo: 'Algoritmos · Grupo 1 · Laboratorio',
    codigoCurso: 'IS101',
    falta: ['Docker'],
    resumen: '',
    pedidos: [pedido()],
    escalada: null,
    aprobados: [],
    ...o,
  }) as SeccionSinSoftware;

const montar = (url = '/admin/pendientes') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ProveedorAvisos>
        <PendientesSoftware />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vaciarCacheCarga();
  cargar.mockResolvedValue([seccion()]);
  candidatos.mockResolvedValue(candidatosDe());
});

describe('Secciones sin software (J-06)', () => {
  it('sin pendientes lo dice', async () => {
    cargar.mockResolvedValue([]);
    montar();
    expect(await screen.findByText('Ninguna sección espera software')).toBeInTheDocument();
  });

  it('si la carga falla muestra el error con «Reintentar»', async () => {
    cargar.mockRejectedValueOnce(new Error('sin red'));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Reintentar/ }));
    expect(await screen.findByText('Algoritmos · Grupo 1 · Laboratorio')).toBeInTheDocument();
  });

  it('lista la sección con su horario, lo que falta y el avance', async () => {
    montar();
    const fila = (await screen.findByText('Algoritmos · Grupo 1 · Laboratorio')).closest('li')!;
    expect(fila).toHaveTextContent('IS101');
    expect(fila).toHaveTextContent('Docker');
    expect(fila).toHaveTextContent(/Lunes.*08:00/);
    await waitFor(() => expect(fila).toHaveTextContent('Falta en 1 lab'));
  });

  it('muestra el plazo que puso Coordinación y lo marca urgente cuando se acerca', async () => {
    cargar.mockResolvedValue([
      seccion({ pedidos: [pedido({ fechaLimite: HOY })] }),
      seccion({
        id: 's2',
        titulo: 'Bases de datos · Grupo 2 · Laboratorio',
        pedidos: [pedido({ id: 'p2', fechaLimite: sumarDiasIso(HOY, -3) })],
      }),
      seccion({
        id: 's3',
        titulo: 'Redes · Grupo 3 · Laboratorio',
        pedidos: [pedido({ id: 'p3', fechaLimite: sumarDiasIso(HOY, 20) })],
      }),
    ]);
    montar();
    expect(await screen.findByText('Vence hoy')).toBeInTheDocument();
    expect(screen.getByText(/^Venció el/)).toBeInTheDocument();
    expect(screen.getByText(/^Hasta el/)).toBeInTheDocument();
  });

  it('al abrir una sección con un laboratorio libre dice dónde instalarlo', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Algoritmos · Grupo 1/ }));

    expect(
      await screen.findByText(/Instala Docker 24.0 en el laboratorio que pidió Coordinación/),
    ).toBeInTheDocument();
    expect(screen.getByText('Marcar instalado')).toBeInTheDocument();
    expect(candidatos).toHaveBeenCalledWith('s1');
  });

  it('«Marcar instalado» abre el laboratorio con el software marcado y, al guardar, refresca', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Algoritmos · Grupo 1/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar instalado' }));

    expect(await screen.findByText('Editor de lab-1 con sw-1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar simulado' }));

    expect(await screen.findByText('Software instalado.')).toBeInTheDocument();
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(2));
  });

  it('cancelar la instalación cierra el editor sin guardar', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Algoritmos · Grupo 1/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar instalado' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar simulado' }));
    await waitFor(() => expect(screen.queryByText(/Editor de lab-1/)).toBeNull());
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it('un laboratorio que ya lo tiene se ve como instalado', async () => {
    candidatos.mockResolvedValue(candidatosDe({ libres: [lab({ faltan: [], faltanIds: [] })] }));
    montar('/admin/pendientes?seccion=s1');
    expect(await screen.findByText('Instalado')).toBeInTheDocument();
  });

  it('con varios laboratorios contiguos dice cuántos faltan y cuánto suman', async () => {
    candidatos.mockResolvedValue(
      candidatosDe({
        alumnosMatriculados: 70,
        libres: [
          lab({ id: 'l1', identificador: 'Lab 01', alcanza: false, faltan: [], faltanIds: [] }),
          lab({ id: 'l2', identificador: 'Lab 02', alcanza: false }),
        ],
        grupoSugerido: { ids: ['l1', 'l2'], lugares: 80 },
      }),
    );
    montar('/admin/pendientes?seccion=s1');
    expect(
      await screen.findByText(/Ningún laboratorio alcanza solo para 70 alumnos/),
    ).toBeInTheDocument();
    expect(screen.getByText('Faltan 1 de 2')).toBeInTheDocument();
  });

  it('si ni instalando hay dónde ponerla, lo dice y deja la decisión a Coordinación', async () => {
    candidatos.mockResolvedValue(candidatosDe({ libres: [], grupoSugerido: null }));
    montar('/admin/pendientes?seccion=s1');
    expect(await screen.findByText('Instalar no basta')).toBeInTheDocument();
    expect(screen.getByText(/Le toca a Coordinación/)).toBeInTheDocument();
  });

  it('propone los laboratorios donde se dictaba la sección en revisión', async () => {
    cargar.mockResolvedValue([
      seccion({
        pedidos: [],
        escalada: {
          asignacionId: 'a1',
          fechaEscalamiento: '2026-10-01T10:00:00Z',
          motivoEscalamiento: '[SOFTWARE_FALTANTE] Falta Docker',
          asignacionAnterior: [
            { identificador: 'Aula 104 - Laboratorio 08', pabellon: 'Antiguo', piso: 1 },
          ],
          seccion: {
            id: 's1',
            codigoCurso: 'IS101',
            nombreCurso: 'ALGORITMOS',
            codigoSeccion: '1-LAB',
            periodo: '2026-2',
            docenteNombre: null,
            tipoEspacioRequerido: 'LABORATORIO',
            alumnosMatriculados: 30,
            horarios: [{ diaSemana: 'MARTES', horaInicio: '10:00', horaFin: '12:00' }],
          },
        } as never,
      }),
    ]);
    montar('/admin/pendientes?seccion=s1');
    expect(await screen.findByText(/en el laboratorio donde se dictaba/)).toBeInTheDocument();
  });

  it('con otros laboratorios libres ofrece verlos', async () => {
    candidatos.mockResolvedValue(
      candidatosDe({
        libres: [lab(), lab({ id: 'lab-2', identificador: 'Aula 105 - Laboratorio 09' })],
      }),
    );
    montar('/admin/pendientes?seccion=s1');
    fireEvent.click(await screen.findByRole('button', { name: 'Ver otros laboratorios libres' }));
    expect(await screen.findByText('Otros libres a esa hora')).toBeInTheDocument();
  });

  it('muestra la nota de Coordinación del pedido', async () => {
    cargar.mockResolvedValue([seccion({ pedidos: [pedido({ nota: 'Antes del examen' })] })]);
    montar('/admin/pendientes?seccion=s1');
    expect(await screen.findByText('Antes del examen')).toBeInTheDocument();
  });

  it('«No se puede instalar» anula el pedido tras confirmar', async () => {
    anular.mockResolvedValue(undefined as never);
    montar('/admin/pendientes?seccion=s1');
    fireEvent.click(await screen.findByRole('button', { name: 'No se puede instalar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Anular pedido' }));

    await waitFor(() => expect(anular).toHaveBeenCalledWith('p1'));
    expect(await screen.findByText('Pedido anulado.')).toBeInTheDocument();
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(2));
  });

  it('con varios pedidos anula todos y lo dice en plural', async () => {
    anular.mockResolvedValue(undefined as never);
    cargar.mockResolvedValue([seccion({ pedidos: [pedido(), pedido({ id: 'p2' })] })]);
    montar('/admin/pendientes?seccion=s1');
    fireEvent.click(await screen.findByRole('button', { name: 'No se puede instalar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Anular pedidos' }));
    await waitFor(() => expect(anular).toHaveBeenCalledTimes(2));
  });

  it('abrir otra fila cambia la sección abierta y abrir la misma la cierra', async () => {
    cargar.mockResolvedValue([
      seccion(),
      seccion({
        id: 's2',
        titulo: 'Bases de datos · Grupo 2 · Laboratorio',
        pedidos: [pedido({ id: 'p2' })],
      }),
    ]);
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Algoritmos · Grupo 1/ }));
    await screen.findByText(/Instala Docker/);
    fireEvent.click(screen.getByRole('button', { name: /Bases de datos · Grupo 2/ }));
    await waitFor(() => expect(candidatos).toHaveBeenCalledWith('s2'));
    fireEvent.click(screen.getByRole('button', { name: /Bases de datos · Grupo 2/ }));
    await waitFor(() => expect(screen.queryByText(/Instala Docker/)).toBeNull());
  });
});
