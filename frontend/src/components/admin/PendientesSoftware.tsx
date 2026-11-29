import React, { useState } from 'react';
import { CLAVE_RESUMEN_PENDIENTES } from '../../services/pendientes';
import { useCarga, invalidarCacheCarga } from '../../hooks/useCarga';
import { useAccion } from '../../hooks/useAccion';
import {
  anularPedidoInstalacion,
  obtenerEscaladas,
  obtenerPedidosInstalacion,
} from '../../services/admin';
import { obtenerSoftwarePorInstalar } from '../../services/solicitudesSoftware';
import { RUTAS } from '../../config/rutas';
import { BadgeEstado } from '../ui/BadgeEstado';
import { BotonEnlace } from '../ui/BotonEnlace';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { EsqueletoCarga, EstadoVacio } from '../ui/EstadosCarga';
import { EstadoError } from '../ui/EstadoError';
import { ICONOS } from '../ui/iconos';
import { CandidatosSeccion } from './CandidatosSeccion';
import type { PedidoInstalacionDTO } from '../../types/admin';
import {
  describirMotivoEscalamiento,
  rotuloSeccion,
  softwareFaltanteDeMotivo,
} from '../../utils/admin';
import { formatearBloqueHorario, formatearEspacio, formatearNombre } from '../../utils/etiquetas';
import { formatearDiaMes } from '../../utils/fechas';
import { plural } from '../../utils/texto';
import { fechaIsoEnLima, sumarDiasIso, textoDeFecha } from '../../utils/clasesEnFecha';
import { GrupoAcciones } from '../ui/GrupoAcciones';
import { MenuAcciones } from '../ui/MenuAcciones';

const CLASE_TARJETA = 'flex flex-col gap-1 rounded-lg bg-saie-canvas px-3 py-2 text-sm';

/** «Instalar aquí» con el laboratorio y lo que aún falta ya marcados (J-02). */
function rutaInstalar(p: PedidoInstalacionDTO): string {
  const params = new URLSearchParams({ lab: p.espacio.id });
  const faltan = p.software.filter((s) => !s.instalado).map((s) => s.id);
  if (faltan.length > 0) params.set('marcar', faltan.join(','));
  return `${RUTAS.cambioLaboratorio}?${params.toString()}`;
}

/** Cuánto falta para la fecha límite: vencida, hoy, en pocos días o más adelante. */
function plazo(fechaLimite: string | null): { texto: string; urgente: boolean } | null {
  if (!fechaLimite) return null;
  const hoy = fechaIsoEnLima(new Date());
  if (fechaLimite < hoy) return { texto: `venció el ${textoDeFecha(fechaLimite)}`, urgente: true };
  if (fechaLimite === hoy) return { texto: 'vence hoy', urgente: true };
  return {
    texto: `hasta el ${textoDeFecha(fechaLimite)}`,
    urgente: fechaLimite <= sumarDiasIso(hoy, 2),
  };
}

/**
 * B-01: lo que Coordinación pidió instalar, con el laboratorio, los programas y la fecha límite.
 * Se da por atendido solo, cuando el laboratorio queda con todo lo pedido.
 */
export const PedidosInstalacion: React.FC = () => {
  const pedidos = useCarga(obtenerPedidosInstalacion, { clave: 'pedidos-instalacion' });
  const accion = useAccion();
  const [anulando, setAnulando] = useState<PedidoInstalacionDTO | null>(null);

  if (pedidos.error) return <EstadoError mensaje={pedidos.error} onReintentar={pedidos.recargar} />;
  if (!pedidos.datos) return <EsqueletoCarga texto="Cargando pedidos de Coordinación…" />;
  const items = pedidos.datos;
  if (items.length === 0) return null;

  async function anular() {
    if (!anulando) return;
    const r = await accion.ejecutar(() => anularPedidoInstalacion(anulando.id), {
      exito: 'Pedido anulado.',
    });
    setAnulando(null);
    if (r?.ok) {
      invalidarCacheCarga('pedidos-instalacion');
      invalidarCacheCarga('escaladas');
      invalidarCacheCarga(CLAVE_RESUMEN_PENDIENTES);
      pedidos.recargar();
    }
  }

  return (
    <section aria-labelledby="titulo-pedidos" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="titulo-pedidos" className="m-0 text-base font-bold">
          Pedidos de Coordinación ({items.length})
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Al guardar el software en el laboratorio, el pedido se da por atendido y la sección se
          asigna sola.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((p) => {
          const limite = plazo(p.fechaLimite);
          const faltan = p.software.filter((s) => !s.instalado);
          return (
            <li key={p.id} className={`${CLASE_TARJETA} sm:flex-row sm:items-start sm:gap-4`}>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-saie-text">
                    Instalar {faltan.map((s) => s.nombre).join(', ')} en{' '}
                    {formatearEspacio(p.espacio)}
                  </span>
                  {limite?.urgente && <BadgeEstado tono="peligro">Urgente</BadgeEstado>}
                </div>
                <span className="text-saie-muted">
                  Para {rotuloSeccion({ ...p.seccion, tipoEspacioRequerido: 'LABORATORIO' })} ·{' '}
                  {p.seccion.codigoCurso} ·{' '}
                  {plural(p.seccion.alumnosMatriculados, 'alumno', 'alumnos')}
                </span>
                <span className="text-saie-muted">
                  {p.seccion.horarios
                    .map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin))
                    .join(' · ')}
                </span>
                <span className={limite?.urgente ? 'font-semibold text-saie-danger-strong' : ''}>
                  Pedido el {formatearDiaMes(p.creadoEn)}
                  {limite && ` · ${limite.texto}`}
                </span>
                {p.nota && <span>«{p.nota}»</span>}
                {!p.seccion.enRevision && (
                  <span className="text-saie-muted">
                    La sección ya tiene aula: el pedido puede anularse si ya no hace falta.
                  </span>
                )}
              </div>
              {/* T-14: anular el pedido va en «⋯», en rojo, y pide confirmación. */}
              <GrupoAcciones className="shrink-0">
                <MenuAcciones
                  etiqueta={`Más acciones del pedido para ${formatearEspacio(p.espacio)}`}
                  acciones={[
                    {
                      etiqueta: 'Anular el pedido',
                      peligro: true,
                      onSeleccionar: () => setAnulando(p),
                    },
                  ]}
                />
                <BotonEnlace to={rutaInstalar(p)} tamano="sm">
                  Instalar aquí
                </BotonEnlace>
              </GrupoAcciones>
            </li>
          );
        })}
      </ul>
      <DialogoConfirmacion
        abierto={anulando !== null}
        titulo="¿Anular el pedido?"
        descripcion="Coordinación verá que no se atendió. Úsalo si ya no hace falta o no se puede instalar."
        textoConfirmar="Anular pedido"
        variante="peligro"
        cargando={accion.cargando}
        textoCargando="Anulando…"
        onConfirmar={anular}
        onCancelar={() => setAnulando(null)}
      />
    </section>
  );
};

/**
 * J-19: lo que Coordinación aprobó para una sección y ningún laboratorio tiene. Sale solo en cuanto
 * un laboratorio lo tiene; cada pedido trae los laboratorios libres a la hora de la sección.
 */
export const SoftwarePorInstalar: React.FC = () => {
  const porInstalar = useCarga(obtenerSoftwarePorInstalar, { clave: 'software-por-instalar' });
  const items = porInstalar.datos ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="titulo-por-instalar" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="titulo-por-instalar" className="m-0 text-base font-bold">
          Aprobado y sin instalar ({items.length})
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Coordinación aprobó estos programas para una sección y ningún laboratorio los tiene. Sin
          ellos, la sección quedará en revisión en la próxima asignación.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((p) => (
          <li key={p.solicitudId} className={CLASE_TARJETA}>
            <span className="font-semibold text-saie-text">{p.software}</span>
            <span className="text-saie-muted">
              Para {rotuloSeccion({ ...p.seccion, tipoEspacioRequerido: 'LABORATORIO' })} ·{' '}
              {p.seccion.codigoCurso} · {p.docente}
              {p.fechaAprobacion && ` · aprobado el ${formatearDiaMes(p.fechaAprobacion)}`}
            </span>
            <div className="mt-1">
              <CandidatosSeccion seccionId={p.seccion.id} conInstalar />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

/**
 * Secciones que el motor escaló porque ningún laboratorio libre tiene el software que piden. Las
 * que ya tienen un pedido pendiente de Coordinación salen arriba, en «Pedidos de Coordinación».
 */
export const SeccionesEsperanSoftware: React.FC = () => {
  const escaladas = useCarga(obtenerEscaladas, { clave: 'escaladas' });
  const secciones = (escaladas.datos?.secciones ?? []).filter(
    (s) =>
      describirMotivoEscalamiento(s.motivoEscalamiento).codigo === 'SOFTWARE_FALTANTE' &&
      s.pedidoInstalacion?.estado !== 'PENDIENTE',
  );
  if (secciones.length === 0) return null;

  return (
    <section aria-labelledby="titulo-esperan-software" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="titulo-esperan-software" className="m-0 text-base font-bold">
          Secciones que esperan software ({secciones.length})
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          Ningún laboratorio libre a su hora tiene el software que piden. Elige dónde instalarlo: al
          guardar, la sección se asigna sola a ese laboratorio.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {secciones.map((s) => {
          const falta = softwareFaltanteDeMotivo(s.motivoEscalamiento);
          const horarios = s.seccion.horarios ?? [];
          return (
            <li key={s.asignacionId} className={CLASE_TARJETA}>
              <span className="font-semibold text-saie-text">{rotuloSeccion(s.seccion)}</span>
              {/* J-05: quién dicta y desde cuándo espera; la más antigua va primero. */}
              <span className="text-saie-muted">
                {s.seccion.codigoCurso}
                {s.seccion.docenteNombre && ` · ${formatearNombre(s.seccion.docenteNombre)}`}
                {` · espera desde el ${formatearDiaMes(s.esperaDesde ?? s.fechaEscalamiento)}`}
              </span>
              <span>
                <span className="text-saie-muted">Falta: </span>
                {falta.length > 0 ? falta.join(', ') : 'software requerido por la sección'}
              </span>
              <span className="text-saie-muted">
                {horarios.length > 0 &&
                  `${horarios.map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin)).join(' · ')} · `}
                {plural(
                  s.seccion.alumnosMatriculados,
                  'alumno matriculado',
                  'alumnos matriculados',
                )}
              </span>
              {/* J-01 / J-02: dónde instalar, con el laboratorio y los programas ya elegidos. */}
              <div className="mt-1">
                <CandidatosSeccion seccionId={s.seccion.id} conInstalar />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/** J-06: la pestaña «Secciones sin software» de Pendientes, con su estado vacío. */
export const PendientesSoftware: React.FC<{ hayAlgo: boolean | null }> = ({ hayAlgo }) => (
  <div className="flex flex-col gap-6">
    <PedidosInstalacion />
    <SeccionesEsperanSoftware />
    <SoftwarePorInstalar />
    {hayAlgo === false && (
      <EstadoVacio
        titulo="Ninguna sección espera software"
        icono={ICONOS.escudo}
        descripcion="No hay pedidos de Coordinación ni secciones bloqueadas por falta de programas."
      />
    )}
  </div>
);
