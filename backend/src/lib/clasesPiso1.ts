import { construirSesiones, SeccionConAsignacion } from './horario';
import { SesionDTO } from '../types/portal';

/** ES-07 y AC-07: una clase de la semana frente al pedido de aulas en el piso 1. */
export interface ClasePiso1DTO extends SesionDTO {
  /** Tiene aula y todos sus espacios están en el piso 1. */
  enPiso1: boolean;
}

/**
 * Cada clase semanal con su aula actual, marcando si quedó en el piso 1. Se calcula al leer: si
 * después de aprobar cambia un aula, el resultado también cambia.
 */
export function clasesAnteElPiso1(secciones: SeccionConAsignacion[]): ClasePiso1DTO[] {
  return construirSesiones(secciones).map((sesion) => ({
    ...sesion,
    enPiso1: sesion.espacios.length > 0 && sesion.espacios.every((e) => e.piso === 1),
  }));
}
