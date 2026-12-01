import React, { useState } from 'react';
import { AvisoError } from './LayoutAdmin';
import { AsignarAMano } from './AsignarAMano';
import { PedirInstalacion } from './PedirInstalacion';
import { Boton } from '../ui/Boton';
import { LineaTiempoSeccion } from './LineaTiempoSeccion';
import { useAccion } from '../../hooks/useAccion';
import { obtenerEspacios, reintentarSeccion } from '../../services/admin';
import type {
  PedidoDeSeccionDTO,
  ResumenAsignacionDTO,
  SeccionEscaladaDTO,
} from '../../types/admin';
import {
  describirMotivoEscalamiento,
  fraseMotivoEscalamiento,
  rotuloSeccion,
  softwareFaltanteDeMotivo,
} from '../../utils/admin';
import { textoDeFecha } from '../../utils/clasesEnFecha';
import { compararEspacios, formatearEspacios, formatearNombre } from '../../utils/etiquetas';
import { formatearDiaMes, formatearFechaCorta } from '../../utils/fechas';
import { BloqueProblema, DatosClave, PieDetalle } from './detalle/PiezasDetalle';
import { ICONOS } from '../ui/iconos';
import { Icono } from '../ui/Icono';

/** Resultado de reintentar una sección: sigue en revisión, se le asignó aula o conserva la suya. */
function textoResultado(resumen: ResumenAsignacionDTO, anterior: SeccionEscaladaDTO): string {
  if (resumen.escaladas > 0) {
    // B-03: si el motivo es el mismo que antes, nada cambió desde el último intento.
    const motivo = resumen.resultados[0]?.motivoEscalamiento ?? null;
    if (motivo === anterior.motivoEscalamiento) {
      return `Sigue en revisión: nada cambió desde el último intento (${formatearFechaCorta(anterior.fechaEscalamiento)}). Reintenta cuando se instale el software, se libere un espacio o cambie el horario.`;
    }
    return 'Esta sección sigue en revisión, ahora por otro motivo.';
  }
  if (resumen.asignadas > 0) return 'Se le asignó un aula a esta sección.';
  return 'Esta sección conserva el aula que ya tenía.';
}

/**
 * Reintento con éxito: dice qué sección se resolvió y en qué espacios quedó, porque la fila sale
 * de la lista. Si no se pueden nombrar los espacios, basta con la sección.
 */
async function textoAsignada(resumen: ResumenAsignacionDTO, seccion: SeccionEscaladaDTO) {
  const rotulo = `“${rotuloSeccion(seccion.seccion)}”`;
  const ids = new Set(resumen.resultados[0]?.espacioIds ?? []);
  try {
    const espacios = (await obtenerEspacios(seccion.seccion.tipoEspacioRequerido))
      .filter((e) => ids.has(e.id))
      .sort(compararEspacios);
    if (espacios.length > 0) {
      return `${rotulo} ya tiene ${espacios.length === 1 ? 'espacio' : 'espacios'}: ${formatearEspacios(espacios, 'largo')}.`;
    }
  } catch {
    // Sin la lista de espacios, se dice solo la sección.
  }
  return `${rotulo} ya tiene aula.`;
}

/**
 * B-01: los pedidos a Jefatura de la sección, juntos por estado: “Pedido a Jefatura el 29 nov.
 * (pendiente, hasta el viernes 4 dic.): Lab 01, Lab 02 y Lab 03 · Antiguo.” y, si ya se instaló en
 * alguno, “Ya instalado en Lab 01: reintenta si no se asignó sola”.
 */
const LineasPedido: React.FC<{ pedidos: PedidoDeSeccionDTO[] }> = ({ pedidos }) => {
  const pendientes = pedidos.filter((p) => p.estado === 'PENDIENTE');
  const atendidos = pedidos.filter((p) => p.estado === 'ATENDIDO');
  // El más antiguo de los pendientes da la fecha; la fecha límite, el primero que la tenga.
  const primero = pendientes[pendientes.length - 1];
  const limite = pendientes.find((p) => p.fechaLimite)?.fechaLimite;
  const lugares = (lista: PedidoDeSeccionDTO[]) =>
    formatearEspacios([...lista.map((p) => p.espacio)].sort(compararEspacios));
  return (
    <>
      {primero && (
        <p className="m-0 text-sm text-saie-text">
          Pedido a Jefatura el {formatearDiaMes(primero.creadoEn)} (pendiente
          {limite ? `, hasta el ${textoDeFecha(limite)}` : ''}): {lugares(pendientes)}.
        </p>
      )}
      {atendidos.length > 0 && (
        <p className="m-0 text-sm font-semibold text-saie-success-strong">
          Ya instalado en {lugares(atendidos)}: reintenta si no se asignó sola.
        </p>
      )}
    </>
  );
};

/** “61 alumnos”, del número de matriculados. */
function textoAlumnos(n: number): string {
  return `${n} ${n === 1 ? 'alumno' : 'alumnos'}`;
}

/** “(40 vacantes)” del motivo del motor: lo que suman los espacios libres. */
function vacantesDelMotivo(descripcion: string): number | null {
  const n = descripcion.match(/\((\d+) vacantes\)/)?.[1];
  return n ? Number(n) : null;
}

/**
 * La causa, debajo de la consecuencia: por qué el motor no encontró espacio. El día y la hora ya
 * están en la fila; los alumnos solo se nombran cuando la causa es el aforo.
 */
function causaMotivo(seccion: SeccionEscaladaDTO, sinProgramas = false): string {
  const { codigo, descripcion } = describirMotivoEscalamiento(seccion.motivoEscalamiento);
  const alumnos = textoAlumnos(seccion.seccion.alumnosMatriculados);
  const esLaboratorio = seccion.seccion.tipoEspacioRequerido === 'LABORATORIO';
  const espacios = esLaboratorio ? 'laboratorios' : 'aulas';
  // “los laboratorios” / “las aulas”, con sus adjetivos.
  const los = esLaboratorio ? 'los' : 'las';
  const todos = esLaboratorio ? 'todos' : 'todas';
  const juntos = esLaboratorio ? 'juntos' : 'juntas';
  const pedidos = softwareFaltanteDeMotivo(seccion.motivoEscalamiento);
  const programas = sinProgramas
    ? ''
    : (pedidos.length > 0
        ? pedidos
        : (seccion.seccion.softwareRequerido ?? []).map((s) => `${s.nombre} ${s.version}`.trim())
      )
        .map((p) => `“${p}”`)
        .join(', ');
  const vacantes = vacantesDelMotivo(descripcion);
  switch (seccion.motivoTipo ?? codigo) {
    case 'SOFTWARE_FALTANTE':
      // No está instalado en ningún laboratorio: la solución es instalarlo, no otro horario.
      if (descripcion.startsWith('Ningún laboratorio tiene instalado')) {
        return `Ningún laboratorio tiene instalado ${programas || 'el software que pide la sección'}.`;
      }
      // F-07: hay laboratorios con el software, pero no alcanzan.
      return descripcion.startsWith('Solo ')
        ? `Los laboratorios libres que tienen ${programas || 'el software que pide'} no alcanzan para ${alumnos}.`
        : `Ningún laboratorio libre a esa hora tiene ${programas || 'el software que pide la sección'}.`;
    case 'CAPACIDAD_INSUFICIENTE':
      if (/campus/i.test(descripcion)) {
        return `Ni juntando ${todos} ${los} ${espacios} del campus caben ${alumnos}.`;
      }
      return vacantes !== null
        ? `${los === 'los' ? 'Los' : 'Las'} ${espacios} libres a esa hora suman ${vacantes} sitios y hacen falta ${seccion.seccion.alumnosMatriculados}.`
        : `Ningún espacio libre a esa hora alcanza para ${alumnos}.`;
    case 'HORARIO_BLOQUEADO':
      return `${todos === 'todos' ? 'Todos' : 'Todas'} ${los} ${espacios} están ${esLaboratorio ? 'ocupados' : 'ocupadas'} a esa hora.`;
    case 'CONTIGUEDAD_NO_ALCANZADA':
      return `Sumando ${espacios} libres habría sitio, pero no están ${juntos} en el mismo piso.`;
    case 'SIN_ESPACIOS_DISPONIBLES':
      return `No hay ${espacios} registrados de este tipo.`;
    default:
      return fraseMotivoEscalamiento(seccion);
  }
}

/**
 * Detalle de una sección sin aula, desplegado en “Alertas”, de más a menos importante: qué pasó,
 * desde cuándo no tiene espacio y quién la dicta, y qué se puede hacer (lo principal según el
 * motivo), con el historial al final de esa fila. Los laboratorios libres a su hora se ven dentro
 * de “Pedir instalación” y “Asignar a mano”, que se completan aquí.
 */
export const DetalleSinAula: React.FC<{
  seccion: SeccionEscaladaDTO;
  /** El resultado del último reintento, mientras la sección siga en la lista. */
  resultado: string | null;
  onResultado: (texto: string) => void;
  /** Algo cambió: hay que volver a pedir las listas. */
  onCambio: () => void;
}> = ({ seccion, resultado, onResultado, onCambio }) => {
  const accion = useAccion();
  const [formulario, setFormulario] = useState<'pedir' | 'mano' | 'historial' | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);

  async function reintentar() {
    setErrorAccion(null);
    const r = await accion.ejecutar(() => reintentarSeccion(seccion.seccion.id), {
      avisarError: false,
    });
    if (r?.ok) {
      onResultado(
        r.valor.asignadas > 0 && r.valor.escaladas === 0
          ? await textoAsignada(r.valor, seccion)
          : textoResultado(r.valor, seccion),
      );
      onCambio();
    } else if (r) {
      setErrorAccion(r.error);
    }
  }

  const motivo = describirMotivoEscalamiento(seccion.motivoEscalamiento);
  const esLaboratorio = seccion.seccion.tipoEspacioRequerido === 'LABORATORIO';
  const faltaSoftware = esLaboratorio && motivo.codigo === 'SOFTWARE_FALTANTE';
  // B-01: el pedido a Jefatura queda registrado; mientras siga pendiente no se repite.
  // Todos los pedidos vigentes (uno por laboratorio); el backend antiguo manda solo el último.
  const pedidos =
    seccion.pedidosInstalacion ?? (seccion.pedidoInstalacion ? [seccion.pedidoInstalacion] : []);
  const puedePedir = faltaSoftware && !pedidos.some((p) => p.estado === 'PENDIENTE');
  const desde = formatearDiaMes(seccion.esperaDesde ?? seccion.fechaEscalamiento);
  const lugar = esLaboratorio ? 'laboratorio' : 'aula';
  const anteriores = [...(seccion.asignacionAnterior ?? [])].sort(compararEspacios);
  const conSoftware = esLaboratorio && (seccion.seccion.softwareRequerido?.length ?? 0) > 0;

  // Asignar a mano, pedir la instalación o ver el historial ocupan el modal en lugar del detalle,
  // con “Volver al detalle”: no se apilan debajo de él.
  if (formulario === 'mano') {
    return (
      <AsignarAMano
        enPagina
        seccion={seccion}
        onCerrar={() => setFormulario(null)}
        onAsignada={onCambio}
      />
    );
  }
  if (formulario === 'pedir') {
    return (
      <PedirInstalacion
        enPagina
        seccion={seccion}
        onCerrar={() => setFormulario(null)}
        onPedido={(texto) => {
          // Caso 2: la sección sigue sin aula; el aviso dice que falta reintentar.
          setFormulario(null);
          onResultado(texto);
          onCambio();
        }}
      />
    );
  }
  if (formulario === 'historial') {
    return (
      <section className="saie-fundido flex flex-col gap-4">
        <button
          type="button"
          onClick={() => setFormulario(null)}
          className="inline-flex cursor-pointer items-center gap-1 self-start border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline"
        >
          <span aria-hidden="true">←</span> Volver al detalle
        </button>
        <h3 className="m-0 text-base font-bold text-saie-text">Historial</h3>
        <LineaTiempoSeccion seccionId={seccion.seccion.id} />
      </section>
    );
  }

  return (
    <>
      {/* 1. Qué pasa y por qué; el pedido a Jefatura cambia lo que conviene hacer: va con ellos. */}
      <BloqueProblema
        titulo={`${textoAlumnos(seccion.seccion.alumnosMatriculados)} sin ${lugar}`}
        icono={esLaboratorio ? ICONOS.monitor : ICONOS.edificio}
      >
        <p className="m-0">{causaMotivo(seccion, conSoftware)}</p>
      </BloqueProblema>

      {/* Lo que ya está en marcha, aparte del problema: cambia qué conviene hacer. */}
      {pedidos.length > 0 && faltaSoftware && (
        <div className="flex items-start gap-2 text-sm">
          <Icono trazo={ICONOS.calendario} className="mt-0.5 h-4 w-4 shrink-0 text-saie-muted" />
          <div className="flex flex-col gap-0.5">
            <LineasPedido pedidos={pedidos} />
          </div>
        </div>
      )}

      {/* 2. Los datos de la sección, como rótulo y valor. */}
      <DatosClave
        datos={[
          {
            etiqueta: 'Docente',
            valor: seccion.seccion.docenteNombre
              ? formatearNombre(seccion.seccion.docenteNombre)
              : 'Sin docente',
          },
          { etiqueta: 'Alumnos', valor: seccion.seccion.alumnosMatriculados },
          { etiqueta: `Sin ${lugar} desde`, valor: desde },
          conSoftware && {
            etiqueta: 'Software que pide',
            valor: seccion.seccion
              .softwareRequerido!.map((sw) => `${sw.nombre} ${sw.version}`.trim())
              .join(', '),
          },
          anteriores.length > 0 && {
            etiqueta: 'Antes estaba en',
            valor: formatearEspacios(anteriores, 'largo'),
          },
        ]}
      />

      {errorAccion && <AvisoError mensaje={errorAccion} onReintentar={reintentar} />}
      {resultado && (
        <p role="status" className="m-0 text-sm font-semibold text-saie-text">
          {resultado}
        </p>
      )}

      {/* 3. Qué se puede hacer, al pie; el historial, a la izquierda. */}
      <PieDetalle
        izquierda={
          <button
            type="button"
            onClick={() => setFormulario('historial')}
            aria-label={`Historial de ${rotuloSeccion(seccion.seccion)}`}
            className="inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent p-0 font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            Ver historial
          </button>
        }
      >
        <Boton
          variante="fantasma"
          tamano="sm"
          onClick={reintentar}
          cargando={accion.cargando}
          textoCargando="Reintentando…"
          title="Vuelve a ejecutar la asignación de esta sección"
        >
          Reintentar
        </Boton>
        <Boton
          variante={puedePedir ? 'secundario' : 'primario'}
          tamano="sm"
          onClick={() => setFormulario('mano')}
        >
          Asignar a mano
        </Boton>
        {puedePedir && (
          <Boton tamano="sm" onClick={() => setFormulario('pedir')}>
            Pedir instalación
          </Boton>
        )}
      </PieDetalle>
    </>
  );
};

export default DetalleSinAula;
