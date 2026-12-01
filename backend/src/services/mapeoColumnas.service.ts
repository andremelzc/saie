import { Prisma, PrismaClient } from '@prisma/client';
import { TipoImportacion } from '../types/importacion';
import { TIPO_ARCHIVO } from './loteImportacion.service';

/**
 * §8.6 B (auditoría): el Excel llega con sus propios encabezados. En el paso 1 Coordinación indica
 * qué columna corresponde a cada campo, y esa correspondencia se recuerda (por tipo de archivo)
 * para la próxima vez.
 */

/** Campos de cada tipo, en el orden en que se muestran, con su nombre legible y otros nombres. */
export const CAMPOS_IMPORTACION: Record<
  TipoImportacion,
  { campo: string; etiqueta: string; requerido: boolean; alias: string[] }[]
> = {
  'cursos-secciones': [
    {
      campo: 'codigoCurso',
      etiqueta: 'Código del curso',
      requerido: true,
      alias: ['curso', 'cod curso', 'codigo asignatura', 'asignatura'],
    },
    {
      campo: 'nombreCurso',
      etiqueta: 'Nombre del curso',
      requerido: true,
      alias: ['nombre', 'nombre asignatura', 'descripcion'],
    },
    {
      campo: 'codigoSeccion',
      etiqueta: 'Sección',
      requerido: true,
      alias: ['seccion', 'grupo', 'sec'],
    },
    {
      campo: 'periodo',
      etiqueta: 'Periodo',
      requerido: true,
      alias: ['semestre', 'periodo academico'],
    },
    {
      campo: 'tipoEspacioRequerido',
      etiqueta: 'Tipo de aula',
      requerido: true,
      alias: ['tipo', 'tipo aula', 'tipo espacio'],
    },
    {
      campo: 'stackSoftwareRequerido',
      etiqueta: 'Software',
      requerido: false,
      alias: ['software', 'programas'],
    },
    { campo: 'ciclo', etiqueta: 'Ciclo', requerido: false, alias: ['ciclo'] },
    {
      campo: 'creditos',
      etiqueta: 'Créditos',
      requerido: false,
      alias: ['creditos', 'cred', 'cr'],
    },
    {
      campo: 'codigoDocente',
      etiqueta: 'Código del docente',
      requerido: false,
      alias: ['cod docente', 'codigo docente', 'docente'],
    },
  ],
  horarios: [
    {
      campo: 'codigoCurso',
      etiqueta: 'Código del curso',
      requerido: true,
      alias: ['curso', 'cod curso', 'asignatura'],
    },
    {
      campo: 'codigoSeccion',
      etiqueta: 'Sección',
      requerido: true,
      alias: ['seccion', 'grupo', 'sec'],
    },
    { campo: 'periodo', etiqueta: 'Periodo', requerido: true, alias: ['semestre'] },
    { campo: 'diaSemana', etiqueta: 'Día', requerido: true, alias: ['dia', 'dia semana'] },
    {
      campo: 'horaInicio',
      etiqueta: 'Hora de inicio',
      requerido: true,
      alias: ['inicio', 'hora inicio', 'desde'],
    },
    {
      campo: 'horaFin',
      etiqueta: 'Hora de fin',
      requerido: true,
      alias: ['fin', 'hora fin', 'hasta'],
    },
  ],
  matriculas: [
    {
      campo: 'codigoAlumno',
      etiqueta: 'Código del alumno',
      requerido: true,
      alias: ['codigo', 'alumno', 'cod alumno', 'codigo estudiante', 'matricula'],
    },
    {
      campo: 'nombre',
      etiqueta: 'Nombre del alumno',
      requerido: false,
      alias: ['nombre', 'apellidos y nombres', 'nombres', 'alumno nombre'],
    },
    {
      campo: 'correo',
      etiqueta: 'Correo',
      requerido: false,
      alias: ['correo', 'email', 'correo institucional'],
    },
    {
      campo: 'codigoCurso',
      etiqueta: 'Código del curso',
      requerido: true,
      alias: ['curso', 'cod curso', 'asignatura'],
    },
    {
      campo: 'codigoSeccion',
      etiqueta: 'Sección',
      requerido: true,
      alias: ['seccion', 'grupo', 'sec'],
    },
    { campo: 'periodo', etiqueta: 'Periodo', requerido: false, alias: ['semestre'] },
    {
      campo: 'movilidadReducida',
      etiqueta: 'Movilidad reducida',
      requerido: false,
      alias: ['movilidad', 'piso 1'],
    },
    {
      campo: 'crearCuentaAcceso',
      etiqueta: 'Crear cuenta de acceso',
      requerido: false,
      alias: ['crear cuenta', 'cuenta'],
    },
  ],
  docentes: [
    {
      campo: 'codigoDocente',
      etiqueta: 'Código del docente',
      requerido: true,
      alias: ['codigo', 'docente', 'cod docente'],
    },
    {
      campo: 'nombre',
      etiqueta: 'Nombre',
      requerido: true,
      alias: ['nombre', 'apellidos y nombres', 'nombres'],
    },
    {
      campo: 'correoInstitucional',
      etiqueta: 'Correo institucional',
      requerido: true,
      alias: ['correo', 'email'],
    },
    {
      campo: 'departamento',
      etiqueta: 'Departamento',
      requerido: true,
      alias: ['departamento', 'departamento academico'],
    },
  ],
};

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Propone qué encabezado corresponde a cada campo, por su nombre o uno parecido. */
export function sugerirColumnas(
  tipo: TipoImportacion,
  encabezados: string[],
): Record<string, string> {
  const sugeridas: Record<string, string> = {};
  const usados = new Set<string>();
  const normalizados = encabezados.map((e) => ({ original: e, n: normalizar(e) }));
  for (const c of CAMPOS_IMPORTACION[tipo]) {
    const candidatos = [normalizar(c.campo), normalizar(c.etiqueta), ...c.alias.map(normalizar)];
    const exacto = normalizados.find((e) => !usados.has(e.original) && candidatos.includes(e.n));
    if (exacto) {
      sugeridas[c.campo] = exacto.original;
      usados.add(exacto.original);
    }
  }
  return sugeridas;
}

/** La correspondencia guardada para el tipo, si sus encabezados siguen en el archivo. */
export async function columnasGuardadas(
  prisma: Pick<PrismaClient, 'mapeoColumnasImportacion'>,
  tipo: TipoImportacion,
  encabezados: string[],
): Promise<Record<string, string> | null> {
  const fila = await prisma.mapeoColumnasImportacion.findUnique({
    where: { tipo: TIPO_ARCHIVO[tipo] },
  });
  if (
    !fila ||
    !fila.columnas ||
    typeof fila.columnas !== 'object' ||
    Array.isArray(fila.columnas)
  ) {
    return null;
  }
  const presentes = new Set(encabezados);
  const columnas = Object.fromEntries(
    Object.entries(fila.columnas).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && presentes.has(e[1]),
    ),
  );
  return Object.keys(columnas).length > 0 ? columnas : null;
}

/** Recuerda la correspondencia de columnas usada en una importación que se guardó. */
export async function guardarColumnas(
  prisma: Pick<PrismaClient, 'mapeoColumnasImportacion'>,
  tipo: TipoImportacion,
  columnas: Record<string, string>,
  cuentaId: string | null,
): Promise<void> {
  const validos = new Set(CAMPOS_IMPORTACION[tipo].map((c) => c.campo));
  const limpias = Object.fromEntries(
    Object.entries(columnas).filter(
      ([campo, col]) => validos.has(campo) && typeof col === 'string',
    ),
  ) as Prisma.InputJsonObject;
  await prisma.mapeoColumnasImportacion.upsert({
    where: { tipo: TIPO_ARCHIVO[tipo] },
    update: { columnas: limpias, actualizadoPor: cuentaId },
    create: { tipo: TIPO_ARCHIVO[tipo], columnas: limpias, actualizadoPor: cuentaId },
  });
}
