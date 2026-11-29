import React, { useEffect, useId, useRef, useState } from 'react';
import type { TipoImportacion } from '../../../types/admin';
import { clasesBoton } from '../../ui/clasesBoton';
import { TIPOS_CARGA } from '../../../utils/importacion';

/**
 * §8.3 (auditoría): «Importar ▾» concentra la carga masiva, ordenada por frecuencia (las
 * matrículas primero) y termina con las plantillas y la guía. Es un botón de despliegue
 * (`aria-expanded`) con botones normales: Escape lo cierra y devuelve el foco.
 */
export const MenuImportar: React.FC<{
  onElegir: (tipo: TipoImportacion) => void;
  onGuia: () => void;
  /** DA-04: importar el reporte de programación del SUM (PDF). */
  onPdfSum?: () => void;
}> = ({ onElegir, onGuia, onPdfSum }) => {
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idMenu = useId();

  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAbierto(false);
      boton.current?.focus();
    };
    const alHacerClicFuera = (e: MouseEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('keydown', alPulsar);
    document.addEventListener('mousedown', alHacerClicFuera);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      document.removeEventListener('mousedown', alHacerClicFuera);
    };
  }, [abierto]);

  function elegir(accion: () => void) {
    setAbierto(false);
    accion();
  }

  return (
    <div
      ref={contenedor}
      className="relative"
      onBlur={(e) => {
        if (!contenedor.current?.contains(e.relatedTarget as Node)) setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        aria-expanded={abierto}
        aria-controls={idMenu}
        onClick={() => setAbierto((v) => !v)}
        className={clasesBoton('secundario')}
      >
        Importar <span aria-hidden="true">▾</span>
      </button>
      {abierto && (
        <ul
          id={idMenu}
          className="absolute right-0 z-30 mt-2 flex w-72 list-none flex-col rounded-xl border border-saie-divider bg-white p-1 shadow-lg"
        >
          {TIPOS_CARGA.map((t) => (
            <li key={t.tipo}>
              <button
                type="button"
                className="flex min-h-11 w-full flex-col items-start rounded-lg px-3 py-2 text-left hover:bg-saie-canvas focus-visible:bg-saie-canvas"
                onClick={() => elegir(() => onElegir(t.tipo))}
              >
                <span className="font-semibold text-saie-text">{t.titulo}</span>
                <span className="text-pequeno text-saie-muted">{t.descripcion}</span>
              </button>
            </li>
          ))}
          {onPdfSum && (
            <li className="mt-1 border-t border-saie-divider pt-1">
              <button
                type="button"
                className="flex min-h-11 w-full flex-col items-start rounded-lg px-3 py-2 text-left hover:bg-saie-canvas focus-visible:bg-saie-canvas"
                onClick={() => elegir(onPdfSum)}
              >
                <span className="font-semibold text-saie-text">Reporte del SUM (PDF)</span>
                <span className="text-pequeno text-saie-muted">
                  Docentes, cursos, secciones y horarios del reporte de programación.
                </span>
              </button>
            </li>
          )}
          <li className="mt-1 border-t border-saie-divider pt-1">
            <button
              type="button"
              className="flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-saie-primary hover:bg-saie-canvas focus-visible:bg-saie-canvas"
              onClick={() => elegir(onGuia)}
            >
              Plantillas y guía
            </button>
          </li>
        </ul>
      )}
    </div>
  );
};

export default MenuImportar;
