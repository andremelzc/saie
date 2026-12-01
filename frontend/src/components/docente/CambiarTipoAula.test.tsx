import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CambiarTipoAula from './CambiarTipoAula';
import { ProveedorAvisos } from '../ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  crearSolicitudLaboratorio,
  obtenerMisSolicitudesLaboratorio,
} from '../../services/fusionLaboratorio';
import type { HorarioSemanalDTO, SesionDTO } from '../../types/horario';
import { solicitudLaboratorio } from '../../test/fixtures/fusionLaboratorio';
import { desplegable } from '../../test/desplegable';

vi.mock('../../services/fusionLaboratorio', () => ({
  obtenerMisSolicitudesLaboratorio: vi.fn(),
  crearSolicitudLaboratorio: vi.fn(),
}));

const listar = vi.mocked(obtenerMisSolicitudesLaboratorio);
const crear = vi.mocked(crearSolicitudLaboratorio);

const sesion = (o: Partial<SesionDTO>): SesionDTO => ({
  seccionId: 'sec-teo',
  codigoCurso: '202SW0805',
  nombreCurso: 'Gestión de la Configuración',
  codigoSeccion: '2',
  tipoEspacioRequerido: 'AULA_TEORICA',
  docenteNombre: 'Dra. Rojas',
  diaSemana: 'JUEVES',
  horaInicio: '18:00',
  horaFin: '20:00',
  espacios: [],
  estadoAsignacion: 'VIGENTE',
  ...o,
});

const horario: HorarioSemanalDTO = {
  periodo: '2026-2',
  vista: 'semana',
  dias: {
    JUEVES: [
      sesion({}),
      sesion({
        seccionId: 'sec-lab',
        codigoSeccion: '2-LAB',
        tipoEspacioRequerido: 'LABORATORIO',
        horaInicio: '20:00',
        horaFin: '22:00',
      }),
    ],
    // Una teoría sin laboratorio en su grupo no se puede pedir.
    LUNES: [sesion({ seccionId: 'sec-otra', codigoCurso: 'IS101', codigoSeccion: '1' })],
  },
};

const montar = (h: HorarioSemanalDTO = horario) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <CambiarTipoAula horario={h} />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

describe('Cambiar el tipo de aula: portal docente (Issue 7.17, DO-11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    listar.mockResolvedValue([]);
  });

  /** Elige el grupo (teoría y laboratorio juntos) y dónde dictar todas sus horas. */
  async function elegirGrupo(sentido: RegExp) {
    await screen.findByText('Sección');
    fireEvent.click(desplegable('Sección'));
    fireEvent.click(screen.getByRole('option', { name: /Gestión de la Configuración · Grupo 2/ }));
    fireEvent.click(screen.getByRole('radio', { name: sentido }));
  }

  it('ofrece cada grupo con teoría y laboratorio una sola vez', async () => {
    montar();
    await screen.findByText('Sección');
    fireEvent.click(desplegable('Sección'));
    // La teoría de IS101 no tiene laboratorio en su grupo: no se ofrece.
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      expect.stringContaining('Gestión de la Configuración · Grupo 2'),
    ]);
  });

  it('todo en laboratorio envía la teoría con el sentido A_LABORATORIO', async () => {
    crear.mockResolvedValue(solicitudLaboratorio());
    montar();

    await elegirGrupo(/Todo en laboratorio/);
    expect(screen.getByText(/Las horas de teoría .* pasarán a/)).toHaveTextContent(
      'un laboratorio',
    );
    fireEvent.change(screen.getByLabelText(/Por qué necesitas/), {
      target: { value: 'Toda la práctica es en las PCs' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        seccionId: 'sec-teo',
        sentido: 'A_LABORATORIO',
        justificacion: 'Toda la práctica es en las PCs',
      }),
    );
  });

  it('todo en aula teórica avisa que no habrá PCs y envía el laboratorio con A_TEORIA', async () => {
    crear.mockResolvedValue(solicitudLaboratorio({ sentido: 'A_TEORIA' }));
    montar();

    await elegirGrupo(/Todo en aula teórica/);
    expect(screen.getByText(/un aula teórica, donde no hay PCs/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Por qué necesitas/), {
      target: { value: 'Este ciclo no usamos las PCs' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        seccionId: 'sec-lab',
        sentido: 'A_TEORIA',
        justificacion: 'Este ciclo no usamos las PCs',
      }),
    );
  });

  it('exige elegir la sección y una justificación', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar solicitud' }));
    expect(screen.getByText('Elige la sección.')).toBeInTheDocument();
    expect(screen.getByText(/al menos 10 caracteres/)).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();
  });

  it('lista sus solicitudes con el motivo del rechazo', async () => {
    listar.mockResolvedValue([
      solicitudLaboratorio({ estado: 'RECHAZADA', motivoRechazo: 'No hay laboratorio libre' }),
    ]);
    montar();
    expect(
      await screen.findByText(/Coordinación la rechazó: No hay laboratorio libre/),
    ).toBeInTheDocument();
    expect(screen.getByText('Rechazada')).toBeInTheDocument();
  });

  it('con una pendiente para la única sección posible, no ofrece otra', async () => {
    listar.mockResolvedValue([solicitudLaboratorio()]);
    montar();
    expect(await screen.findByText(/Ya enviaste una solicitud/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Sección')).toBeNull();
  });

  it('sin un grupo con teoría y laboratorio explica qué hacer', async () => {
    montar({ periodo: '2026-2', vista: 'semana', dias: { LUNES: [sesion({})] } });
    expect(
      await screen.findByText(/Ninguna de tus secciones tiene horas de teoría y de laboratorio/),
    ).toBeInTheDocument();
  });
});
