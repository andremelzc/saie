import type { TipoImportacion } from '../types/admin';

/** Una columna del CSV de una plantilla: nombre exacto, obligatoriedad y ejemplo. */
export interface ColumnaPlantilla {
  nombre: string;
  obligatorio: boolean;
  descripcion: string;
  ejemplo: string;
}

/** Plantilla descargable de un flujo de carga. */
export interface PlantillaCSV {
  tipo: TipoImportacion;
  titulo: string;
  descripcion: string;
  /** Nombre del archivo que se descarga. */
  archivo: string;
  columnas: ColumnaPlantilla[];
  /** Encabezado + una fila de ejemplo lista para editar. */
  contenido: string;
}

/** Crea una columna; `obligatorio` solo se indica cuando la columna es opcional. */
const columna = (
  nombre: string,
  descripcion: string,
  ejemplo: string,
  obligatorio = true,
): ColumnaPlantilla => ({ nombre, obligatorio, descripcion, ejemplo });

/**
 * Columnas que comparten las plantillas de cursos, horarios y matrículas. Se declaran una sola vez
 * para que la guía de carga explique lo mismo en los tres flujos.
 */
const CODIGO_CURSO = columna(
  'codigoCurso',
  'Código del curso (el mismo en todas sus secciones).',
  '202SW0104',
);
const CODIGO_SECCION = columna(
  'codigoSeccion',
  'Código de la sección. Suele ser el número y, si tiene laboratorio, el mismo con el sufijo -LAB.',
  '1',
);
const PERIODO = columna(
  'periodo',
  'Periodo académico de la sección (p. ej. 2026-2). Debe coincidir con el de la carga de cursos.',
  '2026-2',
);

/**
 * Plantillas oficiales de carga masiva. Los encabezados son exactamente los campos que espera
 * cada importador del backend (`backend/src/importers/*`): el parser los toma tal cual.
 */
const PLANTILLAS_POR_TIPO: PlantillaCSV[] = [
  {
    tipo: 'cursos-secciones',
    titulo: 'Cursos y secciones',
    descripcion:
      'Los cursos del periodo y sus secciones: teoría y laboratorio en filas aparte (1 y 1-LAB). Va después de Docentes: los horarios y las matrículas buscan la sección por curso, sección y periodo.',
    archivo: 'plantilla-cursos-secciones.csv',
    columnas: [
      CODIGO_CURSO,
      columna('nombreCurso', 'Nombre completo del curso.', 'CÁLCULO I'),
      CODIGO_SECCION,
      PERIODO,
      columna(
        'tipoEspacioRequerido',
        'AULA_TEORICA o LABORATORIO. Define qué tipo de espacio puede recibir la sección.',
        'AULA_TEORICA',
      ),
      columna(
        'stackSoftwareRequerido',
        'Software que el laboratorio debe tener instalado, separado por |. Cada nombre debe existir en el catálogo: si no, la fila se rechaza.',
        'Python 3.12|VS Code',
        false,
      ),
      columna('ciclo', 'Ciclo del plan de estudios (1 a 14). Vacío: no cambia.', '1', false),
      columna('creditos', 'Créditos del curso. Vacío: no cambia.', '4', false),
      columna(
        'codigoDocente',
        'Docente de la sección. Debe estar cargado antes (plantilla de Docentes). Vacío: sin docente.',
        '0A1234',
        false,
      ),
    ],
    contenido: [
      'codigoCurso,nombreCurso,codigoSeccion,periodo,tipoEspacioRequerido,stackSoftwareRequerido,ciclo,creditos,codigoDocente',
      '202SW0104,CÁLCULO I,1,2026-2,AULA_TEORICA,,1,4,0A1234',
      '202SW0104,CÁLCULO I,1-LAB,2026-2,LABORATORIO,Python 3.12|VS Code,1,4,0A1234',
    ].join('\n'),
  },
  {
    tipo: 'horarios',
    titulo: 'Horarios',
    descripcion:
      'El día y la hora de cada sección, una fila por franja. La sección debe estar cargada antes.',
    archivo: 'plantilla-horarios.csv',
    columnas: [
      CODIGO_CURSO,
      CODIGO_SECCION,
      PERIODO,
      columna(
        'diaSemana',
        'LUNES, MARTES, MIERCOLES, JUEVES, VIERNES, SABADO o DOMINGO. Acepta minúsculas y sin tilde.',
        'LUNES',
      ),
      columna('horaInicio', 'Hora de inicio en formato HH:mm (24 horas).', '08:00'),
      columna(
        'horaFin',
        'Hora de fin en formato HH:mm. Debe ser posterior a la de inicio.',
        '10:00',
      ),
    ],
    contenido: [
      'codigoCurso,codigoSeccion,periodo,diaSemana,horaInicio,horaFin',
      '202SW0104,1,2026-2,LUNES,08:00,10:00',
      '202SW0104,1-LAB,2026-2,LUNES,10:00,12:00',
    ].join('\n'),
  },
  {
    tipo: 'matriculas',
    titulo: 'Matrículas',
    descripcion:
      'Los alumnos de cada sección, una fila por alumno y sección (la teoría y su laboratorio van en filas aparte). Al alumno nuevo se le crea su cuenta; su clave inicial aparece al terminar la importación.',
    archivo: 'plantilla-matriculas.csv',
    columnas: [
      columna('codigoAlumno', 'Código de matrícula del alumno (8 dígitos).', '26200001'),
      columna('nombre', 'Nombre completo del alumno.', 'Luis Quispe Flores'),
      columna(
        'correo',
        'Correo institucional del alumno (@unmsm.edu.pe).',
        'luis.quispef@unmsm.edu.pe',
      ),
      columna(
        'movilidadReducida',
        'true/false (también 1/0 o si/no). Marca la necesidad de accesibilidad: la asignación automática prioriza los espacios del piso 1.',
        'false',
        false,
      ),
      CODIGO_CURSO,
      CODIGO_SECCION,
      PERIODO,
      columna(
        'crearCuentaAcceso',
        'true/false. Con true (o vacío) se crea la cuenta del alumno nuevo con una clave inicial que aparece al terminar; al entrar se le pide cambiarla.',
        'true',
        false,
      ),
    ],
    contenido: [
      'codigoAlumno,nombre,correo,movilidadReducida,codigoCurso,codigoSeccion,periodo,crearCuentaAcceso',
      '26200001,Luis Quispe Flores,luis.quispef@unmsm.edu.pe,false,202SW0104,1,2026-2,true',
      '26200001,Luis Quispe Flores,luis.quispef@unmsm.edu.pe,false,202SW0104,1-LAB,2026-2,true',
    ].join('\n'),
  },
  {
    tipo: 'docentes',
    titulo: 'Docentes',
    descripcion:
      'Los docentes y su cuenta de acceso; su clave inicial aparece al terminar la importación. Va primero: cada sección busca a su docente.',
    archivo: 'plantilla-docentes.csv',
    columnas: [
      columna('codigoDocente', 'Código del docente.', '0A1234'),
      columna(
        'nombre',
        'Nombre completo, como en el SUM: APELLIDOS, NOMBRES.',
        'PÉREZ GÓMEZ, ANA MARÍA',
      ),
      columna(
        'correoInstitucional',
        'Correo institucional (@unmsm.edu.pe).',
        'ana.perez@unmsm.edu.pe',
      ),
      columna('departamento', 'Departamento académico al que pertenece.', 'Ingeniería de Software'),
    ],
    contenido: [
      'codigoDocente,nombre,correoInstitucional,departamento',
      '0A1234,"PÉREZ GÓMEZ, ANA MARÍA",ana.perez@unmsm.edu.pe,Ingeniería de Software',
    ].join('\n'),
  },
];

/** Las plantillas en el orden en que se cargan: cada una busca datos de las anteriores. */
export const PLANTILLAS: PlantillaCSV[] = (
  ['docentes', 'cursos-secciones', 'horarios', 'matriculas'] as const
).map((tipo) => PLANTILLAS_POR_TIPO.find((p) => p.tipo === tipo)!);

/**
 * Descarga la plantilla como archivo CSV. Se genera en el navegador con un BOM para que Excel
 * respete los acentos y el punto y coma como separador en la configuración regional española.
 */
export function descargarPlantilla(plantilla: PlantillaCSV): void {
  const BOM = '\uFEFF';
  const contenido = `${BOM}${plantilla.contenido}\r\n`;
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = plantilla.archivo;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);
}
