import { ComparacionVersion, EstadoPedidoInstalacion, Prisma, TipoAlerta } from '@prisma/client';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { cumpleRequerimiento } from '../rules/validarSoftware';
import { AsignacionAlertaDTO } from '../types/alertas';
import { mapearSoftwareInstalado, mapearSoftwareRequerido } from './software.service';

/** Lo que hace falta leer para explicar una alerta sin recortar el texto de su motivo (F-15). */
export const INCLUIR_ALERTA = {
  espacio: { include: { softwareInstaladoCatalogo: { include: { software: true } } } },
  asignacionesAfectadas: {
    include: {
      asignacion: {
        include: {
          espacios: { include: { espacio: true } },
          seccion: {
            include: {
              curso: true,
              softwareRequerido: { include: { software: true } },
              _count: { select: { matriculas: true } },
              // Caso 1 de «Pedir instalación»: el pedido pendiente de la sección (se filtra por
              // el espacio de la alerta al armar el detalle).
              pedidosInstalacion: {
                where: { estado: EstadoPedidoInstalacion.PENDIENTE },
                orderBy: { creadoEn: 'desc' },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.AlertaInclude;

export type AlertaConDetalle = Prisma.AlertaGetPayload<{ include: typeof INCLUIR_ALERTA }>;

type Afectada = AlertaConDetalle['asignacionesAfectadas'][number];

function faltantesDe(alerta: AlertaConDetalle, { asignacion }: Afectada) {
  const instalado = alerta.espacio.softwareInstaladoCatalogo;
  const requerido = asignacion.seccion.softwareRequerido;
  if (!instalado || !requerido) return undefined;
  const instalados = mapearSoftwareInstalado(instalado);
  // El id del catálogo va con cada faltante: con él se pide la instalación a Jefatura.
  return mapearSoftwareRequerido(requerido)
    .map((r, i) => ({ r, softwareId: requerido[i].softwareId }))
    .filter(({ r }) => !instalados.some((i) => cumpleRequerimiento(i, r)))
    .map(({ r, softwareId }) => ({
      softwareId,
      nombre: r.nombre,
      version:
        r.comparacionVersion === ComparacionVersion.CUALQUIERA
          ? ''
          : r.comparacionVersion === ComparacionVersion.MINIMA
            ? `${r.version} o superior`
            : r.version,
    }));
}

function capacidadDe({ asignacion }: Afectada) {
  const alumnos = asignacion.seccion._count?.matriculas;
  if (alumnos === undefined || !asignacion.espacios?.length) return undefined;
  const admite = asignacion.espacios.reduce((t, e) => t + calcularCapacidadReal(e.espacio), 0);
  return { admite, alumnos };
}

/** Las secciones afectadas por una alerta, con la causa de cada una según los datos actuales. */
export function afectadasDeAlerta(alerta: AlertaConDetalle): AsignacionAlertaDTO[] {
  return alerta.asignacionesAfectadas
    .map((x) => {
      const { seccion } = x.asignacion;
      const faltantes = alerta.tipo === TipoAlerta.SOFTWARE ? faltantesDe(alerta, x) : undefined;
      const capacidad = alerta.tipo === TipoAlerta.CAPACIDAD ? capacidadDe(x) : undefined;
      const pedido =
        alerta.tipo === TipoAlerta.SOFTWARE
          ? seccion.pedidosInstalacion?.find((p) => p.espacioId === alerta.espacioId)
          : undefined;
      return {
        asignacionId: x.asignacionId,
        seccionId: seccion.id,
        codigoCurso: seccion.curso.codigo,
        nombreCurso: seccion.curso.nombre,
        codigoSeccion: seccion.codigoSeccion,
        ...(seccion.tipoEspacioRequerido && {
          tipoEspacioRequerido: seccion.tipoEspacioRequerido,
        }),
        ...(faltantes && { faltantes }),
        ...(capacidad && { capacidad }),
        ...(pedido && {
          pedidoInstalacion: {
            id: pedido.id,
            creadoEn: pedido.creadoEn.toISOString(),
            fechaLimite: pedido.fechaLimite?.toISOString().slice(0, 10) ?? null,
          },
        }),
      };
    })
    .sort(
      (a, b) =>
        a.codigoCurso.localeCompare(b.codigoCurso) ||
        a.codigoSeccion.localeCompare(b.codigoSeccion),
    );
}
