import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PaginaDocente from '../../components/docente/PaginaDocente';
import AccesibilidadDocente from '../../components/docente/AccesibilidadDocente';
import CambiarTipoAula from '../../components/docente/CambiarTipoAula';
import ClasesDeUnDia from '../../components/docente/ClasesDeUnDia';
import PedirSoftware from '../../components/docente/PedirSoftware';
import { EsqueletoCarga, EstadoVacio } from '../../components/estudiante/ElementosHorario';
import { BadgeEstado, type TonoBadge } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { EstadoError } from '../../components/ui/EstadoError';
import { ICONOS } from '../../components/ui/iconos';
import { Modal } from '../../components/ui/Modal';
import {
  CELDA_FILA,
  FilaDesplegable,
  TablaDesplegable,
} from '../../components/ui/TablaDesplegable';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { retirarClaseEnFecha } from '../../services/clasesEnFecha';
import { CLAVE_HORARIO_DOCENTE, obtenerHorarioDocente } from '../../services/docente';
import {
  CLAVE_ACCESIBILIDAD_DOCENTE,
  CLAVE_SOLICITUDES_DOCENTE,
  obtenerSolicitudesDocente,
  type SolicitudDocenteDTO,
  type TipoSolicitudDocente,
} from '../../services/solicitudesDocente';
import { formatearFechaCorta } from '../../utils/fechas';

const TIPOS: { tipo: TipoSolicitudDocente; etiqueta: string; descripcion: string; url: string }[] =
  [
    {
      tipo: 'SOFTWARE',
      etiqueta: 'Software',
      descripcion: 'Un programa que tu clase de laboratorio necesita',
      url: 'software',
    },
    {
      tipo: 'TIPO_AULA',
      etiqueta: 'Cambiar el tipo de aula',
      descripcion: 'Dictar todo un grupo en laboratorio o todo en aula teórica',
      url: 'tipo-aula',
    },
    {
      tipo: 'ACCESIBILIDAD',
      etiqueta: 'Aulas en el piso 1',
      descripcion: 'Que tus clases sean en el piso 1',
      url: 'accesibilidad',
    },
    {
      tipo: 'CLASE_DIA',
      etiqueta: 'Clase de un solo día',
      descripcion: 'Cambiar el aula de una fecha o recuperar una clase',
      url: 'clase-dia',
    },
  ];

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

/** El formulario de cambiar el tipo de aula necesita el horario del docente. */
const FormularioTipoAula: React.FC<{ onEnviado: () => void }> = ({ onEnviado }) => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorarioDocente, {
    clave: CLAVE_HORARIO_DOCENTE,
  });
  if (cargando && !datos) return <EsqueletoCarga texto="Cargando tus clases…" forma="formulario" />;
  if (error) {
    return (
      <EstadoError mensaje={`No pudimos cargar tus clases. ${error}`} onReintentar={recargar} />
    );
  }
  return datos ? <CambiarTipoAula horario={datos} soloFormulario onEnviado={onEnviado} /> : null;
};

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
          <span className="font-semibold">Tu motivo: </span>«{s.motivo}»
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
 * DO-06: «Mis solicitudes». Todo lo que el docente pide a Coordinación (software, tipo de aula,
 * aulas en el piso 1 y clases de un día) se pide con «Nueva solicitud» y se sigue en una sola
 * lista, con el estado y la respuesta de cada pedido.
 */
export const SolicitudesDocentePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const lista = useCarga(obtenerSolicitudesDocente, { clave: CLAVE_SOLICITUDES_DOCENTE });
  const retiro = useAccion();
  const [filtro, setFiltro] = useState<Filtro>('TODAS');
  const nueva = TIPOS.find((t) => t.url === params.get('nueva'))?.tipo ?? null;
  const [eligiendo, setEligiendo] = useState(false);
  /** Hay algo escrito en el formulario: cerrar la ventana pide confirmar. */
  const [escrito, setEscrito] = useState(false);
  const [abiertaClave, setAbiertaClave] = useState<string | null>(null);
  const [retirando, setRetirando] = useState<SolicitudDocenteDTO | null>(null);

  const abrir = (tipo: TipoSolicitudDocente | null) => {
    const siguientes = new URLSearchParams(params);
    const url = TIPOS.find((t) => t.tipo === tipo)?.url;
    if (url) siguientes.set('nueva', url);
    else siguientes.delete('nueva');
    setParams(siguientes, { replace: true });
    setEligiendo(false);
    setEscrito(false);
  };

  const alEnviar = () => {
    invalidarCacheCarga(CLAVE_ACCESIBILIDAD_DOCENTE);
    lista.recargar();
    abrir(null);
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
  const tipoAbierto = TIPOS.find((t) => t.tipo === nueva);

  const renderFormulario = (): React.ReactNode => {
    switch (nueva) {
      case 'SOFTWARE':
        return <PedirSoftware onEnviado={alEnviar} />;
      case 'TIPO_AULA':
        return <FormularioTipoAula onEnviado={alEnviar} />;
      case 'ACCESIBILIDAD':
        // Sin cerrar al enviar: el bloque muestra en qué quedó el pedido y deja retirarlo.
        return <AccesibilidadDocente sinMarco onEnviado={lista.recargar} />;
      case 'CLASE_DIA':
        return <ClasesDeUnDia soloFormulario onEnviado={alEnviar} />;
      default:
        return null;
    }
  };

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
      acciones={<Boton onClick={() => setEligiendo(true)}>Nueva solicitud</Boton>}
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
      <Modal
        abierto={eligiendo || tipoAbierto !== undefined}
        onCerrar={() => abrir(null)}
        titulo={
          tipoAbierto
            ? `Nueva solicitud: ${tipoAbierto.etiqueta.toLowerCase()}`
            : '¿Qué quieres pedir?'
        }
        subtitulo={tipoAbierto?.descripcion}
        hayCambios={escrito}
      >
        {tipoAbierto ? (
          <div onInput={() => setEscrito(true)}>{renderFormulario()}</div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {TIPOS.map((t) => (
              <li key={t.tipo}>
                <button
                  type="button"
                  onClick={() => abrir(t.tipo)}
                  className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-xl border border-saie-divider bg-white px-4 py-3 text-left transition-colors hover:border-saie-primary hover:bg-saie-primary/5 focus-visible:outline-2 focus-visible:outline-saie-primary"
                >
                  <span className="text-sm font-semibold text-saie-text">{t.etiqueta}</span>
                  <span className="text-sm text-saie-muted">{t.descripcion}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <DialogoConfirmacion
        abierto={retirando !== null}
        titulo="¿Retirar el pedido?"
        descripcion={
          retirando
            ? `Se cancela «${retirando.resumen}» y el espacio reservado queda libre. Si lo necesitas otra vez, tendrás que pedirlo de nuevo.`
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
