import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PedirSoftware } from './PedirSoftware';
import { ProveedorAvisos } from '../ui/Avisos';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { obtenerSeccionesParaClase } from '../../services/clasesEnFecha';
import { buscarEnCatalogo, crearSolicitud } from '../../services/solicitudesSoftware';
import type { SeccionParaClaseDTO } from '../../types/clasesEnFecha';
import type { SoftwareDelCatalogoDTO, SolicitudSoftwareDTO } from '../../types/solicitudesSoftware';
import { desplegable, elegirEnDesplegable } from '../../test/desplegable';

vi.mock('../../services/clasesEnFecha', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/clasesEnFecha')>()),
  obtenerSeccionesParaClase: vi.fn(),
}));
vi.mock('../../services/solicitudesSoftware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/solicitudesSoftware')>()),
  buscarEnCatalogo: vi.fn(),
  crearSolicitud: vi.fn(),
}));

const listarSecciones = vi.mocked(obtenerSeccionesParaClase);
const buscar = vi.mocked(buscarEnCatalogo);
const crear = vi.mocked(crearSolicitud);

const seccion = (o: Partial<SeccionParaClaseDTO> = {}): SeccionParaClaseDTO => ({
  seccionId: 'sec-lab',
  codigoCurso: '202SW0805',
  nombreCurso: 'GESTIÓN DE LA CONFIGURACIÓN',
  codigoSeccion: '2-LAB',
  tipoEspacioRequerido: 'LABORATORIO',
  alumnos: 25,
  primeraFecha: '2026-08-10',
  ultimaFecha: '2026-12-10',
  franjas: [
    {
      horarioId: 'h1',
      diaSemana: 'JUEVES',
      horaInicio: '20:00',
      horaFin: '22:00',
      fechas: ['2026-12-03'],
    },
  ],
  ...o,
});

const python: SoftwareDelCatalogoDTO = {
  id: 'sw-py',
  nombre: 'Python',
  version: '3.12',
  categoria: 'LENGUAJE',
  laboratorios: 3,
};
const matlab: SoftwareDelCatalogoDTO = {
  id: 'sw-ml',
  nombre: 'MATLAB',
  version: '',
  categoria: 'SIMULACION',
  laboratorios: 0,
};

const montar = (props: { onEnviado?: () => void; onVolver?: () => void } = {}) =>
  render(
    <MemoryRouter>
      <ProveedorAvisos>
        <PedirSoftware {...props} />
      </ProveedorAvisos>
    </MemoryRouter>,
  );

const buscador = () => screen.getByRole('searchbox');

async function buscarTexto(texto: string) {
  fireEvent.change(buscador(), { target: { value: texto } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
}

describe('PedirSoftware: pedido de software del docente (DO-09)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    listarSecciones.mockResolvedValue([seccion()]);
    buscar.mockResolvedValue([python, matlab]);
  });

  it('muestra un esqueleto mientras carga las secciones', () => {
    listarSecciones.mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByText('Cargando tus secciones…')).toBeInTheDocument();
  });

  it('sin clases de laboratorio explica que no hay nada que pedir', async () => {
    listarSecciones.mockResolvedValue([seccion({ tipoEspacioRequerido: 'AULA_TEORICA' })]);
    montar();
    expect(
      await screen.findByText(/Solo las clases de laboratorio llevan programas/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('ofrece solo las secciones de laboratorio', async () => {
    listarSecciones.mockResolvedValue([
      seccion(),
      seccion({ seccionId: 'sec-teo', codigoSeccion: '2', tipoEspacioRequerido: 'AULA_TEORICA' }),
    ]);
    montar();
    await screen.findByText('¿Para qué sección?');
    fireEvent.click(desplegable('¿Para qué sección?'));
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /Laboratorio/ })).toBeInTheDocument();
  });

  it('exige al menos 2 letras para buscar', async () => {
    montar();
    await screen.findByRole('searchbox');
    await buscarTexto('P');
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe al menos 2 letras del nombre.');
    expect(buscar).not.toHaveBeenCalled();
    // Al seguir escribiendo, el error se va.
    fireEvent.change(buscador(), { target: { value: 'Py' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('buscar con Enter lista los programas con su categoría e instalación', async () => {
    montar();
    await screen.findByRole('searchbox');
    fireEvent.change(buscador(), { target: { value: ' py ' } });
    fireEvent.keyDown(buscador(), { key: 'Enter' });

    expect(await screen.findByRole('radio', { name: /Python 3\.12/ })).toBeInTheDocument();
    expect(buscar).toHaveBeenCalledWith('py');
    expect(
      screen.getByText(/Lenguaje o compilador · instalado en 3 laboratorios/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Simulación · aún no está instalado en ningún laboratorio/),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /No es ninguno de estos/ })).toBeInTheDocument();
  });

  it('pedir un programa del catálogo envía solo el id del software', async () => {
    crear.mockResolvedValue({} as SolicitudSoftwareDTO);
    const onEnviado = vi.fn();
    montar({ onEnviado });
    await screen.findByRole('searchbox');

    elegirEnDesplegable('¿Para qué sección?', /Laboratorio/);
    await buscarTexto('Python');
    fireEvent.click(await screen.findByRole('radio', { name: /Python 3\.12/ }));
    expect(screen.getByRole('radio', { name: /Python 3\.12/ })).toBeChecked();

    fireEvent.change(screen.getByLabelText(/¿Para qué lo necesitas\?/), {
      target: { value: '  Práctica 4 del curso  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir Python 3.12' }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        seccionId: 'sec-lab',
        softwareId: 'sw-py',
        justificacion: 'Práctica 4 del curso',
      }),
    );
    await waitFor(() => expect(onEnviado).toHaveBeenCalled());
    expect(
      await screen.findByText('Solicitud enviada. Coordinación la revisará.'),
    ).toBeInTheDocument();
    // El formulario vuelve a empezar.
    expect(buscador()).toHaveValue('');
  });

  it('valida la sección y la justificación antes de enviar', async () => {
    montar();
    await screen.findByRole('searchbox');
    await buscarTexto('Python');
    fireEvent.click(await screen.findByRole('radio', { name: /Python 3\.12/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Pedir Python 3.12' }));

    expect(await screen.findByText('Elige la sección para la que lo pides.')).toBeInTheDocument();
    expect(screen.getByText(/Cuéntanos para qué lo necesitas/)).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();

    // Al corregir cada campo, su error desaparece.
    elegirEnDesplegable('¿Para qué sección?', /Laboratorio/);
    expect(screen.queryByText('Elige la sección para la que lo pides.')).toBeNull();
    fireEvent.change(screen.getByLabelText(/¿Para qué lo necesitas\?/), {
      target: { value: 'Algo' },
    });
    expect(screen.queryByText(/Cuéntanos para qué lo necesitas/)).toBeNull();
  });

  it('proponer un programa nuevo pide nombre y envía versión y categoría', async () => {
    crear.mockResolvedValue({} as SolicitudSoftwareDTO);
    montar();
    await screen.findByRole('searchbox');
    elegirEnDesplegable('¿Para qué sección?', /Laboratorio/);
    await buscarTexto('Wireshark');
    fireEvent.click(await screen.findByRole('radio', { name: /No es ninguno de estos/ }));

    // El nombre arranca con lo que se buscó.
    const nombre = screen.getByLabelText('Nombre del programa');
    expect(nombre).toHaveValue('Wireshark');
    fireEvent.change(nombre, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/¿Para qué lo necesitas\?/), {
      target: { value: 'Análisis de tráfico' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Escribe el nombre del programa.')).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();

    fireEvent.change(nombre, { target: { value: ' Wireshark ' } });
    expect(screen.queryByText('Escribe el nombre del programa.')).toBeNull();
    fireEvent.change(screen.getByLabelText('Versión (opcional)'), { target: { value: ' 4.2 ' } });
    elegirEnDesplegable('Categoría (opcional)', 'Redes');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        seccionId: 'sec-lab',
        nombre: 'Wireshark',
        version: '4.2',
        categoria: 'REDES',
        justificacion: 'Análisis de tráfico',
      }),
    );
  });

  it('un programa nuevo sin versión ni categoría los omite', async () => {
    crear.mockResolvedValue({} as SolicitudSoftwareDTO);
    montar();
    await screen.findByRole('searchbox');
    elegirEnDesplegable('¿Para qué sección?', /Laboratorio/);
    fireEvent.click(screen.getByRole('button', { name: 'Pídelo' }));
    fireEvent.change(screen.getByLabelText('Nombre del programa'), {
      target: { value: 'Blender' },
    });
    fireEvent.change(screen.getByLabelText(/¿Para qué lo necesitas\?/), {
      target: { value: 'Modelado' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({
        seccionId: 'sec-lab',
        nombre: 'Blender',
        version: undefined,
        categoria: undefined,
        justificacion: 'Modelado',
      }),
    );
  });

  it('si el catálogo no tiene resultados, propone agregarlo', async () => {
    buscar.mockResolvedValue([]);
    montar();
    await screen.findByRole('searchbox');
    await buscarTexto('Zzz');
    expect(await screen.findByText('“Zzz” no está en el catálogo.')).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /Pedir que lo agreguen al catálogo/ }),
    ).toBeInTheDocument();
  });

  it('si falla la búsqueda, muestra el error', async () => {
    buscar.mockRejectedValue(new Error('sin red'));
    montar();
    await screen.findByRole('searchbox');
    await buscarTexto('Python');
    await waitFor(() => expect(buscar).toHaveBeenCalled());
    await waitFor(() =>
      expect(document.querySelector('[role="alert"], [role="status"]')).not.toBeNull(),
    );
  });

  it('si falla el envío, muestra el error y conserva lo escrito', async () => {
    crear.mockRejectedValue(new Error('No se pudo enviar'));
    const onEnviado = vi.fn();
    montar({ onEnviado });
    await screen.findByRole('searchbox');
    elegirEnDesplegable('¿Para qué sección?', /Laboratorio/);
    await buscarTexto('Python');
    fireEvent.click(await screen.findByRole('radio', { name: /Python 3\.12/ }));
    fireEvent.change(screen.getByLabelText(/¿Para qué lo necesitas\?/), {
      target: { value: 'Práctica' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir Python 3.12' }));

    await waitFor(() => expect(crear).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByLabelText(/¿Para qué lo necesitas\?/)).toHaveValue('Práctica'),
    );
    expect(onEnviado).not.toHaveBeenCalled();
  });

  it('borrar la búsqueda y Escape limpian lo que colgaba de ella', async () => {
    montar();
    await screen.findByRole('searchbox');
    await buscarTexto('Python');
    await screen.findByRole('radio', { name: /Python 3\.12/ });

    fireEvent.click(screen.getByRole('button', { name: 'Borrar la búsqueda' }));
    expect(buscador()).toHaveValue('');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Borrar la búsqueda' })).toBeNull();

    await buscarTexto('Python');
    await screen.findByRole('radio', { name: /Python 3\.12/ });
    fireEvent.keyDown(buscador(), { key: 'Escape' });
    expect(buscador()).toHaveValue('');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('vaciar el texto a mano también limpia los resultados', async () => {
    montar();
    await screen.findByRole('searchbox');
    await buscarTexto('Python');
    await screen.findByRole('radio', { name: /Python 3\.12/ });
    fireEvent.change(buscador(), { target: { value: '   ' } });
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('dentro del asistente, "Atrás" vuelve y el envío está en el pie', async () => {
    const onVolver = vi.fn();
    montar({ onVolver });
    await screen.findByRole('searchbox');
    expect(screen.getByRole('button', { name: 'Enviar solicitud' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Atrás/ }));
    expect(onVolver).toHaveBeenCalled();
  });
});
