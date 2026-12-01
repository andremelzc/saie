import React, { useState } from 'react';
import AccesibilidadDocente from './AccesibilidadDocente';
import CambiarTipoAula from './CambiarTipoAula';
import ClasesDeUnDia from './ClasesDeUnDia';
import PedirSoftware from './PedirSoftware';
import { EsqueletoCarga } from '../estudiante/ElementosHorario';
import { Boton } from '../ui/Boton';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { EstadoError } from '../ui/EstadoError';
import { Icono } from '../ui/Icono';
import { Modal } from '../ui/Modal';
import { PieAsistente } from '../ui/PieAsistente';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_HORARIO_DOCENTE, obtenerHorarioDocente } from '../../services/docente';
import type { TipoSolicitudDocente } from '../../services/solicitudesDocente';
import { TIPOS_SOLICITUD } from './tiposSolicitud';

const PASOS = ['Qué pides', 'Detalles'];

/** “1 Qué pides — 2 Detalles”: dónde está la persona dentro del asistente. */
const IndicadorPasos: React.FC<{ paso: 1 | 2 }> = ({ paso }) => (
  <ol aria-label="Pasos" className="m-0 flex list-none items-center justify-center gap-2 p-0">
    {PASOS.map((nombre, i) => {
      const n = i + 1;
      const hecho = n < paso;
      const actual = n === paso;
      return (
        <li
          key={nombre}
          aria-current={actual ? 'step' : undefined}
          className="flex min-w-0 items-center gap-2"
        >
          {i > 0 && (
            <span
              aria-hidden="true"
              className={`h-0.5 w-8 rounded-full ${hecho || actual ? 'bg-saie-primary' : 'bg-saie-divider'}`}
            />
          )}
          <span
            aria-hidden="true"
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
              actual
                ? 'bg-saie-primary text-white'
                : hecho
                  ? 'bg-saie-primary/15 text-saie-primary'
                  : 'bg-saie-canvas text-saie-muted'
            }`}
          >
            {hecho ? '✓' : n}
          </span>
          <span
            className={`text-sm ${actual ? 'font-semibold text-saie-text' : 'text-saie-muted'}`}
          >
            <span className="sr-only">{`Paso ${n} de ${PASOS.length}: `}</span>
            {nombre}
          </span>
        </li>
      );
    })}
  </ol>
);

/** El formulario de cambiar el tipo de aula necesita el horario del docente. */
const FormularioTipoAula: React.FC<{ onEnviado: () => void; onVolver: () => void }> = ({
  onEnviado,
  onVolver,
}) => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorarioDocente, {
    clave: CLAVE_HORARIO_DOCENTE,
  });
  if (cargando && !datos) return <EsqueletoCarga texto="Cargando tus clases…" forma="formulario" />;
  if (error) {
    return (
      <EstadoError mensaje={`No pudimos cargar tus clases. ${error}`} onReintentar={recargar} />
    );
  }
  return datos ? (
    <CambiarTipoAula horario={datos} soloFormulario onEnviado={onEnviado} onVolver={onVolver} />
  ) : null;
};

export interface AsistenteSolicitudProps {
  abierto: boolean;
  /** Abre directamente en el formulario de este tipo (p. ej. desde un enlace del Inicio). */
  tipoInicial?: TipoSolicitudDocente | null;
  onCerrar: () => void;
  /** Se envió la solicitud: la pantalla recarga su lista y cierra el asistente. */
  onEnviado: () => void;
  /** El pedido del piso 1 no cierra el asistente (muestra en qué quedó); solo recarga la lista. */
  onCambioAccesibilidad: () => void;
}

/**
 * “Nueva solicitud”, en una sola ventana y por pasos: primero qué se pide (tarjetas con su
 * ícono) y luego sus detalles. La ventana no se cierra ni se reabre al avanzar: el pie fijo
 * lleva “Atrás” y la acción del paso. Si se vuelve con algo escrito, se confirma antes de
 * descartarlo.
 */
export const AsistenteSolicitud: React.FC<AsistenteSolicitudProps> = ({
  abierto,
  tipoInicial = null,
  onCerrar,
  onEnviado,
  onCambioAccesibilidad,
}) => {
  const [elegido, setElegido] = useState<TipoSolicitudDocente | null>(tipoInicial);
  const [paso, setPaso] = useState<1 | 2>(tipoInicial ? 2 : 1);
  /** Hay algo escrito en el formulario: volver o cerrar pide confirmar. */
  const [escrito, setEscrito] = useState(false);
  const [confirmarVolver, setConfirmarVolver] = useState(false);

  // Al abrir de nuevo (o con otro tipo desde la URL), el asistente empieza de cero.
  const [abiertoPrevio, setAbiertoPrevio] = useState({ abierto, tipoInicial });
  if (abiertoPrevio.abierto !== abierto || abiertoPrevio.tipoInicial !== tipoInicial) {
    setAbiertoPrevio({ abierto, tipoInicial });
    if (abierto) {
      setElegido(tipoInicial);
      setPaso(tipoInicial ? 2 : 1);
      setEscrito(false);
    }
  }

  const tipo = TIPOS_SOLICITUD.find((t) => t.tipo === elegido) ?? null;

  const volver = () => {
    setPaso(1);
    setEscrito(false);
    setConfirmarVolver(false);
  };
  const pedirVolver = () => (escrito ? setConfirmarVolver(true) : volver());

  const renderFormulario = (): React.ReactNode => {
    switch (elegido) {
      case 'SOFTWARE':
        return <PedirSoftware onEnviado={onEnviado} onVolver={pedirVolver} />;
      case 'TIPO_AULA':
        return <FormularioTipoAula onEnviado={onEnviado} onVolver={pedirVolver} />;
      case 'ACCESIBILIDAD':
        return (
          <>
            {/* Sin cerrar al enviar: el bloque muestra en qué quedó el pedido y deja retirarlo. */}
            <AccesibilidadDocente sinMarco onEnviado={onCambioAccesibilidad} />
            <PieAsistente onVolver={pedirVolver}>
              <Boton variante="secundario" onClick={onCerrar}>
                Listo
              </Boton>
            </PieAsistente>
          </>
        );
      case 'CLASE_DIA':
        return (
          <>
            <ClasesDeUnDia soloFormulario onEnviado={onEnviado} />
            <PieAsistente onVolver={pedirVolver} />
          </>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <Modal
        abierto={abierto}
        onCerrar={onCerrar}
        titulo="Nueva solicitud"
        subtitulo={
          paso === 1 ? 'Elige qué quieres pedir a Coordinación' : (tipo?.etiqueta ?? undefined)
        }
        hayCambios={escrito}
      >
        <div className="flex grow flex-col gap-5">
          <IndicadorPasos paso={paso} />

          {paso === 1 ? (
            <div key="paso-1" className="saie-fundido flex grow flex-col gap-4">
              <div
                role="radiogroup"
                aria-label="Tipo de solicitud"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                {TIPOS_SOLICITUD.map((t) => {
                  const activo = t.tipo === elegido;
                  return (
                    <button
                      key={t.tipo}
                      type="button"
                      role="radio"
                      aria-checked={activo}
                      onClick={() => setElegido(t.tipo)}
                      onDoubleClick={() => {
                        setElegido(t.tipo);
                        setPaso(2);
                      }}
                      className={`flex cursor-pointer flex-col items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
                        activo
                          ? 'border-saie-primary bg-saie-primary/5 ring-2 ring-saie-primary/20'
                          : 'border-saie-divider bg-white hover:border-saie-primary/60'
                      }`}
                    >
                      <span className="flex w-full items-start justify-between gap-2">
                        <span
                          aria-hidden="true"
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                            activo
                              ? 'bg-saie-primary text-white'
                              : 'bg-saie-primary/10 text-saie-primary'
                          }`}
                        >
                          <Icono trazo={t.icono} className="h-5 w-5" />
                        </span>
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                            activo ? 'border-saie-primary' : 'border-saie-border'
                          }`}
                        >
                          {activo && <span className="h-2.5 w-2.5 rounded-full bg-saie-primary" />}
                        </span>
                      </span>
                      <span className="flex flex-col gap-0.5">
                        <span className="text-sm font-semibold text-saie-text">{t.etiqueta}</span>
                        <span className="text-sm text-saie-muted">{t.descripcion}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <PieAsistente>
                <Boton disabled={!elegido} onClick={() => setPaso(2)}>
                  <span className="inline-flex items-center gap-1.5">
                    Continuar
                    <span aria-hidden="true">&rarr;</span>
                  </span>
                </Boton>
              </PieAsistente>
            </div>
          ) : (
            <div
              key={`paso-2-${elegido}`}
              className="saie-fundido flex grow flex-col gap-4"
              onInput={() => setEscrito(true)}
            >
              {tipo && (
                <p className="m-0 flex items-start gap-3 rounded-xl bg-saie-canvas px-3.5 py-3 text-sm text-saie-text">
                  <Icono trazo={tipo.icono} className="mt-0.5 h-5 w-5 shrink-0 text-saie-primary" />
                  <span>{tipo.descripcion}</span>
                </p>
              )}
              {renderFormulario()}
            </div>
          )}
        </div>
      </Modal>
      <DialogoConfirmacion
        abierto={confirmarVolver}
        titulo="¿Descartar lo que escribiste?"
        descripcion="Si vuelves a elegir el tipo de solicitud, se pierde lo que llenaste."
        textoConfirmar="Descartar y volver"
        textoCancelar="Seguir aquí"
        variante="peligro"
        onConfirmar={volver}
        onCancelar={() => setConfirmarVolver(false)}
      />
    </>
  );
};

export default AsistenteSolicitud;
