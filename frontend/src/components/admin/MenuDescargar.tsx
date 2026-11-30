import { useEffect, useId, useRef, useState } from 'react';
import { clasesBoton } from '../ui/clasesBoton';
import { CLASE_OPCION_MENU_DOBLE } from '../ui/clasesMenu';

export interface FormatoDescarga<T extends string> {
  valor: T;
  titulo: string;
  descripcion: string;
}

/**
 * «Descargar ▾»: un solo botón para los formatos de un documento, como «Importar ▾» en Datos
 * académicos. Es un botón de despliegue (`aria-expanded`) con botones normales: Escape lo cierra y
 * devuelve el foco.
 */
export function MenuDescargar<T extends string>({
  formatos,
  onElegir,
  descargando,
  deshabilitado = false,
}: {
  formatos: FormatoDescarga<T>[];
  onElegir: (formato: T) => void;
  /** El formato que se está descargando, o `null`. */
  descargando: T | null;
  deshabilitado?: boolean;
}) {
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

  const enCurso = formatos.find((f) => f.valor === descargando);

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
        disabled={deshabilitado || descargando !== null}
        onClick={() => setAbierto((v) => !v)}
        className={clasesBoton('primario')}
      >
        {enCurso ? (
          `Descargando ${enCurso.titulo}…`
        ) : (
          <>
            Descargar <span aria-hidden="true">▾</span>
          </>
        )}
      </button>
      {abierto && (
        <ul
          id={idMenu}
          className="absolute right-0 z-30 mt-2 flex w-72 list-none flex-col rounded-xl border border-saie-divider bg-white p-1 shadow-lg"
        >
          {formatos.map((f) => (
            <li key={f.valor}>
              <button
                type="button"
                className={CLASE_OPCION_MENU_DOBLE}
                onClick={() => {
                  setAbierto(false);
                  onElegir(f.valor);
                }}
              >
                <span className="font-semibold">{f.titulo}</span>
                <span className="text-pequeno text-saie-muted">{f.descripcion}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default MenuDescargar;
