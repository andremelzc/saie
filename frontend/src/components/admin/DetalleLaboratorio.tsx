import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useCarga } from '../../hooks/useCarga';
import { obtenerDetalleLaboratorio } from '../../services/admin';
import { RUTAS } from '../../config/rutas';
import { BotonEnlace } from '../ui/BotonEnlace';
import { CLASE_PIE_DRAWER } from '../ui/Drawer';
import { BadgeEstado } from '../ui/BadgeEstado';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { EstadoError } from '../ui/EstadoError';
import type { DetalleLaboratorioDTO } from '../../types/admin';
import type { CategoriaSoftware } from '../../types/solicitudesSoftware';
import { ETIQUETA_DIA, formatearRango } from '../../utils/horario';
import { formatearDiaMes } from '../../utils/fechas';
import { formatearNombre, formatearSeccion, plural } from '../../utils/etiquetas';
import { etiquetaCategoria } from '../../utils/solicitudes';

const TIPO_INCIDENCIA: Record<DetalleLaboratorioDTO['incidencias'][number]['tipo'], string> = {
  EQUIPO_NO_OPERATIVO: 'Equipo que no funciona',
  SOFTWARE_FALTANTE: 'Falta software',
  OTRO: 'Otro problema',
};

/** El historial de software guarda la lista anterior y la nueva: aquí se dice qué cambió. */
function fraseCambio(h: DetalleLaboratorioDTO['historial'][number]): string {
  if (h.campo === 'PCS_MALOGRADAS') {
    return `PCs fuera de servicio: ${h.valorAnterior ?? '0'} → ${h.valorNuevo}`;
  }
  const leer = (v: string | null): string[] => {
    try {
      const lista: unknown = v ? JSON.parse(v) : [];
      return Array.isArray(lista) ? lista.map(String) : [];
    } catch {
      return [];
    }
  };
  const antes = leer(h.valorAnterior);
  const despues = leer(h.valorNuevo);
  const agregados = despues.filter((s) => !antes.includes(s));
  const quitados = antes.filter((s) => !despues.includes(s));
  const partes = [
    agregados.length > 0 && `se instaló ${agregados.join(', ')}`,
    quitados.length > 0 && `se quitó ${quitados.join(', ')}`,
  ].filter(Boolean);
  return partes.length > 0 ? `Software: ${partes.join('; ')}` : 'Software revisado, sin cambios';
}

const Bloque: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <section className="flex flex-col gap-2">
    <h3 className="m-0 text-base font-bold">{titulo}</h3>
    {children}
  </section>
);

/**
 * J-11: todo lo de un laboratorio sin salir de la pantalla: PCs, cuándo está libre en la semana,
 * qué software tiene, sus incidencias y los últimos cambios. Jefatura lo edita desde aquí (J-15).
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
  if (!lab) return <EsqueletoCarga texto="Cargando el laboratorio…" />;

  const fuera = lab.pcsMalogradas ?? 0;
  const dias = [...new Set(lab.horario.map((c) => c.diaSemana))];
  const porCategoria = new Map<string, DetalleLaboratorioDTO['software']>();
  for (const s of lab.software) {
    porCategoria.set(s.categoria, [...(porCategoria.get(s.categoria) ?? []), s]);
  }
  const pendientes = lab.incidencias.filter((i) => i.estado === 'PENDIENTE');
  const cerradas = lab.incidencias.filter((i) => i.estado !== 'PENDIENTE');

  return (
    <div className="flex flex-col gap-6">
      <Bloque titulo="PCs">
        <p className="m-0 text-sm">
          <strong className="tabular-nums">{lab.aforoNominal}</strong> PCs
          {fuera > 0 ? (
            <span className="font-semibold text-saie-warning-strong">
              {' '}
              · {fuera} fuera de servicio · aforo real {lab.aforoReal}
            </span>
          ) : (
            ' · todas en servicio'
          )}
          {!lab.habilitado && lab.asignable && (
            <span className="font-semibold text-saie-danger-strong">
              {' '}
              · laboratorio fuera de servicio
            </span>
          )}
        </p>
        {!lab.asignable && (
          <p className="m-0 text-sm text-saie-muted">No recibe clases: el motor no lo asigna.</p>
        )}
      </Bloque>

      <Bloque titulo={`Clases de la semana${lab.periodo ? ` · ${lab.periodo}` : ''}`}>
        {lab.horario.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">
            No tiene clases esta semana: está libre para instalar o dar mantenimiento.
          </p>
        ) : (
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {dias.map((dia) => (
              <div key={dia} className="flex flex-col gap-1">
                <dt className="font-semibold">{ETIQUETA_DIA[dia]}</dt>
                {lab.horario
                  .filter((c) => c.diaSemana === dia)
                  .map((c) => (
                    <dd key={`${c.seccionId}-${c.horaInicio}`} className="m-0 text-saie-text">
                      <span className="tabular-nums">
                        {formatearRango(c.horaInicio, c.horaFin)}
                      </span>{' '}
                      ·{' '}
                      {formatearSeccion({
                        nombreCurso: c.nombreCurso,
                        codigoSeccion: c.codigoSeccion,
                        tipoEspacioRequerido: 'LABORATORIO',
                      })}{' '}
                      · {c.docente ? formatearNombre(c.docente) : 'Docente por asignar'} ·{' '}
                      {plural(c.alumnos, 'alumno')}
                    </dd>
                  ))}
              </div>
            ))}
          </dl>
        )}
      </Bloque>

      <Bloque titulo={`Software (${lab.software.length})`}>
        {lab.software.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">No tiene programas registrados.</p>
        ) : (
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {[...porCategoria.entries()].map(([categoria, programas]) => (
              <div key={categoria}>
                <dt className="font-semibold">
                  {etiquetaCategoria(categoria as CategoriaSoftware)}
                </dt>
                <dd className="m-0 text-saie-text">
                  {programas
                    .map((p) => `${p.nombre}${p.version ? ` ${p.version}` : ''}`)
                    .join(', ')}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Bloque>

      <Bloque titulo="Incidencias">
        {lab.incidencias.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">
            Nadie reportó problemas en este laboratorio.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            {[...pendientes, ...cerradas].map((i) => (
              <li key={i.id} className="flex flex-col gap-1 rounded-lg bg-saie-canvas px-3 py-2">
                <span className="flex flex-wrap items-center gap-2">
                  <strong>{TIPO_INCIDENCIA[i.tipo]}</strong>
                  <BadgeEstado tono={i.estado === 'PENDIENTE' ? 'advertencia' : 'neutro'}>
                    {i.estado === 'PENDIENTE'
                      ? 'Pendiente'
                      : i.estado === 'RESUELTA'
                        ? 'Resuelta'
                        : 'Descartada'}
                  </BadgeEstado>
                </span>
                <span className="text-saie-text">{i.descripcion}</span>
                <span className="text-saie-muted">
                  {formatearNombre(i.docente)} · {formatearDiaMes(i.fechaReporte)} ·{' '}
                  {i.identificadorSeguimiento}
                </span>
              </li>
            ))}
          </ul>
        )}
        {pendientes.length > 0 && puedeEditar && (
          <Link
            to={RUTAS.incidenciasAdmin}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-saie-primary"
          >
            Atender en Incidencias
          </Link>
        )}
      </Bloque>

      <Bloque titulo="Últimos cambios">
        {lab.historial.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">Todavía no se registraron cambios.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {lab.historial.map((h) => (
              <li key={h.id}>
                {fraseCambio(h)}{' '}
                <span className="text-saie-muted">
                  · {h.quien} · {formatearDiaMes(h.fecha)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Bloque>

      {puedeEditar && lab.asignable && (
        <div className={CLASE_PIE_DRAWER}>
          <BotonEnlace to={`${RUTAS.cambioLaboratorio}?lab=${encodeURIComponent(lab.id)}`}>
            Editar software y PCs
          </BotonEnlace>
        </div>
      )}
    </div>
  );
};

export default DetalleLaboratorio;
