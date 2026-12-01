import { ICONOS } from '../ui/iconos';
import type { TipoSolicitudDocente } from '../../services/solicitudesDocente';

export interface TipoDeSolicitud {
  tipo: TipoSolicitudDocente;
  etiqueta: string;
  descripcion: string;
  /** Valor de `?nueva=` en la URL (los enlaces desde otras pantallas abren ese tipo). */
  url: string;
  icono: string;
}

/** Lo que el docente puede pedir a Coordinación, en el orden en que se ofrece. */
export const TIPOS_SOLICITUD: TipoDeSolicitud[] = [
  {
    tipo: 'SOFTWARE',
    etiqueta: 'Software',
    descripcion: 'Un programa que tu clase de laboratorio necesita.',
    url: 'software',
    icono: ICONOS.monitor,
  },
  {
    tipo: 'CLASE_DIA',
    etiqueta: 'Clase de un solo día',
    descripcion: 'Cambiar el aula de una fecha o recuperar una clase.',
    url: 'clase-dia',
    icono: ICONOS.calendario,
  },
  {
    tipo: 'TIPO_AULA',
    etiqueta: 'Cambiar el tipo de aula',
    descripcion: 'Dictar todo un grupo en laboratorio o todo en aula teórica.',
    url: 'tipo-aula',
    icono: ICONOS.pizarra,
  },
  {
    tipo: 'ACCESIBILIDAD',
    etiqueta: 'Aulas en el piso 1',
    descripcion: 'Que tus clases sean en el piso 1, sin escaleras.',
    url: 'accesibilidad',
    icono: ICONOS.edificio,
  },
];
