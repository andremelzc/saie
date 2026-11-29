import type { DiaSemana } from '../types/consulta';
import type { AsignacionActivaDocenteDTO, CambioHistorialLaboratorioDTO } from '../types/docente';
import type { HorarioSemanalDTO, SesionDTO } from '../types/horario';
import {
  diaDeFecha,
  diaLectivoInicial,
  estadoDeClase,
  minutosDeFecha,
  proximoDiaConClases,
  sesionesDeDia,
} from './horario';
import { formatearSeccion } from './etiquetas';

export interface ProximaClase {
  sesion: SesionDTO;
  dia: DiaSemana;
  /** `true` si la clase es hoy: solo entonces tiene sentido la cuenta regresiva. */
  esHoy: boolean;
}

/**
 * La clase en curso o la siguiente de hoy; si hoy ya no queda ninguna, la primera del próximo
 * día con clases (Issue 7.8). `null` si el docente no tiene clases en la semana.
 */
export function proximaClaseDocente(
  horario: HorarioSemanalDTO,
  hoy: DiaSemana,
  ahoraEnMinutos: number,
): ProximaClase | null {
  const deHoy = sesionesDeDia(horario, hoy).find(
    (s) => estadoDeClase(s, ahoraEnMinutos) !== 'FINALIZADA',
  );
  if (deHoy) return { sesion: deHoy, dia: hoy, esHoy: true };
  const siguiente = proximoDiaConClases(horario, hoy);
  if (!siguiente) return null;
  return { sesion: siguiente.sesiones[0], dia: siguiente.dia, esHoy: false };
}

export interface Franja {
  dia: DiaSemana;
  horaInicio: string;
  horaFin: string;
}

const enPunto = (hora: number) => `${String(hora).padStart(2, '0')}:00`;

/**
 * AC-14: la franja con la que arranca el explorador: la clase en curso o la siguiente de hoy y, si
 * hoy no queda ninguna, las dos horas que empiezan ahora (dentro de 08:00–22:00).
 */
export function franjaInicial(horario: HorarioSemanalDTO | null, ahora: Date): Franja {
  const dia = diaLectivoInicial(ahora);
  const proxima = horario ? proximaClaseDocente(horario, dia, minutosDeFecha(ahora)) : null;
  if (proxima?.esHoy && dia === diaDeFecha(ahora)) {
    return { dia, horaInicio: proxima.sesion.horaInicio, horaFin: proxima.sesion.horaFin };
  }
  const hora = Math.min(Math.max(ahora.getHours(), 8), 20);
  return { dia, horaInicio: enPunto(hora), horaFin: enPunto(hora + 2) };
}

/** El laboratorio de la clase en curso o siguiente; `null` si ninguna clase es en laboratorio. */
export function laboratorioActual(horario: HorarioSemanalDTO, ahora: Date): string | null {
  const dias = Object.fromEntries(
    Object.entries(horario.dias).map(([dia, sesiones]) => [
      dia,
      (sesiones ?? []).filter((s) => s.espacios.some((e) => e.tipo === 'LABORATORIO')),
    ]),
  );
  const proxima = proximaClaseDocente(
    { ...horario, dias },
    diaDeFecha(ahora),
    minutosDeFecha(ahora),
  );
  return proxima?.sesion.espacios.find((e) => e.tipo === 'LABORATORIO')?.id ?? null;
}

/** Laboratorios distintos donde el docente tiene una asignación vigente (para ver sus equipos). */
export function laboratoriosDelDocente(
  asignaciones: AsignacionActivaDocenteDTO[],
): { id: string; identificador: string; pabellon: string; piso: number; cursos: string[] }[] {
  const porId = new Map<
    string,
    { id: string; identificador: string; pabellon: string; piso: number; cursos: string[] }
  >();
  for (const a of asignaciones) {
    for (const e of a.espacios) {
      if (e.tipo !== 'LABORATORIO') continue;
      const curso = formatearSeccion(a);
      const previo = porId.get(e.id);
      if (previo) {
        if (!previo.cursos.includes(curso)) previo.cursos.push(curso);
      } else {
        porId.set(e.id, {
          id: e.id,
          identificador: e.identificador,
          pabellon: e.pabellon,
          piso: e.piso,
          cursos: [curso],
        });
      }
    }
  }
  return [...porId.values()].sort((a, b) =>
    a.identificador.localeCompare(b.identificador, 'es', { numeric: true }),
  );
}

/** Lista de nombres de software guardada como JSON; `null` si no se puede interpretar. */
function leerListaSoftware(valor: string | null): string[] | null {
  if (valor === null) return [];
  try {
    const lista: unknown = JSON.parse(valor);
    if (!Array.isArray(lista) || !lista.every((x) => typeof x === 'string')) return null;
    return lista.map((x) => x.trim()).filter((x) => x !== '');
  } catch {
    return null;
  }
}

function unirConY(nombres: string[]): string {
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/**
 * Issue 7.15 — Frase de un cambio del historial de software: qué se instaló y qué se retiró,
 * sin los corchetes ni las listas completas que guarda el backend. `valorAnterior` nulo cuenta
 * como lista vacía; un valor que no se puede interpretar da un texto genérico, nunca el crudo.
 */
export function describirCambioSoftware(valorAnterior: string | null, valorNuevo: string): string {
  const antes = leerListaSoftware(valorAnterior);
  const despues = leerListaSoftware(valorNuevo);
  if (antes === null || despues === null) return 'Se actualizó el software instalado';

  const instalados = despues.filter((n) => !antes.includes(n));
  const retirados = antes.filter((n) => !despues.includes(n));
  if (instalados.length === 0 && retirados.length === 0) {
    return 'No hubo cambios en el software instalado';
  }

  const instalo = instalados.length === 1 ? 'instaló' : 'instalaron';
  const retiro = retirados.length === 1 ? 'retiró' : 'retiraron';
  if (retirados.length === 0) return `Se ${instalo} ${unirConY(instalados)}`;
  if (instalados.length === 0) return `Se ${retiro} ${unirConY(retirados)}`;
  return `Se ${instalo} ${unirConY(instalados)} y se ${retiro} ${unirConY(retirados)}`;
}

/** Issue 7.15 — Texto de una fila de «Cambios recientes» de Mi laboratorio. */
export function describirCambioLaboratorio(cambio: CambioHistorialLaboratorioDTO): string {
  if (cambio.campo === 'PCS_MALOGRADAS') {
    return `PCs inoperativas: ${cambio.valorAnterior ?? '—'} → ${cambio.valorNuevo}`;
  }
  return describirCambioSoftware(cambio.valorAnterior, cambio.valorNuevo);
}

/** DO-07: los espacios por pabellón y piso, en el orden en que llegan. */
export function agruparPorUbicacion<T extends { pabellon: string; piso: number }>(
  espacios: T[],
): { clave: string; pabellon: string; piso: number; espacios: T[] }[] {
  const grupos = new Map<
    string,
    { clave: string; pabellon: string; piso: number; espacios: T[] }
  >();
  for (const e of espacios) {
    const clave = `${e.pabellon}|${e.piso}`;
    const grupo = grupos.get(clave) ?? { clave, pabellon: e.pabellon, piso: e.piso, espacios: [] };
    grupo.espacios.push(e);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].sort(
    (a, b) => a.pabellon.localeCompare(b.pabellon) || a.piso - b.piso,
  );
}
