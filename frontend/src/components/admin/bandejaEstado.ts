/** D-02: las pestañas de estado comunes a las bandejas de solicitudes. */
export type EstadoBandeja = 'PENDIENTES' | 'RESUELTAS' | 'TODAS';

/** Elige la lista que corresponde a la pestaña: pendientes primero en «Todas». */
export function listaDeBandeja<T>(valor: EstadoBandeja, pendientes: T[], resueltas: T[]): T[] {
  if (valor === 'PENDIENTES') return pendientes;
  if (valor === 'RESUELTAS') return resueltas;
  return [...pendientes, ...resueltas];
}
