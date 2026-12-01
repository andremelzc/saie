import {
  EstadoAlerta,
  EstadoAsignacion,
  EstadoIncidencia,
  EstadoPedidoInstalacion,
  EstadoSolicitud,
  PrismaClient,
  RolCuenta,
} from '@prisma/client';
import { TokenPayload } from '../types/auth';
import { listarSoftwarePorInstalar } from './efectoSoftware.service';
import { listarClasesParaCoordinacion } from './clasesEnFecha.service';
import { listarIncidencias } from './incidenciaAdmin.service';
import { obtenerPeriodoVigente } from './periodo.service';

/** J-06 / J-23: cuánto tiene pendiente Jefatura, para el menú, el Inicio y las pestañas. */
export interface ResumenPendientesDTO {
  /** Secciones bloqueadas por software: en revisión, con pedido de Coordinación o por instalar. */
  seccionesSinSoftware: number;
  pedidosInstalacion: number;
  incidencias: number;
  incidenciasUrgentes: number;
  alertas: number;
  total: number;
}

/**
 * GET /api/v1/admin/pendientes/resumen. Una sola petición para el contador del menú: lo de
 * Jefatura se limita a sus laboratorios (las secciones en revisión no tienen laboratorio, así
 * que cuentan para todas).
 */
export async function resumenPendientes(
  auth: TokenPayload,
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ResumenPendientesDTO> {
  const periodo = await obtenerPeriodoVigente(prisma);
  const deJefatura = auth.rol === RolCuenta.JEFATURA_LABORATORIOS;
  const soloSusEspacios = deJefatura
    ? { espacio: { responsables: { some: { cuentaId: auth.sub } } } }
    : {};

  const [escaladas, pedidos, porInstalar, incidencias, alertas] = await Promise.all([
    periodo
      ? prisma.asignacion.findMany({
          where: {
            estado: EstadoAsignacion.ESCALADA,
            seccion: { periodo, activa: true },
            motivoEscalamiento: { startsWith: '[SOFTWARE_FALTANTE]' },
          },
          select: { seccionId: true },
        })
      : [],
    prisma.pedidoInstalacion.findMany({
      where: { estado: EstadoPedidoInstalacion.PENDIENTE, ...soloSusEspacios },
      select: { seccionId: true },
    }),
    listarSoftwarePorInstalar(prisma),
    listarIncidencias({ estado: EstadoIncidencia.PENDIENTE, limite: 200 }, auth, prisma, ahora),
    periodo
      ? prisma.alerta.count({
          where: {
            estado: EstadoAlerta.PENDIENTE,
            asignacionesAfectadas: { some: { asignacion: { seccion: { periodo } } } },
            ...soloSusEspacios,
          },
        })
      : 0,
  ]);

  const secciones = new Set([
    ...escaladas.map((a) => a.seccionId),
    ...pedidos.map((p) => p.seccionId),
    ...porInstalar.map((p) => p.seccion.id),
  ]);
  const resumen = {
    seccionesSinSoftware: secciones.size,
    pedidosInstalacion: pedidos.length,
    incidencias: incidencias.length,
    incidenciasUrgentes: incidencias.filter((i) => i.proximaClase?.urgente).length,
    alertas,
  };
  return {
    ...resumen,
    total: resumen.seccionesSinSoftware + resumen.incidencias + resumen.alertas,
  };
}

/** D-06: cuántas solicitudes de personas esperan a Coordinación, por tipo. */
export interface ResumenSolicitudesDTO {
  accesibilidad: number;
  tipoAula: number;
  software: number;
  clasesDia: number;
  total: number;
}

/**
 * GET /api/v1/admin/solicitudes/resumen (solo Coordinación): el contador del menú “Solicitudes” y
 * la cifra “Solicitudes por atender” del Inicio. Las clases de un día cuentan las pendientes y
 * las que se quedaron sin aula, que también esperan una decisión.
 */
export async function resumenSolicitudes(
  prisma: PrismaClient,
  ahora: Date = new Date(),
): Promise<ResumenSolicitudesDTO> {
  const [accesibilidad, tipoAula, software, clases] = await Promise.all([
    prisma.solicitudAccesibilidad.count({ where: { estado: EstadoSolicitud.PENDIENTE } }),
    prisma.solicitudFusionLaboratorio.count({ where: { estado: EstadoSolicitud.PENDIENTE } }),
    prisma.solicitudSoftware.count({ where: { estado: EstadoSolicitud.PENDIENTE } }),
    listarClasesParaCoordinacion(prisma, ahora),
  ]);
  const clasesDia = clases.pendientes.length + clases.sinAula.length;
  return {
    accesibilidad,
    tipoAula,
    software,
    clasesDia,
    total: accesibilidad + tipoAula + software + clasesDia,
  };
}
