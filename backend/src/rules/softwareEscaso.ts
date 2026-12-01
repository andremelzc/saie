import { TipoEspacio } from '@prisma/client';
import { EspacioConexo } from './buscarBloqueContiguo';
import { validarSoftwareLaboratorio } from './validarSoftware';
import { SeccionInputMotor } from '../types/asignacion';

/**
 * Software escaso: no gastar en quien no lo necesita el laboratorio que otra sección sí necesita.
 *
 * El motor asigna sección por sección. Sin estas reglas, una sección que no pide software podía
 * tomar el único laboratorio con el programa YY solo por tener el aforo más justo, y la sección
 * que sí pedía YY quedaba en revisión aunque hubiera otro laboratorio libre para la primera.
 */

/** La sección exige algún programa (solo los laboratorios). */
export function exigeSoftware(seccion: SeccionInputMotor): boolean {
  return (
    seccion.tipoEspacioRequerido === TipoEspacio.LABORATORIO &&
    (seccion.softwareRequerido?.length ?? 0) > 0
  );
}

/** Laboratorios con todo el software que exige la sección, estén libres o no. */
export function laboratoriosConSuSoftware(
  seccion: SeccionInputMotor,
  espacios: EspacioConexo[],
): EspacioConexo[] {
  return espacios.filter(
    (e) =>
      e.tipo === TipoEspacio.LABORATORIO &&
      validarSoftwareLaboratorio(e.softwareInstalado, seccion.softwareRequerido).cumple,
  );
}

/**
 * Cuánto vale cada laboratorio por su software: cuántas secciones que exigen programas podría
 * atender. Un laboratorio sin programas especiales vale 0; el único con YY vale tanto como
 * secciones pidan YY. Al elegir laboratorio, el motor prefiere el que menos vale, así guarda los
 * laboratorios con software escaso para quien lo necesita.
 */
export function calcularValorSoftware(
  secciones: SeccionInputMotor[],
  espacios: EspacioConexo[],
): Map<string, number> {
  const valor = new Map<string, number>();
  for (const seccion of secciones) {
    if (!exigeSoftware(seccion)) continue;
    for (const lab of laboratoriosConSuSoftware(seccion, espacios)) {
      valor.set(lab.id, (valor.get(lab.id) ?? 0) + 1);
    }
  }
  return valor;
}
