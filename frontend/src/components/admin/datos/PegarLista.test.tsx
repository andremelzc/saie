import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProveedorAvisos } from '../../ui/Avisos';
import { vaciarCacheCarga } from '../../../hooks/useCarga';
import { deshacerImportacion, pegarListaMatriculas } from '../../../services/importaciones';
import type { ListaMatriculasDTO } from '../../../types/admin';
import { PegarLista } from './PegarLista';

vi.mock('../../../services/importaciones', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/importaciones')>()),
  pegarListaMatriculas: vi.fn(),
  deshacerImportacion: vi.fn(),
}));

const pegar = vi.mocked(pegarListaMatriculas);
const deshacerLote = vi.mocked(deshacerImportacion);

const lista = (o: Partial<ListaMatriculasDTO> = {}): ListaMatriculasDTO => ({
  seccion: {
    id: 's1',
    codigoCurso: 'IS101',
    nombreCurso: 'Algoritmos',
    codigoSeccion: '1',
    periodo: '2026-2',
  },
  seMatriculan: [
    { codigo: '20200001', nombre: 'PEREZ GARCIA, ANA' },
    { codigo: '20200002', nombre: 'LOPEZ DIAZ, LUIS' },
  ],
  yaEstaban: [{ codigo: '20200003', nombre: 'RAMOS SOTO, MARIA' }],
  noExisten: [],
  invalidos: [],
  guardado: false,
  loteId: null,
  ...o,
});

const onCambio = vi.fn();
const onCerrar = vi.fn();
const onUnCodigo = vi.fn();

const montar = () =>
  render(
    <ProveedorAvisos>
      <PegarLista seccionId="s1" onCambio={onCambio} onCerrar={onCerrar} onUnCodigo={onUnCodigo} />
    </ProveedorAvisos>,
  );

const escribir = (texto: string) =>
  fireEvent.change(screen.getByLabelText('Códigos de los alumnos'), { target: { value: texto } });

describe('PegarLista (matricular varios códigos)', () => {
  beforeEach(() => {
    vaciarCacheCarga();
    vi.clearAllMocks();
  });

  it('con el cuadro vacío el botón está deshabilitado', () => {
    montar();
    expect(screen.getByRole('button', { name: 'Matricular' })).toBeDisabled();
    expect(screen.getByText(/Uno por línea/)).toBeInTheDocument();
  });

  it('Cancelar cierra el cuadro', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalled();
  });

  it('con un solo código matricula directo y vacía el cuadro', async () => {
    onUnCodigo.mockResolvedValue(null);
    montar();
    escribir('20200001');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    await waitFor(() => expect(onUnCodigo).toHaveBeenCalledWith('20200001'));
    await waitFor(() => expect(screen.getByLabelText('Códigos de los alumnos')).toHaveValue(''));
    expect(pegar).not.toHaveBeenCalled();
  });

  it('con un solo código que falla muestra el error y lo quita al escribir', async () => {
    onUnCodigo.mockResolvedValue('Ese alumno no existe.');
    montar();
    escribir('20200009');
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    expect(await screen.findByText('Ese alumno no existe.')).toBeInTheDocument();
    expect(screen.getByLabelText('Códigos de los alumnos')).toHaveAttribute('aria-invalid', 'true');
    escribir('2020000');
    expect(screen.queryByText('Ese alumno no existe.')).not.toBeInTheDocument();
  });

  it('un envío con solo espacios no hace nada', () => {
    montar();
    escribir('   ');
    fireEvent.submit(screen.getByLabelText('Códigos de los alumnos').closest('form')!);
    expect(onUnCodigo).not.toHaveBeenCalled();
    expect(pegar).not.toHaveBeenCalled();
  });

  it('con varios códigos muestra la vista previa con los resúmenes y avisos', async () => {
    pegar.mockResolvedValue(lista({ noExisten: ['20209999'], invalidos: ['abc', 'xyz'] }));
    montar();
    escribir('20200001\n20200002, 20200003 20209999');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 4 códigos' }));
    expect(await screen.findByText('Se matriculan (2)')).toBeInTheDocument();
    expect(pegar).toHaveBeenCalledWith('s1', '20200001\n20200002, 20200003 20209999', false);
    expect(screen.getByText('Ya estaban matriculados (1)')).toBeInTheDocument();
    expect(screen.getByText('20200001')).toBeInTheDocument();
    expect(screen.getByText(/Un código no corresponde/)).toBeInTheDocument();
    expect(screen.getByText(/Líneas sin un código de alumno.*abc · xyz/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Matricular a 2' })).toBeEnabled();
  });

  it('varios códigos inexistentes se cuentan en plural y, sin nadie nuevo, no se puede matricular', async () => {
    pegar.mockResolvedValue(
      lista({ seMatriculan: [], yaEstaban: [], noExisten: ['20209998', '20209999'] }),
    );
    montar();
    escribir('20209998 20209999');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    expect(await screen.findByText(/2 códigos no corresponden/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Matricular a 0' })).toBeDisabled();
  });

  it('un error al revisar avisa y deja la lista como estaba', async () => {
    pegar.mockRejectedValue(new Error('falló'));
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    await waitFor(() => expect(pegar).toHaveBeenCalled());
    expect(screen.queryByText(/Se matriculan/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Códigos de los alumnos')).toHaveValue('20200001 20200002');
  });

  it('Corregir la lista vuelve a mostrar los botones del cuadro', async () => {
    pegar.mockResolvedValue(lista());
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Corregir la lista' }));
    expect(screen.queryByText(/Se matriculan/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revisar 2 códigos' })).toBeInTheDocument();
  });

  it('editar el texto descarta la vista previa', async () => {
    pegar.mockResolvedValue(lista());
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    await screen.findByText('Se matriculan (2)');
    escribir('20200001 20200002 20200004');
    expect(screen.queryByText('Se matriculan (2)')).not.toBeInTheDocument();
  });

  it('confirmar matricula, avisa al padre y permite deshacer', async () => {
    pegar.mockResolvedValueOnce(lista()).mockResolvedValueOnce(lista({ loteId: 'lote-1' }));
    deshacerLote.mockResolvedValue({} as Awaited<ReturnType<typeof deshacerImportacion>>);
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Matricular a 2' }));
    expect(
      await screen.findByText(/Se matriculó a 2 alumnos\. Queda en el historial/),
    ).toBeInTheDocument();
    expect(pegar).toHaveBeenLastCalledWith('s1', '20200001 20200002', true);
    expect(onCambio).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(deshacerLote).toHaveBeenCalledWith('lote-1'));
    await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText('Códigos de los alumnos')).toBeInTheDocument();
  });

  it('con un alumno matriculado el aviso va en singular y sin lote no hay Deshacer', async () => {
    pegar
      .mockResolvedValueOnce(lista())
      .mockResolvedValueOnce(
        lista({ seMatriculan: [{ codigo: '20200001', nombre: 'PEREZ GARCIA, ANA' }] }),
      );
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Matricular a 2' }));
    expect(await screen.findAllByText(/Se matriculó a un alumno\./)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onCerrar).toHaveBeenCalled();
  });

  it('si falla al confirmar sigue en la vista previa', async () => {
    pegar.mockResolvedValueOnce(lista()).mockRejectedValueOnce(new Error('falló'));
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Matricular a 2' }));
    await waitFor(() => expect(pegar).toHaveBeenCalledTimes(2));
    expect(onCambio).not.toHaveBeenCalled();
    expect(screen.getByText('Se matriculan (2)')).toBeInTheDocument();
  });

  it('si falla deshacer, se queda el aviso de éxito', async () => {
    pegar.mockResolvedValueOnce(lista()).mockResolvedValueOnce(lista({ loteId: 'lote-2' }));
    deshacerLote.mockRejectedValue(new Error('falló'));
    montar();
    escribir('20200001 20200002');
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 2 códigos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Matricular a 2' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(deshacerLote).toHaveBeenCalled());
    expect(screen.getByText(/Queda en el historial/)).toBeInTheDocument();
    expect(onCambio).toHaveBeenCalledTimes(1);
  });
});
