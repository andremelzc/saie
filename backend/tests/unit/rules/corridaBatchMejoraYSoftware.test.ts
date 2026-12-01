import { DiaSemana, EstadoAsignacion, TipoEspacio } from '@prisma/client';
import { EspacioConexo } from '../../../src/rules/buscarBloqueContiguo';
import { ejecutarCorridaBatch } from '../../../src/rules/corridaBatch';
import { calcularHuellaEntradaSeccion } from '../../../src/rules/orquestadorAsignacion';
import { AsignacionExistenteContexto, SeccionInputMotor } from '../../../src/types/asignacion';
import { listaSoftwareInstalado, listaSoftwareRequerido } from '../../helpers/software';

const LUNES_8_10 = [{ diaSemana: DiaSemana.LUNES, horaInicio: '08:00', horaFin: '10:00' }];

function aula(id: string, aforo: number): EspacioConexo {
  return {
    id,
    identificador: id,
    tipo: TipoEspacio.AULA_TEORICA,
    pabellon: 'P',
    piso: 1,
    aforoNominal: aforo,
    pcsMalogradas: null,
    softwareInstalado: [],
  };
}

function lab(id: string, aforo: number, software: string[] = []): EspacioConexo {
  return {
    id,
    identificador: id,
    tipo: TipoEspacio.LABORATORIO,
    pabellon: 'P',
    piso: 1,
    aforoNominal: aforo,
    pcsMalogradas: 0,
    softwareInstalado: listaSoftwareInstalado(software),
  };
}

function seccion(
  id: string,
  alumnos: number,
  extra: Partial<SeccionInputMotor> = {},
): SeccionInputMotor {
  return {
    id,
    cursoId: `curso-${id}`,
    codigoSeccion: id,
    periodo: '2026-2',
    tipoEspacioRequerido: TipoEspacio.AULA_TEORICA,
    alumnosMatriculados: alumnos,
    movilidadReducida: false,
    softwareRequerido: [],
    horarios: LUNES_8_10,
    ...extra,
  };
}

function previa(
  s: SeccionInputMotor,
  espacioIds: string[],
  estado: EstadoAsignacion = EstadoAsignacion.VIGENTE,
  extra: Partial<AsignacionExistenteContexto> = {},
): AsignacionExistenteContexto {
  return {
    id: `prev-${s.id}`,
    seccionId: s.id,
    estado,
    espacioIds,
    horarios: s.horarios,
    huellaEntrada: calcularHuellaEntradaSeccion(s),
    ...extra,
  };
}

describe('Corrida batch: mejora de una asignación conservada (F-21)', () => {
  it('reemplaza una asignación de dos aulas por un aula grande libre y cuenta como asignada nueva', () => {
    const s = seccion('S1', 60);
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [s],
      todosLosEspacios: [aula('A1', 30), aula('A2', 30), aula('GRANDE', 70)],
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [previa(s, ['A1', 'A2'])],
    });

    const r = resultado.resultados[0];
    expect(r.estado).toBe(EstadoAsignacion.VIGENTE);
    expect(r.espacioIds).toEqual(['GRANDE']);
    expect(r.mejora).toEqual({ espacioIdsAnteriores: ['A1', 'A2'] });
    expect(r.conservadaPorIdempotencia).toBeUndefined();
    expect(r.huellaEntrada).toBe(calcularHuellaEntradaSeccion(s));
    expect(resultado.asignadas).toBe(1);
    expect(resultado.conservadas).toBe(0);
    expect(resultado.desglosePorTipoEspacio[TipoEspacio.AULA_TEORICA]).toEqual({
      total: 1,
      asignadas: 1,
      escaladas: 0,
      conservadas: 0,
    });
  });

  it('sin un bloque con menos espacios, conserva la asignación de varias aulas', () => {
    const s = seccion('S1', 60);
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [s],
      todosLosEspacios: [aula('A1', 30), aula('A2', 30)],
      obtenerVecinosContiguos: (id) => (id === 'A1' ? ['A2'] : ['A1']),
      asignacionesPrevias: [previa(s, ['A1', 'A2'])],
    });

    const r = resultado.resultados[0];
    expect(r.espacioIds).toEqual(['A1', 'A2']);
    expect(r.conservadaPorIdempotencia).toBe(true);
    expect(r.mejora).toBeUndefined();
    expect(resultado.conservadas).toBe(1);
  });

  it('una sección paralela del mismo curso toma como referencia la nueva ubicación mejorada', () => {
    const s1 = seccion('S1', 60, { cursoId: 'curso-comun' });
    const s2 = seccion('S2', 20, {
      cursoId: 'curso-comun',
      horarios: [{ diaSemana: DiaSemana.MARTES, horaInicio: '08:00', horaFin: '10:00' }],
    });
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [s1, s2],
      todosLosEspacios: [aula('A1', 30), aula('A2', 30), aula('GRANDE', 70), aula('C', 25)],
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [previa(s1, ['A1', 'A2'])],
    });

    expect(resultado.resultados.find((r) => r.seccionId === 'S1')!.espacioIds).toEqual(['GRANDE']);
    expect(resultado.resultados.find((r) => r.seccionId === 'S2')!.estado).toBe(
      EstadoAsignacion.VIGENTE,
    );
    expect(resultado.asignadas).toBe(2);
  });
});

describe('Corrida batch: software escaso reubica al ocupante del laboratorio', () => {
  const python = listaSoftwareRequerido(['Python 3.12']);
  // L1 (con Python) es el más justo para Z; Y (Python) quedaría sin laboratorio.
  const labs = [lab('L1', 30, ['Python 3.12']), lab('L2', 60)];

  function escenario() {
    const z = seccion('Z', 30, {
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      movilidadReducida: true,
    });
    const y = seccion('Y', 20, {
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      softwareRequerido: python,
    });
    return { z, y };
  }

  it('la sección con software toma L1 y el ocupante se muda a otro laboratorio', () => {
    const { z, y } = escenario();
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [z, y],
      todosLosEspacios: labs,
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [
        previa(z, ['L1'], EstadoAsignacion.VIGENTE, { huellaEntrada: 'vieja' }),
      ],
    });

    const rY = resultado.resultados.find((r) => r.seccionId === 'Y')!;
    const rZ = resultado.resultados.find((r) => r.seccionId === 'Z')!;
    expect(rY.estado).toBe(EstadoAsignacion.VIGENTE);
    expect(rY.espacioIds).toEqual(['L1']);
    expect(rZ.estado).toBe(EstadoAsignacion.VIGENTE);
    expect(rZ.espacioIds).toEqual(['L2']);
    expect(rZ.reubicadaPara).toEqual({
      seccionId: 'Y',
      codigoSeccion: 'Y',
      espacioIdsAnteriores: ['L1'],
    });
    expect(resultado.asignadas).toBe(2);
    expect(resultado.escaladas).toBe(0);
    expect(resultado.desglosePorTipoEspacio[TipoEspacio.LABORATORIO]).toEqual({
      total: 2,
      asignadas: 2,
      escaladas: 0,
      conservadas: 0,
    });
  });

  it('si el ocupante no cabe en otro laboratorio, la sección queda escalada y no se mueve a nadie', () => {
    const { z, y } = escenario();
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [z, y],
      todosLosEspacios: [lab('L1', 30, ['Python 3.12']), lab('L2', 10)],
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [
        previa(z, ['L1'], EstadoAsignacion.VIGENTE, { huellaEntrada: 'vieja' }),
      ],
    });

    const rY = resultado.resultados.find((r) => r.seccionId === 'Y')!;
    const rZ = resultado.resultados.find((r) => r.seccionId === 'Z')!;
    expect(rZ.espacioIds).toEqual(['L1']);
    expect(rZ.reubicadaPara).toBeUndefined();
    expect(rY.estado).toBe(EstadoAsignacion.ESCALADA);
    expect(resultado.escaladas).toBe(1);
  });

  it('descuenta las conservadas por idempotencia de la escalada y del ocupante al reubicar', () => {
    const { z, y } = escenario();
    // Corrida sin el segundo laboratorio útil: Y queda escalada y se obtiene su motivo real.
    const sinSalida = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [z, y],
      todosLosEspacios: [lab('L1', 30, ['Python 3.12']), lab('L2', 10)],
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [previa(z, ['L1'])],
    });
    const escaladaY = sinSalida.resultados.find((r) => r.seccionId === 'Y')!;
    expect(escaladaY.estado).toBe(EstadoAsignacion.ESCALADA);

    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [z, y],
      todosLosEspacios: labs,
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [
        previa(z, ['L1']),
        previa(y, [], EstadoAsignacion.ESCALADA, {
          motivoEscalamiento: escaladaY.motivoEscalamiento,
        }),
      ],
    });

    const rY = resultado.resultados.find((r) => r.seccionId === 'Y')!;
    const rZ = resultado.resultados.find((r) => r.seccionId === 'Z')!;
    expect(rY.espacioIds).toEqual(['L1']);
    expect(rZ.espacioIds).toEqual(['L2']);
    expect(rZ.conservadaPorIdempotencia).toBeUndefined();
    expect(resultado.conservadas).toBe(0);
    expect(resultado.desglosePorTipoEspacio[TipoEspacio.LABORATORIO].conservadas).toBe(0);
  });

  it('con dos ocupantes en franjas distintas, mover a uno solo no basta y la sección sigue escalada', () => {
    const martes = [{ diaSemana: DiaSemana.MARTES, horaInicio: '08:00', horaFin: '10:00' }];
    const z = seccion('Z', 30, {
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      movilidadReducida: true,
    });
    const w = seccion('W', 25, {
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      movilidadReducida: true,
      horarios: martes,
    });
    const y = seccion('Y', 20, {
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      softwareRequerido: python,
      horarios: [...LUNES_8_10, ...martes],
    });
    const vieja = { huellaEntrada: 'vieja' };
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [z, w, y],
      todosLosEspacios: labs,
      obtenerVecinosContiguos: () => [],
      asignacionesPrevias: [
        previa(z, ['L1'], EstadoAsignacion.VIGENTE, vieja),
        previa(w, ['L1'], EstadoAsignacion.VIGENTE, vieja),
      ],
    });

    // Mover a uno solo no libera el laboratorio en las dos franjas: nadie se reubica.
    const rY = resultado.resultados.find((r) => r.seccionId === 'Y')!;
    expect(rY.estado).toBe(EstadoAsignacion.ESCALADA);
    expect(resultado.resultados.filter((r) => r.reubicadaPara)).toHaveLength(0);
  });

  it('una sección escalada sin horarios no intenta reubicar a nadie', () => {
    const { z } = escenario();
    const y = seccion('Y', 20, {
      tipoEspacioRequerido: TipoEspacio.LABORATORIO,
      softwareRequerido: python,
      horarios: [],
    });
    const resultado = ejecutarCorridaBatch({
      periodo: '2026-2',
      secciones: [z, y],
      todosLosEspacios: labs,
      obtenerVecinosContiguos: () => [],
    });
    const rZ = resultado.resultados.find((r) => r.seccionId === 'Z')!;
    expect(rZ.reubicadaPara).toBeUndefined();
  });
});
