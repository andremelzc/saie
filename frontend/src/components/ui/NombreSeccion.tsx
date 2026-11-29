import React from 'react';
import { formatearSeccion, type SeccionNombrable } from '../../utils/etiquetas';

export interface NombreSeccionProps {
  seccion: SeccionNombrable & { codigoCurso?: string | null };
  /**
   * T-01: el código del curso (`202SW0707`) como dato secundario, en gris y más pequeño. Solo
   * donde sirve para cruzar con el SUM: tablas de Coordinación, importaciones y el informe.
   */
  conCodigo?: boolean;
  /** Código debajo del nombre (celdas de tabla) en vez de a continuación. */
  apilado?: boolean;
  className?: string;
}

/**
 * La sección por su curso y su grupo: «Redes y Transmisión de Datos · Grupo 2 · Laboratorio»
 * (T-01), con el código del curso aparte si se pide. Nunca «2-LAB» a la vista.
 */
export const NombreSeccion: React.FC<NombreSeccionProps> = ({
  seccion,
  conCodigo = false,
  apilado = false,
  className = '',
}) => {
  const nombre = formatearSeccion(seccion);
  const codigo = conCodigo && seccion.codigoCurso ? seccion.codigoCurso : null;
  if (!codigo) return <span className={className}>{nombre}</span>;
  return (
    <span className={`${apilado ? 'flex flex-col' : ''} ${className}`}>
      <span>{nombre}</span>
      {apilado ? null : ' '}
      <span className="saie-codigo text-pequeno text-saie-muted">{codigo}</span>
    </span>
  );
};

export default NombreSeccion;
