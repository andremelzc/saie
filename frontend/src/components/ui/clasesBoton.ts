export type VarianteBoton =
  'primario' | 'secundario' | 'peligro' | 'cancelar' | 'fantasma' | 'claro';
export type TamanoBoton = 'lg' | 'md' | 'sm';

const VARIANTES: Record<VarianteBoton, string> = {
  primario: 'bg-saie-primary text-white hover:bg-saie-primary-dark active:bg-saie-primary-dark',
  secundario:
    'border border-saie-primary bg-white text-saie-primary hover:bg-saie-primary/10 active:bg-saie-primary/15',
  peligro: 'bg-saie-danger text-white hover:bg-saie-danger-strong active:bg-saie-danger-strong',
  cancelar:
    'border border-saie-border bg-white text-saie-text hover:bg-saie-canvas-dark active:bg-saie-divider',
  fantasma: 'bg-transparent text-saie-primary hover:bg-saie-primary/10 active:bg-saie-primary/15',
  /** Acción principal sobre una superficie guinda (tarjeta destacada): blanco con texto guinda. */
  claro: 'bg-white text-saie-primary hover:bg-saie-canvas active:bg-saie-canvas',
};

/**
 * Guía §4.6: `md` (40 px, como los filtros) es la altura de referencia; `sm` (36 px) va dentro de
 * filas y detalles; `lg` (48 px), en el inicio de sesión y la consulta pública. Con puntero táctil
 * ningún botón baja de 44 px.
 */
const TAMANOS: Record<TamanoBoton, string> = {
  lg: 'min-h-12 px-5 text-base',
  md: 'min-h-10 px-4 text-sm pointer-coarse:min-h-11',
  sm: 'min-h-9 px-3 text-sm pointer-coarse:min-h-11',
};

/**
 * Clases de un botón del sistema. Las comparten `Boton` y `BotonEnlace` para que un enlace con
 * aspecto de botón (por ejemplo “Cargar horario”) sea idéntico a un botón.
 */
export function clasesBoton(
  variante: VarianteBoton = 'primario',
  tamano: TamanoBoton = 'md',
  anchoCompleto = false,
): string {
  return `inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-medium no-underline transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-saie-text disabled:cursor-not-allowed disabled:opacity-50 ${
    anchoCompleto ? 'w-full' : ''
  } ${TAMANOS[tamano]} ${VARIANTES[variante]}`;
}
