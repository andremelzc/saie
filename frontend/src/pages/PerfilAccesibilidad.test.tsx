import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EstadoPedido, ResultadoPiso1 } from '../components/accesibilidad/BloqueAccesibilidad';
import type {
  ClasePiso1DTO,
  EstadoAccesibilidadDTO,
  EstadoPersonalAccesibilidadDTO,
} from '../types/accesibilidad';

const base: EstadoAccesibilidadDTO = {
  estado: 'PENDIENTE',
  fechaSolicitud: '2026-11-20T15:00:00Z',
  fechaResolucion: null,
  motivoRechazo: null,
};

const datos = (
  solicitud: EstadoAccesibilidadDTO | null,
  aprobada = false,
): EstadoPersonalAccesibilidadDTO => ({ aprobada, vigenteHasta: null, solicitud });

describe('Estado del pedido de accesibilidad en el perfil (Issue 3.60, ES-07)', () => {
  it('sin pedido no muestra nada', () => {
    const { container } = render(<EstadoPedido datos={datos(null)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('pendiente: avisa que Coordinación la revisa y que las aulas no cambian aún', () => {
    render(<EstadoPedido datos={datos(base)} />);
    expect(screen.getByRole('status')).toHaveTextContent(/Pendiente/);
    expect(screen.getByRole('status')).toHaveTextContent(/tus aulas no\s+cambian/);
  });

  it('rechazada: muestra el motivo sin anunciarse como alerta', () => {
    render(
      <EstadoPedido
        datos={datos({ ...base, estado: 'RECHAZADA', motivoRechazo: 'Falta confirmar' })}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/No aprobada.*Falta confirmar/);
  });
});

describe('Resultado clase por clase (ES-07, AC-07)', () => {
  const clase = (nombreCurso: string, piso: number): ClasePiso1DTO => ({
    seccionId: nombreCurso,
    codigoCurso: 'X',
    nombreCurso,
    codigoSeccion: '1',
    tipoEspacioRequerido: 'AULA_TEORICA',
    docenteNombre: null,
    diaSemana: 'JUEVES',
    horaInicio: '08:00',
    horaFin: '10:00',
    estadoAsignacion: 'VIGENTE',
    espacios: [
      {
        id: nombreCurso,
        identificador: `Aula ${piso}01`,
        tipo: 'AULA_TEORICA',
        pabellon: 'Nuevo Pabellón',
        piso,
      },
    ],
    enPiso1: piso === 1,
  });

  it('cuenta las que quedaron abajo y nombra las que siguen arriba', () => {
    render(<ResultadoPiso1 clases={[clase('Cálculo', 1), clase('Redes', 3)]} />);
    expect(screen.getByText(/1 de tus 2 clases de la semana quedó en el piso 1/)).toBeVisible();
    expect(screen.getByRole('listitem')).toHaveTextContent(/Redes.*Aula 301.*piso 3/);
    expect(screen.queryByText(/Cálculo/)).toBeNull();
  });
});
