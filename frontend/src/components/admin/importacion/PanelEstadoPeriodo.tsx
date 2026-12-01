import React from 'react';
import { Link } from 'react-router-dom';
import type {
  AvisoEstadoPeriodoDTO,
  EstadoPeriodoDTO,
  PeriodoListadoDTO,
  TipoImportacion,
} from '../../../types/admin';
import { Icono } from '../../ui/Icono';
import { ICONOS } from '../../ui/iconos';
import { Aviso } from '../../ui/Aviso';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { Desplegable } from '../../ui/Desplegable';
import { MenuAcciones } from '../../ui/MenuAcciones';
import { enlaceDeAviso } from '../../../utils/importacion';
import { ESTADO_PERIODO } from '../../../utils/periodos';
import { EsqueletoCarga } from '../../ui/EstadosCarga';

export const ID_TARJETA_PERIODO = 'periodos';

/** Los datos de un periodo, en el orden en que dependen unos de otros. */
const PASOS_CARGA: { tipo: TipoImportacion; titulo: string }[] = [
  { tipo: 'docentes', titulo: 'Docentes' },
  { tipo: 'cursos-secciones', titulo: 'Cursos y secciones' },
  { tipo: 'horarios', titulo: 'Horarios' },
  { tipo: 'matriculas', titulo: 'Matrículas' },
];

/**
 * Cómo va la carga del periodo, en una fila: cada dato con un check si ya está y, si falta, su
 * botón para importarlo. Así el orden se ve sin una guía aparte, y solo pide lo que falta.
 */
const PasosCarga: React.FC<{
  datos: EstadoPeriodoDTO['datos'];
  onImportar: (tipo: TipoImportacion) => void;
  onPdf: () => void;
}> = ({ datos, onImportar, onPdf }) => {
  const faltanDelPdf = PASOS_CARGA.slice(0, 3).some((p) => !datos[p.tipo]?.cargado);
  return (
    <div className="flex flex-col gap-2">
      <ol
        aria-label="Carga del periodo"
        className="m-0 flex list-none flex-col gap-2 p-0 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3"
      >
        {PASOS_CARGA.map((paso, i) => {
          const dato = datos[paso.tipo];
          const listo = Boolean(dato?.cargado);
          return (
            <li key={paso.tipo} className="flex items-center gap-2">
              {i > 0 && (
                <span aria-hidden="true" className="hidden text-saie-divider sm:inline">
                  —
                </span>
              )}
              {listo ? (
                <Icono trazo={ICONOS.checkCirculo} className="h-5 w-5 text-saie-success-strong" />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-saie-divider text-xs font-bold text-saie-muted"
                >
                  {i + 1}
                </span>
              )}
              <span className={listo ? 'text-saie-text' : 'font-semibold text-saie-text'}>
                <span className="sr-only">{listo ? 'Cargado: ' : 'Falta: '}</span>
                {paso.titulo}
              </span>
              {!listo && (
                <Boton variante="secundario" tamano="sm" onClick={() => onImportar(paso.tipo)}>
                  Importar
                </Boton>
              )}
            </li>
          );
        })}
      </ol>
      {faltanDelPdf && (
        <p className="m-0 text-sm text-saie-muted">
          ¿Tienes el reporte del SUM?{' '}
          <button
            type="button"
            onClick={onPdf}
            className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-saie-primary underline underline-offset-2 hover:decoration-2"
          >
            Impórtalo
          </button>{' '}
          y carga docentes, cursos, secciones y horarios de una vez.
        </p>
      )}
    </div>
  );
};

/**
 * El texto de un aviso. El de software se explica: sin software requerido, la sección recibe
 * cualquier laboratorio libre, así que no es un problema sino un dato que falta completar.
 */
function textoAviso(aviso: AvisoEstadoPeriodoDTO): string {
  if (aviso.clave === 'laboratorio-sin-software') {
    return `${aviso.cantidad.toLocaleString('es-PE')} ${
      aviso.cantidad === 1
        ? 'sección de laboratorio no indica qué software usa'
        : 'secciones de laboratorio no indican qué software usan'
    }: se les asigna cualquier laboratorio libre.`;
  }
  return `${aviso.mensaje}.`;
}

/**
 * A-02 / A-03 / A-05 e Issue 4.64 — la tarjeta del periodo de “Datos académicos”. El título es un
 * selector de periodo: la tarjeta muestra el elegido (sus cifras, lo que le falta y su acción
 * principal) y en “⋯” están “Registrar periodo” y “Cerrar periodo”. La acción depende del estado:
 * vigente, “Asignar aulas”; en preparación, “Activar”; concluido, “Volver a activar”.
 */
export const PanelEstadoPeriodo: React.FC<{
  estado: EstadoPeriodoDTO | null;
  /** Todos los periodos registrados, ya ordenados. */
  periodos: PeriodoListadoDTO[];
  /** El periodo que muestra la tarjeta. */
  elegido: PeriodoListadoDTO | null;
  onElegir: (codigo: string) => void;
  cargando: boolean;
  error: string | null;
  onReintentar: () => void;
  onAsignar: () => void;
  asignando: boolean;
  onActivar: (periodo: PeriodoListadoDTO) => void;
  onCerrar: (periodo: PeriodoListadoDTO) => void;
  onRegistrar: () => void;
  /** Importar un dato que falta (abre el asistente de ese archivo). */
  onImportar: (tipo: TipoImportacion) => void;
  /** Importar el reporte del SUM en PDF. */
  onPdf: () => void;
}> = ({
  estado,
  periodos,
  elegido,
  onElegir,
  cargando,
  error,
  onReintentar,
  onAsignar,
  asignando,
  onActivar,
  onCerrar,
  onRegistrar,
  onImportar,
  onPdf,
}) => {
  if (error && !estado) {
    return (
      <Aviso tono="error">
        No se pudo consultar el estado del periodo. {error}{' '}
        <button
          type="button"
          className="cursor-pointer font-semibold underline hover:decoration-2"
          onClick={onReintentar}
        >
          Reintentar
        </button>
      </Aviso>
    );
  }

  const menu = (
    <MenuAcciones
      etiqueta="Más acciones de periodos"
      acciones={[
        { etiqueta: 'Registrar periodo', onSeleccionar: onRegistrar },
        ...(elegido && elegido.estado !== 'CERRADO'
          ? [
              {
                etiqueta: `Cerrar periodo ${elegido.codigo}`,
                peligro: true,
                onSeleccionar: () => onCerrar(elegido),
              },
            ]
          : []),
      ]}
    />
  );

  // Sin periodos registrados todavía: solo se puede registrar el primero.
  if (periodos.length === 0 && !cargando) {
    return (
      <section
        id={ID_TARJETA_PERIODO}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-saie-divider bg-white p-5"
      >
        <p className="m-0 text-sm text-saie-text">
          Todavía no hay periodos. Registra el primero para poder importar sus datos.
        </p>
        <Boton tamano="sm" onClick={onRegistrar}>
          Registrar periodo
        </Boton>
      </section>
    );
  }

  const conteos = estado?.conteos;
  const avisos = estado?.avisos ?? [];
  const bloqueos = avisos.filter((a) => a.bloquea);
  const estadoElegido = elegido ? ESTADO_PERIODO[elegido.estado] : null;
  // Cantidades, no estados: el número en negrita y su nombre en gris, sin checks.
  const cifras = conteos
    ? [
        { n: conteos.cursos, uno: 'curso', varios: 'cursos' },
        { n: conteos.secciones, uno: 'sección', varios: 'secciones' },
        {
          n: conteos.docentes,
          uno: 'docente',
          varios: 'docentes',
          nota:
            conteos.docentesSinCuenta > 0 ? `${conteos.docentesSinCuenta} sin cuenta` : undefined,
        },
        { n: conteos.alumnos, uno: 'alumno', varios: 'alumnos' },
        { n: conteos.matriculas, uno: 'matrícula', varios: 'matrículas' },
      ]
    : [];
  const vigente = elegido?.estado === 'VIGENTE';

  // El pie: qué hace la acción principal de este periodo, y la acción.
  let explicacion = '';
  let accion: React.ReactNode = null;
  if (elegido?.estado === 'VIGENTE') {
    explicacion = estado?.listoParaAsignar
      ? 'Asigna aula a las secciones del periodo. Las que ya tienen una válida la conservan; docentes y alumnos verán los cambios.'
      : `Para asignar aulas falta: ${bloqueos.map((b) => b.mensaje.toLowerCase()).join(', ')}.`;
    accion = (
      <Boton
        variante="secundario"
        onClick={onAsignar}
        disabled={!estado?.listoParaAsignar}
        cargando={asignando}
        textoCargando="Asignando aulas…"
      >
        Asignar aulas
      </Boton>
    );
  } else if (elegido?.estado === 'EN_PREPARACION') {
    explicacion = elegido.listo
      ? `Al activarlo, alumnos, docentes y Telegram verán el ${elegido.codigo}.`
      : `Mientras eliges el ${elegido.codigo}, Importar carga los datos en este periodo.`;
    accion = (
      <Boton variante="secundario" disabled={!elegido.listo} onClick={() => onActivar(elegido)}>
        Activar {elegido.codigo}
      </Boton>
    );
  } else if (elegido?.estado === 'CONCLUIDO') {
    explicacion = 'Concluido: solo consulta. Puedes volver a activarlo mientras no lo cierres.';
    accion = (
      <Boton variante="secundario" onClick={() => onActivar(elegido)}>
        Volver a activar
      </Boton>
    );
  } else if (elegido?.estado === 'CERRADO') {
    explicacion = 'Cerrado: sus datos y su informe quedan de solo lectura.';
  }

  return (
    <section
      id={ID_TARJETA_PERIODO}
      tabIndex={-1}
      aria-labelledby="titulo-estado-periodo"
      aria-busy={cargando}
      className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-saie-divider bg-white p-5 focus:outline-none"
    >
      <h2 id="titulo-estado-periodo" className="sr-only">
        Periodo {elegido?.codigo ?? ''}
      </h2>
      <div className="flex flex-col gap-3">
        {/* El título es el selector: la tarjeta es la del periodo elegido. */}
        <div className="flex flex-wrap items-center gap-2">
          <Desplegable
            etiqueta="Periodo"
            etiquetaVisible={false}
            valor={elegido?.codigo ?? ''}
            onCambiar={onElegir}
            className="[&_button]:min-w-44 [&_button]:font-semibold"
            opciones={periodos.map((p) => ({
              valor: p.codigo,
              etiqueta: `Periodo ${p.codigo}`,
              detalle: ESTADO_PERIODO[p.estado].etiqueta,
            }))}
          />
          {estadoElegido && (
            <BadgeEstado tono={estadoElegido.tono}>{estadoElegido.etiqueta}</BadgeEstado>
          )}
          <span className="ml-auto">{menu}</span>
        </div>
        {cifras.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0 text-sm">
            {cifras.map((c) => (
              <li key={c.varios} className="text-saie-muted">
                <span className="font-semibold tabular-nums text-saie-text">
                  {c.n.toLocaleString('es-PE')}
                </span>{' '}
                {c.n === 1 ? c.uno : c.varios}
                {c.nota && ` (${c.nota})`}
              </li>
            ))}
          </ul>
        ) : (
          <div className="max-w-md">
            <EsqueletoCarga texto="Consultando el periodo…" forma="texto" filas={1} />
          </div>
        )}
      </div>

      {/* Qué datos tiene el periodo y cuáles faltan, en orden (no en un periodo cerrado). */}
      {estado?.datos &&
        elegido &&
        elegido.estado !== 'CERRADO' &&
        elegido.estado !== 'CONCLUIDO' && (
          <PasosCarga datos={estado.datos} onImportar={onImportar} onPdf={onPdf} />
        )}

      {/*
        Solo lo que falta, con enlace a su lista ya filtrada. En rojo, lo que impide el paso
        siguiente (asignar o activar); en gris, lo que conviene completar pero no bloquea.
      */}
      {avisos.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Lo que falta revisar">
          {avisos.map((aviso) => {
            const destino = vigente ? enlaceDeAviso(aviso) : null;
            return (
              <li key={aviso.clave} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span
                  className={
                    aviso.bloquea ? 'font-semibold text-saie-danger-strong' : 'text-saie-muted'
                  }
                >
                  {aviso.bloquea && <span className="sr-only">Falta: </span>}
                  {textoAviso(aviso)}
                  {aviso.bloquea && (vigente ? ' Impide asignar aulas.' : ' Impide activarlo.')}
                </span>
                {destino && (
                  <Link
                    to={destino}
                    className="text-saie-primary underline underline-offset-2 hover:decoration-2"
                  >
                    Ver
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {elegido && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-saie-divider pt-4">
          <p className="m-0 max-w-xl text-sm text-saie-muted">{explicacion}</p>
          {accion}
        </div>
      )}
    </section>
  );
};

export default PanelEstadoPeriodo;
