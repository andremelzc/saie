import React, { useState } from 'react';
import { SelectorFecha } from '../../ui/fechas/SelectorFecha';
import { CLASE_PIE_MODAL, Modal } from '../../ui/Modal';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { Campo } from '../../ui/Campo';
import { CLASE_CAMPO_FILTRO } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { useAccion } from '../../../hooks/useAccion';
import { activarPeriodo, cerrarPeriodo, registrarPeriodo } from '../../../services/admin';
import type { PeriodoListadoDTO } from '../../../types/admin';

/**
 * Issue 4.64 / F-01: registrar, activar y cerrar periodos, desde la tarjeta del periodo de «Datos
 * académicos». Un periodo se activa solo si tiene secciones, horarios y matrículas; el vigente
 * anterior queda «concluido» (solo consulta) y se puede volver a activar mientras no se cierre.
 * Cerrar es aparte, sin vuelta atrás, y pide escribir el código del periodo.
 */

export type AccionPeriodo = { tipo: 'activar' | 'cerrar'; periodo: PeriodoListadoDTO };

/** F-01: al activar se muestran los conteos; si falta algo, se explica y no se deja confirmar. */
function DescripcionActivar({
  periodo,
  vigente,
}: {
  periodo: PeriodoListadoDTO;
  vigente: string | null;
}) {
  const { codigo, conteos } = periodo;
  const cifras: [string, number][] = [
    ['secciones', conteos.secciones],
    ['horarios', conteos.horarios],
    ['matrículas', conteos.matriculas],
  ];
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0">Antes de activar, revisa que el periodo tenga sus datos:</p>
      <dl className="m-0 grid grid-cols-3 gap-2 text-center">
        {cifras.map(([etiqueta, n]) => (
          <div
            key={etiqueta}
            className="flex flex-col-reverse rounded-lg border border-saie-divider p-2"
          >
            <dt className="text-xs text-saie-muted">{etiqueta}</dt>
            <dd className="m-0 text-lg font-bold">{n.toLocaleString('es-PE')}</dd>
          </div>
        ))}
      </dl>
      {periodo.listo ? (
        <p className="m-0">
          Alumnos, docentes y Telegram verán el {codigo}.
          {vigente &&
            vigente !== codigo &&
            ` ${vigente} quedará concluido: solo consulta, con sus aulas intactas. Si te equivocas, puedes volver a activarlo mientras no lo cierres.`}
        </p>
      ) : (
        <Aviso tono="advertencia">
          <strong>No se puede activar todavía.</strong> {codigo} necesita secciones, horarios y
          matrículas: impórtalos con Importar.
        </Aviso>
      )}
    </div>
  );
}

/** Activar o cerrar el periodo elegido, con su confirmación. */
export const DialogosPeriodo: React.FC<{
  pendiente: AccionPeriodo | null;
  /** El vigente hoy, para decir cuál queda concluido al activar otro. */
  vigente: string | null;
  onCancelar: () => void;
  /** Terminó bien: hay que volver a pedir los periodos y el estado. */
  onHecho: (accion: AccionPeriodo) => void;
}> = ({ pendiente, vigente, onCancelar, onHecho }) => {
  const { ejecutar } = useAccion();
  const [confirmacion, setConfirmacion] = useState('');

  async function confirmar() {
    if (!pendiente) return;
    const { tipo, periodo } = pendiente;
    const escrito = confirmacion.trim();
    setConfirmacion('');
    onCancelar();
    const resultado = await ejecutar(
      tipo === 'activar'
        ? () => activarPeriodo(periodo.codigo)
        : () => cerrarPeriodo(periodo.codigo, escrito),
      {
        exito:
          tipo === 'activar'
            ? `Periodo ${periodo.codigo} activado: alumnos y docentes ya lo ven.`
            : `Periodo ${periodo.codigo} cerrado: queda de solo consulta.`,
      },
    );
    if (resultado?.ok) onHecho(pendiente);
  }

  const deshabilitado = pendiente
    ? pendiente.tipo === 'activar'
      ? !pendiente.periodo.listo
      : confirmacion.trim() !== pendiente.periodo.codigo
    : false;

  return (
    <DialogoConfirmacion
      abierto={pendiente !== null}
      titulo={
        pendiente?.tipo === 'activar'
          ? `¿Activar el periodo ${pendiente.periodo.codigo}?`
          : `¿Cerrar el periodo ${pendiente?.periodo.codigo ?? ''}?`
      }
      descripcion={
        pendiente?.tipo === 'activar' ? (
          <DescripcionActivar periodo={pendiente.periodo} vigente={vigente} />
        ) : pendiente ? (
          <div className="flex flex-col gap-3">
            <p className="m-0">Al cerrar el periodo:</p>
            <ul className="m-0 flex flex-col gap-1 pl-5">
              <li>no se podrán cambiar secciones, horarios, matrículas ni aulas;</li>
              <li>
                sus asignaciones pasan al historial y el periodo no se puede volver a activar;
              </li>
              <li>el historial y el informe quedan de solo lectura.</li>
            </ul>
            <Campo etiqueta={`Para confirmar, escribe ${pendiente.periodo.codigo}`}>
              <input
                className={CLASE_CAMPO_FILTRO}
                value={confirmacion}
                onChange={(e) => setConfirmacion(e.target.value)}
                autoComplete="off"
              />
            </Campo>
          </div>
        ) : (
          ''
        )
      }
      textoConfirmar={pendiente?.tipo === 'activar' ? 'Activar' : 'Cerrar periodo'}
      variante={pendiente?.tipo === 'activar' ? 'primario' : 'peligro'}
      confirmarDeshabilitado={deshabilitado}
      onConfirmar={confirmar}
      onCancelar={() => {
        setConfirmacion('');
        onCancelar();
      }}
    />
  );
};

/** El alta de un periodo, en una ventana como el resto de las altas. */
export const FormularioRegistroPeriodo: React.FC<{
  onCerrar: () => void;
  /** Quedó registrado: se elige en la tarjeta para empezar a cargarlo. */
  onRegistrado: (codigo: string) => void;
}> = ({ onCerrar, onRegistrado }) => {
  const { ejecutar, cargando } = useAccion();
  const [codigo, setCodigo] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const resultado = await ejecutar(
      () =>
        registrarPeriodo({
          codigo: codigo.trim(),
          ...(fechaInicio && { fechaInicio }),
          ...(fechaFin && { fechaFin }),
        }),
      {
        exito: (p) => `Periodo ${p.codigo} registrado. Ya puedes importar sus datos.`,
        avisarError: false,
      },
    );
    if (resultado?.ok) onRegistrado(resultado.valor.codigo);
    else if (resultado) setError(resultado.error);
  }

  return (
    <Modal
      abierto
      tamano="corto"
      titulo="Registrar periodo"
      subtitulo="Queda en preparación: importa sus datos y actívalo cuando empiece el semestre."
      hayCambios={Boolean(codigo.trim() || fechaInicio || fechaFin)}
      onCerrar={onCerrar}
    >
      <form onSubmit={registrar} className="flex flex-col gap-4" noValidate>
        <Campo etiqueta="Código" ayuda="Por ejemplo 2027-1">
          <input
            className={CLASE_CAMPO_FILTRO}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            required
            autoComplete="off"
          />
        </Campo>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectorFecha
            compacto
            etiqueta="Inicio (opcional)"
            valor={fechaInicio}
            onCambiar={setFechaInicio}
          />
          <SelectorFecha
            compacto
            etiqueta="Fin (opcional)"
            valor={fechaFin}
            onCambiar={setFechaFin}
          />
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
        <div className={`${CLASE_PIE_MODAL} flex justify-end gap-2`}>
          <Boton type="button" variante="cancelar" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            disabled={!codigo.trim() || cargando}
            cargando={cargando}
            textoCargando="Registrando…"
          >
            Registrar periodo
          </Boton>
        </div>
      </form>
    </Modal>
  );
};
