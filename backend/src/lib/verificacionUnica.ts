import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';
import { verificarCorridaPeriodo } from '../services/verificador.service';

/**
 * L-05: una operación que reasigna varias secciones seguidas (aprobar un pedido de piso 1,
 * instalar software, reubicar desde una alerta) dejaba un asiento de comprobación por sección.
 * Dentro de `conVerificacionUnica`, la asignación a demanda solo anota el periodo que tocó, y la
 * comprobación se hace una vez por periodo al terminar.
 */
const contexto = new AsyncLocalStorage<Set<string>>();

/** Periodos pendientes de comprobar si hay una operación en curso; `undefined` si no la hay. */
export function verificacionDiferida(): Set<string> | undefined {
  return contexto.getStore();
}

export async function conVerificacionUnica<T>(
  prisma: PrismaClient,
  trabajo: () => Promise<T>,
): Promise<T> {
  // Anidada dentro de otra operación, la comprobación queda para la de afuera.
  if (contexto.getStore()) return trabajo();
  const periodos = new Set<string>();
  try {
    return await contexto.run(periodos, trabajo);
  } finally {
    if (periodos.size > 0) {
      for (const periodo of periodos) {
        await verificarCorridaPeriodo(periodo, prisma);
      }
    }
  }
}
