import type { AsignacionAlertaDTO, TipoAlerta } from '../types/admin';
import { formatearEspacio, formatearSeccion } from './etiquetas';
import type { EspacioConUbicacion } from './etiquetas';
import { plural } from './texto';

/** El nombre de una sección afectada: “Cálculo I · Grupo 1 · Laboratorio”. */
export function nombreAfectada(a: AsignacionAlertaDTO): string {
  return formatearSeccion(a);
}

/** “A”, “A y B” o “A, B y C”. */
function enumerar(partes: string[]): string {
  if (partes.length < 2) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

const paraQuien = (afectadas: AsignacionAlertaDTO[]) =>
  afectadas.length === 1
    ? nombreAfectada(afectadas[0])
    : plural(afectadas.length, 'sección', 'secciones');

/**
 * Qué pasa en una alerta, escrito con sus datos y no recortando el motivo del motor (F-15):
 * “Falta MATLAB 2024a en Lab 01 · Nuevo para Cálculo I · Grupo 1 · Laboratorio.”
 */
export function fraseDeAlerta(
  tipo: TipoAlerta,
  espacio: EspacioConUbicacion,
  afectadas: AsignacionAlertaDTO[] = [],
): string {
  const lugar = formatearEspacio(espacio);
  const generica = `Hay ${plural(afectadas.length, 'sección afectada', 'secciones afectadas')} en ${lugar}.`;

  if (tipo === 'ESPACIO_DESHABILITADO') {
    return `Espacio deshabilitado: ${plural(afectadas.length, 'sección', 'secciones')} sin aula.`;
  }
  if (tipo === 'ACCESIBILIDAD') {
    if (afectadas.length === 0) return `Una sección con movilidad reducida quedó en ${lugar}.`;
    const quedo = afectadas.length === 1 ? 'quedó' : 'quedaron';
    return `${paraQuien(afectadas)} con alumnos de movilidad reducida ${quedo} en ${lugar} (piso ${espacio.piso}) porque no había lugar en el piso 1.`;
  }
  if (tipo === 'SOFTWARE') {
    const conFalta = afectadas.filter((a) => a.faltantes?.length);
    if (conFalta.length > 0) {
      const programas = [
        ...new Set(
          conFalta.flatMap((a) => a.faltantes!.map((f) => `${f.nombre} ${f.version}`.trim())),
        ),
      ];
      const falta = programas.length === 1 ? 'Falta' : 'Faltan';
      return `${falta} ${enumerar(programas)} en ${lugar} para ${paraQuien(conFalta)}.`;
    }
    return afectadas.some((a) => a.faltantes)
      ? `${lugar} ya tiene el software que piden las secciones afectadas.`
      : generica;
  }
  const sinCupo = afectadas.filter((a) => a.capacidad && a.capacidad.admite < a.capacidad.alumnos);
  if (sinCupo.length === 1) {
    const { admite, alumnos } = sinCupo[0].capacidad!;
    return `En ${lugar} caben ${plural(admite, 'persona', 'personas')} y ${nombreAfectada(sinCupo[0])} tiene ${plural(alumnos, 'alumno matriculado', 'alumnos matriculados')}.`;
  }
  if (sinCupo.length > 1) {
    return `La capacidad de ${lugar} no alcanza para ${paraQuien(sinCupo)}.`;
  }
  return generica;
}

/**
 * Lo que la alerta provoca, antes de su causa (`fraseDeAlerta`): “2 secciones dan clase en
 * Lab 01 · Nuevo sin el software que piden.”
 */
export function consecuenciaDeAlerta(
  tipo: TipoAlerta,
  espacio: EspacioConUbicacion,
  afectadas: AsignacionAlertaDTO[] = [],
): string {
  const lugar = formatearEspacio(espacio);
  const una = afectadas.length === 1;
  const quien = paraQuien(afectadas);
  if (afectadas.length === 0) return `Ninguna sección tiene clase en ${lugar} por ahora.`;

  if (tipo === 'SOFTWARE') {
    return `${quien} ${una ? 'da' : 'dan'} clase en ${lugar} sin el software que ${una ? 'pide' : 'piden'}.`;
  }
  if (tipo === 'CAPACIDAD') {
    const sinCupo = afectadas.filter(
      (a) => a.capacidad && a.capacidad.admite < a.capacidad.alumnos,
    );
    if (sinCupo.length === 1) {
      const { admite, alumnos } = sinCupo[0].capacidad!;
      const fuera = alumnos - admite;
      return `${plural(fuera, 'alumno', 'alumnos')} de ${nombreAfectada(sinCupo[0])} no ${fuera === 1 ? 'cabe' : 'caben'} en ${lugar}.`;
    }
    return `${quien} no ${una ? 'cabe' : 'caben'} en ${lugar}.`;
  }
  if (tipo === 'ESPACIO_DESHABILITADO') {
    return `${quien} ${una ? 'tiene' : 'tienen'} clase en ${lugar}, que está deshabilitado.`;
  }
  // ACCESIBILIDAD
  return `Alumnos con movilidad reducida tienen clase en el piso ${espacio.piso}, en ${lugar}.`;
}

/** “MATLAB 2024a, Python 3.12”. */
export function textoProgramas(faltantes: { nombre: string; version: string }[]): string {
  return faltantes.map((f) => `“${`${f.nombre} ${f.version}`.trim()}”`).join(', ');
}

/**
 * El titular del detalle de una alerta: lo que provoca, corto y sin repetir el aula (ya está en la
 * fila) ni los nombres de las secciones (van debajo, en su lista).
 */
export function tituloDeAlerta(tipo: TipoAlerta, afectadas: AsignacionAlertaDTO[] = []): string {
  const n = afectadas.length;
  if (n === 0) return 'Ninguna sección tiene clase aquí por ahora.';
  const una = n === 1;
  const secciones = plural(n, 'sección', 'secciones');
  if (tipo === 'SOFTWARE') {
    return `${secciones} ${una ? 'da' : 'dan'} clase sin el software que ${una ? 'pide' : 'piden'}.`;
  }
  if (tipo === 'CAPACIDAD') {
    const fuera = afectadas.reduce(
      (t, a) => t + Math.max((a.capacidad?.alumnos ?? 0) - (a.capacidad?.admite ?? 0), 0),
      0,
    );
    return fuera > 0
      ? `${plural(fuera, 'alumno no cabe', 'alumnos no caben')} en el espacio.`
      : `${secciones} no ${una ? 'cabe' : 'caben'} en el espacio.`;
  }
  if (tipo === 'ESPACIO_DESHABILITADO') {
    return `El espacio está deshabilitado y ${una ? 'tiene 1 sección' : `tiene ${secciones}`} con clase.`;
  }
  return 'Alumnos con movilidad reducida tienen clase fuera del piso 1.';
}

/** Lo que le pasa a cada sección afectada, para su fila: “Falta MATLAB R2024a”, “38 alumnos · caben 30”. */
/** Si lo que le pasa a la sección sigue siendo un problema (para pintarlo en rojo o en gris). */
export function afectadaSigueMal(tipo: TipoAlerta, a: AsignacionAlertaDTO): boolean {
  if (tipo === 'SOFTWARE') return !a.faltantes || a.faltantes.length > 0;
  if (tipo === 'CAPACIDAD' && a.capacidad) return a.capacidad.alumnos > a.capacidad.admite;
  return true;
}

export function problemaDeAfectada(
  tipo: TipoAlerta,
  a: AsignacionAlertaDTO,
  espacio: EspacioConUbicacion,
): string {
  if (tipo === 'SOFTWARE') {
    if (!a.faltantes) return 'Pide software';
    if (a.faltantes.length === 0) return 'Ya tiene lo que pide';
    return `Falta ${enumerar(a.faltantes.map((f) => `${f.nombre} ${f.version}`.trim()))}`;
  }
  if (tipo === 'CAPACIDAD' && a.capacidad) {
    const { admite, alumnos } = a.capacidad;
    if (alumnos <= admite) return `Ya cabe: ${alumnos} de ${plural(admite, 'lugar', 'lugares')}`;
    return `${plural(alumnos, 'alumno', 'alumnos')} para ${plural(admite, 'lugar', 'lugares')}`;
  }
  if (tipo === 'ACCESIBILIDAD') return `Clase en el piso ${espacio.piso}`;
  // Deshabilitado: el título ya lo dice; repetirlo en cada sección no suma.
  if (tipo === 'ESPACIO_DESHABILITADO') return '';
  return '';
}
