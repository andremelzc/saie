import { PrismaClient, ResultadoImportacion, TipoArchivoImportacion } from '@prisma/client';
import { resolverCuentas } from '../lib/nombresCuenta';
import {
  TIPOS_IMPORTACION,
  TipoImportacion,
  UltimaImportacionDTO,
  UltimasImportacionesDTO,
} from '../types/importacion';

/**
 * Issue 4.54 — Registro de las importaciones de datos maestros.
 *
 * «Última carga» y su estado salían del navegador (`localStorage`) y de la memoria de React: en
 * otro equipo, en modo privado o tras limpiar datos aparecían vacíos, y la carga de otra persona
 * de Coordinación nunca se veía. Cada importación queda ahora en la tabla `importaciones`, con
 * la cuenta que la hizo, la fecha y el resultado, y el panel la lee del servidor.
 */

const TIPO_ARCHIVO: Record<TipoImportacion, TipoArchivoImportacion> = {
  'cursos-secciones': TipoArchivoImportacion.CURSOS_SECCIONES,
  horarios: TipoArchivoImportacion.HORARIOS,
  matriculas: TipoArchivoImportacion.MATRICULAS,
  docentes: TipoArchivoImportacion.DOCENTES,
};

const TIPO_IMPORTACION = Object.fromEntries(
  (Object.entries(TIPO_ARCHIVO) as [TipoImportacion, TipoArchivoImportacion][]).map(([t, a]) => [
    a,
    t,
  ]),
) as Record<TipoArchivoImportacion, TipoImportacion>;

export interface DatosImportacion {
  tipo: TipoImportacion;
  /** Cuenta que cargó el archivo (`auth.sub`); `null` si se desconoce. */
  cuentaId: string | null;
  filasRecibidas: number;
  /** Una entrada por fila rechazada. */
  errores: string[];
  /** F-04: cuentas creadas, cuyas credenciales iniciales se entregaron una sola vez. */
  cuentasCreadas?: number;
  /**
   * IM-06: la validación rechazó el archivo y no se guardó ninguna fila (Issue 1.16). Sin esta
   * marca, los errores son de una carga que falló a medias y sí guardó las filas anteriores.
   */
  rechazado?: boolean;
}

/**
 * Guarda el resultado de una importación. Cada entrada de `errores` es una fila rechazada.
 * Devuelve el id del registro (DA-05: el lote lo usa para su detalle), o `null` si no se conoce.
 */
export async function registrarImportacion(
  prisma: Pick<PrismaClient, 'importacion'>,
  datos: DatosImportacion,
): Promise<string | null> {
  const rechazadas = Math.min(datos.errores.length, datos.filasRecibidas);
  // IM-06: si no se guardó nada, ninguna fila cuenta como aceptada.
  const rechazado = datos.rechazado === true && datos.errores.length > 0;
  let resultado: ResultadoImportacion = ResultadoImportacion.EXITOSA;
  if (rechazado) resultado = ResultadoImportacion.RECHAZADA;
  else if (datos.errores.length > 0) resultado = ResultadoImportacion.CON_ERRORES;
  const creada = await prisma.importacion.create({
    data: {
      tipo: TIPO_ARCHIVO[datos.tipo],
      cuentaId: datos.cuentaId,
      filasRecibidas: datos.filasRecibidas,
      filasAceptadas: rechazado ? 0 : datos.filasRecibidas - rechazadas,
      filasRechazadas: rechazadas,
      cuentasCreadas: datos.cuentasCreadas ?? 0,
      resultado,
    },
  });
  return (creada as { id?: string } | undefined)?.id ?? null;
}

/**
 * Issue 4.54 — GET /api/v1/admin/importaciones/ultima[?tipo=]
 *
 * La última importación de cada tipo (o solo la del `tipo` indicado), `null` si nunca se cargó.
 */
export async function obtenerUltimasImportaciones(
  tipo: TipoImportacion | undefined,
  prisma: Pick<PrismaClient, 'importacion' | 'cuenta'>,
): Promise<Partial<UltimasImportacionesDTO>> {
  const tipos = tipo ? [tipo] : [...TIPOS_IMPORTACION];

  const ultimas = await Promise.all(
    tipos.map((t) =>
      prisma.importacion.findFirst({
        where: { tipo: TIPO_ARCHIVO[t] },
        orderBy: { fecha: 'desc' },
      }),
    ),
  );

  const cuentas = await resolverCuentas(
    ultimas.flatMap((u) => (u?.cuentaId ? [u.cuentaId] : [])),
    prisma,
  );

  const resultado: Partial<UltimasImportacionesDTO> = {};
  tipos.forEach((t, i) => {
    const u = ultimas[i];
    resultado[t] = u
      ? ({
          tipo: TIPO_IMPORTACION[u.tipo],
          fecha: u.fecha.toISOString(),
          cuenta: u.cuentaId ? (cuentas.get(u.cuentaId) ?? null) : null,
          filasRecibidas: u.filasRecibidas,
          filasAceptadas: u.filasAceptadas,
          filasRechazadas: u.filasRechazadas,
          resultado: u.resultado,
        } satisfies UltimaImportacionDTO)
      : null;
  });
  return resultado;
}
