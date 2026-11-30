import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import ClavesAdminPage from './ClavesAdminPage';
import AltaAlumnoPage from './AltaAlumnoPage';
import AltaDocentePage from './AltaDocentePage';
import { RUTAS, rutaDatosAcademicos } from '../../config/rutas';

const auth = vi.hoisted(() => ({ rol: 'COORDINACION_ACADEMICA' }));

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { token: 't', rol: auth.rol, debeCambiarClave: false } }),
}));

/** Muestra la dirección a la que llegó la redirección. */
const Destino = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="destino">{`${pathname}${search}`}</p>;
};

const montar = (pagina: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={['/origen']}>
      <Routes>
        <Route path="/origen" element={pagina} />
        <Route path="*" element={<Destino />} />
      </Routes>
    </MemoryRouter>,
  );

/**
 * E-02 y E-03: «Claves y contraseñas» y las altas sueltas ya no son pantallas propias. Cambiar la
 * clave propia va en el menú de la cuenta; restablecer la de otro y dar de alta, en «Datos
 * académicos». Las rutas antiguas se conservan para los enlaces guardados y solo redirigen.
 */
describe('Rutas antiguas de claves y altas (E-02, E-03)', () => {
  beforeEach(() => {
    auth.rol = 'COORDINACION_ACADEMICA';
  });

  it('Coordinación pasa de «Claves» a los docentes de Datos académicos', () => {
    montar(<ClavesAdminPage />);
    expect(screen.getByTestId('destino')).toHaveTextContent(rutaDatosAcademicos('docentes'));
  });

  it('Jefatura pasa de «Claves» a cambiar su propia clave', () => {
    auth.rol = 'JEFATURA_LABORATORIOS';
    montar(<ClavesAdminPage />);
    expect(screen.getByTestId('destino')).toHaveTextContent(RUTAS.cambiarClave);
  });

  it('las altas sueltas abren el formulario dentro de su lista', () => {
    montar(<AltaAlumnoPage />);
    expect(screen.getByTestId('destino')).toHaveTextContent(
      rutaDatosAcademicos('alumnos', { nuevo: true }),
    );
  });

  it('el alta de docentes también', () => {
    montar(<AltaDocentePage />);
    expect(screen.getByTestId('destino')).toHaveTextContent(
      rutaDatosAcademicos('docentes', { nuevo: true }),
    );
  });
});
