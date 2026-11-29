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
  if (cargando && !datos) return <EsqueletoCarga texto="Cargando tus clases…" />;
  if (error) {
    return (
      <EstadoError mensaje={`No pudimos cargar tus clases. ${error}`} onReintentar={recargar} />
    );
  }
  return datos ? <CambiarTipoAula horario={datos} soloFormulario onEnviado={onEnviado} /> : null;
};

const FilaSolicitud: React.FC<{ s: SolicitudDocenteDTO; onRetirar: () => void }> = ({
  s,
  onRetirar,
}) => {
  const estado = ESTADOS[s.estado] ?? { etiqueta: s.estado, tono: 'neutro' as const };
  const rechazada = s.estado === 'RECHAZADA' || s.estado === 'ANULADA';
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-saie-muted">
            {ETIQUETA_TIPO[s.tipo]}
          </p>
          <h3 className="m-0 text-base font-bold">{s.resumen}</h3>
          <p className="m-0 text-sm text-saie-muted">
            La enviaste el {formatearFechaCorta(s.creadaEn)}
          </p>
        </div>
        <BadgeEstado tono={estado.tono}>{estado.etiqueta}</BadgeEstado>
      </div>
      {s.motivo && (
        <p className="m-0 text-sm text-saie-text">
          <span className="font-semibold">Tu motivo: </span>«{s.motivo}»
        </p>
      )}
      {s.respuesta && (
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
      )}
      {s.tipo === 'CLASE_DIA' && s.estado === 'PENDIENTE' && (
        // T-14: acción destructiva, con variante de peligro y confirmación.
        <Boton variante="peligro" tamano="sm" claseContenedor="self-start" onClick={onRetirar}>
          Retirar el pedido
        </Boton>
      )}
    </li>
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
  const [retirando, setRetirando] = useState<SolicitudDocenteDTO | null>(null);

  const abrir = (tipo: TipoSolicitudDocente | null) => {
    const siguientes = new URLSearchParams(params);
    const url = TIPOS.find((t) => t.tipo === tipo)?.url;
    if (url) siguientes.set('nueva', url);
    else siguientes.delete('nueva');
    setParams(siguientes, { replace: true });
    setEligiendo(false);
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
        return <AccesibilidadDocente onEnviado={lista.recargar} />;
      case 'CLASE_DIA':
        return <ClasesDeUnDia soloFormulario onEnviado={alEnviar} />;
      default:
        return null;
    }
  };

  const renderLista = (): React.ReactNode => {
    if (lista.error) return <EstadoError mensaje={lista.error} onReintentar={lista.recargar} />;
    if (!lista.datos) return <EsqueletoCarga texto="Cargando tus solicitudes…" />;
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
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {visibles.map((s) => (
          <FilaSolicitud key={`${s.tipo}-${s.id}`} s={s} onRetirar={() => setRetirando(s)} />
        ))}
      </ul>
    );
  };

  return (
    <PaginaDocente
      titulo="Mis solicitudes"
      descripcion="Lo que pides a Coordinación y en qué quedó cada pedido"
    >
      {tipoAbierto ? (
        <section
          aria-labelledby="titulo-nueva-solicitud"
          className="flex flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="titulo-nueva-solicitud" className="m-0 text-lg font-bold">
                Nueva solicitud: {tipoAbierto.etiqueta.toLowerCase()}
              </h2>
              <p className="m-0 text-sm text-saie-muted">{tipoAbierto.descripcion}</p>
            </div>
            <Boton variante="cancelar" onClick={() => abrir(null)}>
              Cerrar
            </Boton>
          </div>
          {renderFormulario()}
        </section>
      ) : eligiendo ? (
        <section
          aria-labelledby="titulo-tipo-solicitud"
          className="flex flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 id="titulo-tipo-solicitud" className="m-0 text-lg font-bold">
              ¿Qué quieres pedir?
            </h2>
            <Boton variante="cancelar" onClick={() => setEligiendo(false)}>
              Cancelar
            </Boton>
          </div>
          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
            {TIPOS.map((t) => (
              <li key={t.tipo}>
                <button
                  type="button"
                  onClick={() => abrir(t.tipo)}
                  className="flex h-full w-full flex-col items-start gap-0.5 rounded-xl border border-saie-divider p-4 text-left hover:border-saie-primary focus-visible:outline-2 focus-visible:outline-saie-primary"
                >
                  <span className="font-semibold text-saie-text">{t.etiqueta}</span>
                  <span className="text-sm text-saie-muted">{t.descripcion}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <Boton claseContenedor="self-start" onClick={() => setEligiendo(true)}>
          Nueva solicitud
        </Boton>
      )}

      <section aria-labelledby="titulo-lista-solicitudes" className="flex flex-col gap-3">
        <h2 id="titulo-lista-solicitudes" className="m-0 text-lg font-bold">
          Mis pedidos
        </h2>
        <SelectorSegmentado
          etiquetaGrupo="Estado de mis solicitudes"
          className="self-start"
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
