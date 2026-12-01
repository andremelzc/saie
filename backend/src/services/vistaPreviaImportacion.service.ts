import { EstadoAsignacion, PrismaClient, TipoEspacio } from '@prisma/client';
import { CursoSeccionSchema, DocenteSchema, HorarioSchema, MatriculaSchema } from '../importers';
import {
  CambioCampoDTO,
  ConteosVistaPreviaDTO,
  FilaVistaPreviaDTO,
  ModoImportacionDTO,
  RetiroVistaPreviaDTO,
  TipoImportacion,
  VistaPreviaImportacionDTO,
} from '../types/importacion';
import { validarImportacion } from './validacionImportacion.service';
import { resolverSoftwarePorNombre } from './software.service';
import { formatearBloqueHorario } from '../lib/horario';
import { formatearSoftware } from '../lib/software';
import { rotuloClase } from '../lib/clasesAgrupadas';
import { filaDeHoja } from '../lib/filaDeHoja';

/**
 * Issue 1.17 (riesgo R35) y §8.5 de Coordinación: vista previa de una importación. Calcula, sin
 * escribir nada, lo que el importador haría con el mismo archivo y el mismo modo (DA-01): cada fila
 * clasificada en nueva, con cambios (antes → después), sin cambios o con errores, y en modo
 * “Sincronizar” lo que se retiraría. Usa los mismos esquemas y claves que los importadores.
 */

type Db = PrismaClient;

interface Calculo {
  filas: FilaVistaPreviaDTO[];
  seRetiran: RetiroVistaPreviaDTO[];
  cambios: Record<string, number>;
  frases: string[];
}

function plural(n: number, singular: string, varias: string): string {
  return `${n} ${n === 1 ? singular : varias}`;
}

/** El verbo concuerda con la cantidad: “Se quitará 1 matrícula”, “Se quitarán 3”. */
function segun(n: number, singular: string, varias: string): string {
  return n === 1 ? singular : varias;
}

/** IM-10: una línea que solo diría “0 cambios” no se muestra. */
function siHay(cantidad: number, frase: string): string[] {
  return cantidad > 0 ? [frase] : [];
}

/** Filas válidas de un esquema, con su línea de la hoja; las inválidas las informa la validación. */
function filasValidas<T>(
  filas: unknown[],
  esquema: { safeParse: (f: unknown) => { success: boolean; data?: T } },
): { fila: number; d: T }[] {
  const validas: { fila: number; d: T }[] = [];
  filas.forEach((f, i) => {
    const r = esquema.safeParse(f);
    if (r.success) validas.push({ fila: filaDeHoja(i), d: r.data as T });
  });
  return validas;
}

const claveSeccion = (codigoCurso: string, codigoSeccion: string, periodo: string) =>
  `${codigoCurso}|${codigoSeccion}|${periodo}`;

/** “202SW0104 · Grupo 1 · Laboratorio”: la sección sin su código interno (`1-LAB`). */
const rotulo = (codigoCurso: string, codigoSeccion: string) =>
  `${codigoCurso} · ${rotuloClase({
    codigoSeccion,
    tipoEspacioRequerido: /-LAB$/i.test(codigoSeccion.trim())
      ? TipoEspacio.LABORATORIO
      : TipoEspacio.AULA_TEORICA,
  })}`;

const legible = (codigoCurso: string, codigoSeccion: string, periodo: string) =>
  `${rotulo(codigoCurso, codigoSeccion)} (${periodo})`;

const ETIQUETA_TIPO: Record<TipoEspacio, string> = {
  AULA_TEORICA: 'Aula teórica',
  LABORATORIO: 'Laboratorio',
};

const siNo = (v: boolean) => (v ? 'Sí' : 'No');

function estadoDe(cambios: CambioCampoDTO[]): FilaVistaPreviaDTO['estado'] {
  return cambios.length > 0 ? 'con-cambios' : 'sin-cambios';
}

const CON_AULA = { estado: { in: [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA] } };

/** Las secciones del archivo, con sus datos actuales, en una sola consulta. */
async function seccionesDelArchivo<I extends object>(
  claves: { codigoCurso: string; codigoSeccion: string; periodo: string }[],
  include: I,
  db: Db,
) {
  if (claves.length === 0) return [];
  return db.seccion.findMany({
    where: {
      OR: claves.map((c) => ({
        curso: { codigo: c.codigoCurso },
        codigoSeccion: c.codigoSeccion,
        periodo: c.periodo,
      })),
    },
    include: {
      curso: { select: { codigo: true } },
      _count: { select: { asignaciones: { where: CON_AULA } } },
      ...include,
    },
  });
}

async function vistaMatriculas(
  filas: unknown[],
  db: Db,
  modo: ModoImportacionDTO,
): Promise<Calculo> {
  const datos = filasValidas(filas, MatriculaSchema);
  const claves = new Map<string, { codigoCurso: string; codigoSeccion: string; periodo: string }>();
  for (const { d } of datos) claves.set(claveSeccion(d.codigoCurso, d.codigoSeccion, d.periodo), d);
  const secciones = await seccionesDelArchivo(
    [...claves.values()],
    {
      matriculas: {
        select: {
          movilidadReducida: true,
          alumno: { select: { codigo: true, nombre: true } },
        },
      },
    },
    db,
  );
  const porClave = new Map(
    secciones.map((s) => [claveSeccion(s.curso.codigo, s.codigoSeccion, s.periodo), s]),
  );
  const codigos = [...new Set(datos.map(({ d }) => d.codigoAlumno))];
  const alumnos =
    codigos.length === 0
      ? []
      : await db.alumno.findMany({
          where: { codigo: { in: codigos } },
          select: { codigo: true, nombre: true, correo: true, condicionAccesible: true },
        });
  const alumnoPorCodigo = new Map(alumnos.map((a) => [a.codigo, a]));

  const filasVista: FilaVistaPreviaDTO[] = [];
  const enArchivo = new Map<string, Set<string>>();
  let nuevas = 0;
  for (const { fila, d } of datos) {
    const k = claveSeccion(d.codigoCurso, d.codigoSeccion, d.periodo);
    const s = porClave.get(k);
    if (!s) continue; // La validación ya lo informó como error.
    enArchivo.set(k, (enArchivo.get(k) ?? new Set<string>()).add(d.codigoAlumno));
    const alumno = alumnoPorCodigo.get(d.codigoAlumno);
    const actual = s.matriculas.find((m) => m.alumno.codigo === d.codigoAlumno);
    const clave = `${d.codigoAlumno} en ${legible(d.codigoCurso, d.codigoSeccion, d.periodo)}`;
    const cambios: CambioCampoDTO[] = [];
    if (alumno && alumno.nombre !== d.nombre) {
      cambios.push({ campo: 'Nombre', antes: alumno.nombre, despues: d.nombre });
    }
    if (alumno && alumno.correo !== d.correo) {
      cambios.push({ campo: 'Correo', antes: alumno.correo, despues: d.correo });
    }
    const movilidad = d.movilidadReducida || alumno?.condicionAccesible === true;
    if (!actual) {
      nuevas++;
      if (!alumno) cambios.push({ campo: 'Alumno nuevo', antes: null, despues: d.nombre });
      filasVista.push({
        fila,
        clave,
        estado: 'nueva',
        cambios,
        ...(s._count.asignaciones > 0 ? { necesitaReasignacion: true } : {}),
      });
      continue;
    }
    if (actual.movilidadReducida !== movilidad) {
      cambios.push({
        campo: 'Movilidad reducida',
        antes: siNo(actual.movilidadReducida),
        despues: siNo(movilidad),
      });
    }
    filasVista.push({ fila, clave, estado: estadoDe(cambios), cambios });
  }

  const seRetiran: RetiroVistaPreviaDTO[] = [];
  if (modo === 'sincronizar') {
    for (const s of secciones) {
      const vienen = enArchivo.get(claveSeccion(s.curso.codigo, s.codigoSeccion, s.periodo));
      if (!vienen) continue;
      for (const m of s.matriculas) {
        if (vienen.has(m.alumno.codigo)) continue;
        seRetiran.push({
          clave: `${m.alumno.codigo} en ${legible(s.curso.codigo, s.codigoSeccion, s.periodo)}`,
          descripcion: `${rotulo(s.curso.codigo, s.codigoSeccion)}: ${m.alumno.codigo} ${m.alumno.nombre}`,
        });
      }
    }
  }

  const alumnosNuevos = codigos.filter((c) => !alumnoPorCodigo.has(c)).length;
  const retiradas = seRetiran.length;
  return {
    filas: filasVista,
    seRetiran,
    cambios: { matriculasNuevas: nuevas, matriculasRetiradas: retiradas, alumnosNuevos },
    frases: [
      ...siHay(
        nuevas,
        `${segun(nuevas, 'Se agregará', 'Se agregarán')} ${plural(nuevas, 'matrícula', 'matrículas')}`,
      ),
      ...siHay(
        retiradas,
        `${segun(retiradas, 'Se quitará', 'Se quitarán')} ${plural(retiradas, 'matrícula', 'matrículas')} (alumnos que ya no figuran en su sección)`,
      ),
      ...siHay(
        alumnosNuevos,
        `${segun(alumnosNuevos, 'Se registrará', 'Se registrarán')} ${plural(alumnosNuevos, 'alumno nuevo', 'alumnos nuevos')}`,
      ),
    ],
  };
}

async function vistaHorarios(filas: unknown[], db: Db, modo: ModoImportacionDTO): Promise<Calculo> {
  const datos = filasValidas(filas, HorarioSchema);
  const claves = new Map<string, { codigoCurso: string; codigoSeccion: string; periodo: string }>();
  for (const { d } of datos) claves.set(claveSeccion(d.codigoCurso, d.codigoSeccion, d.periodo), d);
  const secciones = await seccionesDelArchivo([...claves.values()], { horarios: true }, db);
  const porClave = new Map(
    secciones.map((s) => [claveSeccion(s.curso.codigo, s.codigoSeccion, s.periodo), s]),
  );

  const filasVista: FilaVistaPreviaDTO[] = [];
  const enArchivo = new Map<string, Set<string>>();
  let nuevos = 0;
  let actualizados = 0;
  for (const { fila, d } of datos) {
    const k = claveSeccion(d.codigoCurso, d.codigoSeccion, d.periodo);
    const s = porClave.get(k);
    if (!s || d.horaInicio >= d.horaFin) continue;
    const franja = `${d.diaSemana}|${d.horaInicio}`;
    enArchivo.set(k, (enArchivo.get(k) ?? new Set<string>()).add(franja));
    const actual = s.horarios.find((h) => `${h.diaSemana}|${h.horaInicio}` === franja);
    const clave = `${legible(d.codigoCurso, d.codigoSeccion, d.periodo)} · ${formatearBloqueHorario(d)}`;
    const conAula = s._count.asignaciones > 0 ? { necesitaReasignacion: true } : {};
    if (!actual) {
      nuevos++;
      filasVista.push({ fila, clave, estado: 'nueva', cambios: [], ...conAula });
    } else if (actual.horaFin !== d.horaFin) {
      actualizados++;
      filasVista.push({
        fila,
        clave,
        estado: 'con-cambios',
        cambios: [
          {
            campo: 'Horario',
            antes: formatearBloqueHorario(actual),
            despues: formatearBloqueHorario(d),
          },
        ],
        ...conAula,
      });
    } else {
      filasVista.push({ fila, clave, estado: 'sin-cambios', cambios: [] });
    }
  }

  const seRetiran: RetiroVistaPreviaDTO[] = [];
  if (modo === 'sincronizar') {
    for (const s of secciones) {
      const vienen = enArchivo.get(claveSeccion(s.curso.codigo, s.codigoSeccion, s.periodo));
      if (!vienen) continue;
      for (const h of s.horarios) {
        if (vienen.has(`${h.diaSemana}|${h.horaInicio}`)) continue;
        seRetiran.push({
          clave: `${legible(s.curso.codigo, s.codigoSeccion, s.periodo)} · ${formatearBloqueHorario(h)}`,
          descripcion: `${rotulo(s.curso.codigo, s.codigoSeccion)}: ${formatearBloqueHorario(h)}`,
        });
      }
    }
  }
  const retirados = seRetiran.length;

  return {
    filas: filasVista,
    seRetiran,
    cambios: {
      horariosNuevos: nuevos,
      horariosActualizados: actualizados,
      horariosRetirados: retirados,
    },
    frases: [
      ...siHay(
        nuevos,
        `${segun(nuevos, 'Se agregará', 'Se agregarán')} ${plural(nuevos, 'franja', 'franjas')} de horario`,
      ),
      ...siHay(
        actualizados,
        `Se cambiará la hora de fin de ${plural(actualizados, 'franja', 'franjas')}`,
      ),
      ...siHay(
        retirados,
        `${segun(retirados, 'Se quitará', 'Se quitarán')} ${plural(retirados, 'franja', 'franjas')} ${segun(retirados, 'que ya no figura', 'que ya no figuran')} (cambios de horario)`,
      ),
    ],
  };
}

async function vistaCursosSecciones(
  filas: unknown[],
  db: Db,
  modo: ModoImportacionDTO,
): Promise<Calculo> {
  const datos = filasValidas(filas, CursoSeccionSchema);
  const codigos = [...new Set(datos.map(({ d }) => d.codigoCurso))];
  const periodos = [...new Set(datos.map(({ d }) => d.periodo))];
  const cursos =
    codigos.length === 0
      ? []
      : await db.curso.findMany({
          where: { codigo: { in: codigos } },
          include: {
            secciones: {
              where: { periodo: { in: periodos } },
              include: {
                softwareRequerido: {
                  include: { software: { select: { nombre: true, version: true } } },
                },
                docente: { select: { codigoDocente: true, nombre: true } },
                _count: { select: { asignaciones: { where: CON_AULA } } },
              },
            },
          },
        });
  const cursoPorCodigo = new Map(cursos.map((c) => [c.codigo, c]));

  // DA-04: nombre de cada docente del archivo, para mostrar el cambio de docente.
  const codigosDocente = [
    ...new Set(datos.map(({ d }) => d.codigoDocente).filter((c): c is string => !!c)),
  ];
  const docentes =
    codigosDocente.length === 0
      ? []
      : await db.docente.findMany({
          where: { codigoDocente: { in: codigosDocente } },
          select: { codigoDocente: true, nombre: true },
        });
  const nombreDocente = new Map(docentes.map((d) => [d.codigoDocente, d.nombre]));

  // Software del archivo → programa del catálogo (una consulta por nombre distinto).
  const softwarePorTexto = new Map<string, { id: string; texto: string } | null>();
  for (const { d } of datos) {
    if (d.tipoEspacioRequerido !== TipoEspacio.LABORATORIO) continue;
    for (const t of d.stackSoftwareRequerido) {
      if (softwarePorTexto.has(t)) continue;
      const sw = await resolverSoftwarePorNombre(t, undefined, db);
      softwarePorTexto.set(t, sw ? { id: sw.id, texto: formatearSoftware(sw) } : null);
    }
  }

  const filasVista: FilaVistaPreviaDTO[] = [];
  const enArchivo = new Map<string, Set<string>>();
  const cursosRevisados = new Set<string>();
  let nuevas = 0;
  let reactivadas = 0;
  for (const { fila, d } of datos) {
    const curso = cursoPorCodigo.get(d.codigoCurso);
    const kCurso = `${d.codigoCurso}|${d.periodo}`;
    enArchivo.set(kCurso, (enArchivo.get(kCurso) ?? new Set<string>()).add(d.codigoSeccion));
    const clave = legible(d.codigoCurso, d.codigoSeccion, d.periodo);
    const cambios: CambioCampoDTO[] = [];

    // Los datos del curso se comparan en su primera fila.
    if (curso && !cursosRevisados.has(d.codigoCurso)) {
      cursosRevisados.add(d.codigoCurso);
      if (curso.nombre !== d.nombreCurso) {
        cambios.push({ campo: 'Nombre del curso', antes: curso.nombre, despues: d.nombreCurso });
      }
      if (d.ciclo !== undefined && curso.ciclo !== d.ciclo) {
        cambios.push({
          campo: 'Ciclo',
          antes: curso.ciclo === null ? null : String(curso.ciclo),
          despues: String(d.ciclo),
        });
      }
      if (d.creditos !== undefined && curso.creditos !== d.creditos) {
        cambios.push({
          campo: 'Créditos',
          antes: curso.creditos === null ? null : String(curso.creditos),
          despues: String(d.creditos),
        });
      }
    }

    const seccion = curso?.secciones.find(
      (s) => s.codigoSeccion === d.codigoSeccion && s.periodo === d.periodo,
    );
    if (!seccion) {
      nuevas++;
      filasVista.push({ fila, clave, estado: 'nueva', cambios: [] });
      continue;
    }

    if (seccion.tipoEspacioRequerido !== d.tipoEspacioRequerido) {
      cambios.push({
        campo: 'Tipo de aula',
        antes: ETIQUETA_TIPO[seccion.tipoEspacioRequerido],
        despues: ETIQUETA_TIPO[d.tipoEspacioRequerido],
      });
    }
    if (d.codigoDocente && seccion.docente?.codigoDocente !== d.codigoDocente) {
      cambios.push({
        campo: 'Docente',
        antes: seccion.docente?.nombre ?? null,
        despues: nombreDocente.get(d.codigoDocente) ?? d.codigoDocente,
      });
    }
    if (!seccion.activa) {
      reactivadas++;
      cambios.push({ campo: 'Estado', antes: 'Inactiva', despues: 'Activa' });
    }
    const textos =
      d.tipoEspacioRequerido === TipoEspacio.LABORATORIO ? d.stackSoftwareRequerido : [];
    const nuevosSw = textos
      .map((t) => softwarePorTexto.get(t))
      .filter((s): s is { id: string; texto: string } => !!s);
    const idsNuevos = new Set(nuevosSw.map((s) => s.id));
    const idsActuales = new Set(seccion.softwareRequerido.map((r) => r.softwareId));
    if (idsNuevos.size !== idsActuales.size || [...idsNuevos].some((id) => !idsActuales.has(id))) {
      const lista = (l: string[]) => (l.length > 0 ? l.join(', ') : 'Ninguno');
      cambios.push({
        campo: 'Software',
        antes: lista(seccion.softwareRequerido.map((r) => formatearSoftware(r.software))),
        despues: lista([...new Set(nuevosSw.map((s) => s.texto))]),
      });
    }
    const afectaAula = cambios.some((c) => c.campo === 'Tipo de aula' || c.campo === 'Software');
    filasVista.push({
      fila,
      clave,
      estado: estadoDe(cambios),
      cambios,
      ...(afectaAula && seccion._count.asignaciones > 0 ? { necesitaReasignacion: true } : {}),
    });
  }

  const seRetiran: RetiroVistaPreviaDTO[] = [];
  if (modo === 'sincronizar') {
    for (const [kCurso, vienen] of enArchivo) {
      const [codigoCurso, periodo] = kCurso.split('|');
      for (const s of cursoPorCodigo.get(codigoCurso)?.secciones ?? []) {
        if (s.periodo !== periodo || !s.activa || vienen.has(s.codigoSeccion)) continue;
        seRetiran.push({
          clave: legible(codigoCurso, s.codigoSeccion, periodo),
          descripcion: `${legible(codigoCurso, s.codigoSeccion, periodo)}: pasará a inactiva y liberará su aula`,
        });
      }
    }
  }
  const inactivadas = seRetiran.length;
  const cursosNuevos = codigos.filter((c) => !cursoPorCodigo.has(c)).length;

  return {
    filas: filasVista,
    seRetiran,
    cambios: {
      cursosNuevos,
      seccionesNuevas: nuevas,
      seccionesReactivadas: reactivadas,
      seccionesInactivadas: inactivadas,
    },
    frases: [
      ...siHay(
        cursosNuevos,
        `${segun(cursosNuevos, 'Se creará', 'Se crearán')} ${plural(cursosNuevos, 'curso', 'cursos')}`,
      ),
      ...siHay(
        nuevas,
        `${segun(nuevas, 'Se agregará', 'Se agregarán')} ${plural(nuevas, 'sección', 'secciones')}`,
      ),
      ...siHay(
        reactivadas,
        `${segun(reactivadas, 'Se volverá', 'Se volverán')} a activar ${plural(reactivadas, 'sección', 'secciones')}`,
      ),
      ...siHay(
        inactivadas,
        `${segun(inactivadas, 'Se marcará inactiva', 'Se marcarán inactivas')} ${plural(inactivadas, 'sección', 'secciones')} ${segun(inactivadas, 'que ya no figura', 'que ya no figuran')} en su curso`,
      ),
    ],
  };
}

async function vistaDocentes(filas: unknown[], db: Db): Promise<Calculo> {
  const datos = filasValidas(filas, DocenteSchema);
  const codigos = [...new Set(datos.map(({ d }) => d.codigoDocente))];
  const existentes =
    codigos.length === 0
      ? []
      : await db.docente.findMany({ where: { codigoDocente: { in: codigos } } });
  const porCodigo = new Map(existentes.map((e) => [e.codigoDocente, e]));

  const filasVista: FilaVistaPreviaDTO[] = [];
  let nuevos = 0;
  let actualizados = 0;
  for (const { fila, d } of datos) {
    const actual = porCodigo.get(d.codigoDocente);
    const clave = `${d.codigoDocente} · ${d.nombre}`;
    if (!actual) {
      nuevos++;
      filasVista.push({ fila, clave, estado: 'nueva', cambios: [] });
      continue;
    }
    const cambios: CambioCampoDTO[] = [];
    if (actual.nombre !== d.nombre) {
      cambios.push({ campo: 'Nombre', antes: actual.nombre, despues: d.nombre });
    }
    if (actual.correoInstitucional !== d.correoInstitucional) {
      cambios.push({
        campo: 'Correo',
        antes: actual.correoInstitucional,
        despues: d.correoInstitucional,
      });
    }
    if (actual.departamento !== d.departamento) {
      cambios.push({ campo: 'Departamento', antes: actual.departamento, despues: d.departamento });
    }
    if (cambios.length > 0) actualizados++;
    filasVista.push({ fila, clave, estado: estadoDe(cambios), cambios });
  }
  return {
    filas: filasVista,
    seRetiran: [],
    cambios: { docentesNuevos: nuevos, docentesActualizados: actualizados },
    frases: [
      ...siHay(
        nuevos,
        `${segun(nuevos, 'Se registrará', 'Se registrarán')} ${plural(nuevos, 'docente nuevo', 'docentes nuevos')}`,
      ),
      ...siHay(
        actualizados,
        `Se actualizarán los datos de ${plural(actualizados, 'docente', 'docentes')}`,
      ),
    ],
  };
}

/** Agrupa los errores de validación (“Fila 5: …”) por su línea de la hoja. */
function erroresPorFila(errores: string[]): Map<number, string[]> {
  const porFila = new Map<number, string[]>();
  for (const e of errores) {
    const m = /^Fila (\d+)/.exec(e);
    if (!m) continue;
    const n = Number(m[1]);
    porFila.set(n, [...(porFila.get(n) ?? []), e]);
  }
  return porFila;
}

export async function calcularVistaPrevia(
  tipo: TipoImportacion,
  filas: unknown[],
  db: Db,
  modo: ModoImportacionDTO = 'agregar',
): Promise<VistaPreviaImportacionDTO> {
  const validacion = await validarImportacion(tipo, filas, db, modo);
  const calculo =
    tipo === 'matriculas'
      ? await vistaMatriculas(filas, db, modo)
      : tipo === 'horarios'
        ? await vistaHorarios(filas, db, modo)
        : tipo === 'cursos-secciones'
          ? await vistaCursosSecciones(filas, db, modo)
          : await vistaDocentes(filas, db);

  // §8.5: las filas con errores se muestran aparte para corregirlas o excluirlas.
  const clasificadas = new Map(calculo.filas.map((f) => [f.fila, f]));
  for (const [fila, errores] of erroresPorFila(validacion.errores)) {
    const previa = clasificadas.get(fila);
    clasificadas.set(fila, {
      fila,
      clave: previa?.clave ?? `Fila ${fila}`,
      estado: 'con-errores',
      cambios: previa?.cambios ?? [],
      errores,
    });
  }
  const filasVista = [...clasificadas.values()].sort((a, b) => a.fila - b.fila);
  const cuantas = (estado: FilaVistaPreviaDTO['estado']) =>
    filasVista.filter((f) => f.estado === estado).length;
  const conteos: ConteosVistaPreviaDTO = {
    nuevas: cuantas('nueva'),
    conCambios: cuantas('con-cambios'),
    sinCambios: cuantas('sin-cambios'),
    conErrores: cuantas('con-errores'),
    seRetiran: calculo.seRetiran.length,
  };

  // Con errores la importación no guarda nada (Issue 1.16): las cifras y frases quedan vacías.
  const hayErrores = validacion.errores.length > 0;
  return {
    tipo,
    filasRecibidas: filas.length,
    errores: validacion.errores,
    advertencias: validacion.advertencias,
    cambios: hayErrores ? {} : calculo.cambios,
    frases: hayErrores ? [] : calculo.frases,
    retiros: hayErrores ? [] : calculo.seRetiran.map((r) => r.descripcion),
    modo,
    filas: filasVista,
    seRetiran: calculo.seRetiran,
    conteos,
  };
}
