import { EstadoAsignacion, PrismaClient, TipoEspacio } from '@prisma/client';
import { HttpError } from '../lib/http';
import { formatearSoftware } from '../lib/software';
import { buscarBloqueContiguo } from '../rules/buscarBloqueContiguo';
import { calcularCapacidadReal } from '../rules/calcularCapacidadReal';
import { cumpleRequerimiento } from '../rules/validarSoftware';
import { construirGrafoContiguedad, obtenerEspaciosContiguos } from './contiguedad.service';
import { haySolapamientoHorario, HorarioSlot } from './disponibilidad.service';
import { mapearSoftwareInstalado } from './software.service';

/** J-01: un laboratorio libre en todas las franjas de la sección. */
export interface LaboratorioCandidatoDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  /** Aforo nominal menos las PCs malogradas. */
  aforoReal: number;
  /** El aforo alcanza para los matriculados. */
  alcanza: boolean;
  /** Programas requeridos que no tiene, como “GNS3 2.2”. */
  faltan: string[];
  /** Ids del catálogo de esos programas, para marcarlos al instalar (J-02). */
  faltanIds: string[];
}

/** Una sección que ocupa un laboratorio en alguna franja de la sección en revisión. */
export interface OcupanteDTO {
  seccionId: string;
  codigoCurso: string;
  nombreCurso: string;
  codigoSeccion: string;
}

/** J-01 / §3.2: un laboratorio que ya tiene el software, pero está ocupado a esa hora. */
export interface LaboratorioOcupadoDTO {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
  aforoReal: number;
  ocupadoPor: OcupanteDTO[];
}

export interface CandidatosSeccionDTO {
  seccionId: string;
  alumnosMatriculados: number;
  /** Lo que pide la sección, como “GNS3 2.2”. */
  programas: string[];
  /** Libres en todas sus franjas: primero los que necesitan menos programas, luego por aforo. */
  libres: LaboratorioCandidatoDTO[];
  /** Tienen todo el software, pero están ocupados en alguna de sus franjas. */
  ocupadosConSoftware: LaboratorioOcupadoDTO[];
  /**
   * El grupo que el motor aceptaría si todos tuvieran el software: un laboratorio que alcanza
   * solo o varios contiguos (mismo piso y pabellón) libres a esa hora, el que pide instalar en
   * menos laboratorios. `null` si ni instalando hay dónde ponerla.
   */
  grupoSugerido: { ids: string[]; lugares: number } | null;
}

/**
 * J-01 / Coordinación §3.2 — GET /api/v1/admin/secciones-escaladas/:id/candidatos
 *
 * Para una sección de laboratorio, qué laboratorios podrían recibirla: los libres en todas sus
 * franjas (con su aforo real y lo que les falta instalar) y los que ya tienen el software pero
 * están ocupados, con la sección que los ocupa. Solo cuenta la ocupación de su mismo periodo.
 */
export async function obtenerCandidatosSeccion(
  seccionId: string,
  prisma: PrismaClient,
): Promise<CandidatosSeccionDTO> {
  const seccion = await prisma.seccion.findUnique({
    where: { id: seccionId },
    include: {
      horarios: true,
      softwareRequerido: { include: { software: true } },
      _count: { select: { matriculas: true } },
    },
  });
  if (!seccion) throw new HttpError(404, `La sección con ID '${seccionId}' no existe`);
  if (seccion.tipoEspacioRequerido !== TipoEspacio.LABORATORIO) {
    throw new HttpError(409, 'La sección no pide laboratorio: no hay software que instalar');
  }

  const requeridos = seccion.softwareRequerido.map((r) => ({
    id: r.softwareId,
    texto: formatearSoftware(r.software),
    requisito: {
      nombre: r.software.nombre,
      nombreNormalizado: r.software.nombreNormalizado,
      version: r.software.version,
      comparacionVersion: r.comparacionVersion,
    },
  }));
  const franjas: HorarioSlot[] = seccion.horarios.map((h) => ({
    diaSemana: h.diaSemana,
    horaInicio: h.horaInicio,
    horaFin: h.horaFin,
  }));
  const alumnos = seccion._count.matriculas;

  const [laboratorios, vigentes] = await Promise.all([
    prisma.espacio.findMany({
      where: { tipo: TipoEspacio.LABORATORIO, habilitado: true, aforoNominal: { gt: 0 } },
      include: { softwareInstaladoCatalogo: { include: { software: true } } },
      orderBy: [{ pabellon: 'asc' }, { identificador: 'asc' }],
    }),
    prisma.asignacion.findMany({
      where: {
        estado: EstadoAsignacion.VIGENTE,
        seccionId: { not: seccionId },
        seccion: { periodo: seccion.periodo },
      },
      include: {
        espacios: true,
        seccion: { include: { horarios: true, curso: true } },
      },
    }),
  ]);

  // Quién ocupa cada laboratorio en alguna franja de la sección.
  const ocupantes = new Map<string, OcupanteDTO[]>();
  for (const a of vigentes) {
    const choca = a.seccion.horarios.some((h) => franjas.some((f) => haySolapamientoHorario(h, f)));
    if (!choca) continue;
    for (const { espacioId } of a.espacios) {
      const lista = ocupantes.get(espacioId) ?? [];
      if (!lista.some((o) => o.seccionId === a.seccionId)) {
        lista.push({
          seccionId: a.seccionId,
          codigoCurso: a.seccion.curso.codigo,
          nombreCurso: a.seccion.curso.nombre,
          codigoSeccion: a.seccion.codigoSeccion,
        });
      }
      ocupantes.set(espacioId, lista);
    }
  }

  const libres: LaboratorioCandidatoDTO[] = [];
  const ocupadosConSoftware: LaboratorioOcupadoDTO[] = [];
  for (const lab of laboratorios) {
    const instalado = mapearSoftwareInstalado(lab.softwareInstaladoCatalogo);
    const faltantes = requeridos.filter(
      (r) => !instalado.some((i) => cumpleRequerimiento(i, r.requisito)),
    );
    const aforoReal = calcularCapacidadReal(lab);
    const base = {
      id: lab.id,
      identificador: lab.identificador,
      pabellon: lab.pabellon,
      piso: lab.piso,
      aforoReal,
    };
    const ocupadoPor = ocupantes.get(lab.id);
    if (ocupadoPor) {
      if (faltantes.length === 0 && requeridos.length > 0) {
        ocupadosConSoftware.push({ ...base, ocupadoPor });
      }
      continue;
    }
    libres.push({
      ...base,
      alcanza: aforoReal >= alumnos,
      faltan: faltantes.map((f) => f.texto),
      faltanIds: faltantes.map((f) => f.id),
    });
  }

  // Primero los que necesitan menos programas; a igual cantidad, los que alcanzan y con el aforo
  // más justo (menos puestos vacíos).
  libres.sort(
    (a, b) =>
      a.faltan.length - b.faltan.length ||
      Number(b.alcanza) - Number(a.alcanza) ||
      Math.abs(a.aforoReal - alumnos) - Math.abs(b.aforoReal - alumnos),
  );

  return {
    seccionId,
    alumnosMatriculados: alumnos,
    programas: requeridos.map((r) => r.texto),
    libres,
    ocupadosConSoftware,
    grupoSugerido: await sugerirGrupo(libres, laboratorios, alumnos, prisma),
  };
}

/**
 * Entre los libres, el bloque que el motor usaría (la misma búsqueda de laboratorios contiguos)
 * con menos laboratorios por instalar; a igualdad, el orden del motor (menos espacios, menos
 * puestos vacíos). Sin la tabla de contigüidad, solo los que alcanzan solos.
 */
async function sugerirGrupo(
  libres: LaboratorioCandidatoDTO[],
  laboratorios: { id: string; aforoNominal: number; pcsMalogradas: number | null }[],
  alumnos: number,
  prisma: PrismaClient,
): Promise<CandidatosSeccionDTO['grupoSugerido']> {
  if (libres.length === 0) return null;
  const relaciones = (await prisma.espacioContiguo?.findMany()) ?? [];
  const grafo = construirGrafoContiguedad(
    libres.map((l) => ({
      id: l.id,
      tipo: TipoEspacio.LABORATORIO,
      identificador: l.identificador,
    })),
    relaciones.map((c) => ({ idA: c.espacioIdA, idB: c.espacioIdB })),
  );
  const nominal = new Map(laboratorios.map((l) => [l.id, l]));
  const { bloques } = buscarBloqueContiguo({
    alumnosRequeridos: alumnos,
    tipoEspacioRequerido: TipoEspacio.LABORATORIO,
    espaciosDisponibles: libres.map((l) => ({
      id: l.id,
      identificador: l.identificador,
      pabellon: l.pabellon,
      piso: l.piso,
      tipo: TipoEspacio.LABORATORIO,
      aforoNominal: nominal.get(l.id)?.aforoNominal ?? l.aforoReal,
      pcsMalogradas: nominal.get(l.id)?.pcsMalogradas ?? 0,
    })),
    obtenerVecinosContiguos: (id) => {
      try {
        return obtenerEspaciosContiguos(id, grafo);
      } catch {
        return [];
      }
    },
  });
  if (bloques.length === 0) return null;
  const porInstalar = (ids: string[]) =>
    ids.filter((id) => (libres.find((l) => l.id === id)?.faltan.length ?? 0) > 0).length;
  // `sort` es estable: a igual cantidad por instalar, queda el orden del motor.
  const [mejor] = [...bloques].sort(
    (a, b) => porInstalar(a.espacioIds) - porInstalar(b.espacioIds),
  );
  return { ids: mejor.espacioIds, lugares: mejor.capacidadTotal };
}
