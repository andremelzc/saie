import { rotuloSeccionPorCodigo } from '../lib/clasesAgrupadas';
import {
  EstadoAsignacion,
  EstadoPeriodo,
  ModoImportacion,
  OrigenImportacion,
  Prisma,
  PrismaClient,
  ResultadoImportacion,
  TipoArchivoImportacion,
} from '@prisma/client';
import { HttpError } from '../lib/http';
import { registrarDecision } from './auditoriaAcciones.service';
import { CuentaConNombreDTO, resolverCuentas } from '../lib/nombresCuenta';
import { CambioAplicado, mismoSoftware, resumirCambios } from '../lib/registroCambios';
import {
  ContextoImportacion,
  DetalleLoteImportacionDTO,
  HistorialImportacionesDTO,
  LoteImportacionDTO,
  ModoImportacionDTO,
  OrigenImportacionDTO,
  ResultadoDeshacerDTO,
  TipoImportacion,
} from '../types/importacion';

/**
 * DA-05 (auditoría): historial de importaciones y “Deshacer”.
 *
 * Cada importación queda en `importaciones` (quién, cuándo, tipo y resultado, Issue 4.54) y su
 * detalle en `lotes_importacion`: modo, origen, archivo, errores de cada intento y los cambios
 * aplicados con su valor anterior. “Deshacer” recorre esos cambios en orden inverso y solo
 * revierte lo que sigue como lo dejó la importación; lo que cambió después se informa y se deja.
 */

export const MODO_PRISMA: Record<ModoImportacionDTO, ModoImportacion> = {
  agregar: ModoImportacion.AGREGAR,
  sincronizar: ModoImportacion.SINCRONIZAR,
};

const MODO_DTO: Record<ModoImportacion, ModoImportacionDTO> = {
  AGREGAR: 'agregar',
  SINCRONIZAR: 'sincronizar',
};

const ORIGEN_PRISMA: Record<OrigenImportacionDTO, OrigenImportacion> = {
  csv: OrigenImportacion.CSV,
  xlsx: OrigenImportacion.XLSX,
  texto: OrigenImportacion.TEXTO,
  json: OrigenImportacion.JSON,
  pdf: OrigenImportacion.PDF,
};

const ORIGEN_DTO: Record<OrigenImportacion, OrigenImportacionDTO> = {
  CSV: 'csv',
  XLSX: 'xlsx',
  TEXTO: 'texto',
  JSON: 'json',
  PDF: 'pdf',
};

export const TIPO_ARCHIVO: Record<TipoImportacion, TipoArchivoImportacion> = {
  'cursos-secciones': TipoArchivoImportacion.CURSOS_SECCIONES,
  horarios: TipoArchivoImportacion.HORARIOS,
  matriculas: TipoArchivoImportacion.MATRICULAS,
  docentes: TipoArchivoImportacion.DOCENTES,
};

const TIPO_DTO = Object.fromEntries(Object.entries(TIPO_ARCHIVO).map(([t, a]) => [a, t])) as Record<
  TipoArchivoImportacion,
  TipoImportacion
>;

/** Periodo de las filas: el que más se repite; `null` si ninguna lo trae (docentes). */
export function periodoDeLasFilas(filas: unknown[]): string | null {
  const veces = new Map<string, number>();
  for (const f of filas) {
    const p = (f as { periodo?: unknown } | null)?.periodo;
    if (typeof p === 'string' && p.trim() !== '')
      veces.set(p.trim(), (veces.get(p.trim()) ?? 0) + 1);
  }
  let mejor: string | null = null;
  let max = 0;
  for (const [p, n] of veces) {
    if (n > max) {
      mejor = p;
      max = n;
    }
  }
  return mejor;
}

const TITULO_TIPO: Record<TipoImportacion, string> = {
  'cursos-secciones': 'cursos y secciones',
  horarios: 'horarios',
  matriculas: 'matrículas',
  docentes: 'docentes',
};

const ORIGEN_LLANO: Record<OrigenImportacionDTO, string> = {
  csv: 'CSV',
  xlsx: 'Excel',
  texto: 'lista pegada',
  json: 'sistema',
  pdf: 'reporte del SUM',
};

/** L-05: “3 nuevos · 6 actualizados · 1 retirado”, a partir de las cifras `entidad.accion`. */
function cifrasLlanas(cifras: Record<string, number>): string {
  let nuevos = 0;
  let actualizados = 0;
  let retirados = 0;
  for (const [clave, n] of Object.entries(cifras)) {
    const accion = clave.split('.')[1];
    if (accion === 'crear') nuevos += n;
    else if (accion === 'actualizar') actualizados += n;
    else retirados += n;
  }
  const partes = [
    nuevos > 0 ? `${nuevos} ${nuevos === 1 ? 'nuevo' : 'nuevos'}` : null,
    actualizados > 0
      ? `${actualizados} ${actualizados === 1 ? 'actualizado' : 'actualizados'}`
      : null,
    retirados > 0 ? `${retirados} ${retirados === 1 ? 'retirado' : 'retirados'}` : null,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(' · ') : 'sin cambios';
}

/** L-05: la importación guardada, como un hecho del Historial. */
export async function registrarImportacionEnHistorial(
  prisma: Pick<PrismaClient, 'registroAuditoria'>,
  datos: {
    tipo: TipoImportacion;
    cuentaId: string | null;
    contexto: ContextoImportacion;
    periodo: string | null;
    cambios: CambioAplicado[];
  },
): Promise<void> {
  const archivo = datos.contexto.nombreArchivo ? ` “${datos.contexto.nombreArchivo}”` : '';
  await registrarDecision(prisma, {
    tipoEvento: 'IMPORTACION',
    cuentaId: datos.cuentaId,
    detalle: `Importación de ${TITULO_TIPO[datos.tipo]}${datos.periodo ? ` del periodo ${datos.periodo}` : ''} (${ORIGEN_LLANO[datos.contexto.origen]}${archivo}): ${cifrasLlanas(resumirCambios(datos.cambios))}`,
  });
}

/** Guarda el detalle del lote de una importación ya registrada. */
export async function registrarLote(
  prisma: Pick<PrismaClient, 'loteImportacion'>,
  datos: {
    importacionId: string;
    contexto: ContextoImportacion;
    periodo: string | null;
    cambios: CambioAplicado[];
    errores: string[];
  },
): Promise<void> {
  await prisma.loteImportacion.create({
    data: {
      importacionId: datos.importacionId,
      modo: MODO_PRISMA[datos.contexto.modo],
      origen: ORIGEN_PRISMA[datos.contexto.origen],
      nombreArchivo: datos.contexto.nombreArchivo?.slice(0, 255) ?? null,
      periodo: datos.periodo,
      resumen: resumirCambios(datos.cambios),
      errores: datos.errores,
      cambios: datos.cambios as unknown as Prisma.InputJsonValue,
    },
  });
}

const INCLUIR_LOTE = { lote: true } satisfies Prisma.ImportacionInclude;
type ImportacionConLote = Prisma.ImportacionGetPayload<{ include: typeof INCLUIR_LOTE }>;

function comoLista(valor: Prisma.JsonValue | null | undefined): string[] {
  return Array.isArray(valor) ? valor.filter((v): v is string => typeof v === 'string') : [];
}

function comoCifras(valor: Prisma.JsonValue | null | undefined): Record<string, number> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return {};
  return Object.fromEntries(
    Object.entries(valor).filter((e): e is [string, number] => typeof e[1] === 'number'),
  );
}

const ESTADOS_ABIERTOS: EstadoPeriodo[] = [EstadoPeriodo.EN_PREPARACION, EstadoPeriodo.VIGENTE];

/** Por qué no se puede deshacer un lote; `null` si se puede. */
function motivoNoDeshacer(
  imp: ImportacionConLote,
  estados: Map<string, EstadoPeriodo>,
): string | null {
  if (!imp.lote) return 'Esta importación es anterior al historial y no guardó sus cambios.';
  if (imp.lote.deshechoEn) return 'Esta importación ya se deshizo.';
  if (imp.resultado === ResultadoImportacion.RECHAZADA) return 'No se guardó ninguna fila.';
  const cambios = Array.isArray(imp.lote.cambios) ? imp.lote.cambios : [];
  if (cambios.length === 0) return 'La importación no cambió ningún dato.';
  if (imp.lote.periodo) {
    const estado = estados.get(imp.lote.periodo);
    if (estado && !ESTADOS_ABIERTOS.includes(estado)) {
      return `El periodo ${imp.lote.periodo} ya terminó y solo admite consulta.`;
    }
  }
  return null;
}

async function estadosDePeriodos(
  prisma: Pick<PrismaClient, 'periodo'>,
  importaciones: ImportacionConLote[],
): Promise<Map<string, EstadoPeriodo>> {
  const codigos = [
    ...new Set(importaciones.flatMap((i) => (i.lote?.periodo ? [i.lote.periodo] : []))),
  ];
  if (codigos.length === 0) return new Map();
  const filas = await prisma.periodo.findMany({
    where: { codigo: { in: codigos } },
    select: { codigo: true, estado: true },
  });
  return new Map(filas.map((p) => [p.codigo, p.estado]));
}

function aDTO(
  imp: ImportacionConLote,
  cuentas: Map<string, CuentaConNombreDTO>,
  estados: Map<string, EstadoPeriodo>,
): LoteImportacionDTO {
  const motivo = motivoNoDeshacer(imp, estados);
  const lote = imp.lote;
  return {
    id: imp.id,
    tipo: TIPO_DTO[imp.tipo],
    fecha: imp.fecha.toISOString(),
    cuenta: imp.cuentaId ? (cuentas.get(imp.cuentaId) ?? null) : null,
    resultado: imp.resultado,
    filasRecibidas: imp.filasRecibidas,
    filasAceptadas: imp.filasAceptadas,
    filasRechazadas: imp.filasRechazadas,
    cuentasCreadas: imp.cuentasCreadas,
    modo: lote ? MODO_DTO[lote.modo] : null,
    origen: lote ? ORIGEN_DTO[lote.origen] : null,
    nombreArchivo: lote?.nombreArchivo ?? null,
    periodo: lote?.periodo ?? null,
    resumen: comoCifras(lote?.resumen),
    cantidadErrores: lote ? comoLista(lote.errores).length : imp.filasRechazadas,
    sePuedeDeshacer: motivo === null,
    motivoNoDeshacer: motivo,
    deshecho: lote?.deshechoEn
      ? {
          fecha: lote.deshechoEn.toISOString(),
          cuenta: lote.deshechoPor ? (cuentas.get(lote.deshechoPor) ?? null) : null,
        }
      : null,
  };
}

async function aDTOs(
  prisma: Pick<PrismaClient, 'cuenta' | 'periodo'>,
  importaciones: ImportacionConLote[],
): Promise<LoteImportacionDTO[]> {
  const [cuentas, estados] = await Promise.all([
    resolverCuentas(
      importaciones.flatMap((i) => [
        ...(i.cuentaId ? [i.cuentaId] : []),
        ...(i.lote?.deshechoPor ? [i.lote.deshechoPor] : []),
      ]),
      prisma,
    ),
    estadosDePeriodos(prisma, importaciones),
  ]);
  return importaciones.map((i) => aDTO(i, cuentas, estados));
}

/** DA-05 — GET /api/v1/admin/importaciones: el historial, del más reciente al más antiguo. */
export async function listarLotes(
  prisma: Pick<PrismaClient, 'importacion' | 'cuenta' | 'periodo'>,
  filtro: { tipo?: TipoImportacion; periodo?: string; pagina: number; porPagina: number },
): Promise<HistorialImportacionesDTO> {
  const where: Prisma.ImportacionWhereInput = {
    ...(filtro.tipo ? { tipo: TIPO_ARCHIVO[filtro.tipo] } : {}),
    ...(filtro.periodo ? { lote: { periodo: filtro.periodo } } : {}),
  };
  const [total, filas] = await Promise.all([
    prisma.importacion.count({ where }),
    prisma.importacion.findMany({
      where,
      include: INCLUIR_LOTE,
      orderBy: { fecha: 'desc' },
      skip: (filtro.pagina - 1) * filtro.porPagina,
      take: filtro.porPagina,
    }),
  ]);
  return {
    lotes: await aDTOs(prisma, filas),
    total,
    pagina: filtro.pagina,
    porPagina: filtro.porPagina,
  };
}

/** La importación más reciente que guardó algo (para el estado del periodo). */
export async function ultimoLoteGuardado(
  prisma: Pick<PrismaClient, 'importacion' | 'cuenta' | 'periodo'>,
): Promise<LoteImportacionDTO | null> {
  const fila = await prisma.importacion.findFirst({
    where: {
      resultado: { not: ResultadoImportacion.RECHAZADA },
      OR: [{ lote: null }, { lote: { deshechoEn: null } }],
    },
    include: INCLUIR_LOTE,
    orderBy: { fecha: 'desc' },
  });
  return fila ? (await aDTOs(prisma, [fila]))[0] : null;
}

/** DA-05 — GET /api/v1/admin/importaciones/:id: el lote con sus errores. 404 si no existe. */
export async function obtenerLote(
  prisma: Pick<PrismaClient, 'importacion' | 'cuenta' | 'periodo'>,
  id: string,
): Promise<DetalleLoteImportacionDTO> {
  const fila = await prisma.importacion.findUnique({ where: { id }, include: INCLUIR_LOTE });
  if (!fila) throw new HttpError(404, 'La importación no existe');
  const [dto] = await aDTOs(prisma, [fila]);
  return {
    ...dto,
    errores: comoLista(fila.lote?.errores),
    deshacerOmitidos: comoLista(fila.lote?.deshacerOmitidos),
  };
}

// ---------------------------------------------------------------------------------------------
// Deshacer
// ---------------------------------------------------------------------------------------------

type Tx = Prisma.TransactionClient;

interface Reversion {
  revertidos: Record<string, number>;
  omitidos: string[];
  requiereAsignacion: boolean;
}

const ESTADOS_CON_AULA = [EstadoAsignacion.VIGENTE, EstadoAsignacion.ESCALADA];

async function nombreSeccion(tx: Tx, seccionId: string): Promise<string> {
  const s = await tx.seccion.findUnique({
    where: { id: seccionId },
    select: { codigoSeccion: true, periodo: true, curso: { select: { codigo: true } } },
  });
  return s
    ? `${rotuloSeccionPorCodigo(s.curso.codigo, s.codigoSeccion)} (${s.periodo})`
    : 'una sección borrada';
}

async function codigoAlumno(tx: Tx, alumnoId: string): Promise<string> {
  const a = await tx.alumno.findUnique({ where: { id: alumnoId }, select: { codigo: true } });
  return a?.codigo ?? 'un alumno borrado';
}

/** Borra la cuenta creada por la importación si ya no la usa ninguna persona. */
async function borrarCuentaCreada(tx: Tx, cuentaId: string | null): Promise<void> {
  if (!cuentaId) return;
  const cuenta = await tx.cuenta.findUnique({
    where: { id: cuentaId },
    select: { alumno: { select: { id: true } }, docente: { select: { id: true } } },
  });
  if (!cuenta || cuenta.alumno || cuenta.docente) return;
  await tx.cuenta.delete({ where: { id: cuentaId } });
}

/** Revierte un cambio. Devuelve `null` si se revirtió, o el motivo por el que se dejó. */
async function revertir(tx: Tx, c: CambioAplicado, r: Reversion): Promise<string | null> {
  switch (c.e) {
    case 'curso': {
      const curso = await tx.curso.findUnique({
        where: { id: c.id },
        include: { _count: { select: { secciones: true } } },
      });
      if (!curso) return null;
      if (c.a === 'crear') {
        if (curso._count.secciones > 0) {
          return `El curso ${c.codigo} se conserva porque tiene secciones.`;
        }
        await tx.curso.delete({ where: { id: c.id } });
        return null;
      }
      const actual = { nombre: curso.nombre, ciclo: curso.ciclo, creditos: curso.creditos };
      if (
        actual.nombre !== c.despues.nombre ||
        actual.ciclo !== c.despues.ciclo ||
        actual.creditos !== c.despues.creditos
      ) {
        return `El curso ${c.codigo} cambió después de importar; se deja como está.`;
      }
      await tx.curso.update({ where: { id: c.id }, data: c.antes });
      return null;
    }
    case 'seccion': {
      const seccion = await tx.seccion.findUnique({
        where: { id: c.id },
        include: {
          softwareRequerido: true,
          _count: {
            select: {
              horarios: true,
              matriculas: true,
              asignaciones: true,
              solicitudesSoftware: true,
              fusionesComoTeoria: true,
              fusionesComoLaboratorio: true,
              clasesEnFecha: true,
              pedidosInstalacion: true,
            },
          },
        },
      });
      if (!seccion) return null;
      if (c.a === 'crear') {
        const enUso = Object.values(seccion._count).some((n) => n > 0);
        if (!enUso) {
          await tx.seccion.delete({ where: { id: c.id } });
          return null;
        }
        // Tiene horarios, alumnos o historial: no se borra, se desactiva y se libera su aula.
        await tx.seccion.update({ where: { id: c.id }, data: { activa: false } });
        await tx.asignacion.updateMany({
          where: { seccionId: c.id, estado: { in: ESTADOS_CON_AULA } },
          data: { estado: EstadoAsignacion.HISTORICA },
        });
        r.requiereAsignacion = true;
        return `La sección ${c.clave} se desactivó en lugar de borrarse porque ya tiene horarios, alumnos o historial.`;
      }
      if (c.a === 'inactivar') {
        if (seccion.activa) return null;
        await tx.seccion.update({ where: { id: c.id }, data: { activa: true } });
        r.requiereAsignacion = true;
        return null;
      }
      const actual = {
        tipoEspacioRequerido: seccion.tipoEspacioRequerido,
        activa: seccion.activa,
        software: seccion.softwareRequerido.map((s) => ({
          softwareId: s.softwareId,
          comparacionVersion: s.comparacionVersion,
        })),
      };
      // DA-04: el docente solo se compara y se restaura si la importación lo cambió.
      const cambioDocente = c.despues.docenteId !== undefined;
      if (
        actual.tipoEspacioRequerido !== c.despues.tipoEspacioRequerido ||
        actual.activa !== c.despues.activa ||
        (cambioDocente && (seccion.docenteId ?? null) !== c.despues.docenteId) ||
        !mismoSoftware(actual.software, c.despues.software)
      ) {
        return `La sección ${c.clave} cambió después de importar; se deja como está.`;
      }
      // El software del catálogo pudo darse de baja: solo se restaura el que sigue existiendo.
      const existentes = await tx.software.findMany({
        where: { id: { in: c.antes.software.map((s) => s.softwareId) } },
        select: { id: true },
      });
      const vigentes = new Set(existentes.map((s) => s.id));
      await tx.seccion.update({
        where: { id: c.id },
        data: {
          tipoEspacioRequerido: c.antes.tipoEspacioRequerido,
          activa: c.antes.activa,
          ...(cambioDocente ? { docenteId: c.antes.docenteId ?? null } : {}),
          softwareRequerido: {
            deleteMany: {},
            create: c.antes.software.filter((s) => vigentes.has(s.softwareId)),
          },
        },
      });
      if (!c.antes.activa) {
        await tx.asignacion.updateMany({
          where: { seccionId: c.id, estado: { in: ESTADOS_CON_AULA } },
          data: { estado: EstadoAsignacion.HISTORICA },
        });
      }
      r.requiereAsignacion = true;
      return null;
    }
    case 'horario': {
      if (c.a === 'retirar') {
        const seccion = await tx.seccion.findUnique({ where: { id: c.seccionId } });
        if (!seccion) return null;
        const existe = await tx.horario.findUnique({
          where: {
            seccionId_diaSemana_horaInicio: {
              seccionId: c.seccionId,
              diaSemana: c.diaSemana as Prisma.HorarioCreateInput['diaSemana'],
              horaInicio: c.horaInicio,
            },
          },
        });
        if (existe) return null;
        await tx.horario.create({
          data: {
            seccionId: c.seccionId,
            diaSemana: c.diaSemana as Prisma.HorarioCreateInput['diaSemana'],
            horaInicio: c.horaInicio,
            horaFin: c.horaFin,
          },
        });
        r.requiereAsignacion = true;
        return null;
      }
      const horario = await tx.horario.findUnique({
        where: { id: c.id },
        include: { _count: { select: { clasesEnFecha: true } } },
      });
      if (!horario) return null;
      if (c.a === 'crear') {
        if (horario.horaFin !== c.horaFin) {
          return `Una franja de ${await nombreSeccion(tx, horario.seccionId)} cambió después de importar; se deja como está.`;
        }
        if (horario._count.clasesEnFecha > 0) {
          return `Una franja de ${await nombreSeccion(tx, horario.seccionId)} tiene clases de un solo día; se conserva.`;
        }
        await tx.horario.delete({ where: { id: c.id } });
        r.requiereAsignacion = true;
        return null;
      }
      if (horario.horaFin !== c.despues) {
        return `Una franja de ${await nombreSeccion(tx, horario.seccionId)} cambió después de importar; se deja como está.`;
      }
      await tx.horario.update({ where: { id: c.id }, data: { horaFin: c.antes } });
      r.requiereAsignacion = true;
      return null;
    }
    case 'matricula': {
      const clave = { alumnoId_seccionId: { alumnoId: c.alumnoId, seccionId: c.seccionId } };
      const actual = await tx.matricula.findUnique({ where: clave });
      if (c.a === 'crear') {
        if (!actual) return null;
        await tx.matricula.delete({ where: clave });
        r.requiereAsignacion = true;
        return null;
      }
      if (c.a === 'retirar') {
        if (actual) return null;
        const [alumno, seccion] = await Promise.all([
          tx.alumno.findUnique({ where: { id: c.alumnoId }, select: { id: true } }),
          tx.seccion.findUnique({ where: { id: c.seccionId }, select: { id: true } }),
        ]);
        if (!alumno || !seccion) return null;
        await tx.matricula.create({
          data: {
            alumnoId: c.alumnoId,
            seccionId: c.seccionId,
            movilidadReducida: c.movilidadReducida,
          },
        });
        r.requiereAsignacion = true;
        return null;
      }
      if (!actual) return null;
      if (actual.movilidadReducida !== c.despues) {
        return `La matrícula de ${await codigoAlumno(tx, c.alumnoId)} cambió después de importar; se deja como está.`;
      }
      await tx.matricula.update({ where: clave, data: { movilidadReducida: c.antes } });
      return null;
    }
    case 'alumno': {
      const alumno = await tx.alumno.findUnique({
        where: { id: c.id },
        include: {
          vinculacionTelegram: { select: { id: true } },
          codigoTelegram: { select: { id: true } },
          _count: { select: { matriculas: true, solicitudesAccesibilidad: true } },
        },
      });
      if (!alumno) return null;
      if (c.a === 'crear') {
        if (
          alumno._count.matriculas > 0 ||
          alumno._count.solicitudesAccesibilidad > 0 ||
          alumno.vinculacionTelegram ||
          alumno.codigoTelegram
        ) {
          return `El alumno ${c.codigo} se conserva porque tiene otras matrículas o ya usó su cuenta.`;
        }
        await tx.alumno.delete({ where: { id: c.id } });
        await borrarCuentaCreada(tx, c.cuentaCreadaId);
        return null;
      }
      if (
        alumno.nombre !== c.despues.nombre ||
        alumno.correo !== c.despues.correo ||
        alumno.cuentaId !== c.despues.cuentaId
      ) {
        return `Los datos del alumno ${c.codigo} cambiaron después de importar; se dejan como están.`;
      }
      const correoOcupado = await tx.alumno.findFirst({
        where: { correo: c.antes.correo, id: { not: c.id } },
        select: { id: true },
      });
      if (correoOcupado) {
        return `El correo anterior del alumno ${c.codigo} ya lo usa otro alumno; se deja el actual.`;
      }
      await tx.alumno.update({ where: { id: c.id }, data: c.antes });
      await borrarCuentaCreada(tx, c.cuentaCreadaId);
      return null;
    }
    case 'docente': {
      const docente = await tx.docente.findUnique({
        where: { id: c.id },
        include: {
          _count: {
            select: {
              secciones: true,
              incidencias: true,
              solicitudesSoftware: true,
              solicitudesAccesibilidad: true,
              solicitudesFusion: true,
              clasesEnFecha: true,
            },
          },
        },
      });
      if (!docente) return null;
      if (c.a === 'crear') {
        if (Object.values(docente._count).some((n) => n > 0)) {
          return `El docente ${c.codigo} se conserva porque ya tiene secciones o solicitudes.`;
        }
        await tx.docente.delete({ where: { id: c.id } });
        await borrarCuentaCreada(tx, c.cuentaCreadaId);
        return null;
      }
      if (
        docente.nombre !== c.despues.nombre ||
        docente.correoInstitucional !== c.despues.correoInstitucional ||
        docente.departamento !== c.despues.departamento ||
        docente.cuentaId !== c.despues.cuentaId
      ) {
        return `Los datos del docente ${c.codigo} cambiaron después de importar; se dejan como están.`;
      }
      await tx.docente.update({ where: { id: c.id }, data: c.antes });
      await borrarCuentaCreada(tx, c.cuentaCreadaId);
      return null;
    }
  }
}

/**
 * DA-05 — POST /api/v1/admin/importaciones/:id/deshacer.
 *
 * Revierte los cambios del lote en orden inverso, en una sola transacción. Lo que cambió después
 * de importar (otra importación o una edición a mano) no se toca y se informa en `omitidos`. Las
 * secciones creadas que ya tienen horarios, alumnos o historial se desactivan en lugar de borrarse.
 * No vuelve a asignar aulas: si `requiereAsignacion`, la pantalla ofrece hacerlo.
 */
export async function deshacerLote(
  prisma: PrismaClient,
  id: string,
  cuentaId: string | null,
  importacionEnCurso: (tipo: TipoImportacion) => boolean,
): Promise<ResultadoDeshacerDTO> {
  const fila = await prisma.importacion.findUnique({ where: { id }, include: INCLUIR_LOTE });
  if (!fila) throw new HttpError(404, 'La importación no existe');
  const estados = await estadosDePeriodos(prisma, [fila]);
  const motivo = motivoNoDeshacer(fila, estados);
  if (motivo) throw new HttpError(409, motivo);
  const tipo = TIPO_DTO[fila.tipo];
  if (importacionEnCurso(tipo)) {
    throw new HttpError(
      409,
      'Hay una importación de este tipo en curso. Espera a que termine para deshacer.',
    );
  }

  const cambios = (fila.lote!.cambios as unknown as CambioAplicado[]) ?? [];
  const r: Reversion = { revertidos: {}, omitidos: [], requiereAsignacion: false };

  await prisma.$transaction(
    async (tx) => {
      // Se marca primero: si otra petición intenta deshacer el mismo lote a la vez, solo una
      // encuentra `deshechoEn` vacío.
      const marcado = await tx.loteImportacion.updateMany({
        where: { importacionId: id, deshechoEn: null },
        data: { deshechoEn: new Date(), deshechoPor: cuentaId },
      });
      if (marcado.count === 0) throw new HttpError(409, 'Esta importación ya se deshizo.');

      for (let i = cambios.length - 1; i >= 0; i--) {
        const c = cambios[i];
        const omitido = await revertir(tx, c, r);
        if (omitido) {
          r.omitidos.push(omitido);
        } else {
          const clave = `${c.e}.${c.a}`;
          r.revertidos[clave] = (r.revertidos[clave] ?? 0) + 1;
        }
      }
      await tx.loteImportacion.update({
        where: { importacionId: id },
        data: { deshacerOmitidos: r.omitidos },
      });
      // L-05: deshacer también queda en el Historial.
      await registrarDecision(tx, {
        tipoEvento: 'IMPORTACION_DESHECHA',
        cuentaId,
        detalle: `Importación de ${TITULO_TIPO[tipo]} del ${fila.fecha.toISOString().slice(0, 10)} deshecha: ${cifrasLlanas(r.revertidos)} revertidos${
          r.omitidos.length > 0
            ? `; ${r.omitidos.length} se dejaron como estaban porque cambiaron después`
            : ''
        }`,
      });
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  const actualizado = await prisma.importacion.findUniqueOrThrow({
    where: { id },
    include: INCLUIR_LOTE,
  });
  const [lote] = await aDTOs(prisma, [actualizado]);
  return {
    lote,
    revertidos: r.revertidos,
    omitidos: r.omitidos,
    requiereAsignacion: r.requiereAsignacion && tipo !== 'docentes',
  };
}
