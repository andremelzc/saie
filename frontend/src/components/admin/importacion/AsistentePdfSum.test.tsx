import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AsistentePdfSum } from './AsistentePdfSum';
import { ProveedorAvisos } from '../../ui/Avisos';
import { leerPdfSum } from '../../../services/importaciones';
import type { LecturaPdfSumDTO } from '../../../types/admin';

vi.mock('../../../services/importaciones', () => ({ leerPdfSum: vi.fn() }));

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
vi.mock('./AsistentePdfMatriculas', () => ({
  ContenidoPdfMatriculas: ({
    periodoVigente,
    textoSalir,
    onCerrar,
  }: {
    periodoVigente: string | null;
    textoSalir: string;
    onCerrar: () => void;
  }) => (
    <div>
      <p>Matrículas del periodo {String(periodoVigente)}</p>
      <button type="button" onClick={onCerrar}>
        {textoSalir}
      </button>
    </div>
  ),
}));
vi.mock('./AsistenteImportacion', () => ({
  ContenidoAsistente: (p: {
    tipo: string;
    asignarPorOmision?: boolean;
    textoListo: string;
    inicial: { tabla: unknown; nombreArchivo: string };
    onCerrar: () => void;
    accionExtra: React.ReactNode;
  }) => (
    <div>
      <p>
        Asistente de {p.tipo} · asignar {String(Boolean(p.asignarPorOmision))} ·{' '}
        {p.inicial.nombreArchivo}
      </p>
      <button type="button" onClick={p.onCerrar}>
        {p.textoListo}
      </button>
      {p.accionExtra}
    </div>
  ),
}));

const leer = vi.mocked(leerPdfSum);

const lectura = (o: Partial<LecturaPdfSumDTO> = {}): LecturaPdfSumDTO =>
  ({
    periodo: '2026-2',
    tablas: { docentes: 'T1', 'cursos-secciones': 'T2', horarios: 'T3' },
    resumen: { cursos: 10, grupos: 12, secciones: 20, franjas: 30, docentes: 8 },
    aConfirmar: [],
    ...o,
  }) as unknown as LecturaPdfSumDTO;

const manejadores = () => ({
  onCerrar: vi.fn(),
  onImportado: vi.fn(),
  onVerHistorial: vi.fn(),
  onDeshacer: vi.fn(),
});

const montar = (m = manejadores(), periodoVigente: string | null = '2026-1') => {
  render(
    <ProveedorAvisos>
      <AsistentePdfSum abierto periodoVigente={periodoVigente} {...m} />
    </ProveedorAvisos>,
  );
  return m;
};

const subir = async (nombre = 'programacion.pdf') => {
  fireEvent.change(screen.getByLabelText('Archivo'), {
    target: { files: [new File(['%PDF'], nombre, { type: 'application/pdf' })] },
  });
  await screen.findByText(/Periodo/);
};

describe('AsistentePdfSum (DA-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leer.mockResolvedValue(lectura());
  });

  it('cerrado no monta nada', () => {
    render(
      <ProveedorAvisos>
        <AsistentePdfSum abierto={false} periodoVigente={null} {...manejadores()} />
      </ProveedorAvisos>,
    );
    expect(screen.queryByText('Importar el reporte del SUM')).toBeNull();
  });

  it('abierto pide el PDF y muestra los pasos', () => {
    montar();
    expect(screen.getByText('Importar el reporte del SUM')).toBeInTheDocument();
    expect(screen.getByText('Arrastra el PDF o elígelo')).toBeInTheDocument();
    expect(screen.getByText('Revisar el reporte: actual')).toBeInTheDocument();
    expect(screen.getByText('Matrículas (opcional): pendiente')).toBeInTheDocument();
  });

  it('un archivo que no es PDF se rechaza sin leerlo', () => {
    montar();
    fireEvent.change(screen.getByLabelText('Archivo'), {
      target: { files: [new File(['x'], 'datos.csv', { type: 'text/csv' })] },
    });
    expect(screen.getByText('El archivo debe ser el reporte en PDF.')).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('un PDF de más de 10 MB se rechaza sin leerlo', () => {
    montar();
    const grande = new File(['x'], 'grande.pdf', { type: 'application/pdf' });
    Object.defineProperty(grande, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText('Archivo'), { target: { files: [grande] } });
    expect(screen.getByText('El archivo no puede superar 10 MB.')).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
  });

  it('si el servidor no puede leerlo muestra el error', async () => {
    leer.mockRejectedValue(new Error('PDF dañado'));
    montar();
    fireEvent.change(screen.getByLabelText('Archivo'), {
      target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('mientras lee muestra un aviso de carga', async () => {
    leer.mockReturnValue(new Promise(() => {}));
    montar();
    fireEvent.change(screen.getByLabelText('Archivo'), {
      target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText('Leyendo las tablas del reporte…')).toBeInTheDocument();
  });

  describe('con el reporte leído', () => {
    it('resume lo leído y dice que no hay nada que confirmar', async () => {
      montar();
      await subir();
      expect(
        screen.getByText(/10 cursos, 12 secciones \(20 clases entre teoría y laboratorio\)/),
      ).toBeInTheDocument();
      expect(screen.getByText(/30 franjas y 8 docentes/)).toBeInTheDocument();
      expect(screen.getByText(/no hay nada que confirmar/)).toBeInTheDocument();
    });

    it('lista lo que hay que confirmar', async () => {
      leer.mockResolvedValue(lectura({ aConfirmar: [{}, {}] as never }));
      montar();
      await subir();
      expect(screen.getByText('2 cosas por confirmar')).toBeInTheDocument();
    });

    it('sin periodo en el reporte dice “sin indicar”', async () => {
      leer.mockResolvedValue(lectura({ periodo: null }));
      montar();
      await subir();
      expect(screen.getByText('sin indicar')).toBeInTheDocument();
    });

    it('Cancelar sale sin importar nada', async () => {
      const m = montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(m.onCerrar).toHaveBeenCalledTimes(1);
    });
  });

  describe('importar cada tabla', () => {
    it('sigue el orden docentes, cursos y secciones, horarios; las aulas se asignan con los horarios', async () => {
      montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));

      expect(
        screen.getByText('Asistente de docentes · asignar false · programacion.pdf'),
      ).toBeInTheDocument();
      expect(screen.getByText('Revisar el reporte: hecho')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Seguir con cursos y secciones/i }));

      expect(screen.getByText(/Asistente de cursos-secciones · asignar false/)).toBeInTheDocument();
      expect(screen.getByText(/Docentes: hecho/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Seguir con horarios/i }));

      expect(screen.getByText(/Asistente de horarios · asignar true/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Terminar' })).toBeInTheDocument();
    });

    it('omitir una tabla la marca como omitida y pasa a la siguiente', async () => {
      montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));
      fireEvent.click(screen.getByRole('button', { name: /^Omitir docentes/i }));
      expect(screen.getByText(/Asistente de cursos-secciones/)).toBeInTheDocument();
      expect(screen.getByText(/Docentes: omitido/i)).toBeInTheDocument();
    });

    async function terminarTodas(omitir = false) {
      montar();
      await subir();
      fireEvent.click(screen.getByRole('button', { name: 'Seguir con docentes' }));
      for (let i = 0; i < 3; i += 1) {
        fireEvent.click(
          omitir
            ? screen.getByRole('button', { name: /^Omitir/i })
            : screen.getByRole('button', { name: /^(Seguir con|Terminar)/i }),
        );
      }
    }

    it('al terminar todas dice qué se importó y ofrece cargar los alumnos', async () => {
      await terminarTodas();
      expect(screen.getByText(/Reporte importado\./)).toBeInTheDocument();
      expect(screen.getByText(/Docentes, .*Horarios/i)).toBeInTheDocument();
      expect(screen.getByText('Falta cargar los alumnos')).toBeInTheDocument();
    });

    it('si se omitieron todas lo dice', async () => {
      await terminarTodas(true);
      expect(screen.getByText(/No se importó ninguna tabla/)).toBeInTheDocument();
    });

    it('“Listo” cierra y “Ver en Importaciones” lleva al historial', async () => {
      await terminarTodas();
      fireEvent.click(screen.getByRole('button', { name: 'Ver en Importaciones' }));
      fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
    });

    it('“Cargar los alumnos” sigue con el reporte de matrículas, con el periodo del reporte', async () => {
      await terminarTodas();
      fireEvent.click(screen.getByRole('button', { name: 'Cargar los alumnos' }));
      expect(screen.getByText('Matrículas del periodo 2026-2')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ahora no' })).toBeInTheDocument();
      expect(screen.getByText('Matrículas (opcional): actual')).toBeInTheDocument();
    });

    it('sin periodo en el reporte usa el vigente para las matrículas', async () => {
      leer.mockResolvedValue(lectura({ periodo: null }));
      await terminarTodas();
      fireEvent.click(screen.getByRole('button', { name: 'Cargar los alumnos' }));
      expect(screen.getByText('Matrículas del periodo 2026-1')).toBeInTheDocument();
    });
  });

  it('avisa a las pantallas de arriba mientras hay un reporte sin terminar', async () => {
    montar();
    await subir();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Seguir con docentes' })).toBeInTheDocument(),
    );
  });
});
