import React, { useState } from 'react';
import type { AlertaDTO, SimulacionReubicacionDTO, TipoAlerta } from '../../types/admin';
import { formatearFechaAlerta } from '../../utils/fechas';
import { etiquetaTipoAlerta } from '../../utils/diccionarios';
import { BadgeEstado } from '../ui/BadgeEstado';
import { Boton } from '../ui/Boton';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { DialogoReubicacion } from './DialogoReubicacion';
import { ICONOS } from '../ui/iconos';
import { DetalleTecnico } from '../ui/DetalleTecnico';
import { consecuenciaDeAlerta, fraseDeAlerta, nombreAfectada } from '../../utils/alertas';
import { tieneDetalleTecnico } from '../../utils/textoMotor';
import { formatearEspacio } from '../../utils/etiquetas';
import { formatearDiaMes } from '../../utils/fechas';
import { textoDeFecha } from '../../utils/clasesEnFecha';
import { PedirInstalacionEnAula } from './PedirInstalacionEnAula';

/** Issue 4.9 — fila/tarjeta de alerta. Cada tipo tiene color, ícono y etiqueta propios. */

const MAX_CURSOS_VISIBLES = 2;

/** “1 curso” o “3 cursos”: el número de cursos que quedan plegados. */
function textoCursosOcultos(cantidad: number): string {
  return cantidad === 1 ? 'curso' : 'cursos';
}

// El tipo se distingue por ícono y texto, no por color: la guía reserva los colores de estado
// para estados, y un azul de “info” no forma parte de la paleta.
const ESTILO_TIPO: Record<TipoAlerta, { etiqueta: string; chip: string; trazo: string }> = {
  SOFTWARE: {
    etiqueta: 'Software',
    chip: 'bg-saie-canvas text-saie-text',
    // Monitor
    trazo: ICONOS.monitor,
  },
  CAPACIDAD: {
    etiqueta: 'Capacidad',
    chip: 'bg-saie-canvas text-saie-text',
    // Personas
    trazo:
      'M17 20h5v-2a3 3 0 00-5.36-1.86M17 20H7m10 0v-2c0-.66-.13-1.28-.36-1.86M7 20H2v-2a3 3 0 015.36-1.86M7 20v-2c0-.66.13-1.28.36-1.86m0 0a5 5 0 019.28 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  },
  // Issue 3.59: sección con movilidad reducida fuera del piso 1.
  ACCESIBILIDAD: {
    etiqueta: 'Accesibilidad',
    chip: 'bg-saie-canvas text-saie-text',
    // Edificio con pisos
    trazo: ICONOS.edificio,
  },
  // F-16: el espacio se deshabilitó con secciones dentro.
  ESPACIO_DESHABILITADO: {
    etiqueta: 'Espacio deshabilitado',
    chip: 'bg-saie-canvas text-saie-text',
    trazo: ICONOS.alerta,
  },
};

export interface TarjetaAlertaProps {
  alerta: AlertaDTO;
  onResolver?: (id: string) => void;
  resolviendo?: boolean;
  /**
   * Issue 2.22: reasignar las secciones afectadas (solo Coordinación). F-09: `dejarSinAula` son las
   * secciones sin alternativa que Coordinación eligió dejar sin aula (solo si hubo simulación).
   */
  onReubicar?: (id: string, dejarSinAula?: string[]) => void;
  reubicando?: boolean;
  /** F-09: simula la reubicación para mostrarla antes de confirmar. */
  simularReubicacion?: (id: string) => Promise<SimulacionReubicacionDTO>;
  /**
   * Desplegada en una fila de “Alertas”: el aula y el tipo ya están en la fila, así que va sin
   * cabecera ni borde, y empieza por la consecuencia.
   */
  enFila?: boolean;
  /**
   * Caso 1 de “Pedir instalación” (solo Coordinación, alerta de software): pedir a Jefatura que
   * instale lo que falta en este mismo laboratorio. Se llama tras crear el pedido.
   */
  onPedidoInstalacion?: () => void;
  /** Jefatura: instalar en este laboratorio lo que falta (alerta de software). */
  onInstalar?: () => void;
}

export const TarjetaAlerta: React.FC<TarjetaAlertaProps> = ({
  alerta,
  onResolver,
  resolviendo = false,
  onReubicar,
  reubicando = false,
  simularReubicacion,
  enFila = false,
  onPedidoInstalacion,
  onInstalar,
}) => {
  const puedeInstalar =
    onInstalar !== undefined &&
    alerta.tipo === 'SOFTWARE' &&
    alerta.asignacionesAfectadas.some((c) => c.faltantes?.some((f) => f.softwareId));
  const estilo = ESTILO_TIPO[alerta.tipo] ?? {
    ...ESTILO_TIPO.SOFTWARE,
    etiqueta: etiquetaTipoAlerta(alerta.tipo),
  };
  const resuelta = alerta.estado === 'RESUELTA';
  const [confirmando, setConfirmando] = useState(false);
  const [confirmandoReubicar, setConfirmandoReubicar] = useState(false);
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const ocupada = resolviendo || reubicando;
  const [pidiendoPara, setPidiendoPara] = useState<string | null>(null);
  const [confirmacion, setConfirmacion] = useState<string | null>(null);

  const frase = fraseDeAlerta(alerta.tipo, alerta.espacio, alerta.asignacionesAfectadas);
  const cursos = alerta.asignacionesAfectadas;
  const visibles = mostrarTodos ? cursos : cursos.slice(0, MAX_CURSOS_VISIBLES);
  const ocultos = cursos.length - visibles.length;
  // Caso 1: secciones que siguen en este laboratorio y a las que les falta algo instalable.
  const conPedido = cursos.filter((c) => c.pedidoInstalacion);
  const paraPedir =
    alerta.tipo === 'SOFTWARE' && onPedidoInstalacion
      ? cursos.filter(
          (c) => c.seccionId && c.faltantes?.some((f) => f.softwareId) && !c.pedidoInstalacion,
        )
      : [];
  const afectadaPedido = cursos.find((c) => c.seccionId === pidiendoPara) ?? null;

  return (
    <article
      aria-label={`Alerta de ${estilo.etiqueta.toLowerCase()} en ${formatearEspacio(alerta.espacio)}`}
      data-tipo={alerta.tipo}
      className={
        enFila
          ? 'flex flex-col gap-3'
          : `flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4 shadow-sm ${resuelta ? 'opacity-70' : ''}`
      }
    >
      {enFila ? (
        <div className="flex flex-col gap-1">
          <p className="m-0 text-sm font-semibold text-saie-text">
            {consecuenciaDeAlerta(alerta.tipo, alerta.espacio, cursos)}
          </p>
          <p className="m-0 text-sm text-saie-text">{frase}</p>
          {tieneDetalleTecnico(frase, alerta.motivo) && <DetalleTecnico texto={alerta.motivo} />}
          {/* El pedido ya hecho cambia lo que conviene hacer: va junto a la causa. */}
          {conPedido.map((c) => (
            <p key={c.asignacionId} className="m-0 text-sm text-saie-text">
              Pedido a Jefatura el {formatearDiaMes(c.pedidoInstalacion!.creadoEn)} para instalarlo
              aquí
              {cursos.length > 1 ? ` (${nombreAfectada(c)})` : ''} · pendiente
              {c.pedidoInstalacion!.fechaLimite
                ? `, hasta el ${textoDeFecha(c.pedidoInstalacion!.fechaLimite)}`
                : ''}
              .
            </p>
          ))}
          {confirmacion && (
            <p role="status" className="m-0 text-sm font-semibold text-saie-success-strong">
              {confirmacion}
            </p>
          )}
        </div>
      ) : (
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${estilo.chip}`}
            >
              <svg
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
              >
                <path d={estilo.trazo} />
              </svg>
            </span>
            <div className="min-w-0">
              <h3 className="m-0 text-base font-bold text-saie-text">
                {formatearEspacio(alerta.espacio)}
              </h3>
              <p className="m-0 text-sm text-saie-muted">
                {alerta.espacio.pabellon} · Piso {alerta.espacio.piso}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-sm font-semibold ${estilo.chip}`}>
              {estilo.etiqueta}
            </span>
            <BadgeEstado tono={resuelta ? 'exito' : 'peligro'}>
              {resuelta ? 'Resuelta' : 'Pendiente'}
            </BadgeEstado>
          </div>
        </header>
      )}

      {!enFila && (
        <div className="flex flex-col gap-1">
          <p className="m-0 text-sm text-saie-text">{frase}</p>
          {tieneDetalleTecnico(frase, alerta.motivo) && <DetalleTecnico texto={alerta.motivo} />}
        </div>
      )}

      <div>
        <p className="m-0 mb-1 text-sm font-semibold text-saie-muted">
          Cursos afectados ({cursos.length})
        </p>
        {cursos.length === 0 ? (
          <p className="m-0 text-sm text-saie-muted">Ninguno</p>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {visibles.map((a) => (
                <li
                  key={a.asignacionId}
                  className="rounded-md bg-saie-canvas px-2 py-1 text-sm text-saie-text"
                >
                  {nombreAfectada(a)} <span className="text-saie-muted">{a.codigoCurso}</span>
                </li>
              ))}
            </ul>
            {cursos.length > MAX_CURSOS_VISIBLES && (
              <Boton
                variante="fantasma"
                tamano="sm"
                onClick={() => setMostrarTodos((v) => !v)}
                aria-expanded={mostrarTodos}
                className="mt-1"
              >
                {mostrarTodos ? 'Ver menos' : `+${ocultos} ${textoCursosOcultos(ocultos)} más`}
              </Boton>
            )}
          </>
        )}
      </div>

      <footer
        className={`flex flex-wrap items-center justify-between gap-2 ${enFila ? '' : 'border-t border-saie-divider pt-3'}`}
      >
        <time dateTime={alerta.fechaDeteccion} className="text-sm text-saie-muted">
          Detectada el {formatearFechaAlerta(alerta.fechaDeteccion)}
        </time>
        {!resuelta && (onResolver || onReubicar || paraPedir.length > 0 || puedeInstalar) && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {paraPedir.map((c) => (
              <Boton
                key={c.asignacionId}
                variante="primario"
                tamano="sm"
                onClick={() => {
                  setConfirmacion(null);
                  setPidiendoPara(c.seccionId!);
                }}
                aria-pressed={pidiendoPara === c.seccionId}
                disabled={ocupada}
              >
                {paraPedir.length === 1
                  ? 'Pedir instalación'
                  : `Pedir instalación · ${nombreAfectada(c)}`}
              </Boton>
            ))}
            {onResolver && (
              <>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  onClick={() => setConfirmando(true)}
                  disabled={ocupada}
                  cargando={resolviendo}
                  textoCargando="Marcando…"
                >
                  Marcar como resuelta
                </Boton>
                <DialogoConfirmacion
                  abierto={confirmando}
                  titulo="¿Marcar como resuelta?"
                  descripcion={`La alerta de ${formatearEspacio(alerta.espacio)} dejará de aparecer en la lista de pendientes.`}
                  textoConfirmar="Sí, marcar como resuelta"
                  onConfirmar={() => {
                    setConfirmando(false);
                    onResolver(alerta.id);
                  }}
                  onCancelar={() => setConfirmando(false)}
                />
              </>
            )}
            {puedeInstalar && (
              <Boton variante="primario" tamano="sm" onClick={onInstalar} disabled={ocupada}>
                Instalar en este laboratorio
              </Boton>
            )}
            {onReubicar && cursos.length > 0 && alerta.tipo !== 'ACCESIBILIDAD' && (
              <>
                <Boton
                  // Con software que se puede instalar ahí, reubicar es la alternativa.
                  variante={
                    paraPedir.length > 0 || conPedido.length > 0 ? 'secundario' : 'primario'
                  }
                  tamano="sm"
                  onClick={() => setConfirmandoReubicar(true)}
                  disabled={ocupada}
                  cargando={reubicando}
                  textoCargando="Reubicando…"
                >
                  Reubicar secciones
                </Boton>
                <DialogoReubicacion
                  abierto={confirmandoReubicar}
                  alertaId={alerta.id}
                  espacio={formatearEspacio(alerta.espacio)}
                  simular={simularReubicacion}
                  onConfirmar={(dejarSinAula) => {
                    setConfirmandoReubicar(false);
                    if (dejarSinAula) onReubicar(alerta.id, dejarSinAula);
                    else onReubicar(alerta.id);
                  }}
                  onCancelar={() => setConfirmandoReubicar(false)}
                />
              </>
            )}
          </div>
        )}
      </footer>

      {afectadaPedido && onPedidoInstalacion && (
        <PedirInstalacionEnAula
          espacio={alerta.espacio}
          afectada={afectadaPedido}
          onCerrar={() => setPidiendoPara(null)}
          onPedido={(texto) => {
            setPidiendoPara(null);
            setConfirmacion(texto);
            onPedidoInstalacion();
          }}
        />
      )}
    </article>
  );
};

export default TarjetaAlerta;
