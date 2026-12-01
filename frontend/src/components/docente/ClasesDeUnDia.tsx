import React, { useState } from 'react';
import { etiquetaTipoClase, grupoDeSeccion, textoFranjas } from '../../utils/horario';
import { plural } from '../../utils/texto';
import { Desplegable } from '../ui/Desplegable';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { SelectorHora } from '../ui/fechas/SelectorHora';
import ElegirEspacio from '../clases/ElegirEspacio';
import { EsqueletoCarga, EstadoVacio } from '../estudiante/ElementosHorario';
import { Aviso } from '../ui/Aviso';
import { BadgeEstado } from '../ui/BadgeEstado';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { GrupoAcciones } from '../ui/GrupoAcciones';
import { MenuAcciones } from '../ui/MenuAcciones';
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
import { formatearBloqueHorario, formatearNombre, formatearSeccion } from '../../utils/etiquetas';

/** Estable entre renders: `useCarga` relanza la petición (y oculta el error) si el cargador cambia. */
const cargarSeccionesDelDocente = () => obtenerSeccionesParaClase('docente');

type Modo = 'CAMBIO' | 'RECUPERACION';

const MODOS = [
  { valor: 'CAMBIO' as const, etiqueta: 'Cambiar de aula' },
  { valor: 'RECUPERACION' as const, etiqueta: 'Recuperar clase' },
];

/**
 * Una sección tal como la ve el docente: el curso y su grupo, con sus horas de teoría y de
 * laboratorio juntas. En la base son dos registros (`2` y `2-LAB`), las `partes`.
 */
interface SeccionDelDocente {
  clave: string;
  nombre: string;
  partes: SeccionParaClaseDTO[];
}

function seccionesDelDocente(registros: SeccionParaClaseDTO[]): SeccionDelDocente[] {
  const porClave = new Map<string, SeccionDelDocente>();
  for (const r of registros) {
    const grupo = grupoDeSeccion(r.codigoSeccion);
    const clave = `${r.codigoCurso}|${grupo}`;
    const actual = porClave.get(clave) ?? {
      clave,
      nombre: `${formatearNombre(r.nombreCurso)} · Grupo ${grupo}`,
      partes: [],
    };
    actual.partes.push(r);
    porClave.set(clave, actual);
  }
  // Teoría antes que laboratorio dentro de cada sección.
  for (const sec of porClave.values()) {
    sec.partes.sort((a, b) => a.tipoEspacioRequerido.localeCompare(b.tipoEspacioRequerido));
  }
  return [...porClave.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** “Teoría: Jue 18:00–20:00 · Laboratorio: Jue 20:00–22:00”, o solo las franjas si hay una parte. */
function horasDeSeccion(sec: SeccionDelDocente): string {
  if (sec.partes.length === 1) return textoFranjas(sec.partes[0].franjas);
  return sec.partes
    .map((p) => `${etiquetaTipoClase(p.tipoEspacioRequerido)}: ${textoFranjas(p.franjas)}`)
    .join(' · ');
}

/** El formulario de un pedido: la clase y la fecha, y después el espacio. */
const Formulario: React.FC<{
  modo: Modo;
  secciones: SeccionParaClaseDTO[];
  onCreada: () => void;
}> = ({ modo, secciones: registros, onCreada }) => {
  const secciones = seccionesDelDocente(registros);
  const [clave, setClave] = useState('');
  // La parte (teoría o laboratorio) de la clase elegida: decide el registro y el tipo de aula.
  const [seccionId, setSeccionId] = useState('');
  const [horarioId, setHorarioId] = useState('');
  const [fecha, setFecha] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const elegida = secciones.find((s) => s.clave === clave);
  const variasPartes = (elegida?.partes.length ?? 0) > 1;
  const seccion = elegida?.partes.find((p) => p.seccionId === seccionId);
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
      <Desplegable
        etiqueta="Sección"
        placeholder="Elige una sección…"
        filtrable
        valor={clave}
        onCambiar={(v) => {
          setClave(v);
          // Con una sola parte, ya se sabe cuál; con teoría y laboratorio, se elige después.
          const nueva = secciones.find((s) => s.clave === v);
          setSeccionId(nueva?.partes.length === 1 ? nueva.partes[0].seccionId : '');
          setHorarioId('');
          setFecha('');
        }}
        opciones={secciones.map((s) => ({
          valor: s.clave,
          etiqueta: s.nombre,
          descripcion: `${horasDeSeccion(s)} · ${plural(
            Math.max(...s.partes.map((p) => p.alumnos)),
            'alumno',
            'alumnos',
          )}`,
        }))}
      />

      {modo === 'CAMBIO' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Desplegable
            etiqueta="Clase"
            placeholder="Elige la clase…"
            valor={seccionId && horarioId ? `${seccionId}|${horarioId}` : ''}
            deshabilitado={!elegida}
            onCambiar={(v) => {
              const [sec, hor] = v.split('|');
              setSeccionId(sec);
              setHorarioId(hor);
              setFecha('');
            }}
            // Las horas de teoría y de laboratorio de la sección, en una sola lista.
            opciones={(elegida?.partes ?? []).flatMap((parte) =>
              parte.franjas.map((f) => ({
                valor: `${parte.seccionId}|${f.horarioId}`,
                etiqueta: formatearBloqueHorario(f.diaSemana, f.horaInicio, f.horaFin),
                descripcion: variasPartes
                  ? etiquetaTipoClase(parte.tipoEspacioRequerido)
                  : undefined,
              })),
            )}
          />
          <Desplegable
            etiqueta="Fecha"
            placeholder="Elige la fecha…"
            valor={fecha}
            deshabilitado={!franja}
            onCambiar={setFecha}
            opciones={(franja?.fechas ?? []).map((f) => ({ valor: f, etiqueta: textoDeFecha(f) }))}
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {variasPartes && elegida && (
            <div className="sm:col-span-3">
              <Desplegable
                etiqueta="¿Qué horas recuperas?"
                placeholder="Teoría o laboratorio…"
                valor={seccionId}
                onCambiar={setSeccionId}
                opciones={elegida.partes.map((p) => ({
                  valor: p.seccionId,
                  etiqueta: etiquetaTipoClase(p.tipoEspacioRequerido),
                  descripcion: textoFranjas(p.franjas),
                }))}
              />
            </div>
          )}
          <SelectorFecha
            etiqueta="Fecha"
            valor={fecha}
            min={seccion?.primeraFecha}
            max={seccion?.ultimaFecha ?? undefined}
            onCambiar={setFecha}
          />
          <SelectorHora etiqueta="Empieza" valor={horaInicio} onCambiar={setHoraInicio} />
          <SelectorHora etiqueta="Termina" valor={horaFin} onCambiar={setHoraFin} />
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
        “{clase.motivo}”{clase.pedidaPorDocente ? '' : ' · Cambio hecho por la administración'}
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
      {/* T-14: retirar libera el espacio reservado: va en “⋯”, en rojo, y pide confirmación. */}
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
 * DO-12 — en “Mis solicitudes”: cambiar el aula de una clase un día o recuperar una clase, y el
 * estado de cada pedido. El espacio queda reservado desde que se envía.
 */
/**
 * DO-06: en “Mis solicitudes” se muestra solo el formulario; la lista de pedidos es la única de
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
  const secciones = useCarga(cargarSeccionesDelDocente, {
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
    if (!secciones.datos) return <EsqueletoCarga texto="Cargando tus clases…" forma="formulario" />;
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
    if (!mias.datos) return <EsqueletoCarga texto="Cargando tus pedidos…" forma="filas" />;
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
        // Dentro de la ventana de “Nueva solicitud”, que ya tiene marco y título.
        className={`flex flex-col gap-3 ${
          soloFormulario ? '' : 'rounded-2xl border border-saie-divider bg-white p-5 shadow-sm'
        }`}
      >
        <h2
          id="titulo-clase-un-dia"
          className={soloFormulario ? 'sr-only' : 'm-0 text-lg font-bold'}
        >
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
