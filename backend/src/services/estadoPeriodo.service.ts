import { PrismaClient, TipoEspacio } from '@prisma/client';
import { contarSecciones } from '../lib/clasesAgrupadas';
import { HttpError } from '../lib/http';
import { AvisoEstadoPeriodoDTO, EstadoPeriodoDTO } from '../types/importacion';
import { obtenerPeriodoVigente } from './periodo.service';
import { ultimoLoteGuardado } from './loteImportacion.service';

/**
 * A-02 / A-03 / A-05 (auditoría) — GET /api/v1/admin/periodo/estado[?periodo=].
 *
 * El estado de cada dato se calcula sobre la base, venga del seed, de un CSV o de un alta a mano
 * (“116 secciones · 3 sin horario · 1 sin docente”), y no sobre si hubo una carga por archivo.
 * Cada aviso trae el filtro de la lista que muestra lo que falta; cuando nada bloquea,
 * `listoParaAsignar` permite ofrecer “Asignar aulas” al final de la lista de verificación.
 */

function plural(n: number, singular: string, varias: string): string {
  return `${n} ${n === 1 ? singular : varias}`;
}

export async function obtenerEstadoPeriodo(
  prisma: PrismaClient,
  periodoPedido?: string,
): Promise<EstadoPeriodoDTO> {
  const periodo = periodoPedido ?? (await obtenerPeriodoVigente(prisma));
  const registro = periodo
    ? await prisma.periodo.findUnique({ where: { codigo: periodo }, select: { estado: true } })
    : null;
  if (periodoPedido && !registro) throw new HttpError(404, `El periodo ${periodoPedido} no existe`);

  const activas = { periodo: periodo ?? '', activa: true };
  const deSeccionActiva = { seccion: activas };
  const [
    cursos,
    secciones,
    seccionesInactivas,
    seccionesSinHorario,
    seccionesSinDocente,
    seccionesSinMatriculas,
    laboratoriosSinSoftware,
    horarios,
    matriculas,
    alumnos,
    docentes,
    docentesSinCuenta,
    ultimaImportacion,
  ] = await Promise.all([
    prisma.curso.count({ where: { secciones: { some: activas } } }),
    // La teoría y el laboratorio de un grupo son una sola sección: se cuentan grupos, no filas.
    prisma.seccion
      .findMany({ where: activas, select: { cursoId: true, codigoSeccion: true } })
      .then(contarSecciones),
    prisma.seccion.count({ where: { periodo: periodo ?? '', activa: false } }),
    prisma.seccion.count({ where: { ...activas, horarios: { none: {} } } }),
    prisma.seccion.count({ where: { ...activas, docenteId: null } }),
    prisma.seccion.count({ where: { ...activas, matriculas: { none: {} } } }),
    prisma.seccion.count({
      where: {
        ...activas,
        tipoEspacioRequerido: TipoEspacio.LABORATORIO,
        softwareRequerido: { none: {} },
      },
    }),
    prisma.horario.count({ where: deSeccionActiva }),
    prisma.matricula.count({ where: deSeccionActiva }),
    prisma.alumno.count({ where: { matriculas: { some: deSeccionActiva } } }),
    prisma.docente.count(),
    prisma.docente.count({ where: { cuentaId: null } }),
    ultimoLoteGuardado(prisma),
  ]);

  const avisos: AvisoEstadoPeriodoDTO[] = [];
  if (secciones === 0) {
    avisos.push({
      clave: 'sin-secciones',
      mensaje: 'El periodo no tiene secciones',
      cantidad: 0,
      bloquea: true,
      filtro: { pestana: 'secciones', valor: 'TODAS' },
    });
  }
  if (seccionesSinHorario > 0) {
    avisos.push({
      clave: 'sin-horario',
      mensaje: `${plural(seccionesSinHorario, 'sección', 'secciones')} sin horario`,
      cantidad: seccionesSinHorario,
      bloquea: true,
      filtro: { pestana: 'secciones', valor: 'SIN_HORARIO' },
    });
  }
  if (secciones > 0 && matriculas === 0) {
    avisos.push({
      clave: 'sin-matriculas',
      mensaje: 'El periodo no tiene matrículas',
      cantidad: seccionesSinMatriculas,
      bloquea: true,
      filtro: { pestana: 'secciones', valor: 'SIN_MATRICULAS' },
    });
  } else if (seccionesSinMatriculas > 0) {
    avisos.push({
      clave: 'sin-matriculas',
      mensaje: `${plural(seccionesSinMatriculas, 'sección', 'secciones')} sin alumnos`,
      cantidad: seccionesSinMatriculas,
      bloquea: false,
      filtro: { pestana: 'secciones', valor: 'SIN_MATRICULAS' },
    });
  }
  if (seccionesSinDocente > 0) {
    avisos.push({
      clave: 'sin-docente',
      mensaje: `${plural(seccionesSinDocente, 'sección', 'secciones')} sin docente`,
      cantidad: seccionesSinDocente,
      bloquea: false,
      filtro: { pestana: 'secciones', valor: 'SIN_DOCENTE' },
    });
  }
  if (laboratoriosSinSoftware > 0) {
    avisos.push({
      clave: 'laboratorio-sin-software',
      mensaje: `${plural(laboratoriosSinSoftware, 'sección', 'secciones')} de laboratorio sin software`,
      cantidad: laboratoriosSinSoftware,
      bloquea: false,
      filtro: { pestana: 'secciones', valor: 'LABORATORIO_SIN_SOFTWARE' },
    });
  }
  if (docentesSinCuenta > 0) {
    avisos.push({
      clave: 'docentes-sin-cuenta',
      mensaje: `${plural(docentesSinCuenta, 'docente', 'docentes')} sin cuenta`,
      cantidad: docentesSinCuenta,
      bloquea: false,
      filtro: { pestana: 'docentes', valor: 'SIN_CUENTA' },
    });
  }

  return {
    periodo,
    estadoPeriodo: registro?.estado ?? null,
    conteos: {
      cursos,
      secciones,
      seccionesInactivas,
      seccionesSinHorario,
      seccionesSinDocente,
      seccionesSinMatriculas,
      laboratoriosSinSoftware,
      horarios,
      docentes,
      docentesSinCuenta,
      alumnos,
      matriculas,
    },
    datos: {
      'cursos-secciones': { cargado: secciones > 0, cantidad: secciones },
      horarios: { cargado: horarios > 0, cantidad: horarios },
      matriculas: { cargado: matriculas > 0, cantidad: matriculas },
      docentes: { cargado: docentes > 0, cantidad: docentes },
    },
    avisos,
    ultimaImportacion,
    listoParaAsignar: periodo !== null && !avisos.some((a) => a.bloquea),
  };
}
