import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import SolicitudesSoftwareDocentePage from './SolicitudesSoftwareDocentePage';
import { RUTAS } from '../../config/rutas';

/** Muestra la dirección a la que llegó la redirección. */
const Destino = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="destino">{`${pathname}${search}`}</p>;
};

/**
 * DO-06 y DO-09: el pedido de software se hace desde «Mis solicitudes», con la sección y la
 * búsqueda en el catálogo. La ruta antigua se conserva para los enlaces guardados.
 */
describe('Solicitudes de software — docente (DO-06, DO-09)', () => {
  it('la ruta antigua abre el pedido de software en «Mis solicitudes»', () => {
    render(
      <MemoryRouter initialEntries={['/origen']}>
        <Routes>
          <Route path="/origen" element={<SolicitudesSoftwareDocentePage />} />
          <Route path="*" element={<Destino />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('destino')).toHaveTextContent(
      `${RUTAS.solicitudesDocente}?nueva=software`,
    );
  });
});
