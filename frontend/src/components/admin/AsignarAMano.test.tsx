import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProveedorAvisos } from '../ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import {
  asignarSeccionAMano,
  obtenerOpcionesManual,
  type OpcionManualDTO,
  type OpcionesManualDTO,
} from '../../services/admin';
import type { SeccionEscaladaDTO } from '../../types/admin';
import { AsignarAMano } from './AsignarAMano';

vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  obtenerOpcionesManual: vi.fn(),
  asignarSeccionAMano: vi.fn(),
}));

const obtener = vi.mocked(obtenerOpcionesManual);
const asignar = vi.mocked(asignarSeccionAMano);

const seccion: SeccionEscaladaDTO = {
  asignacionId: 'as1',
  fechaEscalamiento: '2026-11-20T10:00:00Z',
  motivoEscalamiento: null,
  seccion: {
    id: 's1',
    codigoCurso: 'IS101',
    nombreCurso: 'Algoritmos',
    codigoSeccion: '1',
    periodo: '2026-2',
    docenteNombre: 'Dra. García',
    tipoEspacioRequerido: 'LABORATORIO',
    alumnosMatriculados: 30,
  },
};

const opcion = (n: number, o: Partial<OpcionManualDTO> = {}): OpcionManualDTO => ({
  id: `e${n}`,
  identificador: `Laboratorio 0${n}`,
  pabellon: 'A',
  piso: 2,
  tipo: 'LABORATORIO',
  aforoReal: 30,
  faltan: [],
  actual: false,
  ...o,
});

const opciones = (
  lista: OpcionManualDTO[],
  o: Partial<OpcionesManualDTO> = {},
): OpcionesManualDTO => ({
  seccionId: 's1',
  alumnosMatriculados: 30,
  tipoEspacioRequerido: 'LABORATORIO',
  opciones: lista,
  ...o,
});

const onCerrar = vi.fn();
const onAsignada = vi.fn();

const montar = (enPagina = true) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <AsignarAMano
          seccion={seccion}
          onCerrar={onCerrar}
          onAsignada={onAsignada}
          enPagina={enPagina}
        />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

const escribirMotivo = (texto: string) =>
  fireEvent.change(screen.getByLabelText(/Motivo \(obligatorio/), { target: { value: texto } });
const botonAsignar = () => screen.getByRole('button', { name: 'Asignar a mano' });
// Excluye la casilla “Asignarlo de todas formas”, que aparece con los avisos.
const casillas = () =>
  screen
    .getAllByRole('checkbox')
    .filter((c) => !/todas formas/.test(c.parentElement?.textContent ?? ''));
const esperarOpciones = () => screen.findAllByText(/^\d+ lugar(es)?( · .+)?$/);

describe('AsignarAMano (fijar el aula a mano)', () => {
  beforeEach(() => {
    vaciarCacheCarga();
    vi.clearAllMocks();
  });

  it('muestra la carga y después los espacios libres con su detalle', async () => {
    obtener.mockResolvedValue(
      opciones([
        opcion(1, { actual: true }),
        opcion(2, { tipo: 'AULA_TEORICA', faltan: ['Python'] }),
      ]),
    );
    montar();
    expect(screen.getByText('Buscando espacios libres en todas sus franjas…')).toBeInTheDocument();
    expect(await screen.findByText('Su aula actual')).toBeInTheDocument();
    expect(obtener).toHaveBeenCalledWith('s1');
    expect(
      screen.getByText('Hacen falta 30 lugares. Puedes juntar hasta 4 espacios.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Sin Python')).toBeInTheDocument();
    expect(screen.getByText(/es aula teórica/)).toBeInTheDocument();
    expect(botonAsignar()).toBeDisabled();
  });

  it('muestra que un laboratorio no es lo pedido cuando la sección pide aula teórica', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)], { tipoEspacioRequerido: 'AULA_TEORICA' }));
    montar();
    expect(await screen.findByText(/es laboratorio/)).toBeInTheDocument();
  });

  it('sin espacios libres lo dice', async () => {
    obtener.mockResolvedValue(opciones([]));
    montar();
    expect(
      await screen.findByText(
        'Ningún espacio habilitado está libre en todas las franjas de la sección.',
      ),
    ).toBeInTheDocument();
  });

  it('si falla la carga muestra el error', async () => {
    obtener.mockRejectedValue(new Error('falló'));
    montar();
    expect(await screen.findByText(/Inténtalo de nuevo en unos minutos/)).toBeInTheDocument();
  });

  it('en un panel lateral también muestra el formulario', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)]));
    montar(false);
    await esperarOpciones();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Asignar a mano', { selector: 'h2, h3, [id]' })).toBeInTheDocument();
  });

  it('Cancelar y Volver al detalle cierran el formulario', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)]));
    montar();
    await esperarOpciones();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: /Volver al detalle/ }));
    expect(onCerrar).toHaveBeenCalledTimes(2);
  });

  it('suma los lugares elegidos y avisa cuando alcanza', async () => {
    obtener.mockResolvedValue(
      opciones([opcion(1, { aforoReal: 20 }), opcion(2, { aforoReal: 15 })]),
    );
    montar();
    await esperarOpciones();
    fireEvent.click(casillas()[0]);
    expect(screen.getByRole('status')).toHaveTextContent('Elegidos: 20 lugares de 30.');
    fireEvent.click(casillas()[1]);
    expect(screen.getByRole('status')).toHaveTextContent('Elegidos: 35 lugares de 30 · alcanza.');
    fireEvent.click(casillas()[1]);
    expect(screen.getByRole('status')).toHaveTextContent('Elegidos: 20 lugares de 30.');
  });

  it('no deja juntar más de 4 espacios', async () => {
    obtener.mockResolvedValue(opciones([1, 2, 3, 4, 5].map((n) => opcion(n))));
    montar();
    await esperarOpciones();
    casillas().forEach((c) => fireEvent.click(c));
    expect(casillas().filter((c) => (c as HTMLInputElement).checked)).toHaveLength(4);
  });

  it('ofrece ver todos cuando hay más de 8 espacios', async () => {
    obtener.mockResolvedValue(opciones(Array.from({ length: 10 }, (_, i) => opcion(i + 1))));
    montar();
    await esperarOpciones();
    expect(casillas()).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: 'Ver los 10 espacios libres' }));
    expect(casillas()).toHaveLength(10);
    expect(screen.queryByRole('button', { name: /Ver los 10/ })).not.toBeInTheDocument();
  });

  it('exige un motivo de al menos 10 caracteres', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)]));
    montar();
    await esperarOpciones();
    fireEvent.click(casillas()[0]);
    escribirMotivo('corto');
    fireEvent.click(botonAsignar());
    expect(
      await screen.findByText('Escribe el motivo (al menos 10 caracteres): queda en el Historial.'),
    ).toBeInTheDocument();
    expect(asignar).not.toHaveBeenCalled();
    escribirMotivo('un motivo largo');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asigna sin confirmar cuando no hay avisos y cierra', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)]));
    asignar.mockResolvedValue({ asignacionId: 'as2', avisos: [] });
    montar();
    await esperarOpciones();
    fireEvent.click(casillas()[0]);
    escribirMotivo('  La docente lo pidió  ');
    fireEvent.click(botonAsignar());
    await waitFor(() =>
      expect(asignar).toHaveBeenCalledWith('s1', {
        espacioIds: ['e1'],
        motivo: 'La docente lo pidió',
      }),
    );
    await waitFor(() => expect(onAsignada).toHaveBeenCalled());
    expect(onCerrar).toHaveBeenCalled();
  });

  it('con avisos pide confirmar antes de asignar y envía confirmar', async () => {
    obtener.mockResolvedValue(
      opciones([opcion(1, { aforoReal: 20, faltan: ['Python'], tipo: 'AULA_TEORICA' })]),
    );
    asignar.mockResolvedValue({ asignacionId: 'as2', avisos: [] });
    montar();
    await esperarOpciones();
    fireEvent.click(casillas()[0]);
    expect(
      screen.getByText(
        /tiene 20 lugares para 30 alumnos; le falta Python; la sección pide laboratorio/,
      ),
    ).toBeInTheDocument();
    escribirMotivo('Motivo suficiente');
    expect(botonAsignar()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Asignarlo de todas formas' }));
    expect(botonAsignar()).toBeEnabled();
    fireEvent.click(botonAsignar());
    await waitFor(() =>
      expect(asignar).toHaveBeenCalledWith('s1', {
        espacioIds: ['e1'],
        motivo: 'Motivo suficiente',
        confirmar: true,
      }),
    );
  });

  it('la sección de aula teórica avisa si el espacio es laboratorio', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)], { tipoEspacioRequerido: 'AULA_TEORICA' }));
    montar();
    await esperarOpciones();
    fireEvent.click(casillas()[0]);
    expect(screen.getByText(/la sección pide aula teórica/)).toBeInTheDocument();
  });

  it('si el servicio falla muestra el error y no cierra', async () => {
    obtener.mockResolvedValue(opciones([opcion(1)]));
    asignar.mockRejectedValue(new Error('falló'));
    montar();
    await esperarOpciones();
    fireEvent.click(casillas()[0]);
    escribirMotivo('Motivo suficiente');
    fireEvent.click(botonAsignar());
    await waitFor(() => expect(asignar).toHaveBeenCalled());
    await waitFor(() => expect(botonAsignar()).toBeEnabled());
    expect(onCerrar).not.toHaveBeenCalled();
    expect(onAsignada).not.toHaveBeenCalled();
  });
});
