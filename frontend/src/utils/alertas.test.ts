import { describe, expect, it } from 'vitest';
import { fraseDeAlerta } from './alertas';
import type { AsignacionAlertaDTO } from '../types/admin';

const lab = { identificador: 'Lab 01', pabellon: 'Nuevo Pabellón', piso: 2 };
const seccion = (o: Partial<AsignacionAlertaDTO> = {}): AsignacionAlertaDTO => ({
  asignacionId: 'a1',
  codigoCurso: 'MAT101',
  nombreCurso: 'Cálculo I',
  codigoSeccion: '1-LAB',
  tipoEspacioRequerido: 'LABORATORIO',
  ...o,
});

describe('fraseDeAlerta (F-15, F-16)', () => {
  it('dice qué falta, dónde y para qué sección', () => {
    const faltantes = [{ nombre: 'MATLAB', version: '2024a' }];
    expect(fraseDeAlerta('SOFTWARE', lab, [seccion({ faltantes })])).toBe(
      'Falta MATLAB 2024a en Lab 01 · Nuevo para Cálculo I · Grupo 1 · Laboratorio.',
    );
  });

  it('compara la capacidad con los matriculados', () => {
    const capacidad = { admite: 20, alumnos: 25 };
    expect(fraseDeAlerta('CAPACIDAD', lab, [seccion({ capacidad })])).toBe(
      'En Lab 01 · Nuevo caben 20 personas y Cálculo I · Grupo 1 · Laboratorio tiene 25 alumnos matriculados.',
    );
  });

  it('cuenta las secciones sin aula de un espacio deshabilitado', () => {
    expect(fraseDeAlerta('ESPACIO_DESHABILITADO', lab, [seccion(), seccion()])).toBe(
      'Espacio deshabilitado: 2 secciones sin aula.',
    );
  });
});
