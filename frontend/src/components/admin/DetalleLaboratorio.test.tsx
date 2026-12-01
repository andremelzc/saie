import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DetalleLaboratorio } from './DetalleLaboratorio';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import { obtenerDetalleLaboratorio } from '../../services/admin';
import * as horario from '../../utils/horario';
import type { DetalleLaboratorioDTO } from '../../types/admin';

vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  obtenerDetalleLaboratorio: vi.fn(),
}));

const detalle = vi.mocked(obtenerDetalleLaboratorio);

const clase = (
  diaSemana: string,
  horaInicio: string,
  horaFin: string,
  nombreCurso = 'BASES DE DATOS',
) =>
  ({
    diaSemana,
    horaInicio,
    horaFin,
    seccionId: `${diaSemana}-${horaInicio}`,
    codigoCurso: '202SW0805',
    nombreCurso,
    codigoSeccion: '1-LAB',
    docente: 'ROJAS PEREZ, MARIA',
    alumnos: 30,
  }) as DetalleLaboratorioDTO['horario'][number];

const incidencia = (
  id: string,
  tipo: DetalleLaboratorioDTO['incidencias'][number]['tipo'],
  estado: DetalleLaboratorioDTO['incidencias'][number]['estado'] = 'PENDIENTE',
) =>
  ({
    id,
    identificadorSeguimiento: id,
    tipo,
    prioridad: 'MEDIA',
    estado,
    descripcion: 'x',
    fechaReporte: '2026-11-20T10:00:00.000Z',
    fechaCierre: null,
    comentarioCierre: null,
    docente: 'ROJAS PEREZ, MARIA',
  }) as DetalleLaboratorioDTO['incidencias'][number];

const lab = (o: Partial<DetalleLaboratorioDTO> = {}): DetalleLaboratorioDTO => ({
  id: 'lab-1',
  identificador: 'Lab 101',
  pabellon: 'Antiguo',
  piso: 1,
  aforoNominal: 40,
  pcsMalogradas: 0,
  aforoReal: 40,
  habilitado: true,
  asignable: true,
  periodo: '2026-2',
  software: [],
  horario: [],
  incidencias: [],
  historial: [],
  ...o,
});

const montar = (props: Partial<React.ComponentProps<typeof DetalleLaboratorio>> = {}) =>
  render(
    <MemoryRouter>
      <DetalleLaboratorio laboratorioId="lab-1" puedeEditar {...props} />
    </MemoryRouter>,
  );

/** Lunes 7 de diciembre de 2026, 10:30. */
const lunes = (hora: number, minutos = 30) =>
  vi.spyOn(horario, 'fechaActual').mockReturnValue(new Date(2026, 11, 7, hora, minutos));

describe('DetalleLaboratorio (J-11)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vaciarCacheCarga();
    detalle.mockResolvedValue(lab());
    lunes(10);
  });

  it('muestra un esqueleto mientras carga', () => {
    detalle.mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByText('Cargando el laboratorio…')).toBeInTheDocument();
  });

  it('si falla muestra el error con “Reintentar”', async () => {
    detalle.mockRejectedValue(new Error('falló'));
    montar();
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });

  describe('ficha', () => {
    it('sin clases en el periodo dice que está libre y no ofrece “Para entrar”', async () => {
      montar();
      expect(await screen.findByText('Libre: no tiene clases en el periodo.')).toBeInTheDocument();
      expect(screen.getByText('40 de 40')).toBeInTheDocument();
      expect(screen.queryByText('Para entrar')).toBeNull();
      expect(screen.queryByText(/por atender/i)).toBeNull();
    });

    it('si la fila trae la clase de ahora, la muestra en lugar de calcularla', async () => {
      montar({ ahora: { clase: 'BASES DE DATOS', detalle: 'ROJAS PEREZ · hasta las 12:00' } });
      expect(await screen.findByText('BASES DE DATOS')).toBeInTheDocument();
      expect(screen.getByText('ROJAS PEREZ · hasta las 12:00')).toBeInTheDocument();
    });

    it('con clase en curso dice hasta qué hora', async () => {
      detalle.mockResolvedValue(lab({ horario: [clase('LUNES', '09:00', '12:00')] }));
      montar();
      expect(await screen.findByText(/Ahora tiene clase, hasta las/)).toBeInTheDocument();
    });

    it('entre clases dice cuál es la próxima de hoy', async () => {
      detalle.mockResolvedValue(
        lab({ horario: [clase('LUNES', '14:00', '16:00'), clase('LUNES', '12:00', '13:00')] }),
      );
      montar();
      expect(await screen.findByText(/Libre ahora\. Próxima clase hoy:/)).toBeInTheDocument();
    });

    it('sin más clases hoy dice que está libre el resto del día y lista los días sin clases', async () => {
      detalle.mockResolvedValue(
        lab({ horario: [clase('LUNES', '08:00', '09:00'), clase('MARTES', '08:00', '09:00')] }),
      );
      montar();
      expect(await screen.findByText('Libre por el resto del día.')).toBeInTheDocument();
      expect(screen.getByText('Para entrar')).toBeInTheDocument();
      expect(
        screen.getByText(/Sin clases el miércoles, jueves, viernes y sábado\./),
      ).toBeInTheDocument();
    });

    it('si tiene clases todos los días no muestra “Para entrar”', async () => {
      detalle.mockResolvedValue(
        lab({
          horario: ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'].map((d) =>
            clase(d, '08:00', '09:00'),
          ),
        }),
      );
      montar();
      await screen.findByText('Libre por el resto del día.');
      expect(screen.queryByText('Para entrar')).toBeNull();
    });
  });

  describe('lo que hay que atender', () => {
    it('un laboratorio fuera de servicio lo dice', async () => {
      detalle.mockResolvedValue(lab({ habilitado: false }));
      montar();
      expect(
        await screen.findByText('Está fuera de servicio: no recibe clases.'),
      ).toBeInTheDocument();
      expect(screen.getByText('Por atender')).toBeInTheDocument();
    });

    it('uno que el motor no asigna lo dice', async () => {
      detalle.mockResolvedValue(lab({ asignable: false }));
      montar();
      expect(
        await screen.findByText('No recibe clases: el motor no lo asigna.'),
      ).toBeInTheDocument();
    });

    it('con PCs malogradas dice cuántos alumnos entran', async () => {
      detalle.mockResolvedValue(lab({ pcsMalogradas: 5, aforoReal: 35 }));
      montar();
      expect(
        await screen.findByText('5 PCs fuera de servicio: entran 35 alumnos.'),
      ).toBeInTheDocument();
      expect(screen.getByText(/35 de 40 · 5 malogradas/)).toBeInTheDocument();
    });

    it('una sola PC malograda usa el singular', async () => {
      detalle.mockResolvedValue(lab({ pcsMalogradas: 1, aforoReal: 39 }));
      montar();
      expect(
        await screen.findByText('1 PC fuera de servicio: entran 39 alumnos.'),
      ).toBeInTheDocument();
    });

    it('lista las incidencias pendientes por tipo y deja atenderlas a quien edita', async () => {
      detalle.mockResolvedValue(
        lab({
          incidencias: [
            incidencia('i1', 'EQUIPO_NO_OPERATIVO'),
            incidencia('i2', 'SOFTWARE_FALTANTE'),
            incidencia('i3', 'OTRO', 'RESUELTA'),
          ],
        }),
      );
      montar();
      expect(await screen.findByText(/2 incidencias sin atender/)).toBeInTheDocument();
      expect(screen.getByText(/equipo que no funciona, falta software/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Atender' })).toBeInTheDocument();
    });

    it('sin permiso de edición no ofrece “Atender”', async () => {
      detalle.mockResolvedValue(lab({ incidencias: [incidencia('i1', 'OTRO')] }));
      montar({ puedeEditar: false });
      expect(await screen.findByText(/1 incidencia sin atender/)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Atender' })).toBeNull();
    });

    it('las alertas muestran las tres primeras secciones y cuentan el resto', async () => {
      montar({
        alertas: [
          { titulo: 'Falta Docker', secciones: ['Sec A', 'Sec B', 'Sec C', 'Sec D', 'Sec E'] },
          { titulo: 'Sin secciones', secciones: [] },
        ],
      });
      expect(await screen.findByText('2 cosas por atender')).toBeInTheDocument();
      expect(screen.getByText('Falta Docker')).toBeInTheDocument();
      expect(screen.getByText('Sec C')).toBeInTheDocument();
      expect(screen.queryByText('Sec D')).toBeNull();
      expect(screen.getByText('y 2 más')).toBeInTheDocument();
      expect(screen.getByText('Sin secciones')).toBeInTheDocument();
    });
  });

  describe('software y acciones', () => {
    it('sin programas lo dice', async () => {
      montar();
      expect(await screen.findByText('Software instalado (0 programas)')).toBeInTheDocument();
      expect(screen.getByText('Ningún programa registrado.')).toBeInTheDocument();
    });

    it('lista los programas con su versión cuando la tienen', async () => {
      detalle.mockResolvedValue(
        lab({
          software: [
            { id: 's1', nombre: 'Docker', version: '24.0', categoria: 'X' },
            { id: 's2', nombre: 'Git', version: '', categoria: 'X' },
          ],
        }),
      );
      montar();
      expect(await screen.findByText('Software instalado (2 programas)')).toBeInTheDocument();
      expect(screen.getByText('24.0')).toBeInTheDocument();
      expect(screen.getByText('Git')).toBeInTheDocument();
    });

    it('muestra las acciones del pie solo si las recibe', async () => {
      montar({ acciones: <button type="button">Editar laboratorio</button> });
      expect(await screen.findByRole('button', { name: 'Editar laboratorio' })).toBeInTheDocument();
    });
  });
});
