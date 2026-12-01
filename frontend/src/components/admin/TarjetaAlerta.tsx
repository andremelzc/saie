import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PARAMS_SECCIONES, RUTAS } from '../../config/rutas';
import { clasesBoton } from '../ui/clasesBoton';
import type { AlertaDTO, SimulacionReubicacionDTO, TipoAlerta } from '../../types/admin';
import { formatearFechaAlerta } from '../../utils/fechas';
import { etiquetaTipoAlerta } from '../../utils/diccionarios';
import { BadgeEstado } from '../ui/BadgeEstado';
import { Boton } from '../ui/Boton';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { DialogoReubicacion } from './DialogoReubicacion';
import { ICONOS } from '../ui/iconos';
import { Icono } from '../ui/Icono';
import { DetalleTecnico } from '../ui/DetalleTecnico';
import {
  fraseDeAlerta,
  nombreAfectada,
  afectadaSigueMal,
  problemaDeAfectada,
  tituloDeAlerta,
} from '../../utils/alertas';
import { BloqueProblema, PieDetalle, SeccionDetalle } from './detalle/PiezasDetalle';
import { tieneDetalleTecnico } from '../../utils/textoMotor';
import { formatearEspacio } from '../../utils/etiquetas';
import { formatearDiaMes } from '../../utils/fechas';
import { textoDeFecha } from '../../utils/clasesEnFecha';
import { PedirInstalacionEnAula } from './PedirInstalacionEnAula';

/** Issue 4.9 — fila/tarjeta de alerta. Cada tipo tiene color, ícono y etiqueta propios. */

const MAX_CURSOS_VISIBLES = 4;

/**
 * El porqué de una alerta de accesibilidad, en una frase normal: el motor lo deja al final de su
 * texto (“… quedó en el piso 3 porque no había lugar en el piso 1”).
 */
function porqueAccesibilidad(motivo: string | null | undefined): string | null {
  const m = motivo?.match(/quedó (en el piso \d+) porque (.+?)\.?$/i);
  if (!m) return null;
  return `Quedó ${m[1]} porque ${m[2]}.`;
}

/** Lleva a la sección en “Secciones”, buscada y marcada, para cambiarle el aula. */
function enlaceSeccion(a: { seccionId?: string; codigoCurso: string }): string | null {
  if (!a.seccionId) return null;
  const params = new URLSearchParams({
    [PARAMS_SECCIONES.buscar]: a.codigoCurso,
    [PARAMS_SECCIONES.seccion]: a.seccionId,
  });
  return `${RUTAS.seccionesAdmin}?${params.toString()}`;
}

/** “1 curso” o “3 cursos”: el número de cursos que quedan plegados. */
function textoCursosOcultos(cantidad: number): string {
  return cantidad === 1 ? 'sección' : 'secciones';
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

  // Accesibilidad: no se reubica sola; se abre la sección para buscarle un aula en el piso 1.
  const enlaceAccesible =
    alerta.tipo === 'ACCESIBILIDAD' && cursos.length === 1 ? enlaceSeccion(cursos[0]) : null;

  const botones = !resuelta &&
    (onResolver || onReubicar || paraPedir.length > 0 || puedeInstalar || enlaceAccesible) && (
      <>
        {enlaceAccesible && (
          <Link to={enlaceAccesible} className={clasesBoton('primario', 'sm')}>
            Abrir la sección
          </Link>
        )}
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
        {puedeInstalar && (
          <Boton variante="primario" tamano="sm" onClick={onInstalar} disabled={ocupada}>
            Instalar en este laboratorio
          </Boton>
        )}
        {onReubicar && cursos.length > 0 && alerta.tipo !== 'ACCESIBILIDAD' && (
          <>
            <Boton
              // Con software que se puede instalar ahí, reubicar es la alternativa.
              variante={paraPedir.length > 0 || conPedido.length > 0 ? 'secundario' : 'primario'}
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
      </>
    );

  // Pedir la instalación ocupa el lugar del detalle (con “Volver al detalle”), no va debajo.
  if (afectadaPedido && onPedidoInstalacion) {
    return (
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
    );
  }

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
      {!enFila && (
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
          <BadgeEstado tono={resuelta ? 'exito' : 'peligro'}>
            {resuelta ? 'Resuelta' : 'Pendiente'}
          </BadgeEstado>
        </header>
      )}

      {/* 1. Qué pasa, en una frase; lo que cambia qué hacer (el pedido ya hecho) va con ella. */}
      <BloqueProblema
        titulo={tituloDeAlerta(alerta.tipo, cursos)}
        tono={alerta.tipo === 'ACCESIBILIDAD' ? 'advertencia' : 'peligro'}
        icono={estilo.trazo}
      >
        {/* Accesibilidad: el porqué en una frase; las demás, el detalle del motor si aporta. */}
        {alerta.tipo === 'ACCESIBILIDAD'
          ? porqueAccesibilidad(alerta.motivo) && (
              <p className="m-0">{porqueAccesibilidad(alerta.motivo)}</p>
            )
          : cursos.length === 0 &&
            tieneDetalleTecnico(frase, alerta.motivo) && <DetalleTecnico texto={alerta.motivo} />}
      </BloqueProblema>

      {/* Lo que ya está en marcha, aparte del problema: cambia qué conviene hacer. */}
      {conPedido.map((c) => (
        <p key={c.asignacionId} className="m-0 flex items-start gap-2 text-sm text-saie-text">
          <Icono trazo={ICONOS.calendario} className="mt-0.5 h-4 w-4 shrink-0 text-saie-muted" />
          <span>
            Pedido a Jefatura el {formatearDiaMes(c.pedidoInstalacion!.creadoEn).replace(/\.$/, '')}
            {cursos.length > 1 ? ` (${nombreAfectada(c)})` : ''}
            {c.pedidoInstalacion!.fechaLimite
              ? `, para antes del ${textoDeFecha(c.pedidoInstalacion!.fechaLimite)}`
              : ''}
            : la alerta se cierra sola cuando lo instalen.
          </span>
        </p>
      ))}
      {confirmacion && (
        <p role="status" className="m-0 text-sm font-semibold text-saie-success-strong">
          {confirmacion}
        </p>
      )}

      {/* 2. A quién afecta: una sección por renglón, con lo que le pasa a cada una. */}
      {cursos.length > 0 && (
        <SeccionDetalle titulo={`Secciones afectadas (${cursos.length})`}>
          <ul className="m-0 list-none divide-y divide-saie-divider rounded-lg border border-saie-divider p-0">
            {visibles.map((a) => (
              // Siempre en dos líneas: la sección y, debajo, lo que le pasa.
              <li key={a.asignacionId} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold text-saie-text">{nombreAfectada(a)}</span>{' '}
                  <span className="saie-codigo text-saie-muted">{a.codigoCurso}</span>
                </span>
                {problemaDeAfectada(alerta.tipo, a, alerta.espacio) && (
                  <span
                    className={
                      afectadaSigueMal(alerta.tipo, a)
                        ? 'text-saie-danger-strong'
                        : 'text-saie-muted'
                    }
                  >
                    {problemaDeAfectada(alerta.tipo, a, alerta.espacio)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {cursos.length > MAX_CURSOS_VISIBLES && (
            <Boton
              variante="fantasma"
              tamano="sm"
              onClick={() => setMostrarTodos((v) => !v)}
              aria-expanded={mostrarTodos}
              className="self-start"
            >
              {mostrarTodos ? 'Ver menos' : `+${ocultos} ${textoCursosOcultos(ocultos)} más`}
            </Boton>
          )}
        </SeccionDetalle>
      )}

      {/* 3. Las acciones, al pie; a la izquierda, desde cuándo. */}
      <PieDetalle
        izquierda={
          <time dateTime={alerta.fechaDeteccion}>
            Detectada el {formatearFechaAlerta(alerta.fechaDeteccion)}
          </time>
        }
      >
        {botones}
      </PieDetalle>
    </article>
  );
};

export default TarjetaAlerta;
