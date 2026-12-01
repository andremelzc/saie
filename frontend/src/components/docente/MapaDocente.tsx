import React, { useCallback, useMemo, useState } from 'react';
import VistaMapa from '../mapa2d/VistaMapa';
import { ZonaActualizable } from '../ui/ZonaActualizable';
import { useMapaEnUrl } from '../../hooks/useMapaEnUrl';
import type { EspacioMapa2D } from '../mapa2d/etiquetas';
import { estadoDeEspacio } from '../mapa2d/etiquetas';
import PantallaMapa from '../ruta/PantallaMapa';
import type { RutaReferencia } from '../ruta/tipos';
import { Modal } from '../ui/Modal';
import { BadgeEstado } from '../ui/BadgeEstado';
import { EstadoError } from '../ui/EstadoError';
import { useCarga } from '../../hooks/useCarga';
import { useOcupacionMapa } from '../../hooks/useOcupacionMapa';
import { obtenerAccesibilidadDocente } from '../../services/accesibilidad';
import {
  CLAVE_HORARIO_DOCENTE,
  obtenerFichaEspacio,
  obtenerHorarioDocente,
  obtenerMapaOcupacionDocente,
} from '../../services/docente';
import { CLAVE_ACCESIBILIDAD_DOCENTE } from '../../services/solicitudesDocente';
import type { HorarioConsultaDTO } from '../../types/consulta';
import type { HorarioDocenteDTO } from '../../types/docente';
import type { CursoMatriculadoDTO } from '../../types/horario';
import { etiquetaCategoria } from '../../utils/solicitudes';
import type { CategoriaSoftware } from '../../types/solicitudesSoftware';
import {
  aMinutos,
  diaDeFecha,
  fechaActual,
  minutosDeFecha,
  minutosDesdeHoy,
} from '../../utils/horario';
import { nombreEspacio } from '../../utils/etiquetas';
import { rutaAEspacios } from '../../utils/horarioConsulta';
import { plural } from '../../utils/texto';

const MINUTOS_SEMANA = 7 * 24 * 60;

/** La franja de la sección que toca ahora o la siguiente, contando desde este minuto. */
function proximaFranja(horarios: HorarioConsultaDTO[], ahora: Date): HorarioConsultaDTO | null {
  const hoy = diaDeFecha(ahora);
  const minuto = minutosDeFecha(ahora);
  let mejor: { franja: HorarioConsultaDTO; falta: number } | null = null;
  for (const h of horarios) {
    let falta = minutosDesdeHoy(h, hoy) - minuto;
    // Si ya terminó esta semana, la próxima vez es la semana que viene.
    if (falta + (aMinutos(h.horaFin) - aMinutos(h.horaInicio)) <= 0) falta += MINUTOS_SEMANA;
    if (!mejor || falta < mejor.falta) mejor = { franja: h, falta };
  }
  return mejor?.franja ?? null;
}

/** Las secciones del docente con la forma de “mis cursos” del alumno (destinos del mapa). */
function cursosDelDocente(horario: HorarioDocenteDTO, ahora: Date): CursoMatriculadoDTO[] {
  return horario.asignacionesActivas.map((a) => {
    const proxima = proximaFranja(a.horarios, ahora);
    return {
      asignacionId: a.asignacionId,
      codigoCurso: a.codigoCurso,
      nombreCurso: a.nombreCurso,
      codigoSeccion: a.codigoSeccion,
      periodo: horario.periodo ?? '',
      docenteNombre: null,
      horarios: a.horarios,
      estadoAsignacion: 'VIGENTE',
      espacios: a.espacios,
      proximaSesion: proxima ? { ...proxima, espacios: a.espacios } : null,
    };
  });
}

/** El docente no tiene la ruta del servidor: se arma en el navegador, hacia el aula de la clase. */
const rutaDeCurso = (c: CursoMatriculadoDTO): Promise<RutaReferencia> =>
  Promise.resolve({ ...rutaAEspacios(c.espacios), asignacionId: c.asignacionId ?? undefined });

const CLASE_ROTULO = 'm-0 text-xs font-bold uppercase tracking-wider text-saie-muted';

/** La ficha de un espacio del plano: estado en la franja, aforo y, si es laboratorio, su software. */
const FichaEspacio: React.FC<{ espacio: EspacioMapa2D }> = ({ espacio }) => {
  const pedir = useCallback(
    () => obtenerFichaEspacio(espacio.espacioId as string),
    [espacio.espacioId],
  );
  const ficha = useCarga(pedir, {
    clave: `docente:ficha-espacio:${espacio.espacioId}`,
    habilitado: Boolean(espacio.espacioId),
  });
  const libre = espacio.estado === 'DISPONIBLE';
  const datos = ficha.datos;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <span className="self-start">
          <BadgeEstado tono={libre ? 'exito' : 'peligro'}>{estadoDeEspacio(espacio)}</BadgeEstado>
        </span>
        {!libre && espacio.detalle && (
          <p className="m-0 text-sm text-saie-text">
            <span className="text-saie-muted">Clase: </span>
            {espacio.detalle}
          </p>
        )}
      </div>

      {ficha.error ? (
        <EstadoError mensaje={ficha.error} onReintentar={ficha.recargar} />
      ) : !datos ? (
        <div role="status" aria-label="Cargando la ficha" className="flex flex-col gap-2">
          <span className="saie-esqueleto block h-16 rounded-xl" />
          <span className="saie-esqueleto block h-24 rounded-xl" />
        </div>
      ) : (
        <>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
            <li className="flex flex-col rounded-xl bg-saie-canvas px-3 py-2.5">
              <span className="text-xl font-bold tabular-nums text-saie-text">
                {datos.aforoNominal}
              </span>
              <span className="text-sm text-saie-muted">de aforo</span>
            </li>
            {datos.tipo === 'LABORATORIO' && (
              <li className="flex flex-col rounded-xl bg-saie-canvas px-3 py-2.5">
                <span className="text-xl font-bold tabular-nums text-saie-text">
                  {datos.capacidadReal}
                </span>
                <span className="text-sm text-saie-muted">
                  {datos.capacidadReal === 1 ? 'PC operativa' : 'PCs operativas'}
                  {datos.pcsMalogradas ? ` · ${datos.pcsMalogradas} malogradas` : ''}
                </span>
              </li>
            )}
            <li className="flex flex-col rounded-xl bg-saie-canvas px-3 py-2.5">
              <span className="text-xl font-bold tabular-nums text-saie-text">{datos.piso}</span>
              <span className="text-sm text-saie-muted">piso · {datos.pabellon}</span>
            </li>
          </ul>

          {datos.descripcionUso && (
            <p className="m-0 text-sm text-saie-text">{datos.descripcionUso}</p>
          )}

          {datos.tipo === 'LABORATORIO' && (
            <section className="flex flex-col gap-2">
              <h3 className={CLASE_ROTULO}>
                Software instalado ({plural(datos.software.length, 'programa', 'programas')})
              </h3>
              {datos.software.length === 0 ? (
                <p className="m-0 text-sm text-saie-muted">
                  No hay programas registrados en este laboratorio.
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                  {datos.software.map((s) => (
                    <li
                      key={`${s.nombre}-${s.version}`}
                      title={etiquetaCategoria(s.categoria as CategoriaSoftware)}
                      className="rounded-lg border border-saie-divider bg-white px-2.5 py-1 text-sm text-saie-text"
                    >
                      {s.nombre}
                      {s.version && <span className="text-saie-muted"> {s.version}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};

/** La ficha de un espacio en un modal (encima incluso del mapa a pantalla completa). */
const ModalEspacio: React.FC<{ espacio: EspacioMapa2D | null; onCerrar: () => void }> = ({
  espacio,
  onCerrar,
}) => (
  <Modal
    abierto={espacio !== null}
    onCerrar={onCerrar}
    titulo={espacio ? nombreEspacio(espacio.nombre ?? espacio.id) : ''}
    subtitulo={espacio?.tipo === 'LABORATORIO' ? 'Laboratorio' : 'Aula teórica'}
    tamano="corto"
    sobreMapa
  >
    {espacio && <FichaEspacio espacio={espacio} />}
  </Modal>
);

const ESQUELETO_MAPA = (
  <div role="status" aria-busy="true" className="flex flex-col gap-3">
    <span className="sr-only">Cargando el mapa…</span>
    <div aria-hidden="true" className="flex flex-col gap-3">
      <span className="saie-esqueleto block h-11 w-64 rounded-lg" />
      <span className="saie-esqueleto block h-28 rounded-xl border border-saie-divider" />
      <span className="saie-esqueleto block h-96 rounded-xl border border-saie-divider" />
    </div>
  </div>
);

/**
 * “Explorar”: el plano con la ocupación, sin ruta. Cada aula y laboratorio sale libre u ocupado
 * ahora o en el día y las horas que se elijan; al tocar uno se abre su ficha (aforo, equipos y
 * software). La vista, el piso, el espacio y la franja viajan en la URL.
 */
export const ExplorarMapaDocente: React.FC = () => {
  const url = useMapaEnUrl();
  const { datos, cargando, error, recargar } = useOcupacionMapa(
    obtenerMapaOcupacionDocente,
    'docente',
    url.franja,
  );
  const espacios = datos?.espacios;
  if (!espacios) {
    return error ? <EstadoError mensaje={error} onReintentar={recargar} /> : ESQUELETO_MAPA;
  }
  return (
    <ZonaActualizable actualizando={cargando}>
      {error && <EstadoError mensaje={error} onReintentar={recargar} />}
      <VistaMapa
        espacios={espacios}
        seleccionado={url.espacio}
        onSeleccionar={url.setEspacio}
        estadosLeyenda={['DISPONIBLE', 'OCUPADO']}
        vista={url.vista}
        onVistaCambiada={url.setVista}
        piso={url.piso}
        onPisoCambiado={url.setPiso}
        franja={url.franja}
        onFranjaCambiada={url.setFranja}
      />
      <ModalEspacio
        espacio={espacios.find((e) => e.id === url.espacio) ?? null}
        onCerrar={() => url.setEspacio(null)}
      />
    </ZonaActualizable>
  );
};

/**
 * “Cómo llegar”: la misma pantalla del alumno (a dónde vas, desde dónde, el recorrido en 2D o
 * 3D). El plano también muestra qué está libre u ocupado ahora, y tocar un espacio abre su ficha.
 */
export const RutaDocente: React.FC = () => {
  const horario = useCarga(obtenerHorarioDocente, { clave: CLAVE_HORARIO_DOCENTE });
  const accesibilidad = useCarga(obtenerAccesibilidadDocente, {
    clave: CLAVE_ACCESIBILIDAD_DOCENTE,
  });
  const [ahora] = useState(fechaActual);
  const cursos = useMemo(
    () => (horario.datos ? cursosDelDocente(horario.datos, ahora) : null),
    [horario.datos, ahora],
  );
  const ocupacion = useOcupacionMapa(obtenerMapaOcupacionDocente, 'docente', null);
  const [elegido, setElegido] = useState<string | null>(null);
  const espacios = useMemo(() => ocupacion.datos?.espacios ?? [], [ocupacion.datos]);

  return (
    <div className="flex flex-col gap-4">
      <PantallaMapa
        cursos={cursos}
        errorCursos={horario.error}
        onReintentarCursos={horario.recargar}
        pedirRuta={rutaDeCurso}
        movilidadReducida={accesibilidad.datos?.aprobada === true}
        ocupacion={{ espacios, onElegirEspacio: setElegido }}
      />
      <ModalEspacio
        espacio={espacios.find((e) => e.id === elegido) ?? null}
        onCerrar={() => setElegido(null)}
      />
    </div>
  );
};
