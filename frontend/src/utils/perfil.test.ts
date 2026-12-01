import { describe, it, expect } from 'vitest';
import { PERFIL_FIXTURE, PERFIL_VACIO_FIXTURE } from '../test/fixtures/perfil';
import {
  aplicarCambios,
  aValorOpcional,
  cambiosDatosPersonales,
  esFechaNacimientoValida,
  formatearFecha,
  iniciales,
  validarDatosPersonales,
  validarFechaFinCondicion,
  valoresDatosPersonales,
} from './perfil';

const HOY = new Date('2026-10-14T12:00:00Z');

describe('formatearFecha', () => {
  it('escribe el mes con su nombre', () => {
    expect(formatearFecha('2003-04-12')).toBe('12 de abril de 2003');
    expect(formatearFecha('1999-12-01')).toBe('1 de diciembre de 1999');
  });

  it('devuelve null si no hay fecha o el formato no es válido', () => {
    expect(formatearFecha(null)).toBeNull();
    expect(formatearFecha('')).toBeNull();
    expect(formatearFecha('12/04/2003')).toBeNull();
    expect(formatearFecha('2003-13-01')).toBeNull();
  });
});

describe('iniciales', () => {
  it('toma la primera letra de las dos primeras palabras', () => {
    expect(iniciales('Ana Lucía Quispe Ramos')).toBe('AL');
    expect(iniciales('  luis   mendoza ')).toBe('LM');
  });

  it('funciona con una sola palabra y con texto vacío', () => {
    expect(iniciales('Ana')).toBe('A');
    expect(iniciales('   ')).toBe('?');
  });
});

describe('esFechaNacimientoValida', () => {
  it('acepta fechas reales del pasado', () => {
    expect(esFechaNacimientoValida('2003-04-12', HOY)).toBe(true);
    expect(esFechaNacimientoValida('2024-02-29', HOY)).toBe(true);
  });

  it.each(['2003-02-30', '2003-4-1', 'abc', '1899-12-31', '2026-10-15', '2027-01-01'])(
    'rechaza %s',
    (valor) => {
      expect(esFechaNacimientoValida(valor, HOY)).toBe(false);
    },
  );
});

describe('validarDatosPersonales', () => {
  it('vacío solo pide el DNI: la consulta pública lo usa (F-20); el resto es opcional', () => {
    expect(validarDatosPersonales({ dni: '', fechaNacimiento: '', telefono: '' }, HOY)).toEqual({
      dni: 'Escribe tu DNI.',
    });
  });

  it('acepta datos correctos', () => {
    expect(
      validarDatosPersonales(
        {
          dni: '72345678',
          fechaNacimiento: '2003-04-12',
          telefono: '+51987654321',
          direccion: 'Lima',
        },
        HOY,
      ),
    ).toEqual({});
  });

  it('marca cada campo incorrecto con su mensaje', () => {
    const errores = validarDatosPersonales(
      { dni: '1234', fechaNacimiento: '2030-01-01', telefono: '12-34', direccion: 'x'.repeat(201) },
      HOY,
    );
    expect(Object.keys(errores).sort()).toEqual([
      'direccion',
      'dni',
      'fechaNacimiento',
      'telefono',
    ]);
    expect(errores.dni).toMatch(/8 dígitos/);
  });
});

describe('conversión entre perfil y formularios', () => {
  it('convierte null en texto vacío y viceversa', () => {
    expect(valoresDatosPersonales(PERFIL_VACIO_FIXTURE.alumno)).toEqual({
      dni: '',
      fechaNacimiento: '',
      telefono: '',
      direccion: '',
    });
    expect(aValorOpcional('   ')).toBeNull();
    expect(aValorOpcional('  Lima ')).toBe('Lima');
    expect(aValorOpcional(undefined)).toBeNull();
  });

  it('arma solo la sección que se editó', () => {
    const datos = cambiosDatosPersonales({ dni: '72345678', telefono: '', direccion: ' Lima ' });
    expect(datos).toEqual({
      datosPersonales: {
        dni: '72345678',
        fechaNacimiento: null,
        telefono: null,
        direccion: 'Lima',
      },
    });
  });
});

describe('aplicarCambios', () => {
  it('actualiza los datos personales sin tocar el resto', () => {
    const nuevo = aplicarCambios(PERFIL_FIXTURE, {
      datosPersonales: {
        dni: '11111111',
        fechaNacimiento: null,
        telefono: null,
        direccion: null,
      },
    });
    expect(nuevo.alumno.dni).toBe('11111111');
    expect(nuevo.alumno.nombre).toBe(PERFIL_FIXTURE.alumno.nombre);
  });
});

describe('fecha de fin de la condición accesible (Issue 3.61)', () => {
  const HOY = new Date(2026, 10, 24);

  it('es opcional; si se escribe debe ser real y no haber pasado', () => {
    expect(validarFechaFinCondicion('', HOY)).toBeNull();
    expect(validarFechaFinCondicion('2026-11-24', HOY)).toBeNull();
    expect(validarFechaFinCondicion('2026-12-20', HOY)).toBeNull();
    expect(validarFechaFinCondicion('2026-11-23', HOY)).toContain('ya pasó');
    expect(validarFechaFinCondicion('2026-02-30', HOY)).toBe('Ingresa una fecha válida.');
  });
});
