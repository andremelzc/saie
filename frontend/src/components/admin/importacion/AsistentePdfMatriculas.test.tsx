import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AsistentePdfMatriculas, ContenidoPdfMatriculas } from './AsistentePdfMatriculas';
import { ProveedorAvisos } from '../../ui/Avisos';
import { leerPdfMatriculas } from '../../../services/importaciones';
import type { LecturaPdfMatriculasDTO } from '../../../types/admin';

vi.mock('../../../services/importaciones', () => ({ leerPdfMatriculas: vi.fn() }));

// El asistente por pasos y la zona de archivo tienen sus propias pruebas.
vi.mock('./ZonaArchivo', () => ({
  ZonaArchivo: ({
    texto,
    elegido,
    onElegir,
  }: {
    texto: string;
    elegido: boolean;
    onElegir: (f: File | null) => void;
  }) => (
    <div>
      <p>{texto}</p>
      <p>{elegido ? 'archivo leído' : 'sin leer'}</p>
      <input
        type="file"
        aria-label="Archivo"
        onChange={(e) => onElegir(e.target.files?.[0] ?? null)}
      />
      <button type="button" onClick={() => onElegir(null)}>
        Quitar archivo
      </button>
    </div>
  ),
}));
vi.mock('./AsistenteImportacion', () => ({
  Pasos: ({ actual }: { actual: string }) => <p>Paso {actual}</p>,
  ContenidoAsistente: (p: {
    tipo: string;
    periodoVigente: string | null;
    inicial: { origen: string; nombreArchivo: string };
    archivoLeido: React.ReactNode;
    accionExtra: React.ReactNode;
  }) => (
    <div>
      <p>
        Asistente {p.tipo} · periodo {String(p.periodoVigente)} · {p.inicial.origen} ·{' '}
        {p.inicial.nombreArchivo}
      </p>
      {p.archivoLeido}
      {p.accionExtra}
    </div>
  ),
}));
vi.mock('./PiezasLecturaPdf', () => ({
  ListaAConfirmar: ({ aConfirmar }: { aConfirmar: string[] }) => (
    <ul>
      {aConfirmar.map((a) => (
        <li key={a}>{a}</li>
      ))}
    </ul>
  ),
}));

const leer = vi.mocked(leerPdfMatriculas);

const lectura = (o: Partial<LecturaPdfMatriculasDTO> = {}): LecturaPdfMatriculasDTO =>
  ({
    periodo: '2026-2',
    tabla: { columnas: [], filas: [] },
    resumen: { alumnos: 40, alumnosNuevos: 1, secciones: 3, matriculas: 80 },
    aConfirmar: [],
    ...o,
  }) as unknown as LecturaPdfMatriculasDTO;

const pdf = (nombre = 'matriculados.pdf', tipo = 'application/pdf') =>
  new File(['%PDF'], nombre, { type: tipo });

const montar = (props: Partial<React.ComponentProps<typeof ContenidoPdfMatriculas>> = {}) => {
  const manejadores = {
    onCerrar: vi.fn(),
    onImportado: vi.fn(),
    onVerHistorial: vi.fn(),
    onDeshacer: vi.fn(),
  };
  render(
    <ProveedorAvisos>
      <ContenidoPdfMatriculas periodoVigente="2026-1" {...manejadores} {...props} />
    </ProveedorAvisos>,
  );
  return manejadores;
};

const elegirArchivo = (archivo: File) =>
  fireEvent.change(screen.getByLabelText('Archivo'), { target: { files: [archivo] } });

describe('ContenidoPdfMatriculas (§8.6 A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leer.mockResolvedValue(lectura());
  });

  it('antes de leer muestra el paso Archivo y el botón para salir', () => {
    const { onCerrar } = montar();
    expect(screen.getByText('Paso archivo')).toBeInTheDocument();
    expect(screen.getByText('Arrastra el PDF o elígelo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });

  it('el texto del botón de salida se puede cambiar', () => {
    montar({ textoSalir: 'Ahora no' });
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeInTheDocument();
  });

  it('un archivo que no es PDF se rechaza sin leerlo', () => {
    montar();
    elegirArchivo(new File(['x'], 'datos.csv', { type: 'text/csv' }));
    expect(screen.getByText('El archivo debe ser el reporte en PDF.')).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('un PDF de más de 10 MB se rechaza sin leerlo', () => {
    montar();
    const grande = pdf();
    Object.defineProperty(grande, 'size', { value: 10 * 1024 * 1024 + 1 });
    elegirArchivo(grande);
    expect(screen.getByText('El archivo no puede superar 10 MB.')).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('se acepta un PDF por su tipo aunque el nombre no termine en .pdf', async () => {
    montar();
    elegirArchivo(pdf('reporte', 'application/pdf'));
    await waitFor(() => expect(leer).toHaveBeenCalledTimes(1));
  });

  it('mientras lee muestra un aviso de carga', async () => {
    leer.mockReturnValue(new Promise(() => {}));
    montar();
    elegirArchivo(pdf());
    expect(await screen.findByText('Leyendo las listas del reporte…')).toBeInTheDocument();
    expect(screen.getByText('Leyendo el reporte…')).toBeInTheDocument();
  });

  it('si el servidor no puede leerlo, muestra el error y vuelve a pedir el archivo', async () => {
    leer.mockRejectedValue(new Error('PDF dañado'));
    montar();
    elegirArchivo(pdf());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Paso archivo')).toBeInTheDocument();
  });

  it('con el PDF leído entra al asistente con el periodo del reporte y su resumen', async () => {
    montar();
    elegirArchivo(pdf());
    expect(
      await screen.findByText('Asistente matriculas · periodo 2026-2 · pdf · matriculados.pdf'),
    ).toBeInTheDocument();
    expect(screen.getByText(/40 alumnos \(1 nuevo\) en 3 secciones/)).toBeInTheDocument();
    expect(screen.getByText(/80 matrículas/)).toBeInTheDocument();
    expect(screen.getByText('archivo leído')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('si el reporte no trae periodo, usa el vigente y dice “sin indicar”', async () => {
    leer.mockResolvedValue(lectura({ periodo: null }));
    montar({ periodoVigente: '2026-1' });
    elegirArchivo(pdf());
    expect(await screen.findByText(/periodo 2026-1/)).toBeInTheDocument();
    expect(screen.getByText('sin indicar')).toBeInTheDocument();
  });

  it('lista lo que hay que confirmar', async () => {
    leer.mockResolvedValue(
      lectura({
        aConfirmar: ['3 alumnos sin correo'] as unknown as LecturaPdfMatriculasDTO['aConfirmar'],
      }),
    );
    montar();
    elegirArchivo(pdf());
    expect(await screen.findByText('3 alumnos sin correo')).toBeInTheDocument();
  });

  it('elegir otro archivo o quitarlo vuelve al paso inicial', async () => {
    montar();
    elegirArchivo(pdf());
    await screen.findByText(/Asistente matriculas/);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar archivo' }));
    expect(await screen.findByText('Paso archivo')).toBeInTheDocument();
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it('avisa si hay un reporte leído sin importar', async () => {
    const onCambios = vi.fn();
    montar({ onCambios });
    expect(onCambios).toHaveBeenLastCalledWith(false);
    elegirArchivo(pdf());
    await waitFor(() => expect(onCambios).toHaveBeenLastCalledWith(true));
  });
});

describe('AsistentePdfMatriculas (modal)', () => {
  it('cerrado no monta el contenido', () => {
    render(
      <ProveedorAvisos>
        <AsistentePdfMatriculas
          abierto={false}
          periodoVigente="2026-2"
          onCerrar={vi.fn()}
          onImportado={vi.fn()}
          onVerHistorial={vi.fn()}
          onDeshacer={vi.fn()}
        />
      </ProveedorAvisos>,
    );
    expect(screen.queryByText('Importar los alumnos matriculados')).toBeNull();
  });

  it('abierto muestra el título y el paso del archivo', () => {
    render(
      <ProveedorAvisos>
        <AsistentePdfMatriculas
          abierto
          periodoVigente="2026-2"
          onCerrar={vi.fn()}
          onImportado={vi.fn()}
          onVerHistorial={vi.fn()}
          onDeshacer={vi.fn()}
        />
      </ProveedorAvisos>,
    );
    expect(screen.getByText('Importar los alumnos matriculados')).toBeInTheDocument();
    expect(screen.getByText('Paso archivo')).toBeInTheDocument();
  });
});
