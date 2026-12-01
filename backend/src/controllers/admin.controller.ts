import { Request, Response } from 'express';
import {
  EstadoIncidencia,
  EstadoPedidoInstalacion,
  PrioridadIncidencia,
  TipoAlerta,
  TipoEspacio,
  TipoEventoAuditoria,
  EstadoAsignacion,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { responderError } from '../lib/http';
import { filtrosDeMapa, MapaOcupacionQuerySchema } from '../lib/franja';
import { obtenerOcupacionPorPiso } from '../services/ocupacion.service';
import { listarSeccionesEscaladas } from '../services/revision.service';
import { obtenerCandidatosSeccion } from '../services/candidatos.service';
import { obtenerDetalleLaboratorio } from '../services/laboratorioDetalle.service';
import { resumenPendientes, resumenSolicitudes } from '../services/pendientes.service';
import {
  anularPedidoInstalacion,
  crearPedidoInstalacion,
  listarPedidosInstalacion,
  PedidoInstalacionSchema,
} from '../services/pedidoInstalacion.service';
import {
  registrarCambioLaboratorio,
  simularCambioLaboratorio,
} from '../services/cambioLaboratorio.service';
import {
  activarPeriodo,
  cerrarPeriodo,
  CerrarPeriodoSchema,
  listarPeriodos,
  NuevoPeriodoSchema,
  obtenerPeriodoVigente,
  registrarPeriodo,
} from '../services/periodo.service';
import { periodoSchema } from '../lib/periodo';
import { obtenerUltimasImportaciones } from '../services/importacionRegistro.service';
import { obtenerUltimaCorrida } from '../services/ultimaCorrida.service';
import { TIPOS_IMPORTACION } from '../types/importacion';
import {
  actualizarEspacio,
  ActualizarEspacioSchema,
  crearEspacio,
  CrearEspacioSchema,
  listarEspacios,
  obtenerEspacioAdmin,
} from '../services/espacioAdmin.service';
import {
  actualizarSeccion,
  ActualizarSeccionSchema,
  FiltrosSeccionesSchema,
  listarDocentesParaAsignar,
  listarSecciones,
  obtenerSeccionAdmin,
} from '../services/seccionAdmin.service';
import {
  generarReporteAsignaciones,
  listarAuditoria,
  listarHistorialAsignaciones,
} from '../services/auditoria.service';
import { generarPdfInformeSalones } from '../services/informeSalonesPdf.service';
import { generarExcelInformeSalones } from '../services/informeSalonesExcel.service';
import {
  AltaAlumnoSchema,
  AltaDocenteSchema,
  crearAlumno,
  crearDocente,
} from '../services/usuario.service';
import {
  cerrarIncidencia,
  CerrarIncidenciaSchema,
  listarIncidencias,
} from '../services/incidenciaAdmin.service';
import { listarAlertasActivas, resolverAlerta } from '../services/alerta.service';
import { restablecerClave, RestablecerClaveSchema } from '../services/restablecerClave.service';
import {
  registrarCambioPcsMalogradas,
  registrarCambioSoftware,
} from '../services/laboratorio.service';
import {
  reubicarSeccionesDeAlerta,
  simularReubicacionDeAlerta,
} from '../services/reubicacion.service';

const LaboratorioParamSchema = z.object({
  id: z.string().min(1, 'El id del laboratorio es requerido'),
});

const AlertaParamSchema = z.object({
  id: z.string().min(1, 'El id de la alerta es requerido'),
});

const AlertasQuerySchema = z
  .object({
    tipo: z.enum(TipoAlerta, { error: 'El tipo de alerta no es válido' }).optional(),
    espacioId: z.string().trim().min(1).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

const CambioSoftwareSchema = z.object({
  softwareIds: z
    .array(z.string().uuid('Cada software debe ser un id válido'), {
      error: 'La lista de software es requerida',
    })
    .max(100, 'Demasiados programas en la lista'),
});

const CambioPcsSchema = z.object({
  pcsMalogradas: z
    .number({ error: 'pcsMalogradas debe ser un número entero' })
    .int('pcsMalogradas debe ser un número entero')
    .min(0, 'pcsMalogradas no puede ser negativo'),
});

/**
 * Issue 4.1 — POST /api/v1/admin/laboratorios/:id/software
 * Coordinación (cualquier laboratorio) o Jefatura (solo los suyos).
 */
export async function registrarSoftwareLaboratorio(req: Request, res: Response): Promise<void> {
  try {
    const { id } = LaboratorioParamSchema.parse(req.params);
    const { softwareIds } = CambioSoftwareSchema.parse(req.body);
    const resultado = await registrarCambioSoftware(id, softwareIds, req.auth!, prisma);
    res.status(200).json({ success: true, data: resultado });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * Issue 4.2 — POST /api/v1/admin/laboratorios/:id/pcs-malogradas
 * Coordinación (cualquier laboratorio) o Jefatura (solo los suyos).
 */
export async function registrarPcsMalogradasLaboratorio(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { id } = LaboratorioParamSchema.parse(req.params);
    const { pcsMalogradas } = CambioPcsSchema.parse(req.body);
    const resultado = await registrarCambioPcsMalogradas(id, pcsMalogradas, req.auth!, prisma);
    res.status(200).json({ success: true, data: resultado });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** J-16 / J-17 / AC-05: software y PCs juntos; lo que no viene queda como está. */
const CambioLaboratorioSchema = z
  .object({
    softwareIds: CambioSoftwareSchema.shape.softwareIds.optional(),
    pcsMalogradas: CambioPcsSchema.shape.pcsMalogradas.optional(),
    // J-08: incidencias del laboratorio que este cambio resuelve.
    cerrarIncidencias: z
      .object({
        ids: z.array(z.string().uuid('La incidencia indicada no es válida')).min(1).max(20),
        comentario: CerrarIncidenciaSchema.shape.comentario,
      })
      .strict()
      .optional(),
  })
  .strict();

/** J-16 / J-17 — POST /api/v1/admin/laboratorios/:id/simular: el efecto del cambio, sin guardar. */
export async function simularCambioLaboratorioAdmin(req: Request, res: Response): Promise<void> {
  try {
    const { id } = LaboratorioParamSchema.parse(req.params);
    const cambio = CambioLaboratorioSchema.parse(req.body ?? {});
    const data = await simularCambioLaboratorio(id, cambio, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * AC-05 / J-03 — PUT /api/v1/admin/laboratorios/:id: guarda software y PCs juntos (o nada) y
 * reasigna las secciones en revisión que el laboratorio ahora cubre.
 */
export async function registrarCambioLaboratorioAdmin(req: Request, res: Response): Promise<void> {
  try {
    const { id } = LaboratorioParamSchema.parse(req.params);
    const cambio = CambioLaboratorioSchema.parse(req.body ?? {});
    const data = await registrarCambioLaboratorio(id, cambio, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** J-11 — GET /api/v1/admin/laboratorios/:id: el detalle del laboratorio (Jefatura, solo los suyos). */
export async function consultarDetalleLaboratorio(req: Request, res: Response): Promise<void> {
  try {
    const { id } = LaboratorioParamSchema.parse(req.params);
    const data = await obtenerDetalleLaboratorio(id, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.6 — GET /api/v1/admin/alertas[?tipo=SOFTWARE|CAPACIDAD&espacioId=...] */
export async function listarAlertas(req: Request, res: Response): Promise<void> {
  try {
    const filtros = AlertasQuerySchema.parse(req.query ?? {});
    const data = await listarAlertasActivas(filtros, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.7 — PATCH /api/v1/admin/alertas/:id/resolver */
export async function resolverAlertaPendiente(req: Request, res: Response): Promise<void> {
  try {
    const { id } = AlertaParamSchema.parse(req.params);
    const data = await resolverAlerta(id, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * Issue 2.22 — POST /api/v1/admin/alertas/:id/reubicar (solo Coordinación)
 * Reevalúa con el motor cada sección afectada por la alerta y la marca resuelta.
 */
export async function reubicarSeccionesAlerta(req: Request, res: Response): Promise<void> {
  try {
    const { id } = AlertaParamSchema.parse(req.params);
    // F-09: las secciones sin alternativa conservan su espacio salvo las que se listen aquí.
    const opciones = ReubicarSchema.parse(req.body ?? {});
    const data = await reubicarSeccionesDeAlerta(id, req.auth!, prisma, opciones);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const ReubicarSchema = z
  .object({
    dejarSinAula: z
      .array(z.string().uuid('Cada sección debe ser un id válido'))
      .max(500)
      .optional(),
  })
  .strict();

/**
 * F-09 — GET /api/v1/admin/alertas/:id/reubicar/simulacion (solo Coordinación)
 * Qué pasaría con cada sección de la alerta al reubicar, sin guardar nada.
 */
export async function simularReubicacionAlerta(req: Request, res: Response): Promise<void> {
  try {
    const { id } = AlertaParamSchema.parse(req.params);
    const data = await simularReubicacionDeAlerta(id, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * Issue 4.12 — GET /api/v1/admin/mapa-ocupacion?pabellon=A&piso=1[&dia=&horaInicio=&horaFin=]
 * Sin franja se usa el momento actual (hora de Lima).
 */
export async function consultarMapaOcupacion(req: Request, res: Response): Promise<void> {
  try {
    const q = MapaOcupacionQuerySchema.parse(req.query);
    const data = await obtenerOcupacionPorPiso(filtrosDeMapa(q), prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const UltimaImportacionQuerySchema = z
  .object({
    tipo: z.enum(TIPOS_IMPORTACION, { error: 'El tipo de importación no es válido' }).optional(),
  })
  .strict();

/** Issue 4.54 — GET /api/v1/admin/importaciones/ultima[?tipo=cursos-secciones] */
/**
 * A-01 / F-10 — GET /api/v1/admin/asignaciones/ultima[?periodo=] (solo Coordinación)
 * La última corrida del periodo (por defecto, el vigente), con su fecha, origen, totales y
 * veredicto; `null` si nunca se asignó.
 */
export async function consultarUltimaCorrida(req: Request, res: Response): Promise<void> {
  try {
    const { periodo } = z.object({ periodo: periodoSchema.optional() }).parse(req.query ?? {});
    const objetivo = periodo ?? (await obtenerPeriodoVigente(prisma));
    const data = objetivo ? await obtenerUltimaCorrida(objetivo, prisma) : null;
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

export async function consultarUltimasImportaciones(req: Request, res: Response): Promise<void> {
  try {
    const { tipo } = UltimaImportacionQuerySchema.parse(req.query ?? {});
    const data = await obtenerUltimasImportaciones(tipo, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.42 — GET /api/v1/admin/periodos → { vigente, periodos[] } */
export async function listarPeriodosAdmin(_req: Request, res: Response): Promise<void> {
  try {
    const data = await listarPeriodos(prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.64 — POST /api/v1/admin/periodos (solo Coordinación): registra un periodo en preparación. */
export async function registrarPeriodoAdmin(req: Request, res: Response): Promise<void> {
  try {
    const entrada = NuevoPeriodoSchema.parse(req.body);
    const data = await registrarPeriodo(entrada, req.auth!, prisma);
    res.status(201).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const PeriodoParamSchema = z.object({ codigo: periodoSchema });

/** F-01 — POST /api/v1/admin/periodos/:codigo/activar: activa este; el vigente queda concluido. */
export async function activarPeriodoAdmin(req: Request, res: Response): Promise<void> {
  try {
    const { codigo } = PeriodoParamSchema.parse(req.params);
    const data = await activarPeriodo(codigo, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.64 — POST /api/v1/admin/periodos/:codigo/cerrar: el periodo pasa a solo consulta. */
export async function cerrarPeriodoAdmin(req: Request, res: Response): Promise<void> {
  try {
    const { codigo } = PeriodoParamSchema.parse(req.params);
    const { confirmacion } = CerrarPeriodoSchema.parse(req.body ?? {});
    const data = await cerrarPeriodo(codigo, confirmacion, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const EscaladasQuerySchema = z
  .object({
    periodo: z
      .string()
      .trim()
      .regex(/^\d{4}-\d+$/, 'El periodo debe tener formato AAAA-N (ej. 2026-1)')
      .optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

/** Issue 4.22 — GET /api/v1/admin/secciones-escaladas[?periodo=2026-1] */
export async function listarEscaladas(req: Request, res: Response): Promise<void> {
  try {
    const { periodo, pagina, limite } = EscaladasQuerySchema.parse(req.query ?? {});
    const data = await listarSeccionesEscaladas(periodo, prisma, { pagina, limite });
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const SeccionCandidatosParamSchema = z.object({
  id: z.string().uuid('El id de la sección no es válido'),
});

/**
 * J-01 / Coordinación §3.2 — GET /api/v1/admin/secciones-escaladas/:id/candidatos
 * `:id` es el de la sección. Los laboratorios libres a su hora y los que tienen el software.
 */
export async function consultarCandidatosSeccion(req: Request, res: Response): Promise<void> {
  try {
    const { id } = SeccionCandidatosParamSchema.parse(req.params);
    const data = await obtenerCandidatosSeccion(id, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** B-01 — POST /api/v1/admin/secciones-escaladas/:id/pedido-instalacion */
export async function pedirInstalacion(req: Request, res: Response): Promise<void> {
  try {
    const { id } = SeccionCandidatosParamSchema.parse(req.params);
    const entrada = PedidoInstalacionSchema.parse(req.body ?? {});
    const data = await crearPedidoInstalacion(id, entrada, req.auth!, prisma);
    res.status(201).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const PedidosQuerySchema = z
  .object({
    estado: z.enum(EstadoPedidoInstalacion, { error: 'El estado no es válido' }).optional(),
  })
  .strict();

/** B-01 — GET /api/v1/admin/pedidos-instalacion[?estado=] */
export async function listarPedidos(req: Request, res: Response): Promise<void> {
  try {
    const { estado } = PedidosQuerySchema.parse(req.query ?? {});
    const data = await listarPedidosInstalacion(estado, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const PedidoParamSchema = z.object({ id: z.string().uuid('El pedido indicado no es válido') });

/** B-01 — PATCH /api/v1/admin/pedidos-instalacion/:id/anular */
export async function anularPedido(req: Request, res: Response): Promise<void> {
  try {
    const { id } = PedidoParamSchema.parse(req.params);
    await anularPedidoInstalacion(id, req.auth!, prisma);
    res.status(200).json({ success: true, data: { id } });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** J-06 / J-23 — GET /api/v1/admin/pendientes/resumen */
export async function consultarResumenPendientes(req: Request, res: Response): Promise<void> {
  try {
    const data = await resumenPendientes(req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** D-06 — GET /api/v1/admin/solicitudes/resumen (solo Coordinación) */
export async function consultarResumenSolicitudes(_req: Request, res: Response): Promise<void> {
  try {
    const data = await resumenSolicitudes(prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const IncidenciasQuerySchema = z
  .object({
    estado: z.enum(EstadoIncidencia, { error: 'El estado no es válido' }).optional(),
    prioridad: z.enum(PrioridadIncidencia, { error: 'La prioridad no es válida' }).optional(),
    espacioId: z.string().trim().min(1).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

/** Issue 7.6 — GET /api/v1/admin/incidencias[?estado=&prioridad=&espacioId=] */
export async function listarIncidenciasReportadas(req: Request, res: Response): Promise<void> {
  try {
    const filtros = IncidenciasQuerySchema.parse(req.query ?? {});
    const data = await listarIncidencias(filtros, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 7.6 — PATCH /api/v1/admin/incidencias/:id/resolver */
export async function resolverIncidencia(req: Request, res: Response): Promise<void> {
  try {
    const { id } = z
      .object({ id: z.string().min(1, 'El id de la incidencia es requerido') })
      .parse(req.params);
    const entrada = CerrarIncidenciaSchema.parse(req.body);
    const data = await cerrarIncidencia(id, entrada, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.17 — POST /api/v1/admin/alumnos (solo Coordinación Académica) */
export async function altaAlumno(req: Request, res: Response): Promise<void> {
  try {
    const entrada = AltaAlumnoSchema.parse(req.body);
    const data = await crearAlumno(entrada, prisma);
    // F-04: la clave inicial se muestra una sola vez.
    res.set('Cache-Control', 'no-store');
    res.status(201).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.18 — POST /api/v1/admin/docentes (solo Coordinación Académica) */
export async function altaDocente(req: Request, res: Response): Promise<void> {
  try {
    const entrada = AltaDocenteSchema.parse(req.body);
    const data = await crearDocente(entrada, prisma);
    res.set('Cache-Control', 'no-store');
    res.status(201).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const EspaciosQuerySchema = z
  .object({
    tipo: z.enum(TipoEspacio, { error: 'El tipo de espacio no es válido' }).optional(),
    pabellon: z.string().trim().min(1).optional(),
    piso: z.coerce.number().int('El piso debe ser un entero').optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

const EspacioParamSchema = z.object({
  id: z.string().min(1, 'El id del espacio es requerido'),
});

/** Issue 4.15 — GET /api/v1/admin/espacios[?tipo=&pabellon=&piso=] */
export async function listarEspaciosAdmin(req: Request, res: Response): Promise<void> {
  try {
    const filtros = EspaciosQuerySchema.parse(req.query ?? {});
    const data = await listarEspacios(filtros, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.15 — GET /api/v1/admin/espacios/:id */
export async function obtenerEspacio(req: Request, res: Response): Promise<void> {
  try {
    const { id } = EspacioParamSchema.parse(req.params);
    const data = await obtenerEspacioAdmin(id, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.15 — POST /api/v1/admin/espacios (solo Coordinación Académica) */
export async function altaEspacio(req: Request, res: Response): Promise<void> {
  try {
    const entrada = CrearEspacioSchema.parse(req.body);
    const data = await crearEspacio(entrada, req.auth!, prisma);
    res.status(201).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.15 — PATCH /api/v1/admin/espacios/:id (campos acotados por rol) */
export async function editarEspacio(req: Request, res: Response): Promise<void> {
  try {
    const { id } = EspacioParamSchema.parse(req.params);
    const entrada = ActualizarEspacioSchema.parse(req.body);
    const data = await actualizarEspacio(id, entrada, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * Issue 4.26 — POST /api/v1/admin/usuarios/restablecer-clave (solo Coordinación Académica)
 * Responde con la clave inicial en claro una sola vez; por eso la respuesta no se guarda en cachés.
 */
export async function restablecerClaveUsuario(req: Request, res: Response): Promise<void> {
  try {
    const entrada = RestablecerClaveSchema.parse(req.body);
    const data = await restablecerClave(entrada, prisma);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * Issue 4.31 — GET /api/v1/admin/secciones[?periodo=&q=&tipo=&pagina=]
 * Gestión individual de secciones: ver el catálogo del periodo y sus asignaciones.
 */
export async function listarSeccionesAdmin(req: Request, res: Response): Promise<void> {
  try {
    const filtros = FiltrosSeccionesSchema.parse(req.query);
    const data = await listarSecciones(filtros, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.31 — GET /api/v1/admin/secciones/:id */
export async function obtenerSeccion(req: Request, res: Response): Promise<void> {
  try {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const data = await obtenerSeccionAdmin(id, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const DocentesQuerySchema = z
  .object({
    limite: z.coerce.number().int().min(1).max(200).default(50),
    // DA-02: el buscador de docentes de la sección nueva (código o nombre).
    q: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

/** Issue 4.31 — GET /api/v1/admin/docentes (listado mínimo para asignar docente a una sección). */
export async function listarDocentes(req: Request, res: Response): Promise<void> {
  try {
    const { limite, q } = DocentesQuerySchema.parse(req.query ?? {});
    const data = await listarDocentesParaAsignar(prisma, limite, q);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 4.31 — PATCH /api/v1/admin/secciones/:id (solo Coordinación Académica) */
export async function editarSeccion(req: Request, res: Response): Promise<void> {
  try {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const entrada = ActualizarSeccionSchema.parse(req.body);
    const data = await actualizarSeccion(id, entrada, req.auth!, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const AuditoriaQuerySchema = z
  .object({
    tipo: z.enum(TipoEventoAuditoria, { error: 'El tipo de evento no es válido' }).optional(),
    // Varios tipos separados por coma (p. ej. el Historial de Jefatura: solo lo de laboratorios).
    tipos: z
      .string()
      .trim()
      .transform((v) =>
        v
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.enum(TipoEventoAuditoria, { error: 'El tipo de evento no es válido' })))
      .optional(),
    desde: z.coerce.date().optional(),
    hasta: z.coerce.date().optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

/** Issue 4.32 — GET /api/v1/admin/auditoria[?tipo=&desde=&hasta=&pagina=] */
export async function listarRegistrosAuditoria(req: Request, res: Response): Promise<void> {
  try {
    const filtros = AuditoriaQuerySchema.parse(req.query);
    const data = await listarAuditoria(filtros, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const HistorialQuerySchema = z
  .object({
    seccionId: z.string().trim().min(1).optional(),
    periodo: z
      .string()
      .trim()
      .regex(/^\d{4}-\d+$/, 'El periodo debe tener formato AAAA-N (ej. 2026-1)')
      .optional(),
    estado: z.enum(EstadoAsignacion, { error: 'El estado no es válido' }).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

/** Issue 4.32 — GET /api/v1/admin/asignaciones/historial[?seccionId=&periodo=&estado=] */
export async function listarHistorial(req: Request, res: Response): Promise<void> {
  try {
    const filtros = HistorialQuerySchema.parse(req.query);
    const data = await listarHistorialAsignaciones(filtros, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

const ReportePeriodoQuerySchema = z.object({
  periodo: z
    .string()
    .trim()
    .regex(/^\d{4}-\d+$/, 'El periodo debe tener formato AAAA-N (ej. 2026-1)')
    .optional(),
});

/** Issue 4.33 — GET /api/v1/admin/reporte/asignaciones[?periodo=] */
export async function consultarReporteAsignaciones(req: Request, res: Response): Promise<void> {
  try {
    const { periodo } = ReportePeriodoQuerySchema.parse(req.query);
    const data = await generarReporteAsignaciones(periodo, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * P-01 — GET /api/v1/admin/reporte.pdf[?periodo=]: el Informe de salones como documento
 * institucional, generado en el servidor. Lo pueden descargar los mismos roles que ven el Informe.
 */
export async function descargarReportePdf(req: Request, res: Response): Promise<void> {
  try {
    const { periodo } = ReportePeriodoQuerySchema.parse(req.query);
    const reporte = await generarReporteAsignaciones(periodo, prisma);
    const pdf = await generarPdfInformeSalones(reporte, req.auth!.rol);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="informe-salones-${reporte.periodo}.pdf"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(pdf);
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * P-01 — GET /api/v1/admin/reporte.xlsx[?periodo=]: el Informe de salones en Excel, con las mismas
 * columnas y la misma agrupación por ciclo que el PDF.
 */
export async function descargarReporteExcel(req: Request, res: Response): Promise<void> {
  try {
    const { periodo } = ReportePeriodoQuerySchema.parse(req.query);
    const reporte = await generarReporteAsignaciones(periodo, prisma);
    const excel = await generarExcelInformeSalones(reporte, req.auth!.rol);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="informe-salones-${reporte.periodo}.xlsx"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(excel);
  } catch (error: unknown) {
    responderError(res, error);
  }
}
