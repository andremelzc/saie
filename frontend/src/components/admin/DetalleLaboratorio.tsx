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
import { BloqueProblema, DatosClave, PieDetalle, SeccionDetalle } from './detalle/PiezasDetalle';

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

/** Une palabras con comas y una “y” final: lunes, martes y sábado. */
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

/**
 * J-11: lo que Jefatura necesita de un laboratorio y la fila no dice, en el orden en que se lee:
 * 1. Lo que hay que atender (fuera de servicio, PCs malogradas, incidencias, alertas), solo si hay.
 * 2. Su ficha: qué clase tiene ahora, cuántas PCs sirven y qué días está libre para entrar.
 * 3. El software instalado, como etiquetas.
 * 4. Las acciones, al pie.
 * El horario completo está en el Mapa y en Reportes; los cambios, en Historial.
 */
export const DetalleLaboratorio: React.FC<{
  laboratorioId: string;
  puedeEditar: boolean;
  /** La clase de ahora (la trae la fila): curso y, debajo, docente y hasta qué hora. */
  ahora?: { clase: string; detalle: string } | null;
  /** Las alertas pendientes: qué pasa, corto, y las secciones a las que afecta. */
  alertas?: { titulo: string; secciones: string[] }[];
  /** Las acciones del pie (“No disponible un día”, “Editar laboratorio”). */
  acciones?: React.ReactNode;
}> = ({ laboratorioId, puedeEditar, ahora, alertas = [], acciones }) => {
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
  const tiposPendientes = [
    ...new Set(pendientes.map((i) => TIPO_INCIDENCIA[i.tipo].toLowerCase())),
  ];
  const porAtender: React.ReactNode[] = [
    !lab.habilitado && lab.asignable && 'Está fuera de servicio: no recibe clases.',
    !lab.asignable && 'No recibe clases: el motor no lo asigna.',
    fuera > 0 &&
      `${plural(fuera, 'PC fuera de servicio', 'PCs fuera de servicio')}: entran ${lab.aforoReal} alumnos.`,
    pendientes.length > 0 && (
      <>
        {plural(pendientes.length, 'incidencia sin atender', 'incidencias sin atender')} (
        {tiposPendientes.join(', ')}).
        {puedeEditar && (
          <>
            {' '}
            <Link
              to={RUTAS.incidenciasAdmin}
              className="font-semibold text-saie-primary underline-offset-2 hover:underline"
            >
              Atender
            </Link>
          </>
        )}
      </>
    ),
    ...alertas.map((a) => (
      <>
        {a.titulo}
        {a.secciones.length > 0 && (
          <ul className="m-0 mt-0.5 flex list-none flex-col p-0 text-saie-muted">
            {/* Las primeras tres; el resto se cuenta (la lista completa está en Pendientes). */}
            {a.secciones.slice(0, 3).map((x) => (
              <li key={x}>{x}</li>
            ))}
            {a.secciones.length > 3 && <li>y {a.secciones.length - 3} más</li>}
          </ul>
        )}
      </>
    )),
  ].filter(Boolean);
  const cuando = disponibilidad(lab.horario, fechaActual());

  return (
    <div className="flex flex-col gap-5 text-sm text-saie-text">
      {/* 1. Lo que hay que atender, solo si hay algo. */}
      {porAtender.length > 0 && (
        <BloqueProblema
          tono="advertencia"
          titulo={
            porAtender.length === 1 ? 'Por atender' : `${porAtender.length} cosas por atender`
          }
        >
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {porAtender.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </BloqueProblema>
      )}

      {/* 2. Su ficha. */}
      <DatosClave
        datos={[
          {
            etiqueta: 'Ahora',
            valor: ahora ? (
              <span className="flex flex-col">
                <span className="font-semibold">{ahora.clase}</span>
                <span className="text-saie-muted">{ahora.detalle}</span>
              </span>
            ) : lab.horario.length === 0 ? (
              'Libre: no tiene clases en el periodo.'
            ) : (
              <span title={cuando.titulo}>{cuando.hoy}</span>
            ),
          },
          {
            etiqueta: 'PCs operativas',
            valor: (
              <span className={fuera > 0 ? 'font-semibold text-saie-warning-strong' : ''}>
                {lab.aforoReal} de {lab.aforoNominal}
                {fuera > 0 && ` · ${plural(fuera, 'malograda', 'malogradas')}`}
              </span>
            ),
          },
          lab.horario.length > 0 &&
            Boolean(cuando.libres) && {
              etiqueta: 'Para entrar',
              valor: cuando.libres,
            },
        ]}
      />

      {/* 3. El software instalado. */}
      <SeccionDetalle
        titulo={`Software instalado (${plural(lab.software.length, 'programa', 'programas')})`}
      >
        {lab.software.length === 0 ? (
          <p className="m-0 text-saie-muted">Ningún programa registrado.</p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {lab.software.map((p) => (
              <li
                key={`${p.nombre}-${p.version ?? ''}`}
                className="rounded-lg border border-saie-divider bg-white px-2.5 py-1"
              >
                {p.nombre}
                {p.version && <span className="text-saie-muted"> {p.version}</span>}
              </li>
            ))}
          </ul>
        )}
      </SeccionDetalle>

      {/* 4. Las acciones. */}
      {acciones && <PieDetalle>{acciones}</PieDetalle>}
    </div>
  );
};

export default DetalleLaboratorio;
