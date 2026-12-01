import type { RegistroAuditoriaDTO } from '../types/admin';
import { TEXTOS_ASIGNACION } from '../config/textos';
import { etiquetaRol, motivoBreve } from './admin';
import { etiquetaReglaVerificacion } from './diccionarios';
import { formatearFechaCorta } from './fechas';
import { plural } from './texto';
import { formatearEspacio, formatearEspacios, formatearSeccion, grupoYTipo } from './etiquetas';

/**
 * Issue 4.49 — frases legibles a partir del texto que deja el motor de asignación.
 *
 * El backend guarda en `detalle` (auditoría), `violacion.detalle` (verificador) y `alerta.motivo`
 * un texto pensado para soporte: UUID de espacios y corridas, códigos de reglas y comparaciones
 * como “30 < 35”. Aquí se reconoce cada forma conocida y se reescribe en lenguaje llano, con el
 * aula y su ubicación en lugar del UUID. El texto crudo no se pierde: la pantalla lo muestra
 * solo bajo “Detalle técnico”.
 *
 * Mientras el backend no envíe los campos estructurados (Issue 4.48), los UUID de espacios se
 * cruzan con el listado de espacios (`obtenerEspacios`).
 */

/** Lo mínimo de un espacio para nombrarlo: “Aula 102 (Pabellón C, piso 3)”. */
export interface EspacioNombrable {
  id: string;
  identificador: string;
  pabellon: string;
  piso: number;
}

export type EspaciosPorId = ReadonlyMap<string, EspacioNombrable>;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Índice id → espacio para pasar a las funciones de este módulo. */
export function indexarEspacios(espacios: readonly EspacioNombrable[] | null | undefined) {
  return new Map((espacios ?? []).map((e) => [e.id, e])) as EspaciosPorId;
}

/** “Aula 102 · Pabellón C, piso 3”; si el espacio no está en el listado, “un espacio”. */
export function nombrarEspacio(id: string, espacios: EspaciosPorId): string {
  const e = espacios.get(id);
  return e ? formatearEspacio(e, 'largo') : 'un espacio';
}

/** “Aula 102 y Aula 103 · Pabellón C, piso 3”: la ubicación una vez si todos la comparten. */
export function nombrarEspacios(ids: readonly string[], espacios: EspaciosPorId): string {
  if (ids.length === 0) return 'ningún espacio';
  const conocidos = ids.flatMap((id) => espacios.get(id) ?? []);
  if (conocidos.length === ids.length) return formatearEspacios(conocidos, 'largo');
  const nombres = ids.map((id) => nombrarEspacio(id, espacios));
  if (nombres.length === 1) return nombres[0];
  const ultimo = nombres.pop();
  return `${nombres.join(', ')} y ${ultimo}`;
}

/** Cambia los UUID que queden en un texto por el nombre del espacio (o los quita). */
export function sinIdentificadores(texto: string, espacios: EspaciosPorId): string {
  return texto
    .replace(/\[([^\]]*)\]/g, (todo, dentro: string) => {
      const ids = dentro.match(UUID);
      return ids && ids.length > 0 ? nombrarEspacios(ids, espacios) : todo;
    })
    .replace(UUID, (id) => (espacios.has(id) ? nombrarEspacio(id, espacios) : ''))
    .replace(/\s*\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function idsEntreCorchetes(texto: string): string[] {
  return texto.match(UUID) ?? [];
}

function motivoLlano(motivo: string): string {
  return `${motivoBreve(motivo)}.`;
}

/** Nombre de la sección del registro: “Cálculo I · Grupo 1” (T-01). */
function nombreSeccion(r: RegistroAuditoriaDTO): string {
  return r.seccion ? formatearSeccion(r.seccion) : 'La sección';
}

export interface FraseRegistro {
  /** Lo que se muestra en la tabla o la tarjeta. */
  frase: string;
  /** Contexto corto: “Asignación automática del 12 oct, 10:32” o `null` si no viene de una corrida. */
  contexto: string | null;
  /** El texto del motor tal cual, para el bloque “Detalle técnico”. */
  tecnico: string;
}

/**
 * Frase de un registro de auditoría. Formas que deja el backend hoy:
 *  - `Asignación automática exitosa a espacios: [ids] (Puntaje cercanía: N)`
 *  - `Sección escalada a revisión manual: [CODIGO] descripción`
 *  - `[Origen: X] Corrida Batch [id] - Asignada a: [ids]` / `- Escalada: motivo`
 *  - `Verificación conforme (corrida id): N asignaciones revisadas sin violaciones.`
 *  - `Verificación con N violación(es) (corrida id): REGLA (n), REGLA (n).`
 *  - `Alerta TIPO resuelta por la cuenta id`
 * Lo que no se reconoce se muestra sin UUID.
 */
export function fraseDeRegistro(r: RegistroAuditoriaDTO, espacios: EspaciosPorId): FraseRegistro {
  const texto = r.detalle.trim();
  const tecnico = r.detalle;
  const corrida = /corrida/i.test(texto)
    ? TEXTOS_ASIGNACION.asignacionDel(formatearFechaCorta(r.fechaHora))
    : null;
  const seccion = nombreSeccion(r);

  const asignadaIndividual = texto.match(
    /^Asignaci[oó]n autom[aá]tica exitosa a espacios:\s*\[([^\]]*)\]/i,
  );
  if (asignadaIndividual) {
    return {
      frase: `${seccion} pasó a ${nombrarEspacios(idsEntreCorchetes(asignadaIndividual[1]), espacios)}`,
      contexto: corrida,
      tecnico,
    };
  }

  const escaladaIndividual = texto.match(/^Secci[oó]n escalada a revisi[oó]n manual:\s*(.*)$/is);
  if (escaladaIndividual) {
    return {
      frase: `${seccion} pasó a revisión. ${motivoLlano(escaladaIndividual[1])}`,
      contexto: corrida,
      tecnico,
    };
  }

  const enCorrida = texto.match(/Corrida Batch \[[^\]]*\]\s*-\s*(.*)$/is);
  if (enCorrida) {
    const resto = enCorrida[1];
    const asignada = resto.match(/^Asignada a:\s*\[([^\]]*)\]/i);
    if (asignada) {
      return {
        frase: `${seccion} pasó a ${nombrarEspacios(idsEntreCorchetes(asignada[1]), espacios)}`,
        contexto: corrida,
        tecnico,
      };
    }
    const escalada = resto.match(/^Escalada:\s*(.*)$/is);
    if (escalada) {
      return {
        frase: `${seccion} pasó a revisión. ${motivoLlano(escalada[1])}`,
        contexto: corrida,
        tecnico,
      };
    }
  }

  const conforme = texto.match(/^Verificaci[oó]n conforme.*?:\s*(\d+)\s+asignaciones/i);
  if (conforme) {
    const total = Number(conforme[1]);
    return {
      frase: `Comprobación correcta: ${plural(total, 'asignación revisada', 'asignaciones revisadas')}, sin incumplimientos`,
      contexto: corrida,
      tecnico,
    };
  }

  const noConforme = texto.match(
    /^Verificaci[oó]n con (\d+) violaci[oó]n\(es\)[^:]*:\s*(.*?)\.?$/is,
  );
  if (noConforme) {
    const total = Number(noConforme[1]);
    // Lo que falló, no el nombre de la regla: “falta software”, no “software completo (1)”.
    const reglas = [...noConforme[2].matchAll(/([A-Z_]+)\s*\((\d+)\)/g)].map(([, regla, n]) => {
      const falla = FALLA_REGLA[regla] ?? etiquetaReglaVerificacion(regla).toLowerCase();
      return Number(n) > 1 ? `${falla} (${n})` : falla;
    });
    return {
      frase: `Comprobación con ${plural(total, 'incumplimiento', 'incumplimientos')}${reglas.length > 0 ? `: ${reglas.join(', ')}` : ''}`,
      contexto: corrida,
      tecnico,
    };
  }

  const alertaResuelta = texto.match(/^Alerta (\w+) resuelta/i);
  if (alertaResuelta) {
    const tipo = alertaResuelta[1].toUpperCase();
    const etiquetas: Record<string, string> = {
      SOFTWARE: 'de software',
      CAPACIDAD: 'de capacidad',
      ACCESIBILIDAD: 'de accesibilidad',
      ESPACIO_DESHABILITADO: 'de espacio deshabilitado',
    };
    const etiqueta = etiquetas[tipo] ?? '';
    return {
      frase: `Se marcó como resuelta una alerta ${etiqueta}`.trim(),
      contexto: r.cuenta?.rol ? `La resolvió ${etiquetaRol(r.cuenta.rol)}` : null,
      tecnico,
    };
  }

  return {
    frase: sinMayusculas(
      sinIdentificadores(camposLlanos(texto.replace(/^\[Origen:[^\]]*\]\s*/i, '')), espacios),
    ),
    contexto: corrida,
    tecnico,
  };
}

/** Qué falló en cada regla del verificador, en palabras de quien lo lee. */
const FALLA_REGLA: Record<string, string> = {
  DOBLE_RESERVA: 'doble reserva',
  CAPACIDAD_SUFICIENTE: 'capacidad insuficiente',
  TIPO_HOMOGENEO: 'tipo de espacio incorrecto',
  BLOQUE_CONTIGUO: 'bloque no contiguo',
  SOFTWARE_COMPLETO: 'falta software',
  ESCALADA_CON_MOTIVO: 'sección en revisión sin motivo',
  UNA_VIGENTE_POR_SECCION: 'más de una asignación vigente',
  SIN_CHOQUES_POR_FECHA: 'choque en una clase de un solo día',
};

const MINUSCULAS = new Set([
  'a',
  'al',
  'de',
  'del',
  'e',
  'el',
  'en',
  'la',
  'las',
  'los',
  'o',
  'u',
  'y',
]);

/**
 * Algunos textos guardan el curso como viene del SUM, en mayúsculas (“PROGRAMACIÓN Y
 * COMPUTACIÓN (sección 1)”): se escribe como en el resto del panel (“Programación y
 * Computación · Grupo 1”). Solo se tocan tramos de dos o más palabras en mayúsculas, para no
 * cambiar siglas sueltas como PC o SUM.
 */
function sinMayusculas(texto: string): string {
  return (
    texto
      .replace(/[A-ZÁÉÍÓÚÑ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ]+)+/g, (tramo) =>
        tramo
          .toLowerCase()
          .split(/\s+/)
          .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
          .join(' '),
      )
      .replace(/\s*\(secci[oó]n (\w+)\)/gi, ' · Grupo $1')
      // El nombre de los laboratorios como en el resto del panel, y el mismo término para las PCs.
      .replace(/Aula (\S+)\s*[-–]\s*Laboratorio (\S+)/g, 'Lab $2 (Aula $1)')
      .replace(/PCs malogradas/g, 'PCs fuera de servicio')
  );
}

/**
 * L-05: los asientos de edición anteriores guardaban el nombre interno del campo
 * (“pcsMalogradas: 0 → 14”). Se muestran con el nombre llano, como los nuevos.
 */
const CAMPOS_LLANOS: Record<string, string> = {
  identificador: 'código',
  pabellon: 'pabellón',
  aforoNominal: 'capacidad',
  habilitado: 'en servicio',
  descripcionUso: 'uso previsto',
  contiguos: 'espacios contiguos',
  pcsMalogradas: 'PCs fuera de servicio',
  software: 'software instalado',
  softwareRequerido: 'software requerido',
  tipoEspacioRequerido: 'tipo de aula',
  horarios: 'horario',
  activa: 'activa',
};

function camposLlanos(texto: string): string {
  return texto
    .replace(/(^|[:;]\s*)([a-zA-Z]+):\s/g, (todo, antes: string, campo: string) =>
      CAMPOS_LLANOS[campo] ? `${antes}${CAMPOS_LLANOS[campo]}: ` : todo,
    )
    .replace(/\btrue\b/g, 'sí')
    .replace(/\bfalse\b/g, 'no')
    .replace(/\bAULA_TEORICA\b/g, 'aula teórica')
    .replace(/\bLABORATORIO\b/g, 'laboratorio');
}

/** Incumplimiento del verificador sin UUID ni comparaciones del motor. */
export function fraseDeViolacion(detalle: string, espacios: EspaciosPorId): string {
  const texto = detalle.trim();
  const comparte = texto.match(
    /^Comparte el espacio \[([^\]]*)\] con la secci[oó]n (\S+) en horarios solapados/i,
  );
  if (comparte) {
    return `Comparte ${nombrarEspacios(idsEntreCorchetes(comparte[1]), espacios)} con otra clase (${grupoYTipo({ codigoSeccion: comparte[2] })}) a la misma hora.`;
  }
  const capacidad = texto.match(/^Capacidad real (\d+)\s*<\s*(\d+) matriculados/i);
  if (capacidad) {
    return `El espacio admite ${capacidad[1]} personas y hay ${capacidad[2]} matriculados.`;
  }
  if (/ESCALADA no declara motivo/i.test(texto)) {
    return 'La sección está en revisión sin motivo registrado.';
  }
  return sinIdentificadores(
    texto
      .replace(/\bespacio [0-9a-f-]{36} inexistente\b/gi, 'un espacio que ya no existe')
      .replace(/\bAULA_TEORICA\b/g, 'aula teórica')
      .replace(/\bLABORATORIO\b/g, 'laboratorio'),
    espacios,
  );
}

/** Si la frase legible es distinta del texto crudo, vale la pena ofrecer el “Detalle técnico”. */
export function tieneDetalleTecnico(frase: string, crudo: string): boolean {
  return frase.trim() !== crudo.trim();
}
