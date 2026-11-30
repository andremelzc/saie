import { calcularVistaPrevia } from '../../../src/services/vistaPreviaImportacion.service';
import { validarImportacion } from '../../../src/services/validacionImportacion.service';

jest.mock('../../../src/services/validacionImportacion.service', () => ({
  validarImportacion: jest.fn(),
}));

const validar = jest.mocked(validarImportacion);

function crearPrisma() {
  return {
    seccion: { findMany: jest.fn().mockResolvedValue([]) },
    alumno: { findMany: jest.fn().mockResolvedValue([]) },
    curso: { findMany: jest.fn().mockResolvedValue([]) },
    docente: { findMany: jest.fn().mockResolvedValue([]) },
  };
}
type PrismaFalso = ReturnType<typeof crearPrisma>;
const comoPrisma = (p: PrismaFalso) => p as unknown as Parameters<typeof calcularVistaPrevia>[2];

const matricula = (codigoAlumno: string, codigoSeccion = '1') => ({
  codigoAlumno,
  nombre: `Alumno ${codigoAlumno}`,
  correo: `${codigoAlumno}@unmsm.edu.pe`,
  codigoCurso: 'CC-101',
  codigoSeccion,
  periodo: '2026-2',
});

const horario = (diaSemana: string, horaInicio: string, horaFin: string) => ({
  codigoCurso: 'CC-101',
  codigoSeccion: '1',
  periodo: '2026-2',
  diaSemana,
  horaInicio,
  horaFin,
});

const cursoSeccion = (codigoCurso: string, codigoSeccion: string, periodo = '2026-2') => ({
  codigoCurso,
  nombreCurso: 'Algoritmos',
  codigoSeccion,
  periodo,
  tipoEspacioRequerido: 'AULA_TEORICA',
});

/** Sección como la devuelve la consulta de la vista previa. */
const seccionBD = (codigoSeccion: string, extra: Record<string, unknown> = {}) => ({
  codigoSeccion,
  periodo: '2026-2',
  curso: { codigo: 'CC-101' },
  _count: { asignaciones: 0 },
  ...extra,
});

describe('calcularVistaPrevia (Issue 1.17, §8.5)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    validar.mockResolvedValue({ errores: [], advertencias: [] });
  });

  it('con errores no da cifras ni frases y marca la fila con errores', async () => {
    validar.mockResolvedValue({ errores: ['Fila 2: código inválido'], advertencias: ['aviso'] });
    const prisma = crearPrisma();

    const vista = await calcularVistaPrevia(
      'matriculas',
      [matricula('22200101')],
      comoPrisma(prisma),
    );

    expect(vista).toMatchObject({
      tipo: 'matriculas',
      filasRecibidas: 1,
      errores: ['Fila 2: código inválido'],
      advertencias: ['aviso'],
      cambios: {},
      frases: [],
      retiros: [],
      modo: 'agregar',
    });
    expect(vista.filas).toEqual([
      expect.objectContaining({
        fila: 2,
        estado: 'con-errores',
        errores: ['Fila 2: código inválido'],
      }),
    ]);
    expect(vista.conteos.conErrores).toBe(1);
  });

  describe('matrículas', () => {
    const conMatriculas = (prisma: PrismaFalso) =>
      prisma.seccion.findMany.mockResolvedValue([
        seccionBD('1', {
          matriculas: [
            { movilidadReducida: false, alumno: { codigo: '22200101', nombre: 'Ana' } },
            { movilidadReducida: false, alumno: { codigo: '22200102', nombre: 'Pedro Ruiz' } },
          ],
        }),
      ]);

    it('al sincronizar cuenta las nuevas, los retiros y los alumnos nuevos', async () => {
      const prisma = crearPrisma();
      conMatriculas(prisma);
      prisma.alumno.findMany.mockResolvedValue([
        {
          codigo: '22200101',
          nombre: 'Alumno 22200101',
          correo: '22200101@unmsm.edu.pe',
          condicionAccesible: false,
        },
      ]);

      const vista = await calcularVistaPrevia(
        'matriculas',
        [matricula('22200101'), matricula('22200103'), { fila: 'inválida' }],
        comoPrisma(prisma),
        'sincronizar',
      );

      expect(vista.cambios).toEqual({
        matriculasNuevas: 1,
        matriculasRetiradas: 1,
        alumnosNuevos: 1,
      });
      expect(vista.retiros).toEqual(['CC-101 · Grupo 1 · Teoría: 22200102 Pedro Ruiz']);
      expect(vista.frases).toEqual([
        'Se agregará 1 matrícula',
        'Se quitará 1 matrícula (alumnos que ya no figuran en su sección)',
        'Se registrará 1 alumno nuevo',
      ]);
      expect(vista.conteos).toMatchObject({ nuevas: 1, sinCambios: 1, seRetiran: 1 });
      expect(prisma.alumno.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { codigo: { in: ['22200101', '22200103'] } } }),
      );
    });

    it('al agregar (por defecto) no retira a nadie', async () => {
      const prisma = crearPrisma();
      conMatriculas(prisma);

      const vista = await calcularVistaPrevia(
        'matriculas',
        [matricula('22200101')],
        comoPrisma(prisma),
      );

      expect(vista.cambios.matriculasRetiradas).toBe(0);
      expect(vista.retiros).toEqual([]);
    });

    it('sin filas válidas no consulta la base y no muestra frases en cero', async () => {
      const prisma = crearPrisma();
      const vista = await calcularVistaPrevia('matriculas', [{}], comoPrisma(prisma));
      expect(vista.cambios).toEqual({
        matriculasNuevas: 0,
        matriculasRetiradas: 0,
        alumnosNuevos: 0,
      });
      expect(vista.frases).toEqual([]);
      expect(prisma.seccion.findMany).not.toHaveBeenCalled();
      expect(prisma.alumno.findMany).not.toHaveBeenCalled();
    });
  });

  describe('horarios', () => {
    it('distingue franjas nuevas, con otra hora de fin y retiradas', async () => {
      const prisma = crearPrisma();
      prisma.seccion.findMany.mockResolvedValue([
        seccionBD('1', {
          horarios: [
            { diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
            { diaSemana: 'MARTES', horaInicio: '10:00', horaFin: '11:00' },
            { diaSemana: 'JUEVES', horaInicio: '18:00', horaFin: '20:00' },
          ],
        }),
      ]);

      const vista = await calcularVistaPrevia(
        'horarios',
        [
          horario('LUNES', '08:00', '10:00'),
          horario('MARTES', '10:00', '12:00'),
          horario('MIERCOLES', '08:00', '10:00'),
        ],
        comoPrisma(prisma),
        'sincronizar',
      );

      expect(vista.cambios).toEqual({
        horariosNuevos: 1,
        horariosActualizados: 1,
        horariosRetirados: 1,
      });
      expect(vista.retiros).toEqual(['CC-101 · Grupo 1 · Teoría: Jueves 18:00–20:00']);
      expect(vista.frases).toEqual([
        'Se agregará 1 franja de horario',
        'Se cambiará la hora de fin de 1 franja',
        'Se quitará 1 franja que ya no figura (cambios de horario)',
      ]);
      expect(vista.filas.find((f) => f.estado === 'con-cambios')?.cambios).toEqual([
        { campo: 'Horario', antes: 'Martes 10:00–11:00', despues: 'Martes 10:00–12:00' },
      ]);
    });

    it('una franja nueva en una sección con aula avisa que necesita reasignación', async () => {
      const prisma = crearPrisma();
      prisma.seccion.findMany.mockResolvedValue([
        seccionBD('1', { horarios: [], _count: { asignaciones: 1 } }),
      ]);

      const vista = await calcularVistaPrevia(
        'horarios',
        [horario('LUNES', '08:00', '10:00')],
        comoPrisma(prisma),
      );

      expect(vista.filas[0]).toMatchObject({ estado: 'nueva', necesitaReasignacion: true });
    });
  });

  describe('cursos y secciones', () => {
    const seccionCurso = (codigoSeccion: string, periodo: string, activa: boolean) => ({
      codigoSeccion,
      periodo,
      activa,
      tipoEspacioRequerido: 'AULA_TEORICA',
      softwareRequerido: [],
      docente: null,
      _count: { asignaciones: 0 },
    });

    it('cuenta cursos y secciones nuevas, reactivadas e inactivadas por curso y periodo', async () => {
      const prisma = crearPrisma();
      prisma.curso.findMany.mockResolvedValue([
        {
          codigo: 'CC-101',
          nombre: 'Algoritmos',
          ciclo: null,
          creditos: null,
          secciones: [
            seccionCurso('1', '2026-2', true),
            seccionCurso('3', '2026-2', false),
            seccionCurso('4', '2026-2', true),
            seccionCurso('5', '2026-2', false),
            // Otro periodo: no se compara con el archivo.
            seccionCurso('7', '2026-1', true),
          ],
        },
      ]);

      const vista = await calcularVistaPrevia(
        'cursos-secciones',
        [
          cursoSeccion('CC-101', '1'),
          cursoSeccion('CC-101', '2'),
          cursoSeccion('CC-101', '3'),
          cursoSeccion('CC-999', '1'),
        ],
        comoPrisma(prisma),
        'sincronizar',
      );

      expect(vista.cambios).toEqual({
        cursosNuevos: 1,
        seccionesNuevas: 2,
        seccionesReactivadas: 1,
        seccionesInactivadas: 1,
      });
      expect(vista.retiros).toEqual([
        'CC-101 · Grupo 4 · Teoría (2026-2): pasará a inactiva y liberará su aula',
      ]);
      expect(vista.frases).toEqual([
        'Se creará 1 curso',
        'Se agregarán 2 secciones',
        'Se volverá a activar 1 sección',
        'Se marcará inactiva 1 sección que ya no figura en su curso',
      ]);
    });

    it('sin filas válidas no consulta la base', async () => {
      const prisma = crearPrisma();
      const vista = await calcularVistaPrevia('cursos-secciones', [{}], comoPrisma(prisma));
      expect(vista.cambios).toEqual({
        cursosNuevos: 0,
        seccionesNuevas: 0,
        seccionesReactivadas: 0,
        seccionesInactivadas: 0,
      });
      expect(prisma.curso.findMany).not.toHaveBeenCalled();
    });
  });

  describe('docentes', () => {
    const docente = (codigoDocente: string, nombre = 'Rosa') => ({
      codigoDocente,
      nombre,
      correoInstitucional: `d${codigoDocente}@unmsm.edu.pe`,
      departamento: 'Software',
    });

    it('separa los docentes nuevos de los que solo se actualizan', async () => {
      const prisma = crearPrisma();
      prisma.docente.findMany.mockResolvedValue([
        {
          codigoDocente: '024288',
          nombre: 'Rosa Antigua',
          correoInstitucional: 'd024288@unmsm.edu.pe',
          departamento: 'Software',
        },
      ]);

      const vista = await calcularVistaPrevia(
        'docentes',
        [docente('024287'), docente('024288')],
        comoPrisma(prisma),
      );

      expect(vista.cambios).toEqual({ docentesNuevos: 1, docentesActualizados: 1 });
      expect(vista.retiros).toEqual([]);
      expect(vista.frases).toEqual([
        'Se registrará 1 docente nuevo',
        'Se actualizarán los datos de 1 docente',
      ]);
      expect(vista.filas[1].cambios).toEqual([
        { campo: 'Nombre', antes: 'Rosa Antigua', despues: 'Rosa' },
      ]);
    });

    it('sin filas válidas no consulta la base', async () => {
      const prisma = crearPrisma();
      const vista = await calcularVistaPrevia('docentes', [{}], comoPrisma(prisma));
      expect(vista.cambios).toEqual({ docentesNuevos: 0, docentesActualizados: 0 });
      expect(prisma.docente.findMany).not.toHaveBeenCalled();
    });
  });
});
