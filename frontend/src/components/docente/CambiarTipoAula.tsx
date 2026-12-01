import React, { useMemo, useState } from 'react';
import { Desplegable } from '../ui/Desplegable';
import { PieAsistente } from '../ui/PieAsistente';
import { EsqueletoCarga, EstadoVacio } from '../estudiante/ElementosHorario';
import { Aviso } from '../ui/Aviso';
import { BadgeEstado } from '../ui/BadgeEstado';
import { Boton } from '../ui/Boton';
import { Campo } from '../ui/Campo';
import { CLASE_CAMPO } from '../ui/campos';
import { EstadoError } from '../ui/EstadoError';
import { ICONOS } from '../ui/iconos';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import {
  crearSolicitudLaboratorio,
  obtenerMisSolicitudesLaboratorio,
} from '../../services/fusionLaboratorio';
import type { HorarioSemanalDTO } from '../../types/horario';
import type { SentidoFusion, SolicitudLaboratorioDTO } from '../../types/fusionLaboratorio';
import { formatearFechaCorta } from '../../utils/fechas';
import {
  PEDIDO_SENTIDO,
  gruposCambiables,
  seccionesDeSolicitud,
  textoFranjas,
  tienePendiente,
  tituloSolicitudLaboratorio,
} from '../../utils/fusionLaboratorio';
import type { GrupoCambiable } from '../../utils/fusionLaboratorio';
import { ESTADO_SOLICITUD } from '../../utils/solicitudes';
import { formatearNombre } from '../../utils/etiquetas';

const CLAVE = 'mis-solicitudes-laboratorio';

/** Las dos maneras de dejar una sección en un solo tipo de aula, como tarjetas-radio. */
const SENTIDOS: { valor: SentidoFusion; titulo: string; detalle: (g: GrupoCambiable) => string }[] =
  [
    {
      valor: 'A_LABORATORIO',
      titulo: 'Todo en laboratorio',
      detalle: (g) => `Las horas de teoría (${textoFranjas(g.franjasTeoria)}) también.`,
    },
    {
      valor: 'A_TEORIA',
      titulo: 'Todo en aula teórica',
      detalle: (g) =>
        `Las horas de laboratorio (${textoFranjas(g.franjasLaboratorio)}) también, sin PCs.`,
    },
  ];
const MIN_JUSTIFICACION = 10;
const MAX_JUSTIFICACION = 500;

/** Error en línea de un campo del formulario (se anuncia al aparecer). */
const ErrorCampo: React.FC<{ id: string; mensaje?: string }> = ({ id, mensaje }) =>
  mensaje ? (
    <p id={id} role="alert" className="m-0 text-sm text-saie-danger-strong">
      {mensaje}
    </p>
  ) : null;

/** Lo que el docente necesita saber de una solicitud ya resuelta. */
function detalleResolucion(s: SolicitudLaboratorioDTO): React.ReactNode {
  if (s.estado === 'RECHAZADA') {
    return <Aviso tono="error">Coordinación la rechazó: {s.motivoRechazo ?? 'sin motivo'}</Aviso>;
  }
  if (s.estado === 'APROBADA') {
    const { destino } = seccionesDeSolicitud(s);
    const franjas = textoFranjas(destino.horarios);
    const tipo = s.sentido === 'A_TEORIA' ? 'aula teórica' : 'laboratorio';
    const resultado = s.resultado ? ` Resultado: ${s.resultado}.` : '';
    return (
      <Aviso tono="exito">
        {`Ahora todas las horas de la sección se dictan en ${tipo}: ${franjas}.${resultado}`}
      </Aviso>
    );
  }
  return null;
}

const FilaSolicitud: React.FC<{ s: SolicitudLaboratorioDTO }> = ({ s }) => (
  <li className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="m-0 min-w-0 text-base font-bold">
        {tituloSolicitudLaboratorio(s)}
        <span className="block text-sm font-normal text-saie-muted">
          {`${formatearNombre(s.curso.nombre)} · ${PEDIDO_SENTIDO[s.sentido]} · pedido el ${formatearFechaCorta(s.fechaSolicitud)}`}
        </span>
      </h4>
      <BadgeEstado tono={ESTADO_SOLICITUD[s.estado].tono}>
        {ESTADO_SOLICITUD[s.estado].etiqueta}
      </BadgeEstado>
    </header>
    <p className="m-0 text-sm text-saie-text">“{s.justificacion}”</p>
    {detalleResolucion(s)}
  </li>
);

/**
 * Issue 7.17 (riesgo R22) y DO-11 — “Cambiar el tipo de aula”. El docente elige una de sus
 * secciones con horas de teoría y de laboratorio (para él es una sola sección, aunque en la base
 * sean dos registros, `2` y `2-LAB`) y dónde quiere dictar todas sus horas: en laboratorio o en
 * aula teórica. Se le muestra el efecto antes de enviar.
 */
/**
 * DO-06: en “Mis solicitudes” se muestra solo el formulario; la lista de pedidos es la única de
 * la pantalla, y `onEnviado` la recarga.
 */
interface PropsFormularioPedido {
  soloFormulario?: boolean;
  onEnviado?: () => void;
  /** Dentro del asistente de “Nueva solicitud”: “Atrás” vuelve a elegir el tipo. */
  onVolver?: () => void;
}

export const CambiarTipoAula: React.FC<{ horario: HorarioSemanalDTO } & PropsFormularioPedido> = ({
  horario,
  soloFormulario = false,
  onEnviado,
  onVolver,
}) => {
  const crece = onVolver ? 'grow' : '';
  const pieSolo = onVolver ? <PieAsistente onVolver={onVolver} /> : null;
  const { datos, cargando, error, recargar } = useCarga(obtenerMisSolicitudesLaboratorio, {
    clave: CLAVE,
  });
  const accion = useAccion();
  const grupos = useMemo(() => gruposCambiables(horario), [horario]);
  const solicitudes = datos ?? [];
  const disponibles = grupos.filter((g) => !tienePendiente(g.seccionTeoriaId, solicitudes));

  // La sección se identifica por su registro de teoría: es el mismo para los dos sentidos.
  const [seccionId, setSeccionId] = useState('');
  const [sentido, setSentido] = useState<SentidoFusion | null>(null);
  const [justificacion, setJustificacion] = useState('');
  const [errores, setErrores] = useState<{
    seccion?: string;
    sentido?: string;
    justificacion?: string;
  }>({});
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const elegida = disponibles.find((g) => g.seccionTeoriaId === seccionId);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = justificacion.trim();
    const nuevos = {
      seccion: elegida ? undefined : 'Elige la sección.',
      sentido: sentido ? undefined : 'Elige dónde quieres dictar todas sus horas.',
      justificacion:
        texto.length >= MIN_JUSTIFICACION
          ? undefined
          : 'Explica por qué necesitas el cambio (al menos 10 caracteres).',
    };
    setErrores(nuevos);
    if (!elegida || !sentido || nuevos.justificacion) return;

    const resultado = await accion.ejecutar(
      () =>
        crearSolicitudLaboratorio({
          // El pedido parte de las horas que cambian de tipo de aula.
          seccionId:
            sentido === 'A_TEORIA' ? elegida.seccionLaboratorioId : elegida.seccionTeoriaId,
          sentido,
          justificacion: texto,
        }),
      { exito: 'Solicitud enviada. Coordinación la revisará.', avisarError: false },
    );
    if (resultado?.ok) {
      setSeccionId('');
      setSentido(null);
      setJustificacion('');
      setErrorEnvio(null);
      recargar();
      onEnviado?.();
    } else if (resultado) {
      setErrorEnvio(resultado.error);
    }
  }

  const renderEfecto = (): React.ReactNode => {
    if (!elegida || !sentido) return null;
    const aTeoria = sentido === 'A_TEORIA';
    const { franjasTeoria, franjasLaboratorio } = elegida;
    const seMueven = textoFranjas(aTeoria ? franjasLaboratorio : franjasTeoria);
    return (
      <div className="flex flex-col gap-1 rounded-xl bg-saie-canvas p-3 text-sm">
        <p className="m-0 font-semibold">{PEDIDO_SENTIDO[sentido]}</p>
        <p className="m-0">
          Las horas de {aTeoria ? 'laboratorio' : 'teoría'} ({seMueven}) pasarán a{' '}
          {aTeoria ? 'un aula teórica, donde no hay PCs' : 'un laboratorio'}.
        </p>
        <p className="m-0 text-saie-muted">
          Todas sus horas quedarán en {aTeoria ? 'una misma aula' : 'un mismo laboratorio'}:{' '}
          {textoFranjas([...franjasTeoria, ...franjasLaboratorio])}
        </p>
      </div>
    );
  };

  const renderFormulario = (): React.ReactNode => {
    if (grupos.length === 0) {
      return (
        <>
          <Aviso tono="info">
            Ninguna de tus secciones tiene horas de teoría y de laboratorio dictadas por ti. Si
            necesitas cambiar el tipo de aula de una sección, pídelo a Coordinación.
          </Aviso>
          {pieSolo}
        </>
      );
    }
    if (datos && disponibles.length === 0) {
      return (
        <>
          <Aviso tono="info">
            Ya enviaste una solicitud por cada sección posible. Espera la respuesta de Coordinación.
          </Aviso>
          {pieSolo}
        </>
      );
    }
    return (
      <form onSubmit={enviar} noValidate className={`flex flex-col gap-4 ${crece}`}>
        <div className="flex flex-col gap-1">
          <Desplegable
            etiqueta="Sección"
            placeholder="Elige una sección…"
            filtrable
            valor={seccionId}
            onCambiar={(v) => {
              setSeccionId(v);
              setErrores((p) => ({ ...p, seccion: undefined }));
            }}
            invalido={Boolean(errores.seccion)}
            descritoPor={errores.seccion ? 'error-seccion-tipo-aula' : undefined}
            opciones={disponibles.map((g) => ({
              valor: g.seccionTeoriaId,
              etiqueta: `${formatearNombre(g.nombreCurso)} · Grupo ${g.grupo}`,
              descripcion: `Teoría: ${textoFranjas(g.franjasTeoria)} · Laboratorio: ${textoFranjas(g.franjasLaboratorio)}`,
            }))}
          />
          <ErrorCampo id="error-seccion-tipo-aula" mensaje={errores.seccion} />
        </div>

        {elegida && (
          <div className="flex flex-col gap-2">
            <span id="titulo-sentido-tipo-aula" className="text-sm font-semibold text-saie-text">
              ¿Dónde quieres dictar todas sus horas?
            </span>
            <div
              role="radiogroup"
              aria-labelledby="titulo-sentido-tipo-aula"
              aria-describedby={errores.sentido ? 'error-sentido-tipo-aula' : undefined}
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              {SENTIDOS.map((op) => {
                const activo = sentido === op.valor;
                return (
                  <button
                    key={op.valor}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    onClick={() => {
                      setSentido(op.valor);
                      setErrores((p) => ({ ...p, sentido: undefined }));
                    }}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                      activo
                        ? 'border-saie-primary bg-saie-primary/5'
                        : 'border-saie-divider bg-white hover:border-saie-primary/60'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        activo ? 'border-saie-primary' : 'border-saie-border'
                      }`}
                    >
                      {activo && <span className="h-2.5 w-2.5 rounded-full bg-saie-primary" />}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-semibold text-saie-text">{op.titulo}</span>
                      <span className="text-sm text-saie-muted">{op.detalle(elegida)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <ErrorCampo id="error-sentido-tipo-aula" mensaje={errores.sentido} />
          </div>
        )}

        {renderEfecto()}

        <div className="flex flex-col gap-1">
          <Campo
            etiqueta="¿Por qué necesitas el cambio?"
            ayuda="Por ejemplo: toda la práctica se hace en las PCs, o este curso no las usa."
          >
            <textarea
              value={justificacion}
              maxLength={MAX_JUSTIFICACION}
              rows={3}
              onChange={(e) => {
                setJustificacion(e.target.value);
                setErrores((p) => ({ ...p, justificacion: undefined }));
              }}
              aria-invalid={errores.justificacion ? true : undefined}
              aria-describedby={errores.justificacion ? 'error-justificacion-tipo-aula' : undefined}
              className={`${CLASE_CAMPO} py-2`}
            />
          </Campo>
          <ErrorCampo id="error-justificacion-tipo-aula" mensaje={errores.justificacion} />
        </div>

        {errorEnvio && <Aviso tono="error">{errorEnvio}</Aviso>}
        {onVolver ? (
          <PieAsistente onVolver={onVolver}>
            <Boton type="submit" cargando={accion.cargando} textoCargando="Enviando…">
              Enviar solicitud
            </Boton>
          </PieAsistente>
        ) : (
          <Boton
            type="submit"
            claseContenedor="self-start"
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            Enviar solicitud
          </Boton>
        )}
      </form>
    );
  };

  const renderLista = (): React.ReactNode => {
    if (cargando && !datos)
      return <EsqueletoCarga texto="Cargando tus solicitudes…" forma="filas" />;
    if (!datos) return null;
    if (solicitudes.length === 0) {
      return (
        <EstadoVacio
          titulo="Aún no has pedido cambiar el tipo de aula"
          icono={ICONOS.portapapeles}
          descripcion="Cuando envíes una solicitud, aquí verás si Coordinación la aprobó o por qué la rechazó."
        />
      );
    }
    return (
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {solicitudes.map((s) => (
          <FilaSolicitud key={s.id} s={s} />
        ))}
      </ul>
    );
  };

  return (
    <div className={`flex flex-col gap-5 ${crece}`}>
      <section
        aria-labelledby="titulo-tipo-aula"
        // Dentro de la ventana de “Nueva solicitud”, que ya tiene marco y título.
        className={`flex flex-col gap-3 ${crece} ${
          soloFormulario ? '' : 'rounded-2xl border border-saie-divider bg-white p-5 shadow-sm'
        }`}
      >
        <h2 id="titulo-tipo-aula" className={soloFormulario ? 'sr-only' : 'm-0 text-lg font-bold'}>
          Cambiar el tipo de aula
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Si das todas las horas de una sección en laboratorio, o no usas las PCs, pide dictarlas
          todas en un mismo tipo de aula. Al aprobarlo, la sección queda en un mismo espacio en
          todas sus horas.
        </p>
        {renderFormulario()}
      </section>

      {!soloFormulario && (
        <section aria-labelledby="titulo-mis-cambios-tipo" className="flex flex-col gap-3">
          <h2 id="titulo-mis-cambios-tipo" className="m-0 text-lg font-bold">
            Mis pedidos de cambio de tipo
          </h2>
          {error && <EstadoError mensaje={error} onReintentar={recargar} />}
          {renderLista()}
        </section>
      )}
    </div>
  );
};

export default CambiarTipoAula;
