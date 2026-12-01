import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PaginaDocente from '../../components/docente/PaginaDocente';
import AsistenteSolicitud from '../../components/docente/AsistenteSolicitud';
import { TIPOS_SOLICITUD } from '../../components/docente/tiposSolicitud';
import { EsqueletoCarga, EstadoVacio } from '../../components/estudiante/ElementosHorario';
import { BadgeEstado, type TonoBadge } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { EstadoError } from '../../components/ui/EstadoError';
import { ICONOS } from '../../components/ui/iconos';
import {
  CELDA_FILA,
  FilaDesplegable,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { retirarClaseEnFecha } from '../../services/clasesEnFecha';
import {
  CLAVE_ACCESIBILIDAD_DOCENTE,
  CLAVE_SOLICITUDES_DOCENTE,
  obtenerSolicitudesDocente,
  type SolicitudDocenteDTO,
  type TipoSolicitudDocente,
} from '../../services/solicitudesDocente';
import { formatearFechaCorta } from '../../utils/fechas';

const ETIQUETA_TIPO: Record<TipoSolicitudDocente, string> = {
  SOFTWARE: 'Software',
  TIPO_AULA: 'Tipo de aula',
  ACCESIBILIDAD: 'Piso 1',
  CLASE_DIA: 'Clase de un día',
};

const ESTADOS: Record<string, { etiqueta: string; tono: TonoBadge }> = {
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'advertencia' },
  APROBADA: { etiqueta: 'Aprobada', tono: 'exito' },
  RECHAZADA: { etiqueta: 'Rechazada', tono: 'peligro' },
  RETIRADA: { etiqueta: 'Retirada', tono: 'neutro' },
  ANULADA: { etiqueta: 'Anulada', tono: 'neutro' },
};

type Filtro = 'PENDIENTES' | 'RESUELTAS' | 'TODAS';

const COLUMNAS = 'lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_7rem_7rem_6rem]';
const TITULOS = ['Pedido', 'Tipo', 'Estado', 'Fecha'];

const FilaSolicitud: React.FC<{
  s: SolicitudDocenteDTO;
  abierta: boolean;
  onAlternar: () => void;
  onRetirar: () => void;
}> = ({ s, abierta, onAlternar, onRetirar }) => {
  const estado = ESTADOS[s.estado] ?? { etiqueta: s.estado, tono: 'neutro' as const };
  const rechazada = s.estado === 'RECHAZADA' || s.estado === 'ANULADA';
  const retirable = s.tipo === 'CLASE_DIA' && s.estado === 'PENDIENTE';
  return (
    <FilaDesplegable
      columnas={COLUMNAS}
      nombre={s.resumen}
      abierta={abierta}
      onAlternar={onAlternar}
      celdas={
        <>
          <span className={`${CELDA_FILA} text-sm font-semibold`}>{s.resumen}</span>
          <span className={`${CELDA_FILA} text-sm text-saie-muted`}>{ETIQUETA_TIPO[s.tipo]}</span>
          <span className={CELDA_FILA}>
            <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>
          </span>
          <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
            {formatearFechaCorta(s.creadaEn)}
          </span>
        </>
      }
    >
      {s.motivo && (
        <p className="m-0 text-sm text-saie-text">
          <span className="font-semibold">Tu motivo: </span>“{s.motivo}”
        </p>
      )}
      {s.respuesta ? (
        <p
          className={`m-0 rounded-lg px-3 py-2 text-sm ${
            rechazada
              ? 'bg-saie-danger-soft text-saie-danger-strong'
              : 'bg-saie-canvas text-saie-text'
          }`}
        >
          <span className="block text-xs font-semibold">
            Respuesta de Coordinación
            {s.fechaRespuesta ? ` · ${formatearFechaCorta(s.fechaRespuesta)}` : ''}
          </span>
          {s.respuesta}
        </p>
      ) : (
        <p className="m-0 text-sm text-saie-muted">
          {s.estado === 'PENDIENTE'
            ? 'Coordinación aún no ha respondido.'
            : 'Sin comentario de Coordinación.'}
        </p>
      )}
      {retirable && (
        // T-14: acción destructiva, con confirmación.
        <div className="flex justify-end">
          <Boton variante="fantasma" tamano="sm" onClick={onRetirar}>
            Retirar el pedido
          </Boton>
        </div>
      )}
    </FilaDesplegable>
  );
};

/**
 * DO-06: “Mis solicitudes”. Todo lo que el docente pide a Coordinación (software, tipo de aula,
 * aulas en el piso 1 y clases de un día) se pide con “Nueva solicitud” y se sigue en una sola
 * lista, con el estado y la respuesta de cada pedido.
 */
export const SolicitudesDocentePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const lista = useCarga(obtenerSolicitudesDocente, { clave: CLAVE_SOLICITUDES_DOCENTE });
  const retiro = useAccion();
  const [filtro, setFiltro] = useState<Filtro>('TODAS');
  // `?nueva=software` abre el asistente ya en ese tipo (enlaces desde otras pantallas).
  const nueva = TIPOS_SOLICITUD.find((t) => t.url === params.get('nueva'))?.tipo ?? null;
  const [abierto, setAbierto] = useState(false);
  const [abiertaClave, setAbiertaClave] = useState<string | null>(null);
  const [retirando, setRetirando] = useState<SolicitudDocenteDTO | null>(null);

  const cerrar = () => {
    setAbierto(false);
    if (params.has('nueva')) {
      const siguientes = new URLSearchParams(params);
      siguientes.delete('nueva');
      setParams(siguientes, { replace: true });
    }
  };

  const alEnviar = () => {
    invalidarCacheCarga(CLAVE_ACCESIBILIDAD_DOCENTE);
    lista.recargar();
    cerrar();
  };

  async function retirar(id: string) {
    const r = await retiro.ejecutar(() => retirarClaseEnFecha(id), {
      exito: 'Pedido retirado: el espacio quedó libre.',
    });
    setRetirando(null);
    if (r?.ok) lista.recargar();
  }

  const todas = lista.datos ?? [];
  const pendientes = todas.filter((s) => s.estado === 'PENDIENTE');
  const resueltas = todas.filter((s) => s.estado !== 'PENDIENTE');
  const visibles =
    filtro === 'PENDIENTES' ? pendientes : filtro === 'RESUELTAS' ? resueltas : todas;
  const renderLista = (): React.ReactNode => {
    if (lista.error) return <EstadoError mensaje={lista.error} onReintentar={lista.recargar} />;
    if (!lista.datos) {
      return (
        <EsqueletoCarga
          texto="Cargando tus solicitudes…"
          forma="tabla"
          columnas={COLUMNAS}
          celdas={TITULOS.length}
        />
      );
    }
    if (visibles.length === 0) {
      return (
        <EstadoVacio
          titulo={
            filtro === 'PENDIENTES'
              ? 'No tienes solicitudes pendientes'
              : todas.length === 0
                ? 'Aún no has enviado solicitudes'
                : 'No tienes solicitudes resueltas'
          }
          icono={ICONOS.portapapeles}
          descripcion="Aquí verás cada pedido, su estado y la respuesta de Coordinación."
        />
      );
    }
    return (
      <TablaDesplegable etiqueta="Mis pedidos" columnas={COLUMNAS} titulos={TITULOS}>
        {visibles.map((s) => {
          const clave = `${s.tipo}-${s.id}`;
          return (
            <FilaSolicitud
              key={clave}
              s={s}
              abierta={abiertaClave === clave}
              onAlternar={() => setAbiertaClave((previa) => (previa === clave ? null : clave))}
              onRetirar={() => setRetirando(s)}
            />
          );
        })}
      </TablaDesplegable>
    );
  };

  return (
    <PaginaDocente
      titulo="Mis solicitudes"
      descripcion="Lo que pides a Coordinación y en qué quedó cada pedido"
      acciones={<Boton onClick={() => setAbierto(true)}>Nueva solicitud</Boton>}
    >
      <section aria-label="Mis pedidos" className="flex flex-col gap-3">
        <SelectorSegmentado
          subrayado
          etiquetaGrupo="Estado de mis solicitudes"
          valor={filtro}
          onCambiar={setFiltro}
          opciones={[
            { valor: 'TODAS', etiqueta: `Todas (${todas.length})` },
            { valor: 'PENDIENTES', etiqueta: `Pendientes (${pendientes.length})` },
            { valor: 'RESUELTAS', etiqueta: `Resueltas (${resueltas.length})` },
          ]}
        />
        {renderLista()}
      </section>
      <AsistenteSolicitud
        abierto={abierto || nueva !== null}
        tipoInicial={nueva}
        onCerrar={cerrar}
        onEnviado={alEnviar}
        onCambioAccesibilidad={() => {
          invalidarCacheCarga(CLAVE_ACCESIBILIDAD_DOCENTE);
          lista.recargar();
        }}
      />
      <DialogoConfirmacion
        abierto={retirando !== null}
        titulo="¿Retirar el pedido?"
        descripcion={
          retirando
            ? `Se cancela “${retirando.resumen}” y el espacio reservado queda libre. Si lo necesitas otra vez, tendrás que pedirlo de nuevo.`
            : ''
        }
        textoConfirmar="Retirar el pedido"
        variante="peligro"
        cargando={retiro.cargando}
        textoCargando="Retirando…"
        onConfirmar={() => {
          if (retirando) void retirar(retirando.id);
        }}
        onCancelar={() => setRetirando(null)}
      />
    </PaginaDocente>
  );
};

export default SolicitudesDocentePage;
