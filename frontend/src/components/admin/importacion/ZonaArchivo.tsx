import React from 'react';
import { Icono } from '../../ui/Icono';
import { ICONOS } from '../../ui/iconos';

/**
 * Donde se suelta o se elige el archivo a importar. El formato admitido se dice dentro, una sola
 * vez (A-04).
 */
export const ZonaArchivo: React.FC<{
  /** El nombre del archivo elegido, o la invitación a elegirlo. */
  texto: string;
  ayuda: string;
  accept: string;
  /** Ya hay un archivo: la zona se reduce a una fila y deja el sitio a lo que sigue. */
  elegido?: boolean;
  onElegir: (archivo: File | null) => void;
}> = ({ texto, ayuda, accept, elegido = false, onElegir }) => (
  <label
    className={`flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-saie-border bg-saie-canvas px-4 text-center transition-colors hover:border-saie-primary hover:bg-saie-primary/5 has-focus-visible:border-saie-primary has-focus-visible:ring-3 has-focus-visible:ring-saie-primary/20 ${
      elegido ? 'flex-row py-3 text-left' : 'flex-col py-6'
    }`}
    onDragOver={(e) => e.preventDefault()}
    onDrop={(e) => {
      e.preventDefault();
      onElegir(e.dataTransfer.files?.[0] ?? null);
    }}
  >
    <Icono trazo={ICONOS.subir} className="h-6 w-6 text-saie-primary" />
    <span className="min-w-0 break-all text-sm font-semibold text-saie-primary">{texto}</span>
    {elegido ? (
      <span className="ml-auto shrink-0 text-xs text-saie-muted">Cambiar archivo</span>
    ) : (
      <span className="max-w-md text-xs text-saie-muted">{ayuda}</span>
    )}
    <input
      type="file"
      accept={accept}
      className="sr-only"
      onChange={(e) => onElegir(e.target.files?.[0] ?? null)}
    />
  </label>
);

export default ZonaArchivo;
