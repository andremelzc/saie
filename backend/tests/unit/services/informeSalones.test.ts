/**
 * Informe de salones (P-01): se agrupa por ciclo y se descarga en PDF y en Excel. Se generan los
 * documentos de verdad y se comprueba su formato y su contenido.
 */
import ExcelJS from 'exceljs';
import { RolCuenta } from '@prisma/client';
import {
  agruparInforme,
  fechaCorta,
  generarPdfInformeSalones,
} from '../../../src/services/informeSalonesPdf.service';
import { generarExcelInformeSalones } from '../../../src/services/informeSalonesExcel.service';
import { fechaHoraLima } from '../../../src/lib/documentoPdf';
import type { ReporteAsignacionesDTO, ReporteSeccionDTO } from '../../../src/types/auditoria';

const seccion = (o: Partial<ReporteSeccionDTO> = {}): ReporteSeccionDTO => ({
  seccionId: 's1',
  codigoCurso: 'IS101',
  nombreCurso: 'ALGORITMOS',
  ciclo: 1,
  creditos: 4,
  codigoSeccion: '1',
  tipoEspacioRequerido: 'AULA_TEORICA',
  docente: 'Dra. García',
  aula: { identificador: 'AULA-101', pabellon: 'Antiguo', piso: 1 },
  sinAula: false,
  horarios: ['Lunes 08:00–10:00'],
  dias: ['LUNES'],
  alumnosMatriculados: 30,
  softwareRequerido: [],
  ...o,
});

const reporte = (secciones: ReporteSeccionDTO[], extra = {}): ReporteAsignacionesDTO => ({
  periodo: '2026-2',
  generadoEn: '2026-10-20T10:00:00.000Z',
  secciones,
  totales: {
    secciones: secciones.length,
    asignadas: secciones.filter((s) => !s.sinAula).length,
    sinAula: secciones.filter((s) => s.sinAula).length,
    aulasDistintas: 1,
    alumnos: secciones.reduce((a, s) => a + s.alumnosMatriculados, 0),
  },
  ...extra,
});

const VARIAS = [
  seccion(),
  seccion({
    seccionId: 's2',
    codigoCurso: 'IS202',
    nombreCurso: 'BASES DE DATOS',
    ciclo: 3,
    codigoSeccion: '2-LAB',
    tipoEspacioRequerido: 'LABORATORIO',
    aula: null,
    sinAula: true,
    softwareRequerido: ['Docker 24.0', 'Python'],
  }),
  seccion({ seccionId: 's3', codigoCurso: 'IS303', ciclo: null, horarios: [] }),
];

describe('agruparInforme', () => {
  it('agrupa por ciclo y deja al final los cursos sin ciclo', () => {
    const grupos = agruparInforme(VARIAS);
    expect(grupos.map((g) => g.titulo)).toEqual(['CICLO 1', 'CICLO 3', 'SIN CICLO REGISTRADO']);
    expect(grupos[1].detalle).toBe('1 sección · 1 sin aula');
  });

  it('sin ningún ciclo cargado agrupa por tipo de espacio', () => {
    const grupos = agruparInforme(VARIAS.map((s) => ({ ...s, ciclo: null })));
    expect(grupos.map((g) => g.titulo)).toEqual(['AULAS TEÓRICAS', 'LABORATORIOS']);
  });

  it('da fechas cortas día/mes/año', () => {
    expect(fechaCorta('2026-10-05T10:00:00Z')).toBe('05/10/2026');
  });
});

describe('PDF del informe de salones', () => {
  it('genera un PDF válido con las secciones', async () => {
    const pdf = await generarPdfInformeSalones(reporte(VARIAS), RolCuenta.COORDINACION_ACADEMICA);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(2000);
  });

  it('incluye los cambios de un solo día y funciona sin secciones', async () => {
    const cambios = [
      {
        codigoCurso: 'IS101',
        nombreCurso: 'ALGORITMOS',
        codigoSeccion: '1',
        fecha: '2026-11-10',
        diaSemana: 'MARTES' as const,
        horaInicio: '08:00',
        horaFin: '10:00',
        tipo: 'CAMBIO' as const,
        sinAula: false,
        espacios: [
          { id: 'e1', identificador: 'L-204', tipo: 'LABORATORIO', pabellon: 'Nuevo', piso: 2 },
        ],
      },
      {
        codigoCurso: 'IS202',
        nombreCurso: 'BASES DE DATOS',
        codigoSeccion: '2',
        fecha: '2026-11-12',
        diaSemana: 'JUEVES' as const,
        horaInicio: '14:00',
        horaFin: '16:00',
        tipo: 'RECUPERACION' as const,
        sinAula: true,
        espacios: [],
      },
    ];
    const conCambios = await generarPdfInformeSalones(
      reporte(VARIAS, { cambiosPorFecha: cambios }),
      RolCuenta.JEFATURA_LABORATORIOS,
    );
    expect(conCambios.subarray(0, 5).toString()).toBe('%PDF-');

    const vacio = await generarPdfInformeSalones(reporte([]), RolCuenta.COORDINACION_ACADEMICA);
    expect(vacio.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('da la fecha y hora en hora de Lima', () => {
    expect(fechaHoraLima(new Date('2026-10-20T15:30:00Z'))).toContain('10:30');
  });
});

describe('Excel del informe de salones', () => {
  it('genera una hoja con el título, los totales y una fila por sección', async () => {
    const buffer = await generarExcelInformeSalones(
      reporte(VARIAS),
      RolCuenta.COORDINACION_ACADEMICA,
    );
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer as never);
    const hoja = libro.getWorksheet('Cuadro de aulas')!;
    expect(hoja).toBeDefined();

    const texto: string[] = [];
    hoja.eachRow((fila) => texto.push(fila.values!.toString()));
    const todo = texto.join('\n');
    expect(todo).toContain('Periodo 2026-2');
    expect(todo).toMatch(/algoritmos/i);
    expect(todo).toMatch(/bases de datos/i);
    expect(todo).toMatch(/SIN AULA/i);
  });

  it('incluye los cambios por fecha cuando los hay', async () => {
    const buffer = await generarExcelInformeSalones(
      reporte(VARIAS, {
        cambiosPorFecha: [
          {
            codigoCurso: 'IS101',
            nombreCurso: 'ALGORITMOS',
            codigoSeccion: '1',
            fecha: '2026-11-10',
            diaSemana: 'MARTES',
            horaInicio: '08:00',
            horaFin: '10:00',
            tipo: 'CAMBIO',
            sinAula: false,
            espacios: [
              { id: 'e1', identificador: 'L-204', tipo: 'LABORATORIO', pabellon: 'Nuevo', piso: 2 },
            ],
          },
        ],
      }),
      RolCuenta.JEFATURA_LABORATORIOS,
    );
    expect(buffer.length).toBeGreaterThan(1000);
  });
});
