import React, { useId } from 'react';
import { Drawer } from '../ui/Drawer';

export interface ContenedorFormularioProps {
  /** `true`: el formulario va dentro de la página, en una tarjeta; si no, en un panel lateral. */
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
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-4 rounded-2xl border border-saie-divider bg-white p-4"
    >
      <h2 id={idTitulo} className="m-0 text-base font-bold text-saie-text">
        {titulo}
      </h2>
      {children}
    </section>
  );
};

export default ContenedorFormulario;
