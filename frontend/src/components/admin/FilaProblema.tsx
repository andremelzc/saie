import React, { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { BadgeEstado, type TonoBadge } from '../ui/BadgeEstado';
import { FlechaDetalle } from '../ui/FlechaDetalle';
import { rutaProblema } from '../../config/rutas';
import type { AlertaDTO, SeccionEscaladaDTO } from '../../types/admin';
import { describirMotivoEscalamiento, rotuloSeccion, textoHorarios } from '../../utils/admin';
import { ETIQUETA_TIPO_ALERTA, formatearEspacio } from '../../utils/etiquetas';
import { formatearDiaMes } from '../../utils/fechas';
import { plural } from '../../utils/texto';

/** Lo que dice una fila de la lista de alertas, sea una sección sin aula o una alerta. */
interface DatosFila {
  clase: string;
  tono: TonoBadge;
  titulo: string;
  detalle: string;
  motivo: string;
  /** Desde cuándo: la sección espera aula o se detectó la alerta. */
  desde: string;
}

/** El motivo de una alerta de aula, dicho como lo que pasa (no la categoría del motor). */
const MOTIVO_ALERTA: Record<AlertaDTO['tipo'], string> = {
  SOFTWARE: 'Falta software',
  CAPACIDAD: 'No caben',
  ESPACIO_DESHABILITADO: 'Aula deshabilitada',
  ACCESIBILIDAD: 'Fuera del piso 1',
};

function datosSinAula(s: SeccionEscaladaDTO): DatosFila {
  return {
    clase: 'Sin aula',
    tono: 'peligro',
    // “Grupo 2 · Laboratorio” en vez de “2-LAB”, que se leía como “Laboratorio 2”.
    titulo: rotuloSeccion(s.seccion),
    detalle: textoHorarios(s),
    motivo: describirMotivoEscalamiento(s.motivoEscalamiento).etiqueta,
    desde: formatearDiaMes(s.esperaDesde ?? s.fechaEscalamiento),
  };
}

function datosAlerta(a: AlertaDTO): DatosFila {
  return {
    clase: 'Aula afectada',
    tono: 'advertencia',
    titulo: formatearEspacio(a.espacio),
    detalle: plural(a.asignacionesAfectadas.length, 'sección afectada', 'secciones afectadas'),
    motivo: MOTIVO_ALERTA[a.tipo] ?? ETIQUETA_TIPO_ALERTA[a.tipo],
    desde: formatearDiaMes(a.fechaDeteccion),
  };
}

const REJILLA =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 [@media(max-height:760px)]:py-0.5 sm:grid-cols-[9rem_minmax(0,1fr)_auto]';
/**
 * La tabla de “Alertas”: sección o aula, horario, motivo (en color según el tipo), desde cuándo y
 * la acción. Por debajo de `lg` cada fila se apila como tarjeta.
 */
const REJILLA_TABLA =
  'grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_13rem_5rem_5rem]';
const CELDA = 'col-start-1 block lg:col-start-auto';
const ACCION =
  'col-start-2 row-span-4 row-start-1 justify-self-end lg:col-start-auto lg:row-span-1 lg:row-start-auto';

const Celdas: React.FC<DatosFila> = ({ clase, tono, titulo, detalle, motivo }) => (
  <>
    <span className="col-start-1">
      <BadgeEstado tono={tono}>{clase}</BadgeEstado>
    </span>
    <span className="col-start-1 min-w-0 sm:col-start-2 sm:row-start-1">
      <span className="block truncate text-sm font-semibold text-saie-text" title={titulo}>
        {titulo}
      </span>
      <span className="block text-sm text-saie-muted">
        <span>{motivo}</span> · <span>{detalle}</span>
      </span>
    </span>
  </>
);

/** Celdas de la tabla de “Alertas”: el tipo va en el color del motivo, no en una columna. */
const CeldasTabla: React.FC<DatosFila> = ({ clase, tono, titulo, detalle, motivo, desde }) => (
  <>
    <span className={`${CELDA} text-sm font-semibold text-saie-text`}>{titulo}</span>
    <span className={`${CELDA} text-sm text-saie-muted`}>{detalle}</span>
    <span className={CELDA}>
      <BadgeEstado tono={tono}>
        <span className="sr-only">{clase}: </span>
        {motivo}
      </BadgeEstado>
    </span>
    <span className={`${CELDA} text-sm text-saie-muted`}>
      <span className="lg:sr-only">Desde el </span>
      {desde}
    </span>
  </>
);

/** Cabecera de la tabla de “Alertas”, con el mismo aspecto que `CabeceraTabla`. */
export const CabeceraProblemas: React.FC<{ titulos?: [string, string] }> = ({
  titulos: [primero, segundo] = ['Sección o aula', 'Horario'],
}) => (
  <div
    aria-hidden="true"
    className={`${REJILLA_TABLA} hidden border-b border-saie-divider bg-saie-canvas px-4 py-2.5 text-xs font-semibold text-saie-muted lg:grid`}
  >
    <span>{primero}</span>
    <span>{segundo}</span>
    <span>Motivo</span>
    <span>Desde</span>
    <span />
  </div>
);

/** Una fila de “Por atender” del Inicio: qué es, de qué se trata y el botón que lleva allí. */
export const FilaPendiente: React.FC<{
  clase: string;
  tono: TonoBadge;
  titulo: string;
  detalle: string;
  to: string;
  accion: string;
}> = ({ clase, tono, titulo, detalle, to, accion }) => (
  <li className={`${REJILLA} border-b border-saie-divider last:border-b-0`}>
    <span className="col-start-1">
      <BadgeEstado tono={tono}>{clase}</BadgeEstado>
    </span>
    <span className="col-start-1 min-w-0 sm:col-start-2 sm:row-start-1">
      <span className="block truncate text-sm font-semibold text-saie-text" title={titulo}>
        {titulo}
      </span>
      <span className="block truncate text-sm text-saie-muted" title={detalle}>
        {detalle}
      </span>
    </span>
    <Link to={to} aria-label={`${accion} ${titulo}`} className={CLASE_ENLACE_FILA}>
      {accion}
    </Link>
  </li>
);

/** La acción de una fila del Inicio: un enlace de texto, como en el resto del panel. */
const CLASE_ENLACE_FILA =
  'col-start-2 row-span-2 row-start-1 inline-flex min-h-11 items-center justify-self-end text-sm font-semibold text-saie-primary underline-offset-2 hover:underline sm:col-start-3 sm:row-span-1';

/** Fila del Inicio: “Resolver” abre esa fila en la pestaña “Alertas”. */
const FilaEnlace: React.FC<DatosFila & { to: string }> = ({ to, ...datos }) => (
  <li className={`${REJILLA} border-b border-saie-divider last:border-b-0`}>
    <Celdas {...datos} />
    <Link to={to} aria-label={`Resolver ${datos.titulo}`} className={CLASE_ENLACE_FILA}>
      Resolver
    </Link>
  </li>
);

export const FilaSinAula: React.FC<{ seccion: SeccionEscaladaDTO }> = ({ seccion }) => (
  <FilaEnlace {...datosSinAula(seccion)} to={rutaProblema('seccion', seccion.seccion.id)} />
);

export const FilaAlerta: React.FC<{ alerta: AlertaDTO }> = ({ alerta }) => (
  <FilaEnlace {...datosAlerta(alerta)} to={rutaProblema('alerta', alerta.id)} />
);

interface DesplegableProps {
  abierta: boolean;
  onAlternar: () => void;
  /** Se llegó desde un enlace: la fila se lleva a la vista. */
  enfocar?: boolean;
  children: React.ReactNode;
}

/** Fila de “Alertas”: toda ella abre o cierra el detalle, ahí mismo (la flecha dice si está abierta). */
const FilaDesplegable: React.FC<DatosFila & DesplegableProps> = ({
  abierta,
  onAlternar,
  enfocar = false,
  children,
  ...datos
}) => {
  const idDetalle = useId();
  const fila = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (enfocar) fila.current?.scrollIntoView?.({ block: 'nearest' });
  }, [enfocar]);

  return (
    <li
      ref={fila}
      className={`scroll-mt-40 border-b border-saie-divider last:border-b-0 ${abierta ? 'bg-saie-canvas' : ''}`}
    >
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={abierta ? idDetalle : undefined}
        onClick={onAlternar}
        // La fila abierta: fondo crema.
        className={`${REJILLA_TABLA} w-full cursor-pointer border-0 px-4 py-3 text-left transition-colors hover:bg-saie-canvas ${
          abierta ? 'bg-saie-canvas' : 'bg-transparent'
        }`}
      >
        <CeldasTabla {...datos} />
        <span
          className={`${ACCION} inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-saie-primary`}
        >
          <span className="sr-only">{abierta ? 'Cerrar detalle' : 'Ver detalle'}</span>
          <FlechaDetalle abierta={abierta} />
        </span>
      </button>
      {abierta && (
        <div
          id={idDetalle}
          // El detalle, en una tarjeta blanca dentro de la fila abierta: se ve que es de esa fila.
          className="mx-4 mb-4 flex flex-col gap-3 rounded-lg border border-saie-divider bg-white p-4"
        >
          {children}
        </div>
      )}
    </li>
  );
};

export const ProblemaSinAula: React.FC<DesplegableProps & { seccion: SeccionEscaladaDTO }> = ({
  seccion,
  ...props
}) => <FilaDesplegable {...datosSinAula(seccion)} {...props} />;

export const ProblemaAlerta: React.FC<DesplegableProps & { alerta: AlertaDTO }> = ({
  alerta,
  ...props
}) => <FilaDesplegable {...datosAlerta(alerta)} {...props} />;
