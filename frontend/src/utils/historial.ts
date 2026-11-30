import type {
  HistorialAsignacionDTO,
  RegistroAuditoriaDTO,
  VeredictoCorridaDTO,
} from '../types/admin';
import type { TonoBadge } from '../components/ui/BadgeEstado';
import { plural } from './texto';
import { TEXTOS_ASIGNACION } from '../config/textos';
import { formatearFechaCorta } from './fechas';
import { describirEventoAuditoria } from './diccionarios';

export interface GrupoCorrida {
  /** `null` agrupa las asignaciones que no vienen de una corrida (p. ej. el reintento de una sección). */
  corridaId: string | null;
  items: HistorialAsignacionDTO[];
  /** Fecha de la asignación más reciente del grupo. */
  fecha: string;
  asignadas: number;
  enRevision: number;
}

/**
 * Agrupa el historial por corrida conservando el orden recibido (más reciente primero): cada
 * grupo aparece donde está su primera fila. Así el UUID de la corrida no se muestra ni se repite
 * en cada fila (Issue 4.47).
 */
export function agruparPorCorrida(items: HistorialAsignacionDTO[]): GrupoCorrida[] {
  const grupos = new Map<string, GrupoCorrida>();
  for (const item of items) {
    const clave = item.corridaId ?? '';
    let grupo = grupos.get(clave);
    if (!grupo) {
      grupo = {
        corridaId: item.corridaId,
        items: [],
        fecha: item.fechaAsignacion,
        asignadas: 0,
        enRevision: 0,
      };
      grupos.set(clave, grupo);
    }
    grupo.items.push(item);
    if (item.fechaAsignacion > grupo.fecha) grupo.fecha = item.fechaAsignacion;
    if (item.estado === 'ESCALADA') grupo.enRevision += 1;
    else grupo.asignadas += 1;
  }
  return [...grupos.values()];
}

/** «Asignación automática del 12 oct, 10:32 · 230 asignadas · 17 en revisión». */
export function tituloDeCorrida(grupo: GrupoCorrida): string {
  const cuando = formatearFechaCorta(grupo.fecha);
  const inicio = grupo.corridaId
    ? TEXTOS_ASIGNACION.asignacionDel(cuando)
    : TEXTOS_ASIGNACION.asignacionIndividualDel(cuando);
  const partes = [
    `${grupo.asignadas} ${grupo.asignadas === 1 ? 'asignada' : 'asignadas'}`,
    ...(grupo.enRevision > 0 ? [`${grupo.enRevision} en revisión`] : []),
  ];
  return `${inicio} · ${partes.join(' · ')}`;
}

/** «Pabellón C · piso 3» a partir de los espacios de una asignación (sin repetir ubicaciones). */
export function ubicacionDeEspacios(espacios: HistorialAsignacionDTO['espacios']): string {
  const pabellon = (nombre: string) => (/pabell/i.test(nombre) ? nombre : `Pabellón ${nombre}`);
  const ubicaciones = [...new Set(espacios.map((e) => `${pabellon(e.pabellon)} · piso ${e.piso}`))];
  return ubicaciones.join(', ');
}

/** L-05: una sección dentro de una corrida, con las asignaciones que reemplazó plegadas debajo. */
export interface FilaSeccionCorrida {
  /** La vigente o en revisión; si solo hay reemplazadas, la más reciente. */
  principal: HistorialAsignacionDTO;
  reemplazadas: HistorialAsignacionDTO[];
}

/**
 * L-05: cada sección aparece una vez por corrida. La asignación reemplazada (`HISTORICA`) se pliega
 * bajo la vigente o la que está en revisión; se conserva el orden recibido (más reciente primero).
 */
export function plegarReemplazadas(items: HistorialAsignacionDTO[]): FilaSeccionCorrida[] {
  const filas = new Map<string, FilaSeccionCorrida>();
  for (const item of items) {
    const fila = filas.get(item.seccionId);
    if (!fila) {
      filas.set(item.seccionId, { principal: item, reemplazadas: [] });
    } else if (fila.principal.estado === 'HISTORICA' && item.estado !== 'HISTORICA') {
      fila.reemplazadas.unshift(fila.principal);
      fila.principal = item;
    } else {
      fila.reemplazadas.push(item);
    }
  }
  return [...filas.values()];
}

/** L-05: la insignia de una comprobación según su resultado: verde si fue correcta, roja si no. */
export function insigniaVeredicto(v: VeredictoCorridaDTO): { etiqueta: string; tono: TonoBadge } {
  return v.conforme
    ? { etiqueta: 'Comprobación correcta', tono: 'exito' }
    : {
        etiqueta: `Comprobación con ${plural(v.incumplimientos, 'incumplimiento', 'incumplimientos')}`,
        tono: 'peligro',
      };
}

/**
 * L-05: la insignia de una decisión de Coordinación dice qué se decidió: «Pedido de software
 * aprobado» en verde, «… rechazado» o «… anulada» en ámbar. `null` si el asiento no es una decisión.
 */
export function insigniaDecision(
  r: RegistroAuditoriaDTO,
): { etiqueta: string; tono: TonoBadge } | null {
  if (!r.tipoEvento.startsWith('DECISION_') || r.tipoEvento === 'DECISION_INSTALACION') {
    return null;
  }
  const base = describirEventoAuditoria(r.tipoEvento).etiqueta;
  if (/\baprobad[oa]\b/i.test(r.detalle)) return { etiqueta: `${base} aprobado`, tono: 'exito' };
  if (/\brechazad[oa]\b/i.test(r.detalle)) {
    return { etiqueta: `${base} rechazado`, tono: 'advertencia' };
  }
  if (/\banulad[oa]\b/i.test(r.detalle))
    return { etiqueta: `${base} anulada`, tono: 'advertencia' };
  return null;
}

/** L-05: el veredicto que deja el asiento de comprobación (`VERIFICACION`) en su texto. */
export function veredictoDeRegistro(r: RegistroAuditoriaDTO): VeredictoCorridaDTO | null {
  if (r.tipoEvento !== 'VERIFICACION') return null;
  const texto = r.detalle.trim();
  if (/^Verificaci[oó]n conforme/i.test(texto)) return { conforme: true, incumplimientos: 0 };
  const cifra = texto.match(/^Verificaci[oó]n con (\d+)/i);
  return { conforme: false, incumplimientos: Number(cifra?.[1] ?? 0) };
}

/** Un asiento suelto o los de una misma corrida, que se muestran como un solo bloque. */
export type EntradaRegistro =
  | { tipo: 'registro'; registro: RegistroAuditoriaDTO }
  | {
      tipo: 'corrida';
      corridaId: string;
      registros: RegistroAuditoriaDTO[];
      /** El asiento de comprobación de la corrida, si está en la página. */
      comprobacion: RegistroAuditoriaDTO | null;
      fecha: string;
      asignadas: number;
      enRevision: number;
    };

/**
 * L-05: en «Registro de actividad», los asientos de una corrida (cada sección asignada o enviada a
 * revisión, y su comprobación) se juntan en un bloque con el veredicto, donde aparece la primera
 * fila de la corrida. Los demás asientos quedan sueltos y en su orden.
 */
export function agruparRegistrosPorCorrida(registros: RegistroAuditoriaDTO[]): EntradaRegistro[] {
  const entradas: EntradaRegistro[] = [];
  const bloques = new Map<string, Extract<EntradaRegistro, { tipo: 'corrida' }>>();
  for (const r of registros) {
    if (!r.corridaId) {
      entradas.push({ tipo: 'registro', registro: r });
      continue;
    }
    let bloque = bloques.get(r.corridaId);
    if (!bloque) {
      bloque = {
        tipo: 'corrida',
        corridaId: r.corridaId,
        registros: [],
        comprobacion: null,
        fecha: r.fechaHora,
        asignadas: 0,
        enRevision: 0,
      };
      bloques.set(r.corridaId, bloque);
      entradas.push(bloque);
    }
    if (r.tipoEvento === 'VERIFICACION') {
      bloque.comprobacion ??= r;
      continue;
    }
    bloque.registros.push(r);
    if (r.tipoEvento === 'ESCALAMIENTO') bloque.enRevision += 1;
    else if (r.tipoEvento === 'ASIGNACION') bloque.asignadas += 1;
    if (r.fechaHora > bloque.fecha) bloque.fecha = r.fechaHora;
  }
  return entradas;
}
