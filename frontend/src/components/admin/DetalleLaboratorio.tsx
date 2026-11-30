import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useCarga } from '../../hooks/useCarga';
import { obtenerDetalleLaboratorio } from '../../services/admin';
import { RUTAS } from '../../config/rutas';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { EstadoError } from '../ui/EstadoError';
import type { DetalleLaboratorioDTO } from '../../types/admin';
import {
  DIAS_LECTIVOS,
  ETIQUETA_DIA,
  aMinutos,
  diaDeFecha,
  fechaActual,
  formatearHora,
  formatearRango,
  minutosDeFecha,
} from '../../utils/horario';
import { formatearSeccion, plural } from '../../utils/etiquetas';

const TIPO_INCIDENCIA: Record<DetalleLaboratorioDTO['incidencias'][number]['tipo'], string> = {
  EQUIPO_NO_OPERATIVO: 'Equipo que no funciona',
  SOFTWARE_FALTANTE: 'Falta software',
  OTRO: 'Otro problema',
};

type Clase = DetalleLaboratorioDTO['horario'][number];

const nombreClase = (c: Clase) =>
  formatearSeccion({
    nombreCurso: c.nombreCurso,
    codigoSeccion: c.codigoSeccion,
    tipoEspacioRequerido: 'LABORATORIO',
  });

/** Une palabras con comas y una «y» final: lunes, martes y sábado. */
const enumerar = (partes: string[]) =>
  partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;

/**
 * Cuándo se puede entrar al laboratorio (para instalar o reparar), que es lo que importa del
 * horario: si ahora hay clase y hasta qué hora, o la próxima de hoy; y los días que está libre.
 */
function disponibilidad(
  horario: Clase[],
  ahora: Date,
): { hoy: string; titulo?: string; libres: string } {
  const hoy = diaDeFecha(ahora);
  const minutos = minutosDeFecha(ahora);
  const deHoy = horario
    .filter((c) => c.diaSemana === hoy)
    .sort((x, y) => aMinutos(x.horaInicio) - aMinutos(y.horaInicio));
  const enCurso = deHoy.find(
    (c) => aMinutos(c.horaInicio) <= minutos && minutos < aMinutos(c.horaFin),
  );
  const proxima = deHoy.find((c) => aMinutos(c.horaInicio) > minutos);
  const conClase = new Set(horario.map((c) => c.diaSemana));
  const libres = DIAS_LECTIVOS.filter((d) => !conClase.has(d)).map((d) =>
    ETIQUETA_DIA[d].toLowerCase(),
  );
  return {
    hoy: enCurso
      ? `Ahora tiene clase, hasta las ${formatearHora(enCurso.horaFin)}.`
      : proxima
        ? `Libre ahora. Próxima clase hoy: ${formatearRango(proxima.horaInicio, proxima.horaFin)}.`
        : 'Libre por el resto del día.',
    titulo: enCurso ? nombreClase(enCurso) : proxima ? nombreClase(proxima) : undefined,
    libres: libres.length > 0 ? `Sin clases el ${enumerar(libres)}.` : '',
  };
}

/** Un bloque del detalle: el rótulo en gris arriba y su contenido debajo. */
const Bloque: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
  <section className="flex min-w-0 flex-col gap-1">
    <h3 className="m-0 text-sm font-normal text-saie-muted">{rotulo}</h3>
    {children}
  </section>
);

/**
 * J-11: lo que Jefatura necesita de un laboratorio y la fila no dice. Primero, en ámbar, lo que
 * impide usarlo (fuera de servicio, PCs fuera de servicio, incidencias sin atender); si no hay nada, no
 * se dice. Luego qué software tiene (con su versión) y cuándo se puede entrar a instalar o
 * reparar. El horario completo está en el Mapa y en Reportes; los cambios, en Historial.
 */
export const DetalleLaboratorio: React.FC<{ laboratorioId: string; puedeEditar: boolean }> = ({
  laboratorioId,
  puedeEditar,
}) => {
  const cargar = useCallback(() => obtenerDetalleLaboratorio(laboratorioId), [laboratorioId]);
  const {
    datos: lab,
    error,
    recargar,
  } = useCarga(cargar, { clave: `laboratorio:${laboratorioId}` });

  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />;
  if (!lab) return <EsqueletoCarga texto="Cargando el laboratorio…" forma="detalle" filas={3} />;

  const fuera = lab.pcsMalogradas ?? 0;
  const pendientes = lab.incidencias.filter((i) => i.estado === 'PENDIENTE');
  const avisos = [
    !lab.habilitado && lab.asignable && 'Está fuera de servicio.',
    !lab.asignable && 'No recibe clases: el motor no lo asigna.',
    fuera > 0 &&
      `${plural(fuera, 'PC fuera de servicio', 'PCs fuera de servicio')}: entran ${lab.aforoReal} alumnos.`,
  ].filter(Boolean) as string[];
  const cuando = disponibilidad(lab.horario, fechaActual());

  return (
    <div className="flex flex-col gap-4 text-sm text-saie-text">
      {/* 1. Lo que impide usarlo, solo si hay algo. */}
      {(avisos.length > 0 || pendientes.length > 0) && (
        <div className="flex flex-col gap-0.5">
          {avisos.map((a) => (
            <p key={a} className="m-0 font-semibold text-saie-warning-strong">
              {a}
            </p>
          ))}
          {pendientes.length > 0 && (
            <p className="m-0 flex flex-wrap items-baseline gap-x-3">
              <span className="font-semibold text-saie-warning-strong">
                {plural(pendientes.length, 'incidencia sin atender', 'incidencias sin atender')}:{' '}
                {[...new Set(pendientes.map((i) => TIPO_INCIDENCIA[i.tipo].toLowerCase()))].join(
                  ', ',
                )}
                .
              </span>
              {puedeEditar && (
                <Link
                  to={RUTAS.incidenciasAdmin}
                  className="font-semibold text-saie-primary underline-offset-2 hover:underline"
                >
                  Atender
                </Link>
              )}
            </p>
          )}
        </div>
      )}

      {/* 2. Qué tiene y cuándo se puede entrar. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Bloque rotulo="Software">
          {lab.software.length === 0 ? (
            <p className="m-0 text-saie-muted">Ningún programa registrado.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {lab.software.map((p) => (
                <li key={`${p.nombre}-${p.version ?? ''}`}>
                  {p.nombre}
                  {p.version && <span className="text-saie-muted"> {p.version}</span>}
                </li>
              ))}
            </ul>
          )}
        </Bloque>
        <Bloque rotulo={`Clases${lab.periodo ? ` · ${lab.periodo}` : ''}`}>
          {lab.horario.length === 0 ? (
            <p className="m-0">Sin clases en el periodo: libre para instalar o reparar.</p>
          ) : (
            <>
              <p className="m-0" title={cuando.titulo}>
                {cuando.hoy}
              </p>
              {cuando.libres && <p className="m-0 text-saie-muted">{cuando.libres}</p>}
            </>
          )}
        </Bloque>
      </div>
    </div>
  );
};

export default DetalleLaboratorio;
