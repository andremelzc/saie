/**
 * Solicitudes de software (Spec 08, §2.3 / Issue 4.29).
 *
 * Un docente propone un software que todavía no está en el catálogo y Coordinación Académica lo
 * aprueba —creando o vinculando la fila de `Software`— o lo rechaza con motivo. Aprobar no
 * instala nada: la instalación en un laboratorio sigue siendo un paso aparte de Jefatura.
 */

import { asegurarPeriodoEscribible } from './periodo.service';
import {
  CategoriaSoftware,
  ComparacionVersion,
  EstadoSolicitud,
  Prisma,
  PrismaClient,
  TipoEspacio,
  TipoLicencia,
} from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '../lib/http';
import { formatearSoftware, normalizarNombreSoftware, parsearNombreVersion } from '../lib/software';
import { TokenPayload } from '../types/auth';
import {
  FiltrosSolicitudes,
  ListadoSolicitudesDTO,
  ResultadoAprobacionDTO,
  SolicitudSoftwareDTO,
} from '../types/solicitudSoftware';
import { obtenerDocenteDeCuenta } from './docente.service';
import { resolverSoftwarePorNombre } from './software.service';
import { registrarDecision } from './auditoriaAcciones.service';
import { formatearNombre, formatearSeccion } from '../lib/formatoNombre';

type Db = Prisma.TransactionClient;

// ==========================================
// CONTRATOS ZOD (Spec 08, §2.3)
// ==========================================

const nombre = z
  .string({ error: 'El nombre del software es requerido' })
  .trim()
  .min(1, 'El nombre del software es requerido')
  .max(100, 'El nombre del software es muy largo');
const version = z.string().trim().max(30, 'La versión es muy larga').default('');
const categoria = z.enum(CategoriaSoftware, { error: 'La categoría no es válida' });
const tipoLicencia = z.enum(TipoLicencia, { error: 'El tipo de licencia no es válido' });
const motivo = z
  .string({ error: 'El motivo es requerido' })
  .trim()
  .min(1, 'El motivo es requerido')
  .max(500, 'El motivo es muy largo');

export const SolicitudCrearSchema = z
  .object({
    // DO-09: o un programa nuevo (nombre y versión) o uno del catálogo (softwareId).
    nombre: nombre.optional(),
    version,
    categoria: categoria.optional(),
    softwareId: z.string().uuid('El programa no es válido').optional(),
    justificacion: z
      .string({ error: 'La justificación es requerida' })
      .trim()
      .min(1, 'La justificación es requerida')
      .max(500, 'La justificación es muy larga'),
    // DO-09: todo pedido es para una sección; si no, nunca llega a ser requisito de una clase.
    seccionId: z
      .string({ error: 'Elige la sección para la que lo pides' })
      .uuid('La sección no es válida'),
  })
  .strict()
  .refine((e) => e.softwareId || e.nombre, {
    message: 'El nombre del software es requerido',
    path: ['nombre'],
  });

export const SolicitudAprobarSchema = z
  .object({
    // Coordinación puede ajustar el nombre, la categoría y la licencia antes de crear la fila.
    nombre: nombre.optional(),
    // DO-09: usar una entrada que ya está en el catálogo (otra versión del mismo programa).
    softwareExistenteId: z.string().uuid('El programa no es válido').optional(),
    categoria: categoria.optional(),
    tipoLicencia: tipoLicencia.optional(),
    descripcion: z.string().trim().max(500, 'La descripción es muy larga').optional(),
    fabricante: z.string().trim().max(100, 'El fabricante es muy largo').optional(),
    agregarASeccion: z.boolean().default(false),
    // F-08: la misma regla que la edición manual: cualquier versión, salvo que se elija otra.
    comparacionVersion: z
      .enum(ComparacionVersion, { error: 'La regla de versión no es válida' })
      .default(ComparacionVersion.CUALQUIERA),
  })
  .strict();

export const SolicitudRechazarSchema = z.object({ motivoRechazo: motivo }).strict();

export const SolicitudListadoQuerySchema = z
  .object({
    estado: z.enum(EstadoSolicitud, { error: 'El estado no es válido' }).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export type SolicitudCrearInput = z.infer<typeof SolicitudCrearSchema>;
export type SolicitudAprobarInput = z.infer<typeof SolicitudAprobarSchema>;
export type SolicitudRechazarInput = z.infer<typeof SolicitudRechazarSchema>;

// ==========================================
// MAPEOS
// ==========================================

const incluirSolicitud = {
  docente: { select: { id: true, nombre: true, codigoDocente: true } },
  seccion: {
    include: {
      curso: { select: { codigo: true, nombre: true } },
      docente: { select: { id: true, nombre: true } },
    },
  },
  software: { select: { id: true, nombre: true, version: true } },
} satisfies Prisma.SolicitudSoftwareInclude;

type SolicitudConRelaciones = Prisma.SolicitudSoftwareGetPayload<{
  include: typeof incluirSolicitud;
}>;

function aDTO(s: SolicitudConRelaciones): SolicitudSoftwareDTO {
  return {
    id: s.id,
    nombre: s.nombre,
    version: s.version,
    categoria: s.categoria,
    justificacion: s.justificacion,
    estado: s.estado,
    fechaSolicitud: s.fechaSolicitud,
    fechaResolucion: s.fechaResolucion,
    motivoRechazo: s.motivoRechazo,
    docente: s.docente,
    seccion: s.seccion
      ? {
          id: s.seccion.id,
          codigoSeccion: s.seccion.codigoSeccion,
          periodo: s.seccion.periodo,
          codigoCurso: s.seccion.curso.codigo,
          nombreCurso: s.seccion.curso.nombre,
          docenteSeccion: s.seccion.docente,
        }
      : null,
    software: s.software,
  };
}

/**
 * Separa nombre y versión igual que el importador: `"MATLAB R2023b"` sin versión explicita deja
 * `nombre = "MATLAB"` y `version = "R2023b"`, de modo que la solicitud apunta a la misma identidad
 * `(nombreNormalizado, version)` que usa el catálogo.
 */
function separarNombreVersion(
  nombreTexto: string,
  versionTexto: string,
): { nombre: string; version: string } {
  if (versionTexto !== '') return { nombre: nombreTexto, version: versionTexto };

  const parseado = parsearNombreVersion(nombreTexto);
  return { nombre: parseado.nombre, version: parseado.version };
}

function solicitudNoPendiente(solicitud: { estado: EstadoSolicitud; id: string }): HttpError {
  const resolucion = solicitud.estado === EstadoSolicitud.APROBADA ? 'aprobada' : 'rechazada';
  return new HttpError(409, `La solicitud con ID '${solicitud.id}' ya fue ${resolucion}`);
}

// ==========================================
// DOCENTE (Issue 4.29)
// ==========================================

/** `POST /api/v1/docente/solicitudes-software`: crea la propuesta del docente autenticado. */
export async function crearSolicitud(
  cuentaId: string,
  entrada: SolicitudCrearInput,
  prisma: PrismaClient,
): Promise<SolicitudSoftwareDTO> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);

  const seccion = await prisma.seccion.findUnique({
    where: { id: entrada.seccionId },
    select: { id: true, periodo: true, docenteId: true, tipoEspacioRequerido: true },
  });
  if (!seccion) {
    throw new HttpError(404, `La sección con ID '${entrada.seccionId}' no existe`);
  }
  // Issue 4.64 (R50): no se piden programas para una sección de un periodo cerrado.
  await asegurarPeriodoEscribible(prisma, seccion.periodo);
  // F-03: un docente solo pide software para sus propias secciones, como en «Dictar en
  // laboratorio». Si no, podría cambiar los requisitos de la clase de otro y dejarla sin aula.
  if (seccion.docenteId !== docente.id) {
    throw new HttpError(403, 'No encontramos esa sección entre las tuyas');
  }
  if (seccion.tipoEspacioRequerido !== TipoEspacio.LABORATORIO) {
    throw new HttpError(
      422,
      'Esa sección se dicta en aula teórica: solo los laboratorios llevan programas',
    );
  }

  let nombreFinal: string;
  let versionFinal: string;
  let softwareId: string | null = null;
  let categoriaFinal = entrada.categoria ?? null;

  if (entrada.softwareId) {
    // DO-09: el programa ya está en el catálogo; se pide como requisito de la sección.
    const sw = await prisma.software.findUnique({ where: { id: entrada.softwareId } });
    if (!sw || !sw.activo) {
      throw new HttpError(404, 'Ese programa no está en el catálogo');
    }
    const yaRequerido = await prisma.seccionSoftware.findUnique({
      where: { seccionId_softwareId: { seccionId: seccion.id, softwareId: sw.id } },
    });
    if (yaRequerido) {
      throw new HttpError(409, `${formatearSoftware(sw)} ya es requisito de esa sección`);
    }
    nombreFinal = sw.nombre;
    versionFinal = sw.version;
    softwareId = sw.id;
    categoriaFinal = sw.categoria;
  } else {
    ({ nombre: nombreFinal, version: versionFinal } = separarNombreVersion(
      entrada.nombre ?? '',
      entrada.version,
    ));

    // Si ya está en el catálogo, no se pide como nuevo: se pide como requisito (DO-09).
    const existente = await resolverSoftwarePorNombre(nombreFinal, versionFinal, prisma);
    if (existente) {
      throw new HttpError(
        409,
        `${formatearSoftware({ nombre: nombreFinal, version: versionFinal })} ya está en el catálogo: búscalo y pídelo para tu sección`,
      );
    }
  }

  // F-11: el mismo pedido pendiente no se repite (como en «Dictar en laboratorio»).
  const pendientes = await prisma.solicitudSoftware.findMany({
    where: { docenteId: docente.id, estado: EstadoSolicitud.PENDIENTE },
    select: { nombre: true, version: true },
  });
  const mismoNombre = normalizarNombreSoftware(nombreFinal);
  if (
    pendientes.some(
      (p) =>
        normalizarNombreSoftware(p.nombre) === mismoNombre &&
        p.version.trim().toLowerCase() === versionFinal.trim().toLowerCase(),
    )
  ) {
    throw new HttpError(
      409,
      `Ya pediste ${formatearSoftware({ nombre: nombreFinal, version: versionFinal })}; está pendiente`,
    );
  }

  const creada = await prisma.solicitudSoftware.create({
    data: {
      docenteId: docente.id,
      seccionId: seccion.id,
      softwareId,
      nombre: nombreFinal,
      version: versionFinal,
      categoria: categoriaFinal,
      justificacion: entrada.justificacion,
    },
    include: incluirSolicitud,
  });

  return aDTO(creada);
}

/** `GET /api/v1/docente/solicitudes-software`: solo las propias, de la más reciente a la más antigua. */
export async function listarSolicitudesDeDocente(
  cuentaId: string,
  prisma: PrismaClient,
): Promise<SolicitudSoftwareDTO[]> {
  const docente = await obtenerDocenteDeCuenta(cuentaId, prisma);

  const filas = await prisma.solicitudSoftware.findMany({
    where: { docenteId: docente.id },
    include: incluirSolicitud,
    orderBy: { fechaSolicitud: 'desc' },
    take: 100,
  });

  return filas.map(aDTO);
}

// ==========================================
// COORDINACIÓN ACADÉMICA (Issue 4.29)
// ==========================================

/** `GET /api/v1/admin/solicitudes-software[?estado=]`: listado paginado, pendientes primero. */
export async function listarSolicitudes(
  filtros: FiltrosSolicitudes,
  prisma: PrismaClient,
): Promise<ListadoSolicitudesDTO> {
  const where: Prisma.SolicitudSoftwareWhereInput = {
    ...(filtros.estado && { estado: filtros.estado }),
  };

  const [total, filas] = await Promise.all([
    prisma.solicitudSoftware.count({ where }),
    prisma.solicitudSoftware.findMany({
      where,
      include: incluirSolicitud,
      orderBy: [{ estado: 'asc' }, { fechaSolicitud: 'desc' }],
      skip: (filtros.page - 1) * filtros.limit,
      take: filtros.limit,
    }),
  ]);

  // DO-09: para las pendientes, las entradas del catálogo con el mismo nombre.
  const nombres = [
    ...new Set(
      filas
        .filter((f) => f.estado === EstadoSolicitud.PENDIENTE)
        .map((f) => normalizarNombreSoftware(f.nombre)),
    ),
  ];
  const parecidos = nombres.length
    ? await prisma.software.findMany({
        where: { activo: true, nombreNormalizado: { in: nombres } },
        select: {
          id: true,
          nombre: true,
          version: true,
          nombreNormalizado: true,
          _count: { select: { espacios: true } },
        },
        orderBy: { version: 'desc' },
      })
    : [];

  return {
    items: filas.map((f) => {
      const dto = aDTO(f);
      if (f.estado !== EstadoSolicitud.PENDIENTE) return dto;
      const nombre = normalizarNombreSoftware(f.nombre);
      return {
        ...dto,
        mismoNombre: parecidos
          .filter((p) => p.nombreNormalizado === nombre)
          .map((p) => ({
            id: p.id,
            nombre: p.nombre,
            version: p.version,
            laboratorios: p._count.espacios,
          })),
      };
    }),
    total,
    page: filtros.page,
    limit: filtros.limit,
  };
}

/**
 * `PATCH /api/v1/admin/solicitudes-software/:id/aprobar`: crea (o vincula) la fila del catálogo y,
 * si se pidió, deja el software como requerimiento de la sección. Nunca lo instala en un laboratorio.
 */
export async function aprobarSolicitud(
  id: string,
  auth: TokenPayload,
  entrada: SolicitudAprobarInput,
  prisma: PrismaClient,
): Promise<ResultadoAprobacionDTO> {
  return prisma.$transaction(async (tx: Db) => {
    const solicitud = await tx.solicitudSoftware.findUnique({
      where: { id },
      include: incluirSolicitud,
    });
    if (!solicitud) {
      throw new HttpError(404, `La solicitud con ID '${id}' no existe`);
    }
    if (solicitud.estado !== EstadoSolicitud.PENDIENTE) {
      throw solicitudNoPendiente(solicitud);
    }

    if (entrada.agregarASeccion) {
      if (!solicitud.seccion) {
        throw new HttpError(422, 'La solicitud no indica una sección a la que añadir el software');
      }
      if (solicitud.seccion.tipoEspacioRequerido !== TipoEspacio.LABORATORIO) {
        throw new HttpError(
          422,
          `La sección '${solicitud.seccion.codigoSeccion}' es un aula teórica: solo los laboratorios llevan requerimientos de software`,
        );
      }
    }

    const nombreFinal = entrada.nombre ?? solicitud.nombre;
    const nombreNormalizado = normalizarNombreSoftware(nombreFinal);

    // DO-09: Coordinación eligió una entrada existente, o el docente pidió una del catálogo. Si
    // no, otra cuenta pudo crear el software entre la solicitud y la aprobación: se vincula.
    const elegidoId = entrada.softwareExistenteId ?? solicitud.softwareId;
    const existente = elegidoId
      ? await tx.software.findUnique({ where: { id: elegidoId } })
      : await tx.software.findUnique({
          where: {
            nombreNormalizado_version: { nombreNormalizado, version: solicitud.version },
          },
        });
    if (elegidoId && !existente) {
      throw new HttpError(404, 'Ese programa ya no está en el catálogo');
    }
    if (existente && !existente.activo) {
      throw new HttpError(
        422,
        `El software '${formatearSoftware(existente)}' está dado de baja en el catálogo: reactívalo antes de aprobar la solicitud`,
      );
    }

    const software =
      existente ??
      (await tx.software.create({
        data: {
          nombre: nombreFinal,
          nombreNormalizado,
          version: solicitud.version,
          categoria: entrada.categoria ?? solicitud.categoria ?? CategoriaSoftware.OTRO,
          tipoLicencia: entrada.tipoLicencia ?? TipoLicencia.LIBRE,
          descripcion: entrada.descripcion ?? null,
          fabricante: entrada.fabricante ?? null,
          creadoPorId: auth.sub,
        },
      }));

    let agregadaASeccion = false;
    if (entrada.agregarASeccion && solicitud.seccionId) {
      await tx.seccionSoftware.createMany({
        data: [
          {
            seccionId: solicitud.seccionId,
            softwareId: software.id,
            // F-08: sin versión, cualquiera sirve; con versión, la regla elegida al aprobar.
            comparacionVersion:
              software.version === '' ? ComparacionVersion.CUALQUIERA : entrada.comparacionVersion,
          },
        ],
        skipDuplicates: true,
      });
      agregadaASeccion = true;
    }

    const resuelta = await tx.solicitudSoftware.update({
      where: { id },
      data: {
        estado: EstadoSolicitud.APROBADA,
        softwareId: software.id,
        resueltaPorId: auth.sub,
        fechaResolucion: new Date(),
        motivoRechazo: null,
      },
      include: incluirSolicitud,
    });

    // L-05: la decisión queda en el Historial como un solo hecho.
    await registrarDecision(tx, {
      tipoEvento: 'DECISION_SOFTWARE',
      cuentaId: auth.sub,
      seccionId: solicitud.seccionId,
      detalle: `Pedido de software aprobado: ${formatearSoftware(software)}${detalleSolicitud(resuelta)}${
        agregadaASeccion ? '. Se agregó a la sección' : ''
      }`,
    });

    return { solicitud: aDTO(resuelta), agregadaASeccion };
  });
}

/** L-05: « (pedido de Ana Prueba para Redes · Grupo 1 · Laboratorio)». */
function detalleSolicitud(
  s: Prisma.SolicitudSoftwareGetPayload<{ include: typeof incluirSolicitud }>,
) {
  const partes = [
    s.docente ? `de ${formatearNombre(s.docente.nombre)}` : null,
    s.seccion
      ? `para ${formatearSeccion({
          nombreCurso: s.seccion.curso.nombre,
          codigoSeccion: s.seccion.codigoSeccion,
          tipoEspacioRequerido: s.seccion.tipoEspacioRequerido,
        })}`
      : null,
  ].filter(Boolean);
  return partes.length > 0 ? ` (pedido ${partes.join(' ')})` : '';
}

/** `PATCH /api/v1/admin/solicitudes-software/:id/rechazar`: exige motivo. */
export async function rechazarSolicitud(
  id: string,
  auth: TokenPayload,
  entrada: SolicitudRechazarInput,
  prisma: PrismaClient,
): Promise<SolicitudSoftwareDTO> {
  return prisma.$transaction(async (tx: Db) => {
    const solicitud = await tx.solicitudSoftware.findUnique({ where: { id } });
    if (!solicitud) {
      throw new HttpError(404, `La solicitud con ID '${id}' no existe`);
    }
    if (solicitud.estado !== EstadoSolicitud.PENDIENTE) {
      throw solicitudNoPendiente(solicitud);
    }

    const resuelta = await tx.solicitudSoftware.update({
      where: { id },
      data: {
        estado: EstadoSolicitud.RECHAZADA,
        motivoRechazo: entrada.motivoRechazo,
        resueltaPorId: auth.sub,
        fechaResolucion: new Date(),
      },
      include: incluirSolicitud,
    });

    await registrarDecision(tx, {
      tipoEvento: 'DECISION_SOFTWARE',
      cuentaId: auth.sub,
      seccionId: solicitud.seccionId,
      detalle: `Pedido de software rechazado: ${formatearSoftware({ nombre: resuelta.nombre, version: resuelta.version })}${detalleSolicitud(resuelta)}. Motivo: ${entrada.motivoRechazo}`,
    });

    return aDTO(resuelta);
  });
}
