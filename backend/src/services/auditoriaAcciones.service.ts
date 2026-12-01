import { Prisma, PrismaClient, TipoEventoAuditoria } from '@prisma/client';

/**
 * Issue 4.58 — Auditoría de las acciones de personas.
 *
 * El motor y las alertas ya dejaban asiento en `RegistroAuditoria`; editar un espacio, una
 * sección o el software de un laboratorio no. Este módulo registra esos cambios con la cuenta
 * que los hizo y una lista `[{ campo, anterior, nuevo }]`, para responder “¿quién cambió esto?”.
 *
 * Reglas (RNF-09): solo se auditan campos de negocio que el servicio ya valida; nunca claves,
 * tokens ni datos de la ficha médica. Si no cambió ningún valor no se crea asiento.
 */

/** Valores que se guardan: escalares o listas de textos (por ejemplo, el software instalado). */
export type ValorAuditado = string | number | boolean | string[] | null;

export interface CambioCampo {
  campo: string;
  anterior: ValorAuditado;
  nuevo: ValorAuditado;
}

export type CamposAuditados = Record<string, { anterior: ValorAuditado; nuevo: ValorAuditado }>;

function iguales(a: ValorAuditado, b: ValorAuditado): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    // Las listas son conjuntos: el orden no cuenta como cambio.
    const ordenadas = (l: string[]) => [...l].sort((x, y) => x.localeCompare(y, 'es'));
    return JSON.stringify(ordenadas(a)) === JSON.stringify(ordenadas(b));
  }
  return a === b;
}

/** Deja solo los campos cuyo valor realmente cambió. */
export function calcularCambios(campos: CamposAuditados): CambioCampo[] {
  return Object.entries(campos)
    .filter(([, { anterior, nuevo }]) => !iguales(anterior, nuevo))
    .map(([campo, { anterior, nuevo }]) => ({ campo, anterior, nuevo }));
}

/**
 * L-05: nombre llano de cada campo y, si hace falta, de sus valores. El Historial muestra
 * “PCs fuera de servicio: 0 → 14”, no `pcsMalogradas: 0 → 14`. Un campo que no está aquí se
 * muestra con su nombre tal cual.
 */
const CAMPOS_LLANOS: Record<string, { nombre: string; valores?: Record<string, string> }> = {
  identificador: { nombre: 'código' },
  pabellon: { nombre: 'pabellón' },
  aforoNominal: { nombre: 'capacidad' },
  habilitado: {
    nombre: 'estado',
    valores: { true: 'en servicio', false: 'fuera de servicio' },
  },
  descripcionUso: { nombre: 'uso previsto' },
  contiguos: { nombre: 'espacios contiguos' },
  pcsMalogradas: { nombre: 'PCs fuera de servicio' },
  software: { nombre: 'software instalado' },
  softwareRequerido: { nombre: 'software requerido' },
  tipoEspacioRequerido: {
    nombre: 'tipo de aula',
    valores: { AULA_TEORICA: 'aula teórica', LABORATORIO: 'laboratorio' },
  },
  horarios: { nombre: 'horario' },
  activa: { nombre: 'estado', valores: { true: 'activa', false: 'retirada' } },
  estado: {
    nombre: 'estado',
    valores: {
      EN_PREPARACION: 'en preparación',
      VIGENTE: 'vigente',
      CONCLUIDO: 'concluido',
      CERRADO: 'cerrado',
    },
  },
};

function mostrar(valor: ValorAuditado, valores?: Record<string, string>): string {
  if (valor === null) return '—';
  if (Array.isArray(valor)) return valor.length === 0 ? '(ninguno)' : valor.join(', ');
  return valores?.[String(valor)] ?? String(valor);
}

/** “capacidad: 30 → 35; piso: 1 → 2” (texto de `detalle`, sin nombres internos). */
export function describirCambios(cambios: CambioCampo[]): string {
  return cambios
    .map((c) => {
      const llano = CAMPOS_LLANOS[c.campo];
      const nombre = llano?.nombre ?? c.campo;
      return `${nombre}: ${mostrar(c.anterior, llano?.valores)} → ${mostrar(c.nuevo, llano?.valores)}`;
    })
    .join('; ');
}

export interface AccionDePersona {
  tipoEvento:
    | Extract<
        TipoEventoAuditoria,
        'EDICION_ESPACIO' | 'EDICION_SECCION' | 'CAMBIO_LABORATORIO' | 'CAMBIO_PERIODO'
      >
    | TipoDecision;
  /** Cuenta que hizo el cambio (`auth.sub`). */
  cuentaId: string;
  /** Qué se editó, en lenguaje llano (“Espacio A-101 editado”). */
  descripcion: string;
  cambios: CambioCampo[];
  espacioId?: string;
  seccionId?: string;
}

/** L-05: hechos de Coordinación que no son la edición de un dato: importar y decidir pedidos. */
export type TipoDecision = Extract<
  TipoEventoAuditoria,
  | 'IMPORTACION'
  | 'IMPORTACION_DESHECHA'
  | 'DECISION_PISO_1'
  | 'DECISION_SOFTWARE'
  | 'DECISION_TIPO_AULA'
  | 'DECISION_CLASE_EN_FECHA'
  | 'DECISION_INSTALACION'
>;

/**
 * L-05: registra una importación o una decisión de Coordinación como un solo hecho del Historial,
 * con su resultado en lenguaje llano. No lleva datos de salud: un pedido de piso 1 dice quién lo
 * pidió y qué se decidió, nunca el motivo médico.
 */
export async function registrarDecision(
  db: Pick<PrismaClient, 'registroAuditoria'>,
  decision: {
    tipoEvento: TipoDecision;
    cuentaId: string | null;
    detalle: string;
    seccionId?: string | null;
    espaciosIds?: string[];
  },
): Promise<void> {
  await db.registroAuditoria.create({
    data: {
      tipoEvento: decision.tipoEvento,
      cuentaId: decision.cuentaId,
      seccionId: decision.seccionId ?? null,
      espaciosIds: decision.espaciosIds ?? [],
      detalle: decision.detalle,
    },
  });
}

/**
 * Registra una acción de persona. Se llama dentro de la misma transacción que el cambio, de modo
 * que el asiento y el cambio se confirman o se revierten juntos. Devuelve `false` si no hubo
 * cambios que registrar.
 */
export async function registrarAccionDePersona(
  db: Pick<PrismaClient, 'registroAuditoria'>,
  accion: AccionDePersona,
): Promise<boolean> {
  if (accion.cambios.length === 0) return false;

  await db.registroAuditoria.create({
    data: {
      tipoEvento: accion.tipoEvento,
      cuentaId: accion.cuentaId,
      espaciosIds: accion.espacioId ? [accion.espacioId] : [],
      seccionId: accion.seccionId ?? null,
      cambios: accion.cambios as unknown as Prisma.InputJsonValue,
      detalle: `${accion.descripcion}: ${describirCambios(accion.cambios)}`,
    },
  });
  return true;
}
