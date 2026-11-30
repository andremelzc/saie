import React, { useMemo, useState } from 'react';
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
import { ESTADO_SOLICITUD } from '../../utils/solicitudes';
import { formatearNombre, grupoYTipo } from '../../utils/etiquetas';

const CLAVE = 'mis-solicitudes-laboratorio';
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
    const resultado = s.resultado ? ` Resultado: ${s.resultado}.` : '';
    return (
      <Aviso tono="exito">
        {`Ahora todo se dicta en ${grupoYTipo(destino)}: ${franjas}.${resultado}`}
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
    <p className="m-0 text-sm text-saie-text">«{s.justificacion}»</p>
    {detalleResolucion(s)}
  </li>
);

/**
 * Issue 7.17 (riesgo R22) y DO-11 — «Cambiar el tipo de aula». El docente elige una sección de un
 * grupo en el que dicta teoría y laboratorio: desde la teoría pide dictar todo en laboratorio y
 * desde el laboratorio, todo en aula teórica. Se le muestra el efecto antes de enviar.
 */
/**
 * DO-06: en «Mis solicitudes» se muestra solo el formulario; la lista de pedidos es la única de
 * la pantalla, y `onEnviado` la recarga.
 */
interface PropsFormularioPedido {
  soloFormulario?: boolean;
  onEnviado?: () => void;
}

export const CambiarTipoAula: React.FC<{ horario: HorarioSemanalDTO } & PropsFormularioPedido> = ({
  horario,
  soloFormulario = false,
  onEnviado,
}) => {
  const { datos, cargando, error, recargar } = useCarga(obtenerMisSolicitudesLaboratorio, {
    clave: CLAVE,
  });
  const accion = useAccion();
  const grupos = useMemo(() => gruposCambiables(horario), [horario]);
  const solicitudes = datos ?? [];
  const disponibles = grupos.filter((g) => !tienePendiente(g.seccionTeoriaId, solicitudes));
  const opciones = disponibles.flatMap((g) => [
    { id: g.seccionTeoriaId, sentido: 'A_LABORATORIO' as SentidoFusion, tipo: 'Teoría', g },
    { id: g.seccionLaboratorioId, sentido: 'A_TEORIA' as SentidoFusion, tipo: 'Laboratorio', g },
  ]);

  const [seccionId, setSeccionId] = useState('');
  const [justificacion, setJustificacion] = useState('');
  const [errores, setErrores] = useState<{ seccion?: string; justificacion?: string }>({});
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const elegida = opciones.find((o) => o.id === seccionId);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = justificacion.trim();
    const nuevos = {
      seccion: elegida ? undefined : 'Elige la sección.',
      justificacion:
        texto.length >= MIN_JUSTIFICACION
          ? undefined
          : 'Explica por qué necesitas el cambio (al menos 10 caracteres).',
    };
    setErrores(nuevos);
    if (!elegida || nuevos.justificacion) return;

    const resultado = await accion.ejecutar(
      () =>
        crearSolicitudLaboratorio({
          seccionId: elegida.id,
          sentido: elegida.sentido,
          justificacion: texto,
        }),
      { exito: 'Solicitud enviada. Coordinación la revisará.', avisarError: false },
    );
    if (resultado?.ok) {
      setSeccionId('');
      setJustificacion('');
      setErrorEnvio(null);
      recargar();
      onEnviado?.();
    } else if (resultado) {
      setErrorEnvio(resultado.error);
    }
  }

  const renderEfecto = (): React.ReactNode => {
    if (!elegida) return null;
    const aTeoria = elegida.sentido === 'A_TEORIA';
    const { franjasTeoria, franjasLaboratorio } = elegida.g;
    const seMueven = textoFranjas(aTeoria ? franjasLaboratorio : franjasTeoria);
    return (
      <div className="flex flex-col gap-1 rounded-xl bg-saie-canvas p-3 text-sm">
        <p className="m-0 font-semibold">{PEDIDO_SENTIDO[elegida.sentido]}</p>
        <p className="m-0">
          {aTeoria ? 'Tu laboratorio' : 'Tu teoría'} ({seMueven}) pasará a{' '}
          {aTeoria ? 'un aula teórica, donde no hay PCs' : 'un laboratorio'}.
        </p>
        <p className="m-0 text-saie-muted">
          Quedará en una sola sección: {textoFranjas([...franjasTeoria, ...franjasLaboratorio])}
        </p>
      </div>
    );
  };

  const renderFormulario = (): React.ReactNode => {
    if (grupos.length === 0) {
      return (
        <Aviso tono="info">
          No dictas la teoría y el laboratorio de un mismo grupo. Si necesitas cambiar el tipo de
          aula de una sección, pídelo a Coordinación.
        </Aviso>
      );
    }
    if (datos && disponibles.length === 0) {
      return (
        <Aviso tono="info">
          Ya enviaste una solicitud por cada grupo posible. Espera la respuesta de Coordinación.
        </Aviso>
      );
    }
    return (
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Campo etiqueta="Sección">
            <select
              value={seccionId}
              onChange={(e) => {
                setSeccionId(e.target.value);
                setErrores((p) => ({ ...p, seccion: undefined }));
              }}
              aria-invalid={errores.seccion ? true : undefined}
              aria-describedby={errores.seccion ? 'error-seccion-tipo-aula' : undefined}
              className={CLASE_CAMPO}
            >
              <option value="">Elige una sección…</option>
              {opciones.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.g.codigoCurso} · Grupo {o.g.grupo} · {o.tipo} —{' '}
                  {formatearNombre(o.g.nombreCurso)}
                </option>
              ))}
            </select>
          </Campo>
          <ErrorCampo id="error-seccion-tipo-aula" mensaje={errores.seccion} />
        </div>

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
        <Boton
          type="submit"
          claseContenedor="self-start"
          cargando={accion.cargando}
          textoCargando="Enviando…"
        >
          Enviar solicitud
        </Boton>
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
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="titulo-tipo-aula"
        // Dentro de la ventana de «Nueva solicitud», que ya tiene marco y título.
        className={`flex flex-col gap-3 ${
          soloFormulario ? '' : 'rounded-2xl border border-saie-divider bg-white p-5 shadow-sm'
        }`}
      >
        <h2 id="titulo-tipo-aula" className={soloFormulario ? 'sr-only' : 'm-0 text-lg font-bold'}>
          Cambiar el tipo de aula
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Si dictas todas las horas de un grupo en laboratorio, o no usas las PCs, pide juntar la
          teoría y el laboratorio. Al aprobarlo, el grupo queda en un mismo espacio en todas sus
          horas.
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
