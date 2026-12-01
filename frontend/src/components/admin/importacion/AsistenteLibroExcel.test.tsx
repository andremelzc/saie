import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AsistenteLibroExcel } from './AsistenteLibroExcel';
import { ProveedorAvisos } from '../../ui/Avisos';
import { leerLibroCarga } from '../../../services/importaciones';
import type { LecturaLibroCargaDTO } from '../../../types/admin';

vi.mock('../../../services/importaciones', () => ({ leerLibroCarga: vi.fn() }));

// Las piezas que ya tienen sus propias pruebas se sustituyen por versiones mínimas.
vi.mock('./ZonaArchivo', () => ({
  ZonaArchivo: ({ texto, onElegir }: { texto: string; onElegir: (f: File | null) => void }) => (
    <div>
      <p>{texto}</p>
      <input
        type="file"
        aria-label="Archivo"
        onChange={(e) => onElegir(e.target.files?.[0] ?? null)}
      />
    </div>
  ),
}));
vi.mock('./PiezasLecturaPdf', () => ({
  ListaAConfirmar: ({ aConfirmar }: { aConfirmar: unknown[] }) => (
    <p>{aConfirmar.length} cosas por confirmar</p>
  ),
  PasosLectura: ({ pasos }: { pasos: { titulo: string; estado: string }[] }) => (
    <ol aria-label="pasos">
      {pasos.map((p) => (
        <li key={p.titulo}>
          {p.titulo}: {p.estado}
        </li>
      ))}
    </ol>
  ),
}));
vi.mock('./AsistenteImportacion', () => ({
  ContenidoAsistente: (p: {
    tipo: string;
    periodoVigente: string | null;
    asignarPorOmision?: boolean;
    textoListo: string;
    inicial: { tabla: { hojas: unknown[] }; origen: string; nombreArchivo: string };
    onCerrar: () => void;
    accionExtra: React.ReactNode;
  }) => (
    <div>
      <p>
        Asistente de {p.tipo} · periodo {String(p.periodoVigente)} · asignar{' '}
        {String(Boolean(p.asignarPorOmision))} · {p.inicial.origen} · hojas{' '}
        {p.inicial.tabla.hojas.length}
      </p>
      <button type="button" onClick={p.onCerrar}>
        {p.textoListo}
      </button>
      {p.accionExtra}
    </div>
  ),
}));

const leer = vi.mocked(leerLibroCarga);

const tabla = { columnas: [], filas: [], hojas: ['Hoja'] };
const lectura = (o: Partial<LecturaLibroCargaDTO> = {}): LecturaLibroCargaDTO =>
  ({
    periodo: '2026-2',
    tablas: {
      docentes: tabla,
      'cursos-secciones': tabla,
      horarios: tabla,
      matriculas: tabla,
    },
    hojas: {
      docentes: 'Docentes',
      'cursos-secciones': 'Cursos y secciones',
      horarios: 'Horarios',
      matriculas: 'Alumnos',
    },
    aConfirmar: [],
    ...o,
  }) as unknown as LecturaLibroCargaDTO;

const manejadores = () => ({
  onCerrar: vi.fn(),
  onImportado: vi.fn(),
  onVerHistorial: vi.fn(),
  onDeshacer: vi.fn(),
});

const montar = (m = manejadores(), periodoVigente: string | null = '2026-1') => {
  render(
    <ProveedorAvisos>
      <AsistenteLibroExcel abierto periodoVigente={periodoVigente} {...m} />
    </ProveedorAvisos>,
  );
  return m;
};

const subir = async (nombre = 'libro.xlsx') => {
  fireEvent.change(screen.getByLabelText('Archivo'), {
    target: { files: [new File(['x'], nombre)] },
  });
  await screen.findByText(/para importar:/);
};

describe('AsistenteLibroExcel (libro de carga)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leer.mockResolvedValue(lectura());
  });

  it('cerrado no monta nada', () => {
    render(
      <ProveedorAvisos>
        <AsistenteLibroExcel abierto={false} periodoVigente={null} {...manejadores()} />
      </ProveedorAvisos>,
    );
    expect(screen.queryByText('Importar el libro de carga')).toBeNull();
  });

  it('abierto pide el Excel y muestra los pasos de todas las hojas', () => {
    montar();
    expect(screen.getByText('Importar el libro de carga')).toBeInTheDocument();
    expect(screen.getByText('Arrastra el Excel o elígelo')).toBeInTheDocument();
    expect(screen.getByText('Revisar el libro: actual')).toBeInTheDocument();
    expect(screen.getByText('Matrículas: pendiente')).toBeInTheDocument();
  });

  it('un archivo que no es .xlsx se rechaza sin leerlo', () => {
    montar();
    fireEvent.change(screen.getByLabelText('Archivo'), {
      target: { files: [new File(['x'], 'datos.csv')] },
    });
    expect(screen.getByText(/debe ser un Excel \(\.xlsx\)/)).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('un Excel de más de 10 MB se rechaza sin leerlo', () => {
    montar();
    const grande = new File(['x'], 'grande.xlsx');
    Object.defineProperty(grande, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText('Archivo'), { target: { files: [grande] } });
    expect(screen.getByText('El archivo no puede superar 10 MB.')).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('si el servidor no puede leerlo muestra el error', async () => {
    leer.mockRejectedValue(new Error('libro dañado'));
    montar();
    fireEvent.change(screen.getByLabelText('Archivo'), {
      target: { files: [new File(['x'], 'libro.xlsx')] },
    });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('mientras lee muestra un aviso de carga', async () => {
    leer.mockReturnValue(new Promise(() => {}));
    montar();
    fireEvent.change(screen.getByLabelText('Archivo'), {
      target: { files: [new File(['x'], 'libro.xlsx')] },
    });
    expect(await screen.findByText('Leyendo las hojas del libro…')).toBeInTheDocument();
  });

  describe('con el libro leído', () => {
    it('lista las hojas y nombra la hoja solo si se llama distinto de su tabla', async () => {
      montar();
      await subir();
      expect(screen.getByText(/Periodo/)).toBeInTheDocument();
      expect(screen.getByText(/4 hojas para importar:/)).toBeInTheDocument();
      expect(screen.getByText(/Matrículas \(hoja “Alumnos”\)/)).toBeInTheDocument();
      expect(screen.queryByText(/Docentes \(hoja/)).toBeNull();
      expect(
        screen.getByText(/El libro trae las cuatro hojas y no hay nada que confirmar/),
      ).toBeInTheDocument();
    });

    it('sin periodo en el libro no lo menciona', async () => {
      leer.mockResolvedValue(lectura({ periodo: null }));
      montar();
      await subir();
      expect(screen.queryByText(/^Periodo/)).toBeNull();
    });

    it('lista lo que hay que confirmar', async () => {
      leer.mockResolvedValue(lectura({ aConfirmar: [{}] as never }));
      montar();
      await subir();
      expect(screen.getByText('1 cosas por confirmar')).toBeInTheDocument();
    });

    it('un libro con una sola hoja usa el singular', async () => {
      leer.mockResolvedValue(
        lectura({
          tablas: { docentes: tabla } as never,
          hojas: { docentes: 'Docentes' } as never,
        }),
      );
      montar();
      await subir();
      expect(screen.getByText(/1 hoja para importar: Docentes\./)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Seguir con docentes' })).toBeInTheDocument();
    });

    it('un libro sin ninguna hoja conocida no deja seguir', async () => {
      leer.mockResolvedValue(lectura({ tablas: {} as never, hojas: {} as never }));
      montar();
      await subir();
      expect(screen.getByRole('button', { name: 'Seguir' })).toBeDisabled();
    });

    it('Cancelar sale sin importar nada', async () => {
      const m = montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(m.onCerrar).toHaveBeenCalledTimes(1);
    });
  });

  describe('importar cada hoja', () => {
    it('sigue el orden de las hojas y las aulas se asignan con la última que las afecta', async () => {
      montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));
      expect(
        screen.getByText('Asistente de docentes · periodo 2026-2 · asignar false · xlsx · hojas 0'),
      ).toBeInTheDocument();
      expect(screen.getByText('Revisar el libro: hecho')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Seguir con cursos y secciones/i }));
      expect(
        screen.getByText(/Asistente de cursos-secciones · .* asignar false/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Seguir con horarios/i }));
      expect(screen.getByText(/Asistente de horarios · .* asignar false/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Seguir con matrículas/i }));
      expect(screen.getByText(/Asistente de matriculas · .* asignar true/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Terminar' })).toBeInTheDocument();
    });

    it('sin periodo en el libro usa el vigente', async () => {
      leer.mockResolvedValue(lectura({ periodo: null }));
      montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));
      expect(screen.getByText(/periodo 2026-1/)).toBeInTheDocument();
    });

    it('omitir una hoja la marca como omitida y pasa a la siguiente', async () => {
      montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));
      fireEvent.click(screen.getByRole('button', { name: /^Omitir docentes/i }));
      expect(screen.getByText(/Asistente de cursos-secciones/)).toBeInTheDocument();
      expect(screen.getByText(/Docentes: omitido/i)).toBeInTheDocument();
    });

    async function recorrer(omitir: boolean) {
      const m = montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));
      for (let i = 0; i < 4; i += 1) {
        fireEvent.click(
          omitir
            ? screen.getByRole('button', { name: /^Omitir/i })
            : screen.getByRole('button', { name: /^(Seguir con|Terminar)/i }),
        );
      }
      return m;
    }

    it('al terminar dice qué se importó y deja ir al historial o salir', async () => {
      const m = await recorrer(false);
      expect(screen.getByText(/Libro importado\./)).toBeInTheDocument();
      expect(
        screen.getByText(/Docentes, Cursos y secciones, Horarios, Matrículas/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Ver en Importaciones' }));
      fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
      expect(m.onVerHistorial).toHaveBeenCalledTimes(1);
      expect(m.onCerrar).toHaveBeenCalledTimes(1);
    });

    it('si se omitieron todas lo dice', async () => {
      await recorrer(true);
      expect(screen.getByText(/No se importó ninguna hoja/)).toBeInTheDocument();
    });
  });
});
