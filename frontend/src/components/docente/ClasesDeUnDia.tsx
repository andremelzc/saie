import React, { useState } from 'react';
import ElegirEspacio from '../clases/ElegirEspacio';
import { EsqueletoCarga, EstadoVacio } from '../estudiante/ElementosHorario';
import { Aviso } from '../ui/Aviso';
import { BadgeEstado } from '../ui/BadgeEstado';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { GrupoAcciones } from '../ui/GrupoAcciones';
import { MenuAcciones } from '../ui/MenuAcciones';
import { Campo } from '../ui/Campo';
import { CLASE_CAMPO } from '../ui/campos';
import { EstadoError } from '../ui/EstadoError';
import { ICONOS } from '../ui/iconos';
import { SelectorSegmentado } from '../ui/SelectorSegmentado';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import {
  obtenerMisClasesEnFecha,
  obtenerSeccionesParaClase,
  retirarClaseEnFecha,
} from '../../services/clasesEnFecha';
import type { ClaseEnFechaDTO, FranjaPedida, SeccionParaClaseDTO } from '../../types/clasesEnFecha';
import {
  TIPO_CLASE_FECHA,
  antesYDespues,
  cuandoDeClase,
  textoDeFecha,
} from '../../utils/clasesEnFecha';
import { ESTADO_CLASE_FECHA } from '../../utils/estadosClaseEnFecha';
import { formatearBloqueHorario } from '../../utils/etiquetas';
import { formatearSeccion } from '../../utils/etiquetas';

type Modo = 'CAMBIO' | 'RECUPERACION';

const MODOS = [
  { valor: 'CAMBIO' as const, etiqueta: 'Cambiar de aula' },
  { valor: 'RECUPERACION' as const, etiqueta: 'Recuperar clase' },
];

/** El formulario de un pedido: la clase y la fecha, y después el espacio. */
const Formulario: React.FC<{
  modo: Modo;
  secciones: SeccionParaClaseDTO[];
  onCreada: () => void;
}> = ({ modo, secciones, onCreada }) => {
  const [seccionId, setSeccionId] = useState('');
  const [horarioId, setHorarioId] = useState('');
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const seccion = secciones.find((s) => s.seccionId === seccionId);
  const franja = seccion?.franjas.find((f) => f.horarioId === horarioId);

  let pedida: FranjaPedida | null = null;
  if (seccion && fecha) {
    if (modo === 'CAMBIO') {
      if (franja) pedida = { seccionId, horarioId, fecha };
    } else if (horaInicio && horaFin > horaInicio) {
      pedida = { seccionId, fecha, horaInicio, horaFin };
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Campo etiqueta="Sección">
        <select
          value={seccionId}
          onChange={(e) => {
            setSeccionId(e.target.value);
            setHorarioId('');
            setFecha('');
          }}
          className={CLASE_CAMPO}
        >
          <option value="">Elige una sección…</option>
          {secciones.map((s) => (
            <option key={s.seccionId} value={s.seccionId}>
              {formatearSeccion(s)}
            </option>
          ))}
        </select>
      </Campo>

      {modo === 'CAMBIO' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Clase">
            <select
              value={horarioId}
              disabled={!seccion}
              onChange={(e) => {
                setHorarioId(e.target.value);
                setFecha('');
              }}
              className={CLASE_CAMPO}
            >
              <option value="">Elige la clase…</option>
              {seccion?.franjas.map((f) => (
                <option key={f.horarioId} value={f.horarioId}>
                  {formatearBloqueHorario(f.diaSemana, f.horaInicio, f.horaFin)}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Fecha">
            <select
              value={fecha}
              disabled={!franja}
              onChange={(e) => setFecha(e.target.value)}
              className={CLASE_CAMPO}
            >
              <option value="">Elige la fecha…</option>
              {franja?.fechas.map((f) => (
                <option key={f} value={f}>
                  {textoDeFecha(f)}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo etiqueta="Fecha">
            <input
              type="date"
              value={fecha}
              min={seccion?.primeraFecha}
              max={seccion?.ultimaFecha ?? undefined}
              onChange={(e) => setFecha(e.target.value)}
              className={CLASE_CAMPO}
            />
          </Campo>
          <Campo etiqueta="Empieza">
            <input
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
              className={CLASE_CAMPO}
            />
          </Campo>
          <Campo etiqueta="Termina">
            <input
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
              className={CLASE_CAMPO}
            />
          </Campo>
        </div>
      )}

      {pedida && seccion && (
        <ElegirEspacio
          key={Object.values(pedida).join('|')}
          ambito="docente"
          franja={pedida}
          tipoInicial={seccion.tipoEspacioRequerido}
          onCreada={onCreada}
        />
      )}
    </div>
  );
};

const FilaClase: React.FC<{ clase: ClaseEnFechaDTO; onRetirar: () => void }> = ({
  clase,
  onRetirar,
}) => {
  const estado = ESTADO_CLASE_FECHA[clase.estado];
  const pendiente = clase.estado === 'PENDIENTE' && !clase.finalizada;
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 min-w-0 text-base font-bold">
          {formatearSeccion({
            nombreCurso: clase.curso.nombre,
            codigoSeccion: clase.codigoSeccion,
          })}
          <span className="block text-sm font-normal text-saie-muted">
            {TIPO_CLASE_FECHA[clase.tipo]} · {cuandoDeClase(clase)}
          </span>
        </h4>
        <BadgeEstado tono={estado.tono}>
          {clase.estado === 'PENDIENTE' && clase.finalizada ? 'Venció' : estado.etiqueta}
        </BadgeEstado>
      </header>
      <p className="m-0 text-sm">{antesYDespues(clase)}</p>
      <p className="m-0 text-sm text-saie-muted">
        «{clase.motivo}»{clase.pedidaPorDocente ? '' : ' · Cambio hecho por la administración'}
      </p>
      {clase.motivoRechazo && (
        <Aviso tono="error">
          {clase.estado === 'ANULADA' ? 'Se anuló' : 'Coordinación lo rechazó'}:{' '}
          {clase.motivoRechazo}
        </Aviso>
      )}
      {clase.sinAula && (
        <Aviso tono="advertencia">Se quedó sin aula; Coordinación la está buscando.</Aviso>
      )}
      {/* T-14: retirar libera el espacio reservado: va en «⋯», en rojo, y pide confirmación. */}
      {pendiente && clase.pedidaPorDocente && (
        <GrupoAcciones>
          <MenuAcciones
            variante="boton"
            etiqueta="Más acciones del pedido"
            acciones={[{ etiqueta: 'Retirar el pedido', peligro: true, onSeleccionar: onRetirar }]}
          />
        </GrupoAcciones>
      )}
    </li>
  );
};

/**
 * DO-12 — en «Mis solicitudes»: cambiar el aula de una clase un día o recuperar una clase, y el
 * estado de cada pedido. El espacio queda reservado desde que se envía.
 */
/**
 * DO-06: en «Mis solicitudes» se muestra solo el formulario; la lista de pedidos es la única de
 * la pantalla, y `onEnviado` la recarga.
 */
interface PropsFormularioPedido {
  soloFormulario?: boolean;
  onEnviado?: () => void;
}

export const ClasesDeUnDia: React.FC<PropsFormularioPedido> = ({
  soloFormulario = false,
  onEnviado,
}) => {
  const secciones = useCarga(() => obtenerSeccionesParaClase('docente'), {
    clave: 'secciones-clase-en-fecha',
  });
  const mias = useCarga(obtenerMisClasesEnFecha, { clave: 'mis-clases-en-fecha' });
  const retiro = useAccion();
  const [modo, setModo] = useState<Modo>('CAMBIO');
  // Tras un envío, el formulario vuelve a empezar.
  const [version, setVersion] = useState(0);

  const [retirando, setRetirando] = useState<ClaseEnFechaDTO | null>(null);

  async function retirar(id: string) {
    const r = await retiro.ejecutar(() => retirarClaseEnFecha(id), {
      exito: 'Pedido retirado: el espacio quedó libre.',
    });
    setRetirando(null);
    if (r?.ok) mias.recargar();
  }

  const renderFormulario = (): React.ReactNode => {
    if (secciones.error) {
      return <EstadoError mensaje={secciones.error} onReintentar={secciones.recargar} />;
    }
    if (!secciones.datos) return <EsqueletoCarga texto="Cargando tus clases…" />;
    if (secciones.datos.length === 0) {
      return <Aviso tono="info">No tienes secciones en el periodo vigente.</Aviso>;
    }
    return (
      <Formulario
        key={`${modo}-${version}`}
        modo={modo}
        secciones={secciones.datos}
        onCreada={() => {
          setVersion((v) => v + 1);
          mias.recargar();
          onEnviado?.();
        }}
      />
    );
  };

  const renderLista = (): React.ReactNode => {
    if (mias.error) return <EstadoError mensaje={mias.error} onReintentar={mias.recargar} />;
    if (!mias.datos) return <EsqueletoCarga texto="Cargando tus pedidos…" />;
    if (mias.datos.length === 0) {
      return (
        <EstadoVacio
          titulo="Aún no has pedido clases de un solo día"
          icono={ICONOS.calendario}
          descripcion="Aquí verás cada pedido y la respuesta de Coordinación."
        />
      );
    }
    return (
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {mias.datos.map((c) => (
          <FilaClase key={c.id} clase={c} onRetirar={() => setRetirando(c)} />
        ))}
      </ul>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="titulo-clase-un-dia"
        className="flex flex-col gap-3 rounded-2xl border border-saie-divider bg-white p-5 shadow-sm"
      >
        <h2 id="titulo-clase-un-dia" className="m-0 text-lg font-bold">
          Clases de un solo día
        </h2>
        <p className="m-0 text-sm text-saie-muted">
          El espacio que elijas queda reservado mientras Coordinación lo aprueba. Un cambio de aula
          no cambia la hora.
        </p>
        <SelectorSegmentado
          opciones={MODOS}
          valor={modo}
          onCambiar={setModo}
          etiquetaGrupo="Qué quieres pedir"
          className="self-start"
        />
        {renderFormulario()}
      </section>

      {!soloFormulario && (
        <section aria-labelledby="titulo-mis-clases-un-dia" className="flex flex-col gap-3">
          <h2 id="titulo-mis-clases-un-dia" className="m-0 text-lg font-bold">
            Mis clases de un solo día
          </h2>
          {renderLista()}
        </section>
      )}
      <DialogoConfirmacion
        abierto={retirando !== null}
        titulo="¿Retirar el pedido?"
        descripcion={
          retirando
            ? `Se cancela el pedido para ${cuandoDeClase(retirando)} y el espacio reservado queda libre. Si lo necesitas otra vez, tendrás que pedirlo de nuevo.`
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
    </div>
  );
};

export default ClasesDeUnDia;
