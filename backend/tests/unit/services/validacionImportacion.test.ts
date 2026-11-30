import { DiaSemana } from '@prisma/client';
import { validarImportacion } from '../../../src/services/validacionImportacion.service';

const LUNES_8_10 = { diaSemana: DiaSemana.LUNES, horaInicio: '08:00', horaFin: '10:00' };

/** Sección tal como la devuelve la consulta agrupada del validador. */
function seccion(
  codigoCurso: string,
  codigoSeccion: string,
  docenteId: string | null,
  horarios = [LUNES_8_10],
) {
  return {
    id: `${codigoCurso}-${codigoSeccion}`,
    codigoSeccion,
    periodo: '2026-2',
    docenteId,
    curso: { codigo: codigoCurso },
    horarios,
  };
}

function crearDb(secciones: ReturnType<typeof seccion>[] = []) {
  return {
    curso: {},
    alumno: { findMany: jest.fn().mockResolvedValue([]) },
    seccion: { findMany: jest.fn().mockResolvedValue(secciones) },
    software: { findUnique: jest.fn().mockResolvedValue(null) },
    periodo: { findMany: jest.fn().mockResolvedValue([{ codigo: '2026-2', estado: 'VIGENTE' }]) },
  } as any;
}

function horario(codigoCurso: string, codigoSeccion: string, extra: Record<string, string> = {}) {
  return {
    codigoCurso,
    codigoSeccion,
    periodo: '2026-2',
    diaSemana: 'LUNES',
    horaInicio: '08:00',
    horaFin: '10:00',
    ...extra,
  };
}

function matricula(codigoAlumno: string, codigoCurso: string, codigoSeccion: string) {
  return {
    codigoAlumno,
    nombre: 'Alumno',
    correo: `${codigoAlumno}@unmsm.edu.pe`,
    codigoCurso,
    codigoSeccion,
    periodo: '2026-2',
  };
}

describe('Validación previa de importaciones (Issue 1.16, riesgos R34 y R36)', () => {
  describe('horarios', () => {
    it('acepta un archivo correcto sin errores ni advertencias', async () => {
      const db = crearDb([seccion('C1', '1', 'doc-1')]);
      const r = await validarImportacion('horarios', [horario('C1', '1')], db);
      expect(r).toEqual({ errores: [], advertencias: [] });
      expect(db.seccion.findMany).toHaveBeenCalledTimes(1);
    });

    it('reporta en orden todos los problemas del archivo, no solo el primero', async () => {
      const db = crearDb([seccion('C1', '1', null)]);
      const r = await validarImportacion(
        'horarios',
        [
          horario('C1', '1'),
          horario('C1', '1', { horaInicio: '10:00', horaFin: '08:00' }),
          horario('C9', '1'),
          horario('C1', '1'),
          { codigoCurso: '' },
        ],
        db,
      );

      // La fila 1 de la hoja es la cabecera: la primera fila de datos es la 2.
      expect(r.errores).toHaveLength(4);
      expect(r.errores[0]).toBe(
        'Fila 3: La hora de inicio (10:00) debe ser menor a la hora de fin (08:00)',
      );
      expect(r.errores[1]).toBe(
        'Fila 4: No existe la sección 1 para el curso C9 en el periodo 2026-2',
      );
      expect(r.errores[2]).toMatch(/^Fila 5: .*se repite/);
      expect(r.errores[3]).toMatch(/^Fila 6: /);
    });

    it('rechaza un día inválido con un mensaje en español', async () => {
      const r = await validarImportacion(
        'horarios',
        [horario('C1', '1', { diaSemana: 'FERIADO' })],
        crearDb([seccion('C1', '1', null)]),
      );
      expect(r.errores).toEqual([
        'Fila 2: El día debe ser LUNES, MARTES, MIERCOLES, JUEVES, VIERNES, SABADO o DOMINGO',
      ]);
    });

    it('rechaza un periodo mal escrito', async () => {
      const r = await validarImportacion(
        'horarios',
        [horario('C1', '1', { periodo: '2026-III' })],
        crearDb(),
      );
      expect(r.errores[0]).toContain('El periodo debe tener el formato');
    });

    it('advierte si un docente tendría dos clases a la vez dentro del archivo', async () => {
      // Sin franjas previas en la base: el choque sale solo del archivo.
      const db = crearDb([seccion('C1', '1', 'doc-1', []), seccion('C2', '1', 'doc-1', [])]);
      const r = await validarImportacion(
        'horarios',
        [horario('C1', '1'), horario('C2', '1', { horaInicio: '09:00', horaFin: '11:00' })],
        db,
      );
      expect(r.errores).toEqual([]);
      expect(r.advertencias).toEqual([
        'El docente de C1 · Grupo 1 · Teoría y C2 · Grupo 1 · Teoría tendría dos clases a la vez (Lunes 08:00–10:00 y Lunes 09:00–11:00)',
      ]);
    });

    it('advierte el choque con una sección del mismo docente que ya está en la base', async () => {
      const db = crearDb([seccion('C1', '1', 'doc-1', []), seccion('C2', '1', 'doc-1')]);
      const r = await validarImportacion('horarios', [horario('C1', '1')], db);
      expect(r.advertencias).toHaveLength(1);
      expect(r.advertencias[0]).toContain('C1 · Grupo 1 · Teoría y C2 · Grupo 1 · Teoría');
    });

    it('no advierte si las clases de distintos docentes coinciden', async () => {
      const db = crearDb([seccion('C1', '1', 'doc-1'), seccion('C2', '1', 'doc-2')]);
      const r = await validarImportacion('horarios', [horario('C1', '1'), horario('C2', '1')], db);
      expect(r.advertencias).toEqual([]);
    });
  });

  describe('matrículas', () => {
    it('advierte si un alumno quedaría en dos clases a la vez', async () => {
      const db = crearDb([seccion('C1', '1', null), seccion('C2', '1', null)]);
      const r = await validarImportacion(
        'matriculas',
        [matricula('22200101', 'C1', '1'), matricula('22200101', 'C2', '1')],
        db,
      );
      expect(r.errores).toEqual([]);
      expect(r.advertencias).toEqual([
        'El alumno 22200101 tendría dos clases a la vez: C1 · Grupo 1 · Teoría y C2 · Grupo 1 · Teoría (Lunes 08:00–10:00)',
      ]);
    });

    it('rechaza matrículas repetidas y secciones que no existen', async () => {
      const db = crearDb([seccion('C1', '1', null)]);
      const r = await validarImportacion(
        'matriculas',
        [
          matricula('22200101', 'C1', '1'),
          matricula('22200101', 'C1', '1'),
          matricula('22200102', 'C9', '1'),
        ],
        db,
      );
      expect(r.errores).toEqual([
        'Fila 3: La matrícula de 22200101 en C1 · Grupo 1 · Teoría se repite (ya aparece en la fila 2)',
        'Fila 4: No existe la sección 1 para el curso C9 en el periodo 2026-2',
      ]);
    });

    it('no consulta la base si ninguna fila es válida', async () => {
      const db = crearDb();
      const r = await validarImportacion('matriculas', [{}], db);
      expect(r.errores).toHaveLength(1);
      expect(db.seccion.findMany).not.toHaveBeenCalled();
    });
  });

  describe('cursos y secciones', () => {
    const fila = (software = '') => ({
      codigoCurso: 'C1',
      nombreCurso: 'Curso',
      codigoSeccion: '1-LAB',
      periodo: '2026-2',
      tipoEspacioRequerido: 'LABORATORIO',
      stackSoftwareRequerido: software ? [software] : [],
    });

    it('rechaza el software que no está en el catálogo, una vez por fila', async () => {
      const db = crearDb();
      const r = await validarImportacion(
        'cursos-secciones',
        [fila('Matlab'), { ...fila('Matlab'), codigoSeccion: '2-LAB' }],
        db,
      );
      expect(db.software.findUnique).toHaveBeenCalledTimes(1);
      expect(r.errores).toEqual([
        'Fila 2 (C1 · Grupo 1 · Laboratorio): software que no está en el catálogo: Matlab',
        'Fila 3 (C1 · Grupo 2 · Laboratorio): software que no está en el catálogo: Matlab',
      ]);
    });

    it('rechaza secciones repetidas en el mismo archivo', async () => {
      const r = await validarImportacion('cursos-secciones', [fila(), fila()], crearDb());
      expect(r.errores).toEqual([
        'Fila 3: La sección C1 · Grupo 1 · Laboratorio (2026-2) se repite (ya aparece en la fila 2)',
      ]);
    });
  });

  describe('periodos (Issue 4.64, riesgos R49 y R50)', () => {
    const dbConPeriodos = (periodos: { codigo: string; estado: string }[]) => ({
      ...crearDb([seccion('C1', '1')]),
      periodo: { findMany: jest.fn().mockResolvedValue(periodos) },
    });

    it('rechaza un periodo que no está registrado', async () => {
      const r = await validarImportacion(
        'horarios',
        [horario('C1', '1', { periodo: '2030-1' })],
        dbConPeriodos([]),
      );
      expect(r.errores).toContain(
        'Fila 2: El periodo 2030-1 no está registrado. Regístralo primero en Periodos',
      );
    });

    it('rechaza escribir en un periodo cerrado', async () => {
      for (const tipo of ['horarios', 'matriculas', 'cursos-secciones'] as const) {
        const fila =
          tipo === 'horarios'
            ? horario('C1', '1')
            : tipo === 'matriculas'
              ? matricula('22200101', 'C1', '1')
              : {
                  codigoCurso: 'C1',
                  nombreCurso: 'Curso',
                  codigoSeccion: '1',
                  periodo: '2026-2',
                  tipoEspacioRequerido: 'AULA_TEORICA',
                };
        const r = await validarImportacion(
          tipo,
          [fila],
          dbConPeriodos([{ codigo: '2026-2', estado: 'CERRADO' }]),
        );
        expect(r.errores).toContain(
          'Fila 2: El periodo 2026-2 está cerrado y solo admite consulta',
        );
      }
    });

    it('acepta un periodo en preparación', async () => {
      const r = await validarImportacion(
        'horarios',
        [horario('C1', '1')],
        dbConPeriodos([{ codigo: '2026-2', estado: 'EN_PREPARACION' }]),
      );
      expect(r.errores).toEqual([]);
    });
  });

  describe('caracteres dañados (Issue 1.18, riesgo R38)', () => {
    it('rechaza las filas con el carácter de reemplazo y no deja pasar ninguna', async () => {
      const docente = (codigo: string, nombre: string) => ({
        codigoDocente: codigo,
        nombre,
        correoInstitucional: `${codigo}@unmsm.edu.pe`,
        departamento: 'Software',
      });
      const r = await validarImportacion(
        'docentes',
        [docente('024287', 'Muñoz'), docente('024288', 'Mu�oz')],
        crearDb(),
      );
      expect(r.errores).toEqual([
        'Fila 3: El archivo tiene caracteres dañados: guárdalo como CSV UTF-8 en Excel',
      ]);
    });
  });

  describe('docentes', () => {
    it('rechaza docentes repetidos', async () => {
      const docente = {
        codigoDocente: '024287',
        nombre: 'Docente',
        correoInstitucional: 'd1@unmsm.edu.pe',
        departamento: 'Software',
      };
      const r = await validarImportacion('docentes', [docente, docente], crearDb());
      expect(r.errores).toEqual(['Fila 3: El docente 024287 se repite (ya aparece en la fila 2)']);
    });
  });
});
