import type {
  DiaSemana,
  EspacioAsignadoDTO,
  HorarioConsultaDTO,
  TipoEspacio,
} from '../types/consulta';
import type { EstadoAsignacionDTO, HorarioSemanalDTO, SesionDTO } from '../types/horario';
import { formatearEspacios, type FormaEspacio } from './etiquetas';

/** Días con clases (Lunes a Sábado, Guía de diseño 2.3). */
export const DIAS_LECTIVOS: DiaSemana[] = [
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
];

export const ETIQUETA_DIA: Record<DiaSemana, string> = {
  LUNES: 'Lunes',
  MARTES: 'Martes',
  MIERCOLES: 'Miércoles',
  JUEVES: 'Jueves',
  VIERNES: 'Viernes',
  SABADO: 'Sábado',
  DOMINGO: 'Domingo',
};

export const ABREVIATURA_DIA: Record<DiaSemana, string> = {
  LUNES: 'Lun',
  MARTES: 'Mar',
  MIERCOLES: 'Mié',
  JUEVES: 'Jue',
  VIERNES: 'Vie',
  SABADO: 'Sáb',
  DOMINGO: 'Dom',
};

/** Franja visible de la grilla semanal: de 08:00 a 22:00. */
export const HORA_INICIO_GRILLA = 8;
export const HORA_FIN_GRILLA = 22;
export const ALTO_HORA_PX = 64;
export const HORAS_GRILLA: number[] = Array.from(
  { length: HORA_FIN_GRILLA - HORA_INICIO_GRILLA },
  (_, i) => HORA_INICIO_GRILLA + i,
);

const DIA_POR_INDICE_JS: DiaSemana[] = [
  'DOMINGO',
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
];

/** Convierte "HH:mm" (o "HH:mm:ss") en minutos desde las 00:00. */
export function aMinutos(hora: string): number {
  const [horas = '0', minutos = '0'] = hora.split(':');
  return Number(horas) * 60 + Number(minutos);
}

export function formatearHora(hora: string): string {
  return hora.slice(0, 5);
}

export function formatearRango(horaInicio: string, horaFin: string): string {
  return `${formatearHora(horaInicio)}–${formatearHora(horaFin)}`;
}

export function fechaActual(): Date {
  return new Date();
}

export function diaDeFecha(fecha: Date): DiaSemana {
  return DIA_POR_INDICE_JS[fecha.getDay()];
}

/** Día que se muestra al abrir la vista diaria: hoy, o el lunes si hoy es domingo. */
export function diaLectivoInicial(fecha: Date): DiaSemana {
  const dia = diaDeFecha(fecha);
  return dia === 'DOMINGO' ? 'LUNES' : dia;
}

export function minutosDeFecha(fecha: Date): number {
  return fecha.getHours() * 60 + fecha.getMinutes();
}

export function ordenarSesiones(sesiones: SesionDTO[]): SesionDTO[] {
  return [...sesiones].sort(
    (a, b) =>
      aMinutos(a.horaInicio) - aMinutos(b.horaInicio) || a.codigoCurso.localeCompare(b.codigoCurso),
  );
}

export function sesionesDeDia(horario: HorarioSemanalDTO, dia: DiaSemana): SesionDTO[] {
  return ordenarSesiones(horario.dias[dia] ?? []);
}

export function todasLasSesiones(horario: HorarioSemanalDTO): SesionDTO[] {
  return Object.values(horario.dias).flatMap((sesiones) => sesiones ?? []);
}

export type EstadoClase = 'EN_CURSO' | 'PROXIMA' | 'FINALIZADA';

export function estadoDeClase(
  sesion: Pick<SesionDTO, 'horaInicio' | 'horaFin'>,
  ahoraEnMinutos: number,
): EstadoClase {
  if (ahoraEnMinutos >= aMinutos(sesion.horaFin)) return 'FINALIZADA';
  if (ahoraEnMinutos >= aMinutos(sesion.horaInicio)) return 'EN_CURSO';
  return 'PROXIMA';
}

/** Horas que muestra una grilla: de `desde` (incluida) a `hasta` (excluida). */
export interface RangoGrilla {
  desde: number;
  hasta: number;
}

/**
 * Rango de horas de la grilla ajustado a las clases (Issue 3.39): de la hora en que empieza la
 * primera a la hora en que termina la última, con al menos 4 horas. Sin clases, 08:00–22:00.
 */
export function rangoDeHorario(horario: HorarioSemanalDTO): RangoGrilla {
  const sesiones = todasLasSesiones(horario);
  if (sesiones.length === 0) return { desde: HORA_INICIO_GRILLA, hasta: HORA_FIN_GRILLA };
  const desde = Math.floor(Math.min(...sesiones.map((s) => aMinutos(s.horaInicio))) / 60);
  let hasta = Math.ceil(Math.max(...sesiones.map((s) => aMinutos(s.horaFin))) / 60);
  if (hasta - desde < 4) hasta = Math.min(24, desde + 4);
  return { desde, hasta };
}

/** Horas enteras de un rango, para las líneas y rótulos de la grilla. */
export function horasDeRango(rango: RangoGrilla): number[] {
  return Array.from({ length: rango.hasta - rango.desde }, (_, i) => rango.desde + i);
}

/** Posición vertical de un bloque dentro de la grilla, en porcentaje de su alto total. */
export function posicionBloque(
  horaInicio: string,
  horaFin: string,
  rango: RangoGrilla = { desde: HORA_INICIO_GRILLA, hasta: HORA_FIN_GRILLA },
): { top: number; height: number } {
  const minInicio = rango.desde * 60;
  const minFin = rango.hasta * 60;
  const total = minFin - minInicio;
  const inicio = Math.max(aMinutos(horaInicio), minInicio);
  const fin = Math.min(aMinutos(horaFin), minFin);
  return {
    top: ((inicio - minInicio) / total) * 100,
    height: (Math.max(fin - inicio, 0) / total) * 100,
  };
}

export function etiquetaTipoEspacio(tipo: TipoEspacio): string {
  return tipo === 'LABORATORIO' ? 'Laboratorio' : 'Aula teórica';
}

/** Dónde es una clase: forma corta en celdas angostas, larga en las tarjetas (T-03). */
export function resumenUbicacion(
  espacios: EspacioAsignadoDTO[],
  forma: FormaEspacio = 'corto',
): string {
  if (espacios.length === 0) return 'Por asignar';
  return formatearEspacios(espacios, forma);
}

/**
 * Estado de asignación que se debe destacar con un badge: cualquier estado distinto de
 * VIGENTE, o "pendiente" cuando el espacio aún no llegó aunque el estado diga VIGENTE.
 */
export function estadoAMostrar(
  estado: EstadoAsignacionDTO,
  cantidadEspacios: number,
): EstadoAsignacionDTO | null {
  if (estado !== 'VIGENTE') return estado;
  return cantidadEspacios === 0 ? 'PENDIENTE' : null;
}

export interface ColorCurso {
  fondo: string;
  borde: string;
}

/**
 * Colores por curso (neutros, sin tonos de estado: la Guía reserva verde, rojo, naranja y
 * amarillo para ocupación y alertas). El texto siempre es #222222 sobre estos fondos.
 */
export const PALETA_CURSOS: ColorCurso[] = [
  { fondo: '#E3F2FD', borde: '#1565C0' },
  { fondo: '#EDE7F6', borde: '#5E35B1' },
  { fondo: '#E0F2F1', borde: '#00695C' },
  { fondo: '#EFEBE9', borde: '#6D4C41' },
  { fondo: '#F3E5F5', borde: '#8E24AA' },
  { fondo: '#E8EAF6', borde: '#3949AB' },
  { fondo: '#ECEFF1', borde: '#455A64' },
  { fondo: '#FCE4EC', borde: '#AD1457' },
];

/** Color de un curso: depende solo de su código, así que no cambia entre pantallas (Issue 3.40). */
export function colorDeCurso(codigo: string): ColorCurso {
  // Hash djb2 del código: estable, sin estado compartido y sin depender de qué otros cursos
  // aparezcan en la pantalla.
  let hash = 5381;
  for (let i = 0; i < codigo.length; i++) {
    hash = ((hash << 5) + hash + codigo.charCodeAt(i)) >>> 0;
  }
  return PALETA_CURSOS[hash % PALETA_CURSOS.length];
}

/** Color de cada código de curso (ver `colorDeCurso`): el mismo en Inicio, Horario y Mis cursos. */
export function asignarColoresCursos(codigos: string[]): Record<string, ColorCurso> {
  return Object.fromEntries([...new Set(codigos)].map((codigo) => [codigo, colorDeCurso(codigo)]));
}

/** “Buenos días”, “Buenas tardes” o “Buenas noches” según la hora. */
export function saludoSegunHora(fecha: Date): string {
  const hora = fecha.getHours();
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Minutos → “35 min”, “1 h” o “1 h 20 min”. */
export function formatearMinutos(minutos: number): string {
  const total = Math.max(0, Math.round(minutos));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** “Empieza en 35 min” o “Termina en 20 min”, según el estado de la clase. */
export function cuentaRegresiva(
  sesion: Pick<SesionDTO, 'horaInicio' | 'horaFin'>,
  ahoraEnMinutos: number,
): string {
  const estado = estadoDeClase(sesion, ahoraEnMinutos);
  if (estado === 'EN_CURSO') {
    return `Termina en ${formatearMinutos(aMinutos(sesion.horaFin) - ahoraEnMinutos)}`;
  }
  if (estado === 'PROXIMA') {
    return `Empieza en ${formatearMinutos(aMinutos(sesion.horaInicio) - ahoraEnMinutos)}`;
  }
  return 'Ya terminó';
}

/** ¿El bloque de horario se cruza con la franja dada (mismo día y horas que se solapan)? */
export function haySolape(
  bloque: { diaSemana: DiaSemana; horaInicio: string; horaFin: string },
  franja: { diaSemana: DiaSemana; horaInicio: string; horaFin: string },
): boolean {
  return (
    bloque.diaSemana === franja.diaSemana &&
    aMinutos(bloque.horaInicio) < aMinutos(franja.horaFin) &&
    aMinutos(bloque.horaFin) > aMinutos(franja.horaInicio)
  );
}

/**
 * Cursos que tienen clase en la franja dada. Sirve para marcar “tu aula” en el mapa solo cuando
 * de verdad tienes clase ahí en ese momento (un domingo no debe marcar ninguna).
 */
export function cursosEnFranja<T extends { horarios: HorarioConsultaDTO[] }>(
  cursos: T[],
  franja: { diaSemana: DiaSemana; horaInicio: string; horaFin: string },
): T[] {
  return cursos.filter((curso) => curso.horarios.some((h) => haySolape(h, franja)));
}

/** Primer día lectivo posterior a `hoy` (dando la vuelta a la semana) que tenga clases. */
export function proximoDiaConClases(
  horario: HorarioSemanalDTO,
  hoy: DiaSemana,
): { dia: DiaSemana; sesiones: SesionDTO[] } | null {
  const orden: DiaSemana[] = [...DIAS_LECTIVOS, 'DOMINGO'];
  const inicio = orden.indexOf(hoy);
  for (let paso = 1; paso <= 7; paso += 1) {
    const dia = orden[(inicio + paso) % orden.length];
    if (dia === 'DOMINGO') continue;
    const sesiones = sesionesDeDia(horario, dia);
    if (sesiones.length > 0) return { dia, sesiones };
  }
  return null;
}

export interface ResumenSemana {
  clases: number;
  cursos: number;
  diasConClase: number;
  /** Total de minutos de clase a la semana. */
  minutos: number;
}
export function resumenSemana(horario: HorarioSemanalDTO): ResumenSemana {
  const sesiones = todasLasSesiones(horario);
  return {
    // La teoría y el laboratorio del mismo grupo, el mismo día, son una sola clase.
    clases: DIAS_LECTIVOS.reduce((total, d) => total + clasesDelDia(horario, d), 0),
    cursos: new Set(sesiones.map((s) => s.codigoCurso)).size,
    diasConClase: DIAS_LECTIVOS.filter((d) => (horario.dias[d] ?? []).length > 0).length,
    minutos: sesiones.reduce(
      (total, s) => total + (aMinutos(s.horaFin) - aMinutos(s.horaInicio)),
      0,
    ),
  };
}

/** Avance de una clase de 0 a 1 (0 si no empezó, 1 si ya terminó). */
export function progresoClase(
  sesion: Pick<SesionDTO, 'horaInicio' | 'horaFin'>,
  ahoraEnMinutos: number,
): number {
  const inicio = aMinutos(sesion.horaInicio);
  const duracion = aMinutos(sesion.horaFin) - inicio;
  if (duracion <= 0) return 0;
  return Math.min(1, Math.max(0, (ahoraEnMinutos - inicio) / duracion));
}

/** Un curso con las secciones que lo componen (p. ej. la teórica y su laboratorio). */
export interface GrupoCurso<T> {
  codigoCurso: string;
  nombreCurso: string;
  secciones: T[];
}

/**
 * Agrupa por curso: el bloque real es el curso (identificado por su código) y las secciones son
 * sus partes. Sin esta agrupación, un curso con teoría y laboratorio aparecería duplicado y se
 * contaría como dos cursos distintos. Los grupos se ordenan por código de curso y las secciones
 * por código de sección.
 */
export function agruparPorCurso<
  T extends { codigoCurso: string; nombreCurso: string; codigoSeccion: string },
>(items: T[]): GrupoCurso<T>[] {
  const grupos = new Map<string, GrupoCurso<T>>();

  for (const item of items) {
    const existente = grupos.get(item.codigoCurso);
    if (existente) {
      existente.secciones.push(item);
    } else {
      grupos.set(item.codigoCurso, {
        codigoCurso: item.codigoCurso,
        nombreCurso: item.nombreCurso,
        secciones: [item],
      });
    }
  }

  return [...grupos.values()]
    .map((grupo) => ({
      ...grupo,
      secciones: [...grupo.secciones].sort((a, b) =>
        a.codigoSeccion.localeCompare(b.codigoSeccion, 'es', { numeric: true }),
      ),
    }))
    .sort((a, b) => a.codigoCurso.localeCompare(b.codigoCurso));
}

const ORDEN_SEMANA: DiaSemana[] = [...DIAS_LECTIVOS, 'DOMINGO'];
const MINUTOS_POR_DIA = 24 * 60;

/**
 * Minutos desde el inicio de `hoy` hasta el inicio de la franja, contando la semana a partir de
 * hoy: una clase de hoy va primero (aunque ya haya pasado), luego mañana y así hasta ayer.
 */
export function minutosDesdeHoy(franja: HorarioConsultaDTO, hoy: DiaSemana): number {
  const dias = (ORDEN_SEMANA.indexOf(franja.diaSemana) - ORDEN_SEMANA.indexOf(hoy) + 7) % 7;
  return dias * MINUTOS_POR_DIA + aMinutos(franja.horaInicio);
}

/** Próxima clase de una sección desde hoy; `Infinity` si no tiene horarios (va al final). */
function proximaDesdeHoy(horarios: HorarioConsultaDTO[], hoy: DiaSemana): number {
  return horarios.reduce((min, h) => Math.min(min, minutosDesdeHoy(h, hoy)), Infinity);
}

/**
 * Ordena los cursos de una consulta por su próxima clase contando desde hoy (si hoy es miércoles:
 * miércoles, jueves, viernes, sábado, lunes, martes). También ordena las secciones de cada curso y
 * las franjas de cada sección; lo que no tiene horario queda al final. A igual hora se mantiene
 * el orden de `agruparPorCurso` (código de curso y de sección).
 */
export function ordenarDesdeHoy<T extends { horarios: HorarioConsultaDTO[] }>(
  grupos: GrupoCurso<T>[],
  hoy: DiaSemana,
): GrupoCurso<T>[] {
  const porDia = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
  return grupos
    .map((grupo) => ({
      ...grupo,
      secciones: grupo.secciones
        .map((s) => ({
          ...s,
          horarios: [...s.horarios].sort((a, b) =>
            porDia(minutosDesdeHoy(a, hoy), minutosDesdeHoy(b, hoy)),
          ),
        }))
        .sort((a, b) => porDia(proximaDesdeHoy(a.horarios, hoy), proximaDesdeHoy(b.horarios, hoy))),
    }))
    .sort((a, b) =>
      porDia(
        Math.min(...a.secciones.map((s) => proximaDesdeHoy(s.horarios, hoy))),
        Math.min(...b.secciones.map((s) => proximaDesdeHoy(s.horarios, hoy))),
      ),
    );
}

const SUFIJO_LABORATORIO = '-LAB';

/**
 * Issue 3.62: grupo al que pertenece una sección. Cada grupo de un curso son dos secciones,
 * la de teoría y la de laboratorio (`2` y `2-LAB`): las dos son el “Grupo 2”.
 */
export function grupoDeSeccion(codigoSeccion: string): string {
  const codigo = codigoSeccion.trim();
  return codigo.toUpperCase().endsWith(SUFIJO_LABORATORIO)
    ? codigo.slice(0, -SUFIJO_LABORATORIO.length)
    : codigo;
}

/** “Teoría” o “Laboratorio” según el tipo de espacio que requiere la sección. */
export function etiquetaTipoClase(tipo: TipoEspacio): 'Teoría' | 'Laboratorio' {
  return tipo === 'LABORATORIO' ? 'Laboratorio' : 'Teoría';
}

type ClaseRotulable = Pick<SesionDTO, 'codigoSeccion' | 'tipoEspacioRequerido'>;

/** Rótulo corto de una clase suelta, p. ej. “Grupo 2 · Laboratorio” (en vez de “Sec. 2-LAB”). */
export function rotuloClase(clase: ClaseRotulable): string {
  return `Grupo ${grupoDeSeccion(clase.codigoSeccion)} · ${etiquetaTipoClase(clase.tipoEspacioRequerido)}`;
}

/** Un curso y grupo con sus clases (la de teoría y la de laboratorio). */
export interface GrupoClases<T> {
  codigoCurso: string;
  nombreCurso: string;
  grupo: string;
  clases: T[];
}

const ORDEN_TIPO: Record<TipoEspacio, number> = { AULA_TEORICA: 0, LABORATORIO: 1 };

/**
 * Agrupa las clases por curso y grupo (Issue 3.62). Dentro de cada grupo van por hora de inicio
 * (teoría antes que laboratorio si empiezan a la vez); los grupos van por la hora de su primera
 * clase y, a igual hora, por código de curso y grupo.
 */
export function agruparClases<
  T extends ClaseRotulable & {
    codigoCurso: string;
    nombreCurso: string;
    horaInicio: string;
  },
>(clases: T[]): GrupoClases<T>[] {
  const grupos = new Map<string, GrupoClases<T>>();

  for (const clase of clases) {
    const grupo = grupoDeSeccion(clase.codigoSeccion);
    const clave = `${clase.codigoCurso}\u0000${grupo}`;
    const existente = grupos.get(clave);
    if (existente) {
      existente.clases.push(clase);
    } else {
      grupos.set(clave, {
        codigoCurso: clase.codigoCurso,
        nombreCurso: clase.nombreCurso,
        grupo,
        clases: [clase],
      });
    }
  }

  return [...grupos.values()]
    .map((g) => ({
      ...g,
      clases: [...g.clases].sort(
        (a, b) =>
          aMinutos(a.horaInicio) - aMinutos(b.horaInicio) ||
          ORDEN_TIPO[a.tipoEspacioRequerido] - ORDEN_TIPO[b.tipoEspacioRequerido],
      ),
    }))
    .sort(
      (a, b) =>
        aMinutos(a.clases[0].horaInicio) - aMinutos(b.clases[0].horaInicio) ||
        a.codigoCurso.localeCompare(b.codigoCurso) ||
        a.grupo.localeCompare(b.grupo, 'es', { numeric: true }),
    );
}

/**
 * Cuántas clases hay un día: la teoría y el laboratorio del mismo curso y grupo cuentan como una
 * sola (en la base son dos secciones, `1` y `1-LAB`, cada una con su bloque de horario).
 */
export function clasesDelDia(horario: HorarioSemanalDTO, dia: DiaSemana): number {
  return agruparClases(horario.dias[dia] ?? []).length;
}

/** “Sin clases”, “1 clase” o “3 clases”. */
export function textoClases(cantidad: number): string {
  if (cantidad === 0) return 'Sin clases';
  return cantidad === 1 ? '1 clase' : `${cantidad} clases`;
}

/**
 * Las franjas de una sección en pocas palabras, juntando los días con la misma hora:
 * “Lun y Mié 08:00–10:00 · Vie 14:00–16:00”. Sirve para reconocer una sección al elegirla.
 */
export function textoFranjas(
  franjas: { diaSemana: DiaSemana; horaInicio: string; horaFin: string }[],
): string {
  const porHora = new Map<string, DiaSemana[]>();
  const ordenadas = [...franjas].sort(
    (a, b) =>
      DIAS_LECTIVOS.indexOf(a.diaSemana) - DIAS_LECTIVOS.indexOf(b.diaSemana) ||
      aMinutos(a.horaInicio) - aMinutos(b.horaInicio),
  );
  for (const f of ordenadas) {
    const rango = formatearRango(f.horaInicio, f.horaFin);
    const dias = porHora.get(rango) ?? [];
    if (!dias.includes(f.diaSemana)) dias.push(f.diaSemana);
    porHora.set(rango, dias);
  }
  return [...porHora.entries()]
    .map(([rango, dias]) => {
      const nombres = dias.map((d) => ABREVIATURA_DIA[d]);
      const lista =
        nombres.length > 1
          ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
          : nombres[0];
      return `${lista} ${rango}`;
    })
    .join(' · ');
}
