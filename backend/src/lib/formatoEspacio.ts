/** Lo mínimo de un espacio para nombrarlo siempre con su pabellón (T-03). */
export interface EspacioConUbicacion {
  identificador: string;
  /** Sin pabellón (dato ausente) solo se puede escribir el identificador. */
  pabellon?: string | null;
  piso?: number | null;
}

/** `corto` para espacios reducidos; `largo` para detalles. */
export type FormaEspacio = 'corto' | 'largo';

/** “Aula 306 - Laboratorio 07”: el identificador de un laboratorio incluye su aula. */
const LABORATORIO_CON_AULA = /^\s*(aula\s+\S+)\s*[-–]\s*laboratorio\s+(\S+)\s*$/i;

function partesDelNombre(identificador: string): { nombre: string; aula: string } {
  const lab = LABORATORIO_CON_AULA.exec(identificador);
  return lab
    ? { nombre: `Lab ${lab[2]}`, aula: ` (${lab[1]})` }
    : { nombre: identificador, aula: '' };
}

/** “Nuevo” en la forma corta; “Nuevo Pabellón” o “Pabellón C” en la larga. */
export function nombrePabellon(pabellon: string, forma: FormaEspacio = 'largo'): string {
  // En la forma corta, “C” a secas no diría que es un pabellón: se conserva la palabra.
  if (forma === 'corto' && !/^pabell/i.test(pabellon)) {
    const corto = pabellon.replace(/\s+pabell[oó]n$/i, '');
    if (corto.length > 2) return corto;
  }
  return /pabell/i.test(pabellon) ? pabellon : `Pabellón ${pabellon}`;
}

function ubicacion(e: EspacioConUbicacion, forma: FormaEspacio): string {
  if (!e.pabellon) return '';
  const piso = forma === 'largo' && e.piso != null ? `, piso ${e.piso}` : '';
  return ` · ${nombrePabellon(e.pabellon, forma)}${piso}`;
}

/**
 * Nombre único de un espacio (T-03): “Aula 203 · Antiguo” o “Aula 203 · Antiguo Pabellón,
 * piso 2”. Los laboratorios: “Lab 07 · Nuevo (Aula 306)”.
 */
export function formatearEspacio(e: EspacioConUbicacion, forma: FormaEspacio = 'corto'): string {
  const { nombre, aula } = partesDelNombre(e.identificador);
  return `${nombre}${ubicacion(e, forma)}${aula}`;
}

function unirConY(partes: string[]): string {
  return partes.length < 2
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/**
 * Varios espacios; si todos están en el mismo lugar, la ubicación se escribe una vez:
 * “Aula 203 y Aula 204 · Antiguo”. Sin espacios devuelve una cadena vacía.
 */
export function formatearEspacios(
  espacios: readonly EspacioConUbicacion[],
  forma: FormaEspacio = 'corto',
): string {
  const lugares = new Set(espacios.map((e) => ubicacion(e, forma)));
  if (espacios.length > 1 && lugares.size === 1) {
    const nombres = espacios.map((e) => {
      const { nombre, aula } = partesDelNombre(e.identificador);
      return `${nombre}${aula}`;
    });
    return `${unirConY(nombres)}${[...lugares][0]}`;
  }
  return unirConY(espacios.map((e) => formatearEspacio(e, forma)));
}

/**
 * ES-02: el bloque de espacios de una sección, dicho al alumno: “Tu sección usa 3 laboratorios
 * contiguos: Lab 08 (Aula 307), Lab 04 (Aula 303) y Lab 06 (Aula 305), piso 3 del Nuevo
 * Pabellón. Siéntate en cualquiera.”
 */
export function fraseBloque(
  espacios: readonly (EspacioConUbicacion & { tipo?: string | null })[],
): string {
  const sonLaboratorios = espacios.every(
    (e) => e.tipo === 'LABORATORIO' || /laboratorio/i.test(e.identificador),
  );
  const clase = sonLaboratorios ? 'laboratorios contiguos' : 'aulas contiguas';
  const [primero] = espacios;
  const mismoLugar = espacios.every(
    (e) => e.pabellon === primero.pabellon && e.piso === primero.piso,
  );
  // Si no comparten pabellón y piso, cada uno lleva su ubicación.
  const lista = unirConY(
    espacios.map((e) => {
      if (!mismoLugar) return formatearEspacio(e, 'largo');
      const { nombre, aula } = partesDelNombre(e.identificador);
      return `${nombre}${aula}`;
    }),
  );
  const lugar =
    mismoLugar && primero.pabellon && primero.piso != null
      ? `, piso ${primero.piso} del ${nombrePabellon(primero.pabellon)}`
      : '';
  return `Tu sección usa ${espacios.length} ${clase}: ${lista}${lugar}. Siéntate en cualquiera.`;
}
