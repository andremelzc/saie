import type { CandidatosSeccionDTO, LaboratorioCandidatoDTO } from '../types/admin';

type Lugar = { identificador: string; pabellon: string };

/** Dónde conviene instalar para que una sección sin software recupere aula. */
export interface PlanInstalacion {
  /** Los laboratorios que deben quedar todos con el software. */
  grupo: LaboratorioCandidatoDTO[];
  /**
   * Por qué ese grupo: `ANTES` es donde se dictaba; `UNO`, un laboratorio que alcanza solo;
   * `PEDIDOS`, los que pidió Coordinación; `CONTIGUOS`, varios juntos que propone el motor;
   * `NINGUNO`, ni instalando hay dónde ponerla; `SIN_GRUPO`, hacen falta varios y no se sabe
   * cuáles (backend antiguo).
   */
  origen: 'ANTES' | 'UNO' | 'PEDIDOS' | 'CONTIGUOS' | 'NINGUNO' | 'SIN_GRUPO';
  /** Otros laboratorios libres que servirían (solo si basta con uno, o sin grupo claro). */
  otros: LaboratorioCandidatoDTO[];
  /** PCs que suma el grupo. */
  pcs: number;
  /** Cuántos del grupo ya tienen todo el software. */
  listos: number;
}

const mismo = (a: Lugar, b: Lugar) =>
  a.identificador === b.identificador && a.pabellon === b.pabellon;

const sumar = (labs: LaboratorioCandidatoDTO[]) => labs.reduce((n, l) => n + l.aforoReal, 0);

/**
 * El motor une laboratorios contiguos cuando uno no alcanza, y exige el software en **todos** los
 * del grupo. Por eso se propone el grupo completo y no laboratorios sueltos. Sin un grupo anterior
 * ni pedidos que basten, se usa el que calcula el backend con la contigüidad (`grupoSugerido`).
 */
export function planDeInstalacion(
  candidatos: CandidatosSeccionDTO,
  anteriores: Lugar[],
  pedidos: Lugar[],
): PlanInstalacion {
  const { libres, alumnosMatriculados: alumnos } = candidatos;
  const buscar = (lugares: Lugar[]) =>
    lugares.flatMap((lugar) => libres.find((l) => mismo(l, lugar)) ?? []);
  const armar = (
    origen: PlanInstalacion['origen'],
    grupo: LaboratorioCandidatoDTO[],
    otros: LaboratorioCandidatoDTO[],
  ): PlanInstalacion => ({
    origen,
    grupo: [...grupo].sort((a, b) => a.identificador.localeCompare(b.identificador, 'es')),
    otros: otros.filter((l) => !grupo.includes(l)),
    pcs: sumar(grupo),
    listos: grupo.filter((l) => l.faltan.length === 0).length,
  });
  const solos = libres.filter((l) => l.alcanza);

  const antes = buscar(anteriores);
  if (antes.length > 0 && antes.length === anteriores.length && sumar(antes) >= alumnos) {
    return armar('ANTES', antes, antes.length === 1 ? solos : []);
  }
  const pedidosLibres = buscar(pedidos);
  if (solos.length > 0) {
    const elegido = pedidosLibres.find((l) => l.alcanza) ?? solos[0];
    return armar(pedidosLibres.includes(elegido) ? 'PEDIDOS' : 'UNO', [elegido], solos);
  }
  if (pedidosLibres.length > 0 && sumar(pedidosLibres) >= alumnos) {
    return armar('PEDIDOS', pedidosLibres, []);
  }
  if (candidatos.grupoSugerido !== undefined) {
    if (candidatos.grupoSugerido === null) return armar('NINGUNO', [], []);
    const sugeridos = candidatos.grupoSugerido.ids.flatMap(
      (id) => libres.find((l) => l.id === id) ?? [],
    );
    return armar('CONTIGUOS', sugeridos, []);
  }
  return armar('SIN_GRUPO', [], libres);
}
