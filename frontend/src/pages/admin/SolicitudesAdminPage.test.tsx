import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProveedorAvisos } from '../../components/ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { obtenerAccesibilidad } from '../../services/accesibilidad';
import { obtenerClasesParaCoordinacion } from '../../services/clasesEnFecha';
import { obtenerSolicitudesLaboratorio } from '../../services/fusionLaboratorio';
import { obtenerSolicitudes } from '../../services/solicitudesSoftware';
import type { ClaseEnFechaDTO } from '../../types/clasesEnFecha';
import type { SolicitudAccesibilidadAdminDTO } from '../../types/accesibilidad';
import type { SolicitudLaboratorioDTO } from '../../types/fusionLaboratorio';
import type { SolicitudSoftwareDTO } from '../../types/solicitudesSoftware';
import { elegirEnDesplegable } from '../../test/desplegable';
import SolicitudesAdminPage from './SolicitudesAdminPage';

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol: 'COORDINADOR' }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/accesibilidad', () => ({ obtenerAccesibilidad: vi.fn() }));
vi.mock('../../services/clasesEnFecha', () => ({ obtenerClasesParaCoordinacion: vi.fn() }));
vi.mock('../../services/fusionLaboratorio', () => ({ obtenerSolicitudesLaboratorio: vi.fn() }));
vi.mock('../../services/solicitudesSoftware', () => ({ obtenerSolicitudes: vi.fn() }));

// Los detalles hacen sus propias llamadas: aquí solo importa que reciban `onCambio`.
vi.mock('../../components/admin/solicitudes/DetalleSolicitudSoftware', () => ({
  default: ({ onCambio }: { onCambio: () => void }) => (
    <button onClick={onCambio}>Detalle software</button>
  ),
}));
vi.mock('../../components/admin/solicitudes/DetalleSolicitudLaboratorio', () => ({
  default: () => <p>Detalle laboratorio</p>,
}));
vi.mock('../../components/admin/solicitudes/DetalleDeclaracionAccesibilidad', () => ({
  default: () => <p>Detalle accesibilidad</p>,
}));
vi.mock('../../components/admin/solicitudes/DetalleClaseEnFecha', () => ({
  default: ({ aprobadasDelDocente }: { aprobadasDelDocente?: number }) => (
    <p>Detalle clase, aprobadas: {String(aprobadasDelDocente)}</p>
  ),
}));

const software = (extra: Partial<SolicitudSoftwareDTO> = {}): SolicitudSoftwareDTO => ({
  id: 'sw1',
  nombre: 'MATLAB',
  version: 'R2024a',
  categoria: null,
  justificacion: 'Lo necesito',
  estado: 'PENDIENTE',
  fechaSolicitud: '2026-10-10T10:00:00.000Z',
  fechaResolucion: null,
  motivoRechazo: null,
  docente: { id: 'd1', nombre: 'PEREZ LOPEZ, ANA', codigoDocente: 'D1' },
  seccion: {
    id: 's1',
    codigoSeccion: '01',
    periodo: '2026-2',
    codigoCurso: 'IS101',
    nombreCurso: 'ALGORITMOS',
  },
  software: null,
  ...extra,
});

const laboratorio = (extra: Partial<SolicitudLaboratorioDTO> = {}): SolicitudLaboratorioDTO => ({
  id: 'lab1',
  estado: 'PENDIENTE',
  sentido: 'A_LABORATORIO',
  periodo: '2026-2',
  grupo: 'A',
  justificacion: 'Práctica',
  curso: { codigo: 'IS202', nombre: 'REDES' },
  docente: { codigoDocente: 'D2', nombre: 'GOMEZ RUIZ, LUIS' },
  fechaSolicitud: '2026-10-11T10:00:00.000Z',
  seccionTeoria: { id: 't1', codigoSeccion: '01', horarios: [] },
  seccionLaboratorio: { id: 'l1', codigoSeccion: '02', horarios: [] },
  fechaResolucion: null,
  motivoRechazo: null,
  resultado: null,
  ...extra,
});

const accesibilidad = (
  extra: Partial<SolicitudAccesibilidadAdminDTO> = {},
): SolicitudAccesibilidadAdminDTO => ({
  id: 'ac1',
  estado: 'PENDIENTE',
  fechaSolicitud: '2026-10-12T10:00:00.000Z',
  fechaResolucion: null,
  motivoRechazo: null,
  resultado: null,
  alumno: { codigo: '20201234', nombre: 'TORRES DIAZ, MARTA' },
  secciones: [
    {
      seccionId: 's1',
      codigoCurso: 'IS101',
      nombreCurso: 'CALCULO',
      codigoSeccion: '01',
      espacios: [],
      fueraDePiso1: false,
      sinAula: false,
    },
  ],
  ...extra,
});

const clase = (extra: Partial<ClaseEnFechaDTO> = {}): ClaseEnFechaDTO => ({
  id: 'c1',
  tipo: 'CAMBIO',
  estado: 'PENDIENTE',
  fecha: '2026-12-10',
  horaInicio: '18:00',
  horaFin: '20:00',
  motivo: 'Examen',
  motivoRechazo: null,
  sinAula: false,
  finalizada: false,
  urgente: false,
  creadaEn: '2026-10-13T10:00:00.000Z',
  seccionId: 's9',
  curso: { codigo: 'IS303', nombre: 'BASES DE DATOS' },
  codigoSeccion: '01',
  docente: 'RAMOS SOTO, PEDRO',
  pedidaPorDocente: true,
  alumnos: 20,
  holgado: true,
  espacios: [],
  espaciosHabituales: [],
  ...extra,
});

const pAcc = vi.mocked(obtenerAccesibilidad);
const pLab = vi.mocked(obtenerSolicitudesLaboratorio);
const pSw = vi.mocked(obtenerSolicitudes);
const pCl = vi.mocked(obtenerClasesParaCoordinacion);

function datos() {
  pAcc.mockResolvedValue({
    periodo: '2026-2',
    pendientes: [accesibilidad()],
    aprobadas: [
      accesibilidad({
        id: 'ac2',
        estado: 'APROBADA',
        tipo: 'DOCENTE',
        fechaFin: '2026-12-31',
        fechaResolucion: '2026-10-20T10:00:00.000Z',
        alumno: { codigo: 'D9', nombre: 'LUNA PAZ, ROSA' },
      }),
    ],
  });
  pLab.mockResolvedValue({
    pendientes: [laboratorio()],
    resueltas: [
      laboratorio({
        id: 'lab2',
        estado: 'RECHAZADA',
        sentido: 'A_TEORIA',
        fechaResolucion: '2026-10-21T10:00:00.000Z',
        curso: { codigo: 'IS999', nombre: 'COMPILADORES' },
      }),
    ],
  });
  pSw.mockResolvedValue({
    items: [
      software(),
      software({
        id: 'sw2',
        nombre: 'Docker',
        version: '',
        estado: 'APROBADA',
        seccion: null,
        fechaResolucion: '2026-10-22T10:00:00.000Z',
      }),
    ],
    total: 2,
    page: 1,
    limit: 50,
  });
  pCl.mockResolvedValue({
    sinAula: [clase({ id: 'c2', sinAula: true, docente: null, pedidaPorDocente: false })],
    pendientes: [
      clase({ urgente: true }),
      clase({ id: 'c3', docente: null, pedidaPorDocente: true, tipo: 'RECUPERACION' }),
      clase({
        id: 'c4',
        docente: null,
        pedidaPorDocente: false,
        curso: { codigo: 'X', nombre: 'ZZ' },
      }),
    ],
    proximas: [
      clase({
        id: 'c5',
        estado: 'APROBADA',
        curso: { codigo: 'IS404', nombre: 'ARQUITECTURA' },
      }),
    ],
    porDocente: [{ docente: 'RAMOS SOTO, PEDRO', total: 3 }],
  });
}

const montar = (ruta = '/') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <ProveedorAvisos>
        <SolicitudesAdminPage />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

const cifra = () =>
  screen
    .getAllByRole('status')
    .map((s) => s.textContent)
    .join('|');

const buscador = () => screen.getByRole('searchbox', { name: 'Buscar solicitudes' });

describe('Solicitudes de Coordinación (D-03)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    datos();
  });

  it('junta las cuatro bandejas y por defecto muestra solo las pendientes', async () => {
    montar();
    await waitFor(() => expect(cifra()).toContain('7 solicitudes pendientes'));
    const lista = screen.getByRole('list', { name: 'Solicitudes' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(7);
    expect(within(lista).getByText('Clases en el piso 1')).toBeInTheDocument();
    expect(within(lista).getByText('Sin aula')).toBeInTheDocument();
    expect(within(lista).getByText('Urgente')).toBeInTheDocument();
    expect(within(lista).getByText('Sin docente')).toBeInTheDocument();
    expect(within(lista).getAllByText('Administración')).toHaveLength(2);
  });

  it('muestra las resueltas con sus etiquetas y variantes', async () => {
    montar();
    await waitFor(() => expect(cifra()).toContain('7 solicitudes pendientes'));
    elegirEnDesplegable('Estado', /Resueltas/);
    const lista = screen.getByRole('list', { name: 'Solicitudes' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(4);
    expect(within(lista).getByText('Clases en el piso 1 (temporal)')).toBeInTheDocument();
    expect(within(lista).getByText(/\(docente\)/)).toBeInTheDocument();
    expect(within(lista).getByText('Rechazada')).toBeInTheDocument();
    elegirEnDesplegable('Estado', /Todas/);
    expect(
      within(screen.getByRole('list', { name: 'Solicitudes' })).getAllByRole('listitem'),
    ).toHaveLength(11);
  });

  it('filtra por tipo, busca sin tildes y quita los filtros', async () => {
    montar();
    await waitFor(() => expect(cifra()).toContain('7 solicitudes pendientes'));
    elegirEnDesplegable('Tipo', /^Clase de un día/);
    expect(cifra()).toContain('4 de 7 solicitudes pendientes');
    elegirEnDesplegable('Tipo', /^Todos los tipos/);
    fireEvent.change(buscador(), { target: { value: 'cálculo' } });
    expect(cifra()).toContain('1 de 7 solicitudes pendientes');
    fireEvent.change(buscador(), { target: { value: 'zzzz' } });
    expect(screen.getByText('Ninguna solicitud coincide con la búsqueda.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Quitar filtros/ }));
    expect(cifra()).toContain('7 solicitudes pendientes');
  });

  it('abre con el tipo de la URL y filtra también las resueltas', async () => {
    montar('/?tipo=software');
    await waitFor(() => expect(cifra()).toContain('1 de 7 solicitudes pendientes'));
    elegirEnDesplegable('Estado', /Resueltas/);
    expect(cifra()).toContain('1 de 4 solicitudes resueltas');
    fireEvent.change(buscador(), { target: { value: 'nada' } });
    expect(screen.getByText('Ninguna solicitud coincide con la búsqueda.')).toBeInTheDocument();
  });

  it('sin solicitudes celebra y, con otro estado, dice que no hay de ese tipo', async () => {
    pAcc.mockResolvedValue({ periodo: null, pendientes: [], aprobadas: [] });
    pLab.mockResolvedValue({ pendientes: [], resueltas: [] });
    pSw.mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    pCl.mockResolvedValue({ sinAula: [], pendientes: [], proximas: [], porDocente: [] });
    montar();
    expect(await screen.findByText('No hay solicitudes por resolver')).toBeInTheDocument();
    elegirEnDesplegable('Estado', /Resueltas/);
    expect(screen.getByText('Aún no hay solicitudes resueltas de este tipo.')).toBeInTheDocument();
    elegirEnDesplegable('Estado', /Todas/);
    expect(screen.getByText('Ninguna solicitud de este tipo.')).toBeInTheDocument();
  });

  it('abre el detalle de una fila con las aprobadas del docente', async () => {
    montar();
    await waitFor(() => expect(cifra()).toContain('7 solicitudes pendientes'));
    fireEvent.click(screen.getByRole('button', { name: /Urgente/ }));
    expect(await screen.findByText('Detalle clase, aprobadas: 3')).toBeInTheDocument();
  });

  it('recarga todas las fuentes cuando un detalle avisa de un cambio', async () => {
    montar();
    await waitFor(() => expect(cifra()).toContain('7 solicitudes pendientes'));
    fireEvent.click(screen.getByRole('button', { name: /MATLAB R2024a/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Detalle software' }));
    await waitFor(() => expect(pSw).toHaveBeenCalledTimes(2));
    expect(pAcc).toHaveBeenCalledTimes(2);
    expect(pLab).toHaveBeenCalledTimes(2);
    expect(pCl).toHaveBeenCalledTimes(2);
  });

  it('muestra el error de una bandeja con su reintento', async () => {
    pAcc.mockRejectedValueOnce(new Error('falló'));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Reintentar/ }));
    await waitFor(() => expect(pAcc).toHaveBeenCalledTimes(2));
  });
});
