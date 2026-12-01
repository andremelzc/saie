import React, { useId } from 'react';
import { Drawer } from '../ui/Drawer';

export interface ContenedorFormularioProps {
  /**
   * `true`: el formulario es un paso dentro del modal del detalle (lo reemplaza, con “Volver” para
   * regresar); si no, va en un panel lateral.
   */
  enPagina: boolean;
  titulo: string;
  subtitulo: string;
  hayCambios: boolean;
  onCerrar: () => void;
  children: React.ReactNode;
}

/** Marco de los formularios que se abren desde una sección por resolver. */
export const ContenedorFormulario: React.FC<ContenedorFormularioProps> = ({
  enPagina,
  titulo,
  subtitulo,
  hayCambios,
  onCerrar,
  children,
}) => {
  const idTitulo = useId();
  if (!enPagina) {
    return (
      <Drawer
        abierto
        onCerrar={onCerrar}
        titulo={titulo}
        subtitulo={subtitulo}
        hayCambios={hayCambios}
      >
        {children}
      </Drawer>
    );
  }
  return (
    <section aria-labelledby={idTitulo} className="saie-fundido flex flex-col gap-4">
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          onClick={onCerrar}
          className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
        >
          <span aria-hidden="true">←</span> Volver al detalle
        </button>
        {/* La sección ya está en el encabezado del modal: aquí, solo qué se hace. */}
        <h3 id={idTitulo} className="m-0 text-base font-bold text-saie-text">
          {titulo}
        </h3>
      </div>
      {children}
    </section>
  );
};

export default ContenedorFormulario;
