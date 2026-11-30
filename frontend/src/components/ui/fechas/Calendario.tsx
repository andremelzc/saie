import React from 'react';
import { DayPicker } from 'react-day-picker';
import type { DayPickerProps, DropdownProps } from 'react-day-picker';
import { es } from 'react-day-picker/locale/es';
import { Desplegable } from '../Desplegable';

const FLECHA =
  'inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-saie-primary hover:bg-saie-primary/10 aria-disabled:cursor-not-allowed aria-disabled:opacity-30';

/** Las clases de la librería, con los colores del sistema (no se carga su hoja de estilos). */
const CLASES: DayPickerProps['classNames'] = {
  root: 'text-sm',
  months: 'flex flex-col gap-4 sm:flex-row',
  month: 'grid grid-cols-[auto_1fr_auto] items-center gap-y-2',
  button_previous: `${FLECHA} col-start-1 row-start-1`,
  button_next: `${FLECHA} col-start-3 row-start-1`,
  chevron: 'h-4 w-4 fill-current',
  month_caption: 'col-start-2 row-start-1 flex min-h-10 items-center justify-center',
  caption_label: 'text-sm font-bold capitalize',
  dropdowns: 'flex items-center justify-center gap-2',
  month_grid: 'col-span-3 border-collapse',
  weekday: 'h-8 w-10 text-xs font-semibold text-saie-muted capitalize',
  day: 'p-0 text-center',
  day_button:
    'h-10 w-10 cursor-pointer rounded-lg border-0 bg-transparent text-sm text-inherit tabular-nums hover:bg-saie-primary/10 disabled:cursor-not-allowed disabled:hover:bg-transparent',
  today: 'font-bold text-saie-primary [&>button]:ring-1 [&>button]:ring-saie-primary/50',
  outside: 'text-saie-muted/60',
  disabled: 'text-saie-muted/40 line-through decoration-saie-muted/30',
  hidden: 'invisible',
  selected:
    '[&>button]:bg-saie-primary [&>button]:font-bold [&>button]:text-white [&>button]:hover:bg-saie-primary',
  range_start: '',
  range_end: '',
  // Los días intermedios del rango, suaves: los extremos son los que van en guinda.
  range_middle:
    '[&>button]:bg-saie-primary/10! [&>button]:font-medium! [&>button]:text-saie-primary!',
};

/** Mes y año con el mismo desplegable que el resto del sistema. */
function SelectorDeCabecera({ options, value, onChange, ...resto }: DropdownProps) {
  return (
    <Desplegable
      etiqueta={resto['aria-label'] ?? 'Elegir'}
      etiquetaVisible={false}
      className="[&_button]:h-9 [&_button]:min-w-0 [&_button]:capitalize"
      valor={String(value)}
      onCambiar={(v) =>
        onChange?.({ target: { value: v } } as React.ChangeEvent<HTMLSelectElement>)
      }
      opciones={(options ?? [])
        .filter((o) => !o.disabled)
        .map((o) => ({ valor: String(o.value), etiqueta: o.label }))}
    />
  );
}

/**
 * Calendario en español, con la semana desde el lunes. Los estilos son del sistema; el manejo por
 * teclado (flechas, Inicio, Fin, RePág, AvPág) lo trae `react-day-picker`.
 */
export const Calendario: React.FC<DayPickerProps> = (props) => (
  <DayPicker
    locale={es}
    weekStartsOn={1}
    showOutsideDays
    navLayout="around"
    classNames={CLASES}
    components={{ Dropdown: SelectorDeCabecera }}
    {...props}
  />
);

export default Calendario;
