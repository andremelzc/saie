import { EstadoAsignacion, PrismaClient, TipoEspacio } from '@prisma/client';
import { HttpError } from '../lib/http';
import { cumpleRequerimiento } from '../rules/validarSoftware';
import { UsoSoftwareDTO } from '../types/software';
import { mapearSoftwareInstalado } from './software.service';
import { obtenerPeriodoVigente } from './periodo.service';

/**
 * C-03 — GET /api/v1/admin/software/:id/uso. Dónde está instalado un programa y qué secciones
 * del periodo vigente lo exigen, con el estado de cada una: en un laboratorio que lo tiene, en uno
 * al que «le falta», o sin aula. La comparación respeta la versión pedida (como el motor).
 */
export async function obtenerUsoSoftware(
  softwareId: string,
  prisma: Pick<PrismaClient, 'software' | 'seccionSoftware' | 'periodo'>,
): Promise<UsoSoftwareDTO> {
  const software = await prisma.software.findUnique({
    where: { id: softwareId },
    include: {
      espacios: {
        include: { espacio: true },
        orderBy: { espacio: { identificador: 'asc' } },
      },
    },
  });
  if (!software) throw new HttpError(404, `El software con ID '${softwareId}' no existe`);

  const periodo = await obtenerPeriodoVigente(prisma);
  const exigencias = periodo
    ? await prisma.seccionSoftware.findMany({
        where: { softwareId, seccion: { periodo, activa: true } },
        include: {
          seccion: {
            include: {
              curso: true,
              docente: true,
              asignaciones: {
                where: { estado: EstadoAsignacion.VIGENTE },
                take: 1,
                include: {
                  espacios: {
                    include: {
                      espacio: {
                        include: { softwareInstaladoCatalogo: { include: { software: true } } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      })
    : [];

  const requisito = {
    nombre: software.nombre,
    nombreNormalizado: software.nombreNormalizado,
    version: software.version,
  };
  const secciones = exigencias.map(({ seccion, comparacionVersion }) => {
    const espacios = seccion.asignaciones[0]?.espacios.map((e) => e.espacio) ?? [];
    const labs = espacios.filter((e) => e.tipo === TipoEspacio.LABORATORIO);
    const leFaltaEn = labs.filter(
      (lab) =>
        !mapearSoftwareInstalado(lab.softwareInstaladoCatalogo).some((i) =>
          cumpleRequerimiento(i, { ...requisito, comparacionVersion }),
        ),
    );
    const estado =
      espacios.length === 0 ? 'SIN_AULA' : leFaltaEn.length > 0 ? 'LE_FALTA' : 'CUBIERTA';
    return {
      id: seccion.id,
      codigoCurso: seccion.curso.codigo,
      nombreCurso: seccion.curso.nombre,
      codigoSeccion: seccion.codigoSeccion,
      tipoEspacioRequerido: seccion.tipoEspacioRequerido,
      docenteNombre: seccion.docente?.nombre ?? null,
      comparacionVersion,
      estado,
      espacios: espacios.map((e) => ({
        id: e.id,
        identificador: e.identificador,
        pabellon: e.pabellon,
        piso: e.piso,
        tieneElPrograma: !leFaltaEn.some((f) => f.id === e.id),
      })),
    } as const;
  });
  // Lo que hay que resolver primero: a las que les falta, luego sin aula, luego las cubiertas.
  const orden = { LE_FALTA: 0, SIN_AULA: 1, CUBIERTA: 2 } as const;
  secciones.sort(
    (a, b) =>
      orden[a.estado] - orden[b.estado] ||
      a.nombreCurso.localeCompare(b.nombreCurso) ||
      a.codigoSeccion.localeCompare(b.codigoSeccion),
  );

  return {
    software: { id: software.id, nombre: software.nombre, version: software.version },
    periodo,
    laboratorios: software.espacios.map(({ espacio, fechaInstalacion }) => ({
      id: espacio.id,
      identificador: espacio.identificador,
      pabellon: espacio.pabellon,
      piso: espacio.piso,
      habilitado: espacio.habilitado,
      fechaInstalacion,
    })),
    secciones,
  };
}
