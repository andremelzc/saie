/**
 * Cobertura de los helpers de historial (L-05: reemplazadas, veredictos, decisiones y corridas del
 * registro de actividad) y de alertas (consecuencia, título y problema de cada sección afectada).
 */
import { describe, expect, it } from 'vitest';
import {
  agruparRegistrosPorCorrida,
  insigniaDecision,
  insigniaVeredicto,
  plegarReemplazadas,
  veredictoDeRegistro,
} from './historial';
import {
  afectadaSigueMal,
  consecuenciaDeAlerta,
  nombreAfectada,
  problemaDeAfectada,
  textoProgramas,
  tituloDeAlerta,
} from './alertas';
import type {
  AsignacionAlertaDTO,
  HistorialAsignacionDTO,
  RegistroAuditoriaDTO,
} from '../types/admin';

const asignacion = (seccionId: string, estado: string, id = `${seccionId}-${estado}`) =>
  ({ id, seccionId, estado }) as unknown as HistorialAsignacionDTO;

const registro = (o: Record<string, unknown>) =>
  ({
    id: 'r',
    tipoEvento: 'ASIGNACION',
    detalle: '',
    corridaId: null,
    fechaHora: '2026-11-20T10:00:00Z',
    ...o,
  }) as unknown as RegistroAuditoriaDTO;

describe('plegarReemplazadas', () => {
  it('una sección con una sola asignación no tiene reemplazadas', () => {
    const filas = plegarReemplazadas([asignacion('s1', 'VIGENTE')]);
    expect(filas).toHaveLength(1);
    expect(filas[0].reemplazadas).toEqual([]);
  });

  it('la histórica queda plegada bajo la vigente, aunque llegue primero', () => {
    const vieja = asignacion('s1', 'HISTORICA', 'vieja');
    const vigente = asignacion('s1', 'VIGENTE', 'vigente');
    const [fila] = plegarReemplazadas([vieja, vigente]);
    expect(fila.principal.id).toBe('vigente');
    expect(fila.reemplazadas.map((a) => a.id)).toEqual(['vieja']);
  });

  it('si la vigente llega primero, las demás se agregan debajo en el orden recibido', () => {
    const [fila] = plegarReemplazadas([
      asignacion('s1', 'VIGENTE', 'v'),
      asignacion('s1', 'HISTORICA', 'h1'),
      asignacion('s1', 'HISTORICA', 'h2'),
    ]);
    expect(fila.principal.id).toBe('v');
    expect(fila.reemplazadas.map((a) => a.id)).toEqual(['h1', 'h2']);
  });

  it('si solo hay históricas, la principal es la más reciente (la primera recibida)', () => {
    const [fila] = plegarReemplazadas([
      asignacion('s1', 'HISTORICA', 'nueva'),
      asignacion('s1', 'HISTORICA', 'vieja'),
    ]);
    expect(fila.principal.id).toBe('nueva');
    expect(fila.reemplazadas.map((a) => a.id)).toEqual(['vieja']);
  });

  it('cada sección aparece una vez y se conserva el orden recibido', () => {
    const filas = plegarReemplazadas([
      asignacion('s2', 'VIGENTE'),
      asignacion('s1', 'ESCALADA'),
      asignacion('s2', 'HISTORICA'),
    ]);
    expect(filas.map((f) => f.principal.seccionId)).toEqual(['s2', 's1']);
  });
});

describe('insigniaVeredicto', () => {
  it('una comprobación conforme es verde', () => {
    expect(insigniaVeredicto({ conforme: true, incumplimientos: 0 })).toEqual({
      etiqueta: 'Comprobación correcta',
      tono: 'exito',
    });
  });

  it('con incumplimientos es roja y cuenta en singular o plural', () => {
    expect(insigniaVeredicto({ conforme: false, incumplimientos: 1 })).toEqual({
      etiqueta: 'Comprobación con 1 incumplimiento',
      tono: 'peligro',
    });
    expect(insigniaVeredicto({ conforme: false, incumplimientos: 3 }).etiqueta).toBe(
      'Comprobación con 3 incumplimientos',
    );
  });
});

describe('insigniaDecision', () => {
  it('un asiento que no es una decisión no lleva insignia', () => {
    expect(insigniaDecision(registro({ tipoEvento: 'ASIGNACION' }))).toBeNull();
  });

  it('la decisión de instalación tampoco lleva insignia', () => {
    expect(insigniaDecision(registro({ tipoEvento: 'DECISION_INSTALACION' }))).toBeNull();
  });

  it.each([
    ['Se aprobó la solicitud: aprobada', 'aprobado', 'exito'],
    ['La solicitud fue rechazada por falta de cupo', 'rechazado', 'advertencia'],
    ['La clase quedó anulada', 'anulada', 'advertencia'],
  ])('según el detalle (%s) dice «%s»', (detalle, palabra, tono) => {
    const r = insigniaDecision(registro({ tipoEvento: 'DECISION_SOFTWARE', detalle }));
    expect(r?.etiqueta.endsWith(` ${palabra}`)).toBe(true);
    expect(r?.tono).toBe(tono);
  });

  it('una decisión sin palabra clave en el detalle no lleva insignia', () => {
    expect(
      insigniaDecision(registro({ tipoEvento: 'DECISION_SOFTWARE', detalle: 'Cambio registrado' })),
    ).toBeNull();
  });
});

describe('veredictoDeRegistro', () => {
  it('un asiento que no es una comprobación no tiene veredicto', () => {
    expect(veredictoDeRegistro(registro({ tipoEvento: 'ASIGNACION' }))).toBeNull();
  });

  it('“Verificación conforme” es un veredicto correcto, con o sin tilde', () => {
    for (const detalle of ['Verificación conforme', 'verificacion conforme: todo bien']) {
      expect(veredictoDeRegistro(registro({ tipoEvento: 'VERIFICACION', detalle }))).toEqual({
        conforme: true,
        incumplimientos: 0,
      });
    }
  });

  it('“Verificación con N incumplimientos” trae la cifra', () => {
    expect(
      veredictoDeRegistro(
        registro({ tipoEvento: 'VERIFICACION', detalle: ' Verificación con 4 incumplimientos' }),
      ),
    ).toEqual({ conforme: false, incumplimientos: 4 });
  });

  it('un texto que no dice la cifra se cuenta como cero incumplimientos, pero no conforme', () => {
    expect(
      veredictoDeRegistro(registro({ tipoEvento: 'VERIFICACION', detalle: 'Algo raro' })),
    ).toEqual({ conforme: false, incumplimientos: 0 });
  });
});

describe('agruparRegistrosPorCorrida', () => {
  it('los asientos sin corrida quedan sueltos y en su orden', () => {
    const a = registro({ id: 'a' });
    const b = registro({ id: 'b' });
    expect(agruparRegistrosPorCorrida([a, b])).toEqual([
      { tipo: 'registro', registro: a },
      { tipo: 'registro', registro: b },
    ]);
  });

  it('los de una corrida forman un bloque donde aparece su primera fila', () => {
    const suelto = registro({ id: 'x' });
    const entradas = agruparRegistrosPorCorrida([
      registro({
        id: '1',
        corridaId: 'c1',
        tipoEvento: 'ASIGNACION',
        fechaHora: '2026-11-20T10:00:00Z',
      }),
      suelto,
      registro({
        id: '2',
        corridaId: 'c1',
        tipoEvento: 'ESCALAMIENTO',
        fechaHora: '2026-11-20T10:05:00Z',
      }),
      registro({
        id: '3',
        corridaId: 'c1',
        tipoEvento: 'ASIGNACION',
        fechaHora: '2026-11-20T09:00:00Z',
      }),
    ]);
    expect(entradas.map((e) => e.tipo)).toEqual(['corrida', 'registro']);
    const bloque = entradas[0];
    if (bloque.tipo !== 'corrida') throw new Error('debía ser una corrida');
    expect(bloque.registros.map((r) => r.id)).toEqual(['1', '2', '3']);
    expect(bloque.asignadas).toBe(2);
    expect(bloque.enRevision).toBe(1);
    // La fecha del bloque es la del asiento más reciente.
    expect(bloque.fecha).toBe('2026-11-20T10:05:00Z');
  });

  it('el asiento de comprobación va aparte, y solo cuenta el primero', () => {
    const primera = registro({ id: 'v1', corridaId: 'c1', tipoEvento: 'VERIFICACION' });
    const segunda = registro({ id: 'v2', corridaId: 'c1', tipoEvento: 'VERIFICACION' });
    const [bloque] = agruparRegistrosPorCorrida([primera, segunda]);
    if (bloque.tipo !== 'corrida') throw new Error('debía ser una corrida');
    expect(bloque.comprobacion).toBe(primera);
    expect(bloque.registros).toEqual([]);
  });

  it('corridas distintas forman bloques distintos', () => {
    const entradas = agruparRegistrosPorCorrida([
      registro({ corridaId: 'c1' }),
      registro({ corridaId: 'c2' }),
    ]);
    expect(entradas).toHaveLength(2);
  });
});

describe('alertas', () => {
  const afectada = (o: Record<string, unknown> = {}) =>
    ({
      seccionId: 's1',
      codigoCurso: 'IS101',
      nombreCurso: 'ALGORITMOS',
      codigoSeccion: '1',
      tipoEspacioRequerido: 'AULA_TEORICA',
      ...o,
    }) as unknown as AsignacionAlertaDTO;
  const espacio = { identificador: 'Lab 01', pabellon: 'Nuevo', piso: 3 };

  describe('consecuenciaDeAlerta', () => {
    it('sin secciones afectadas dice que nadie tiene clase ahí', () => {
      expect(consecuenciaDeAlerta('SOFTWARE', espacio, [])).toMatch(
        /Ninguna sección tiene clase en/,
      );
    });

    it('software: singular y plural', () => {
      expect(consecuenciaDeAlerta('SOFTWARE', espacio, [afectada()])).toMatch(
        /da clase en .* sin el software que pide\.$/,
      );
      expect(consecuenciaDeAlerta('SOFTWARE', espacio, [afectada(), afectada()])).toMatch(
        /^2 secciones dan clase en .* sin el software que piden\.$/,
      );
    });

    it('capacidad: cuenta cuántos alumnos no caben cuando una sola no alcanza', () => {
      const una = afectada({ capacidad: { admite: 30, alumnos: 38 } });
      expect(consecuenciaDeAlerta('CAPACIDAD', espacio, [una])).toMatch(
        /^8 alumnos de .* no caben en /,
      );
      const solo1 = afectada({ capacidad: { admite: 30, alumnos: 31 } });
      expect(consecuenciaDeAlerta('CAPACIDAD', espacio, [solo1])).toMatch(
        /^1 alumno de .* no cabe en /,
      );
    });

    it('capacidad sin datos de cupo usa la frase general', () => {
      expect(consecuenciaDeAlerta('CAPACIDAD', espacio, [afectada()])).toMatch(/ no cabe en /);
      expect(consecuenciaDeAlerta('CAPACIDAD', espacio, [afectada(), afectada()])).toMatch(
        /^2 secciones no caben en /,
      );
    });

    it('espacio deshabilitado y accesibilidad', () => {
      expect(consecuenciaDeAlerta('ESPACIO_DESHABILITADO', espacio, [afectada()])).toMatch(
        /tiene clase en .*, que está deshabilitado\.$/,
      );
      expect(
        consecuenciaDeAlerta('ESPACIO_DESHABILITADO', espacio, [afectada(), afectada()]),
      ).toMatch(/tienen clase en/);
      expect(consecuenciaDeAlerta('ACCESIBILIDAD', espacio, [afectada()])).toMatch(
        /^Alumnos con movilidad reducida tienen clase en el piso 3, en /,
      );
    });
  });

  describe('tituloDeAlerta', () => {
    it('sin secciones dice que ninguna tiene clase aquí', () => {
      expect(tituloDeAlerta('SOFTWARE')).toBe('Ninguna sección tiene clase aquí por ahora.');
    });

    it('software', () => {
      expect(tituloDeAlerta('SOFTWARE', [afectada()])).toBe(
        '1 sección da clase sin el software que pide.',
      );
      expect(tituloDeAlerta('SOFTWARE', [afectada(), afectada()])).toBe(
        '2 secciones dan clase sin el software que piden.',
      );
    });

    it('capacidad suma los alumnos que no caben, o cuenta secciones si no hay cupo', () => {
      expect(
        tituloDeAlerta('CAPACIDAD', [
          afectada({ capacidad: { admite: 30, alumnos: 35 } }),
          afectada({ capacidad: { admite: 30, alumnos: 31 } }),
        ]),
      ).toBe('6 alumnos no caben en el espacio.');
      expect(
        tituloDeAlerta('CAPACIDAD', [afectada({ capacidad: { admite: 30, alumnos: 31 } })]),
      ).toBe('1 alumno no cabe en el espacio.');
      expect(tituloDeAlerta('CAPACIDAD', [afectada()])).toBe('1 sección no cabe en el espacio.');
      expect(tituloDeAlerta('CAPACIDAD', [afectada(), afectada()])).toBe(
        '2 secciones no caben en el espacio.',
      );
    });

    it('espacio deshabilitado y accesibilidad', () => {
      expect(tituloDeAlerta('ESPACIO_DESHABILITADO', [afectada()])).toBe(
        'El espacio está deshabilitado y tiene 1 sección con clase.',
      );
      expect(tituloDeAlerta('ESPACIO_DESHABILITADO', [afectada(), afectada()])).toBe(
        'El espacio está deshabilitado y tiene 2 secciones con clase.',
      );
      expect(tituloDeAlerta('ACCESIBILIDAD', [afectada()])).toBe(
        'Alumnos con movilidad reducida tienen clase fuera del piso 1.',
      );
    });
  });

  describe('afectadaSigueMal', () => {
    it('software: mal si no se sabe qué falta o si todavía falta algo', () => {
      expect(afectadaSigueMal('SOFTWARE', afectada())).toBe(true);
      expect(
        afectadaSigueMal('SOFTWARE', afectada({ faltantes: [{ nombre: 'X', version: '1' }] })),
      ).toBe(true);
      expect(afectadaSigueMal('SOFTWARE', afectada({ faltantes: [] }))).toBe(false);
    });

    it('capacidad: mal solo si hay más alumnos que lugares', () => {
      expect(
        afectadaSigueMal('CAPACIDAD', afectada({ capacidad: { admite: 30, alumnos: 31 } })),
      ).toBe(true);
      expect(
        afectadaSigueMal('CAPACIDAD', afectada({ capacidad: { admite: 30, alumnos: 30 } })),
      ).toBe(false);
    });

    it('los demás tipos siguen mal', () => {
      expect(afectadaSigueMal('ACCESIBILIDAD', afectada())).toBe(true);
      expect(afectadaSigueMal('CAPACIDAD', afectada())).toBe(true);
    });
  });

  describe('problemaDeAfectada', () => {
    it('software: pide software, ya lo tiene o lista lo que falta', () => {
      expect(problemaDeAfectada('SOFTWARE', afectada(), espacio)).toBe('Pide software');
      expect(problemaDeAfectada('SOFTWARE', afectada({ faltantes: [] }), espacio)).toBe(
        'Ya tiene lo que pide',
      );
      expect(
        problemaDeAfectada(
          'SOFTWARE',
          afectada({
            faltantes: [
              { nombre: 'Python', version: '3.12' },
              { nombre: 'Octave', version: '' },
              { nombre: 'Git', version: '2' },
            ],
          }),
          espacio,
        ),
      ).toBe('Falta Python 3.12, Octave y Git 2');
    });

    it('capacidad: ya cabe o cuántos alumnos para cuántos lugares', () => {
      expect(
        problemaDeAfectada(
          'CAPACIDAD',
          afectada({ capacidad: { admite: 30, alumnos: 25 } }),
          espacio,
        ),
      ).toBe('Ya cabe: 25 de 30 lugares');
      expect(
        problemaDeAfectada(
          'CAPACIDAD',
          afectada({ capacidad: { admite: 1, alumnos: 2 } }),
          espacio,
        ),
      ).toBe('2 alumnos para 1 lugar');
    });

    it('accesibilidad dice el piso y el espacio deshabilitado no repite el título', () => {
      expect(problemaDeAfectada('ACCESIBILIDAD', afectada(), espacio)).toBe('Clase en el piso 3');
      expect(problemaDeAfectada('ESPACIO_DESHABILITADO', afectada(), espacio)).toBe('');
    });
  });

  describe('textoProgramas', () => {
    it('lista los programas entre comillas, con la versión si la hay', () => {
      expect(
        textoProgramas([
          { nombre: 'MATLAB', version: '2024a' },
          { nombre: 'Git', version: '' },
        ]),
      ).toBe('“MATLAB 2024a”, “Git”');
    });
  });

  it('nombreAfectada rotula la sección con su grupo', () => {
    expect(nombreAfectada(afectada())).toMatch(/Grupo 1/);
  });
});
