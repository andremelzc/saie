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
