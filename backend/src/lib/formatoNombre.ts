import { TipoEspacio } from '@prisma/client';
import { rotuloClase } from './clasesAgrupadas';

/**
 * T-05 / T-01 en el backend: los documentos que arma el servidor (el PDF del Informe, P-01)
 * escriben los nombres igual que la interfaz (`frontend/src/utils/etiquetas.ts`).
 */

/** Palabras que van en minúscula dentro de un nombre (“Bases de Datos”, “Redes y Transmisión”). */
const PALABRAS_MENORES = new Set(
  'a al con de del e el en la las los o para por sin sobre u y'.split(' '),
);
const NUMERO_ROMANO = /^(?:x{0,3})(?:ix|iv|v?i{0,3})$/i;

/**
 * Nombre de una persona o de un curso que viene del SUM en mayúsculas, en formato título y sin
 * espacio antes de la coma. Un texto que ya trae minúsculas se respeta tal cual.
 */
export function formatearNombre(texto: string): string {
  const limpio = texto
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (limpio !== limpio.toLocaleUpperCase('es')) return limpio;
  let primera = true;
  return limpio.toLocaleLowerCase('es').replace(/\p{L}+/gu, (palabra) => {
    const esPrimera = primera;
    primera = false;
    if (palabra && NUMERO_ROMANO.test(palabra)) return palabra.toLocaleUpperCase('es');
    if (!esPrimera && PALABRAS_MENORES.has(palabra)) return palabra;
    return palabra.charAt(0).toLocaleUpperCase('es') + palabra.slice(1);
  });
}

/** “Redes y Transmisión de Datos · Grupo 2 · Laboratorio”: la sección por su curso y su grupo. */
export function formatearSeccion(seccion: {
  nombreCurso: string;
  codigoSeccion: string;
  tipoEspacioRequerido: TipoEspacio | string;
}): string {
  const tipo =
    seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO
      ? TipoEspacio.LABORATORIO
      : TipoEspacio.AULA_TEORICA;
  return `${formatearNombre(seccion.nombreCurso)} · ${rotuloClase({
    codigoSeccion: seccion.codigoSeccion,
    tipoEspacioRequerido: tipo,
  })}`;
}
