import React, { useCallback, useMemo, useState } from 'react';
import PaginaDocente from '../../components/docente/PaginaDocente';
import SelectorSegmentado from '../../components/ui/SelectorSegmentado';
import type { OpcionSegmentada } from '../../components/ui/SelectorSegmentado';
import { EsqueletoCarga, EstadoVacio } from '../../components/estudiante/ElementosHorario';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO } from '../../components/ui/campos';
import { EstadoError } from '../../components/ui/EstadoError';
import { ICONOS } from '../../components/ui/iconos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { Drawer } from '../../components/ui/Drawer';
import { useCarga } from '../../hooks/useCarga';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import {
  CLAVE_HORARIO_DOCENTE,
  explorarEspacios,
  obtenerEstadoLaboratorio,
  obtenerHorarioEspacio,
  obtenerHorarioDocente,
} from '../../services/docente';
import type { DiaSemana, TipoEspacio } from '../../types/consulta';
import type { EspacioExploradorDTO, EstadoLaboratorioDocenteDTO } from '../../types/docente';
import { etiquetaTipoEspacio } from '../../utils/diccionarios';
import {
  agruparPorUbicacion,
  describirCambioLaboratorio,
  franjaInicial,
  laboratorioActual,
  laboratoriosDelDocente,
  type Franja,
} from '../../utils/docente';
import { formatearFechaCorta } from '../../utils/fechas';
import { DIAS_LECTIVOS, ETIQUETA_DIA, fechaActual, formatearRango } from '../../utils/horario';
import { plural } from '../../utils/texto';
import { formatearEspacio, nombrePabellon } from '../../utils/etiquetas';

type SeccionPantalla = 'explorar' | 'laboratorio';

const OPCIONES_SECCION: OpcionSegmentada<SeccionPantalla>[] = [
  { valor: 'explorar', etiqueta: 'Explorar espacios' },
  { valor: 'laboratorio', etiqueta: 'Mi laboratorio' },
];

const PISOS = [1, 2, 3];

/** Fila de un espacio del explorador; al pulsarla se abre su horario de la semana (DO-07). */
const FilaEspacio: React.FC<{ e: EspacioExploradorDTO; onAbrir: () => void }> = ({
  e,
  onAbrir,
}) => (
  <li>
    <button
      type="button"
      onClick={onAbrir}
      className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-saie-divider bg-white p-4 text-left hover:bg-saie-primary/5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-saie-primary"
    >
      <span className="min-w-0">
        <span className="block text-base font-bold">{formatearEspacio(e)}</span>
        <span className="block text-sm text-saie-muted">{etiquetaTipoEspacio(e.tipo)}</span>
        <span className="sr-only">Ver su horario de la semana</span>
      </span>
      <span className="flex flex-wrap items-center gap-3">
        <span className="text-sm tabular-nums">
          <strong className="font-semibold">{e.capacidadReal}</strong>
          {e.tipo === 'LABORATORIO' && e.capacidadReal !== e.aforoNominal
            ? ` de ${e.aforoNominal} puestos`
            : ' puestos'}
        </span>
        <BadgeEstado tono={e.disponible ? 'exito' : 'peligro'}>
          {e.disponible ? 'Disponible' : 'Ocupado'}
        </BadgeEstado>
        {e.libreDesde && (
          <span className="text-sm text-saie-muted">Libre desde las {e.libreDesde}</span>
        )}
      </span>
    </button>
  </li>
);

/** DO-07: las horas ocupadas de un espacio, día por día. */
const HorarioDeEspacio: React.FC<{ espacioId: string }> = ({ espacioId }) => {
  const cargar = useCallback(() => obtenerHorarioEspacio(espacioId), [espacioId]);
  const { datos, error, recargar } = useCarga(cargar, {
    clave: `docente:espacio-horario:${espacioId}`,
  });
  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />;
  if (!datos || datos.espacio.id !== espacioId) {
    return <EsqueletoCarga texto="Cargando su horario…" />;
  }
  return (
    <dl className="m-0 flex flex-col gap-3">
      {DIAS_LECTIVOS.map((d) => {
        const ocupado = datos.ocupado.filter((f) => f.diaSemana === d);
        return (
          <div key={d} className="rounded-xl border border-saie-divider p-3">
            <dt className="text-sm font-bold">{ETIQUETA_DIA[d]}</dt>
            <dd className="m-0 text-sm">
              {ocupado.length === 0 ? (
                <span className="text-saie-muted">Libre todo el día</span>
              ) : (
                <>
                  Ocupado: {ocupado.map((f) => formatearRango(f.horaInicio, f.horaFin)).join(', ')}
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
};

/** Explorador de aulas y laboratorios con su disponibilidad en una franja (Issue 7.9). */
const ExploradorEspacios: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const [tipo, setTipo] = useState<'TODOS' | TipoEspacio>('TODOS');
  const [piso, setPiso] = useState('TODOS');
  const [capacidad, setCapacidad] = useState('');
  const [soloDisponibles, setSoloDisponibles] = useState(false);
  const [enOtraFranja, setEnOtraFranja] = useState(false);
  // AC-14: «otro día u hora» parte de hoy y de la clase en curso o siguiente.
  const horario = useCarga(obtenerHorarioDocente, { clave: CLAVE_HORARIO_DOCENTE });
  const [elegida, setElegida] = useState<Franja | null>(null);
  const [abierto, setAbierto] = useState<EspacioExploradorDTO | null>(null);
  const { dia, horaInicio, horaFin } =
    elegida ?? franjaInicial(horario.datos ?? null, ahora ?? fechaActual());
  const cambiarFranja = (cambio: Partial<Franja>) =>
    setElegida({ dia, horaInicio, horaFin, ...cambio });
  const capacidadDiferida = useValorDiferido(capacidad);

  const franjaValida = !enOtraFranja || horaInicio < horaFin;
  const capacidadMinima = /^\d+$/.test(capacidadDiferida) ? Number(capacidadDiferida) : undefined;

  const cargar = useCallback(
    () =>
      explorarEspacios({
        tipo: tipo === 'TODOS' ? undefined : tipo,
        piso: piso === 'TODOS' ? undefined : Number(piso),
        capacidadMinima,
        soloDisponibles,
        ...(enOtraFranja ? { dia, horaInicio, horaFin } : {}),
      }),
    [tipo, piso, capacidadMinima, soloDisponibles, enOtraFranja, dia, horaInicio, horaFin],
  );
  const { datos, cargando, error, recargar } = useCarga(cargar, {
    clave: `docente:explorador:${tipo}|${piso}|${capacidadMinima ?? ''}|${soloDisponibles}|${
      enOtraFranja ? `${dia}|${horaInicio}|${horaFin}` : 'ahora'
    }`,
    habilitado: franjaValida,
  });

  const espacios = datos?.espacios ?? [];

  // El vacío solo con datos cargados: si la carga falló, ya lo explica EstadoError (Issue 7.16).
  const renderLista = (): React.ReactNode => {
    if (cargando && !datos) return <EsqueletoCarga texto="Buscando espacios…" />;
    if (!datos) return null;
    if (espacios.length === 0) {
      return (
        <EstadoVacio
          titulo="Sin espacios que coincidan"
          icono={ICONOS.edificio}
          descripcion="Prueba con otro tipo, piso o franja horaria."
        />
      );
    }
    return (
      <ul className="m-0 flex list-none flex-col gap-5 p-0" aria-label="Espacios encontrados">
        {agruparPorUbicacion(espacios).map((grupo) => (
          <li key={grupo.clave} className="flex flex-col gap-3">
            <h3 className="m-0 text-sm font-bold text-saie-muted">
              {nombrePabellon(grupo.pabellon)} · Piso {grupo.piso}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {grupo.espacios.map((e) => (
                <FilaEspacio key={e.id} e={e} onAbrir={() => setAbierto(e)} />
              ))}
            </ul>
          </li>
        ))}
      </ul>
    );
  };
  const disponibles = espacios.filter((e) => e.disponible).length;

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Filtros del explorador" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Campo etiqueta="Tipo de espacio">
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as 'TODOS' | TipoEspacio)}
              className={CLASE_CAMPO}
            >
              <option value="TODOS">Todos</option>
              <option value="AULA_TEORICA">Aulas teóricas</option>
              <option value="LABORATORIO">Laboratorios</option>
            </select>
          </Campo>
          <Campo etiqueta="Piso">
            <select value={piso} onChange={(e) => setPiso(e.target.value)} className={CLASE_CAMPO}>
              <option value="TODOS">Todos</option>
              {PISOS.map((p) => (
                <option key={p} value={String(p)}>
                  Piso {p}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Capacidad mínima">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Ej. 30"
              value={capacidad}
              onChange={(e) => setCapacidad(e.target.value)}
              className={CLASE_CAMPO}
            />
          </Campo>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-6 w-6 accent-saie-primary"
              checked={soloDisponibles}
              onChange={(e) => setSoloDisponibles(e.target.checked)}
            />
            {enOtraFranja ? 'Solo libres en esa franja' : 'Solo libres ahora'}
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-6 w-6 accent-saie-primary"
              checked={enOtraFranja}
              onChange={(e) => setEnOtraFranja(e.target.checked)}
            />
            Consultar otro día u hora
          </label>
        </div>
        {enOtraFranja && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Campo etiqueta="Día">
              <select
                value={dia}
                onChange={(e) => cambiarFranja({ dia: e.target.value as DiaSemana })}
                className={CLASE_CAMPO}
              >
                {DIAS_LECTIVOS.map((d) => (
                  <option key={d} value={d}>
                    {ETIQUETA_DIA[d]}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Desde">
              <input
                type="time"
                value={horaInicio}
                onChange={(e) => cambiarFranja({ horaInicio: e.target.value })}
                className={CLASE_CAMPO}
              />
            </Campo>
            <Campo etiqueta="Hasta">
              <input
                type="time"
                value={horaFin}
                onChange={(e) => cambiarFranja({ horaFin: e.target.value })}
                aria-invalid={!franjaValida || undefined}
                aria-describedby={!franjaValida ? 'error-franja' : undefined}
                className={CLASE_CAMPO}
              />
            </Campo>
          </div>
        )}
        {!franjaValida && (
          <p id="error-franja" role="alert" className="m-0 text-sm text-saie-danger-strong">
            La hora de fin debe ser posterior a la de inicio.
          </p>
        )}
        {datos && (
          <p className="m-0 text-sm text-saie-muted" aria-live="polite">
            {plural(espacios.length, 'espacio', 'espacios')} ·{' '}
            <strong className="text-saie-text">{disponibles} disponibles</strong>{' '}
            {enOtraFranja
              ? `el ${ETIQUETA_DIA[datos.franja.diaSemana].toLowerCase()} de ${formatearRango(
                  datos.franja.horaInicio,
                  datos.franja.horaFin,
                )}`
              : 'en este momento'}
          </p>
        )}
      </section>

      {error && <EstadoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null}>{renderLista()}</ZonaActualizable>

      <Drawer
        abierto={abierto !== null}
        onCerrar={() => setAbierto(null)}
        titulo={abierto ? formatearEspacio(abierto, 'largo') : ''}
        subtitulo="Horario de la semana"
        tamano="sm"
      >
        {abierto && <HorarioDeEspacio espacioId={abierto.id} />}
      </Drawer>
    </div>
  );
};

/** Estado de equipos y software de un laboratorio del docente (Issue 7.9 con Issue 7.4). */
const DetalleLaboratorio: React.FC<{ estado: EstadoLaboratorioDocenteDTO }> = ({ estado }) => {
  const { laboratorio: lab, cursos, historial } = estado;
  const cifras = [
    { valor: lab.pcsOperativas, etiqueta: 'PCs operativas', tono: 'text-saie-success-strong' },
    {
      valor: lab.pcsMalogradas,
      etiqueta: 'PCs inoperativas',
      tono: lab.pcsMalogradas ? 'text-saie-danger-strong' : 'text-saie-text',
    },
    { valor: lab.aforoNominal, etiqueta: 'Puestos en total', tono: 'text-saie-text' },
  ];
  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0" aria-label="Estado de los equipos">
        {cifras.map((c) => (
          <li
            key={c.etiqueta}
            className="flex flex-col gap-1 rounded-xl border border-saie-divider bg-white p-4"
          >
            <span className={`text-2xl font-bold tabular-nums ${c.tono}`}>{c.valor}</span>
            <span className="text-sm text-saie-muted">{c.etiqueta}</span>
          </li>
        ))}
      </ul>

      <section
        aria-labelledby="titulo-software"
        className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4"
      >
        <h3 id="titulo-software" className="m-0 text-base font-bold">
          Software instalado
        </h3>
        {lab.softwareInstalado.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">No hay software registrado.</p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {lab.softwareInstalado.map((s) => (
              <li
                key={s.id}
                className="rounded-full border border-saie-divider bg-saie-canvas px-3 py-1 text-sm"
              >
                {s.nombre} {s.version}
              </li>
            ))}
          </ul>
        )}
      </section>

      {cursos.length > 0 && (
        <section aria-labelledby="titulo-cursos-lab" className="flex flex-col gap-2">
          <h3 id="titulo-cursos-lab" className="m-0 text-base font-bold">
            ¿Tiene lo que piden tus cursos?
          </h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {cursos.map((c) => (
              <li
                key={c.asignacionId}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-saie-divider bg-white p-4"
              >
                <div className="min-w-0">
                  <p className="m-0 font-semibold">
                    {c.codigoCurso} · Sección {c.codigoSeccion}
                  </p>
                  <p className="m-0 text-sm text-saie-muted">{c.nombreCurso}</p>
                  {!c.cumple && c.softwareFaltante.length > 0 && (
                    <p className="m-0 mt-1 text-sm text-saie-danger-strong">
                      Falta: {c.softwareFaltante.join(', ')}
                    </p>
                  )}
                </div>
                {/* DO-08: sin requisitos no hay nada «completo» que anunciar. */}
                {c.softwareRequerido.length === 0 ? (
                  <BadgeEstado tono="neutro">Tu curso no pide software</BadgeEstado>
                ) : (
                  <BadgeEstado tono={c.cumple ? 'exito' : 'peligro'}>
                    {c.cumple ? 'Software completo' : 'Falta software'}
                  </BadgeEstado>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {historial.length > 0 && (
        <section aria-labelledby="titulo-historial-lab" className="flex flex-col gap-2">
          <h3 id="titulo-historial-lab" className="m-0 text-base font-bold">
            Cambios recientes
          </h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {historial.slice(0, 5).map((h, i) => (
              <li key={`${h.fechaCambio}-${i}`} className="flex flex-wrap gap-x-2">
                <span className="text-saie-muted tabular-nums">
                  {formatearFechaCorta(h.fechaCambio)}
                </span>
                <span>{describirCambioLaboratorio(h)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

/** Pestaña «Mi laboratorio»: solo los laboratorios donde el docente tiene clase. */
const MiLaboratorio: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const horario = useCarga(obtenerHorarioDocente, { clave: CLAVE_HORARIO_DOCENTE });
  const asignaciones = horario.datos?.asignacionesActivas;
  const laboratorios = useMemo(() => laboratoriosDelDocente(asignaciones ?? []), [asignaciones]);
  const [elegido, setElegido] = useState<string | null>(null);
  const actualPorHorario = horario.datos
    ? laboratorioActual(horario.datos, ahora ?? fechaActual())
    : null;
  const labId = elegido ?? actualPorHorario ?? laboratorios[0]?.id ?? null;

  const cargar = useCallback(() => obtenerEstadoLaboratorio(labId ?? ''), [labId]);
  const estado = useCarga(cargar, {
    clave: `docente:laboratorio:${labId ?? ''}`,
    habilitado: labId !== null,
  });

  if (horario.cargando && !horario.datos) return <EsqueletoCarga texto="Cargando tus clases…" />;
  if (horario.error) {
    return <EstadoError mensaje={horario.error} onReintentar={horario.recargar} />;
  }
  if (laboratorios.length === 0) {
    return (
      <EstadoVacio
        titulo="No tienes clases en laboratorio"
        icono={ICONOS.monitor}
        descripcion="Cuando una de tus secciones tenga un laboratorio asignado, verás aquí el estado de sus equipos."
      />
    );
  }

  const actual = laboratorios.find((l) => l.id === labId);
  return (
    <div className="flex flex-col gap-4">
      {laboratorios.length > 1 ? (
        <Campo etiqueta="Laboratorio" className="flex max-w-sm flex-col gap-1">
          <select
            value={labId ?? ''}
            onChange={(e) => setElegido(e.target.value)}
            className={CLASE_CAMPO}
          >
            {laboratorios.map((l) => (
              <option key={l.id} value={l.id}>
                {formatearEspacio(l, 'largo')}
              </option>
            ))}
          </select>
        </Campo>
      ) : (
        actual && (
          <p className="m-0 text-base">
            <strong className="font-semibold">{formatearEspacio(actual, 'largo')}</strong>
          </p>
        )
      )}
      {actual && (
        <p className="m-0 text-sm text-saie-muted">Tus clases aquí: {actual.cursos.join(', ')}</p>
      )}

      {estado.error && <EstadoError mensaje={estado.error} onReintentar={estado.recargar} />}
      {estado.cargando && !estado.datos ? (
        <EsqueletoCarga texto="Consultando los equipos…" />
      ) : (
        estado.datos && <DetalleLaboratorio estado={estado.datos} />
      )}
    </div>
  );
};

/**
 * Espacios y equipos del docente (Issue 7.9), con datos reales (Issue 7.12): el explorador de
 * disponibilidad del campus y el estado de los equipos de sus laboratorios.
 */
export const EspaciosDocentePage: React.FC<{ ahora?: Date }> = ({ ahora }) => {
  const [seccion, setSeccion] = useState<SeccionPantalla>('explorar');
  return (
    <PaginaDocente
      titulo="Explorar espacios y equipos"
      descripcion="Busca aulas y laboratorios libres y revisa tu laboratorio antes de clase."
    >
      <SelectorSegmentado
        opciones={OPCIONES_SECCION}
        valor={seccion}
        onCambiar={setSeccion}
        etiquetaGrupo="Secciones de la pantalla"
        idBase="espacios-docente"
        className="self-start"
      />
      <section
        role="tabpanel"
        id={idPanelPestana('espacios-docente', seccion)}
        aria-labelledby={idPestana('espacios-docente', seccion)}
      >
        <h2 className="sr-only">
          {seccion === 'explorar' ? 'Explorador de espacios' : 'Estado de mi laboratorio'}
        </h2>
        {seccion === 'explorar' ? (
          <ExploradorEspacios ahora={ahora} />
        ) : (
          <MiLaboratorio ahora={ahora} />
        )}
      </section>
    </PaginaDocente>
  );
};

export default EspaciosDocentePage;
