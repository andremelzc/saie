import type { CategoriaSoftware } from './solicitudesSoftware';

/** Contrato del catálogo de software (backend/src/types/software.ts, Spec 08 §4, Issue 4.28). */
export type TipoLicencia = 'LIBRE' | 'EDUCATIVA' | 'COMERCIAL';

export interface SoftwareCatalogoDTO {
  id: string;
  nombre: string;
  /** `""` = software sin versión. */
  version: string;
  categoria: CategoriaSoftware;
  tipoLicencia: TipoLicencia;
  descripcion: string | null;
  fabricante: string | null;
  activo: boolean;
  fechaCreacion: string;
  /** Cuántos laboratorios lo tienen instalado y cuántas secciones lo requieren. */
  uso: { laboratorios: number; secciones: number };
}

/** C-03: dónde está instalado un programa y qué secciones del periodo vigente lo exigen. */
export interface UsoSoftwareDTO {
  software: { id: string; nombre: string; version: string };
  periodo: string | null;
  laboratorios: {
    id: string;
    identificador: string;
    pabellon: string;
    piso: number;
    habilitado: boolean;
    fechaInstalacion: string;
  }[];
  secciones: {
    id: string;
    codigoCurso: string;
    nombreCurso: string;
    codigoSeccion: string;
    tipoEspacioRequerido: 'AULA_TEORICA' | 'LABORATORIO';
    docenteNombre: string | null;
    comparacionVersion: 'CUALQUIERA' | 'EXACTA' | 'MINIMA';
    estado: 'CUBIERTA' | 'LE_FALTA' | 'SIN_AULA';
    espacios: {
      id: string;
      identificador: string;
      pabellon: string;
      piso: number;
      tieneElPrograma: boolean;
    }[];
  }[];
}

export interface ListadoCatalogoDTO {
  items: SoftwareCatalogoDTO[];
  total: number;
  page: number;
  limit: number;
}

export interface FiltrosCatalogo {
  q?: string;
  categoria?: CategoriaSoftware;
  activo?: boolean;
  page?: number;
  limit?: number;
}

export interface NuevoSoftware {
  nombre: string;
  version: string;
  categoria: CategoriaSoftware;
  tipoLicencia: TipoLicencia;
  fabricante?: string;
  descripcion?: string;
}

/** La versión no se edita: otra versión es otra fila del catálogo (Spec 08 §4). */
export type CambiosSoftware = Partial<
  Omit<NuevoSoftware, 'version' | 'fabricante' | 'descripcion'>
> & {
  fabricante?: string | null;
  descripcion?: string | null;
};
