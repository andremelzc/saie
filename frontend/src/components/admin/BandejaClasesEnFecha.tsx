import React, { useState } from 'react';
import DialogoRechazoSolicitud from './DialogoRechazoSolicitud';
import { AvisoError } from './LayoutAdmin';
import { Aviso } from '../ui/Aviso';
import { BadgeEstado } from '../ui/BadgeEstado';
import { Boton } from '../ui/Boton';
import { BotonEnlace } from '../ui/BotonEnlace';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import { RUTAS } from '../../config/rutas';
import {
  anularClaseEnFecha,
  obtenerClasesParaCoordinacion,
  resolverClaseEnFecha,
} from '../../services/clasesEnFecha';
import type { ClaseEnFechaDTO } from '../../types/clasesEnFecha';
import { TIPO_CLASE_FECHA, antesYDespues, cuandoDeClase } from '../../utils/clasesEnFecha';
import { ESTADO_CLASE_FECHA } from '../../utils/estadosClaseEnFecha';
import { plural } from '../../utils/texto';
import { MotivoSolicitante, PestanasBandeja } from './Bandeja';
import { listaDeBandeja, type EstadoBandeja } from './bandejaEstado';
import { formatearSeccion } from '../../utils/etiquetas';
import { GrupoAcciones } from '../ui/GrupoAcciones';
import { MenuAcciones } from '../ui/MenuAcciones';

const Tarjeta: React.FC<{ clase: ClaseEnFechaDTO; acciones: React.ReactNode }> = ({
  clase,
  acciones,
}) => (
  <li className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h4 className="m-0 text-base font-bold">
          {formatearSeccion({
            nombreCurso: clase.curso.nombre,
            codigoSeccion: clase.codigoSeccion,
          })}
          <span className="saie-codigo text-sm font-normal text-saie-muted">
            {' '}
            · {clase.curso.codigo}
          </span>
        </h4>
        <p className="m-0 text-sm text-saie-muted">
          {TIPO_CLASE_FECHA[clase.tipo]} · {clase.docente ?? 'Sin docente'} ·{' '}
          {plural(clase.alumnos, 'alumno', 'alumnos')}
          {clase.pedidaPorDocente ? '' : ' · hecho por la administración'}
        </p>
      </div>
      <div className="flex gap-2">
        {clase.urgente && <BadgeEstado tono="peligro">Urgente</BadgeEstado>}
        <BadgeEstado tono={ESTADO_CLASE_FECHA[clase.estado].tono}>
          {ESTADO_CLASE_FECHA[clase.estado].etiqueta}
        </BadgeEstado>
      </div>
    </div>
    <p className="m-0 text-sm">
      <strong className="font-semibold">{cuandoDeClase(clase)}:</strong> {antesYDespues(clase)}
    </p>
    {clase.pedidaPorDocente ? (
      <MotivoSolicitante quien="docente" texto={clase.motivo} />
    ) : (
      clase.motivo && (
        <p className="m-0 text-sm text-saie-text">
          <span className="font-semibold">Motivo: </span>
          {clase.motivo}
        </p>
      )
    )}
    {clase.sinAula && (
      <Aviso tono="advertencia">
        <strong>Se quedó sin aula</strong> tras una asignación. Muévela desde «Mover clases de este
        día»{clase.estado === 'PENDIENTE' ? ' o recházala' : ' o anúlala'}.
      </Aviso>
    )}
    {clase.holgado && !clase.sinAula && (
      <Aviso tono="info">El espacio tiene más del doble de lugares que alumnos.</Aviso>
    )}
    <GrupoAcciones className="border-t border-saie-divider pt-3">{acciones}</GrupoAcciones>
  </li>
);

/**
 * DO-12 — la parte de «Solicitudes de aula» para las clases de un solo día: las que se quedaron
 * sin aula y las pendientes (urgentes primero), las aprobadas por venir y cuántas lleva cada
 * docente en el periodo.
 */
export const BandejaClasesEnFecha: React.FC = () => {
  const { datos, error, recargar } = useCarga(obtenerClasesParaCoordinacion, {
    clave: 'clases-en-fecha-admin',
  });
  const accion = useAccion();
  const [rechazando, setRechazando] = useState<ClaseEnFechaDTO | null>(null);
  const [anulando, setAnulando] = useState<ClaseEnFechaDTO | null>(null);
  const [vista, setVista] = useState<EstadoBandeja>('PENDIENTES');

  async function ejecutar(fn: () => Promise<unknown>, exito: string) {
    const r = await accion.ejecutar(fn, { exito });
    setRechazando(null);
    setAnulando(null);
    // También al fallar: la lista pudo cambiar.
    if (r) recargar();
  }

  const acciones = (c: ClaseEnFechaDTO) =>
    c.estado === 'PENDIENTE' ? (
      <>
        <Boton variante="cancelar" tamano="sm" onClick={() => setRechazando(c)}>
          Rechazar
        </Boton>
        <Boton
          tamano="sm"
          disabled={c.sinAula || accion.cargando}
          onClick={() =>
            ejecutar(
              () => resolverClaseEnFecha(c.id, { decision: 'APROBAR' }),
              'Aprobada. Se avisará a los alumnos.',
            )
          }
        >
          Aprobar
        </Boton>
      </>
    ) : (
      // T-14: anular una clase ya aprobada no se deshace: va en «⋯», en rojo, y pide el motivo.
      <MenuAcciones
        variante="boton"
        etiqueta={`Más acciones de la clase de ${c.curso.codigo}`}
        acciones={[
          { etiqueta: 'Anular la clase', peligro: true, onSeleccionar: () => setAnulando(c) },
        ]}
      />
    );

  const lista = (clases: ClaseEnFechaDTO[], vacio: string) =>
    clases.length === 0 ? (
      <p className="m-0 text-sm text-saie-muted">{vacio}</p>
    ) : (
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {clases.map((c) => (
          <Tarjeta key={c.id} clase={c} acciones={acciones(c)} />
        ))}
      </ul>
    );

  return (
    <section aria-labelledby="titulo-bandeja-un-dia" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-bandeja-un-dia" className="m-0 text-lg font-bold">
          Clases de un solo día
        </h2>
        <BotonEnlace to={RUTAS.moverClasesAdmin} variante="secundario" tamano="sm">
          Mover clases de este día
        </BotonEnlace>
      </div>
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {!datos && !error && <EsqueletoCarga texto="Cargando clases de un solo día…" />}
      {datos && (
        <>
          {/* D-02: Pendientes son las por resolver y las que se quedaron sin aula (van primero);
              Resueltas, las aprobadas para hoy y los próximos días. */}
          <PestanasBandeja
            valor={vista}
            onCambiar={setVista}
            pendientes={datos.sinAula.length + datos.pendientes.length}
            resueltas={datos.proximas.length}
            etiqueta="Estado de las clases de un solo día"
          />
          {lista(
            listaDeBandeja(vista, [...datos.sinAula, ...datos.pendientes], datos.proximas),
            vista === 'RESUELTAS'
              ? 'No hay clases de un solo día aprobadas por venir.'
              : 'No hay pedidos por resolver.',
          )}
          {datos.porDocente.length > 0 && (
            <p className="m-0 text-sm text-saie-muted">
              Aprobadas en el periodo por docente:{' '}
              {datos.porDocente.map((d) => `${d.docente} (${d.total})`).join(', ')}.
            </p>
          )}
        </>
      )}

      {rechazando && (
        <DialogoRechazoSolicitud
          titulo={`¿Rechazar el pedido de ${rechazando.curso.codigo}?`}
          idBase="clase-un-dia"
          destinatario="el docente"
          textoConfirmar="Rechazar y liberar el espacio"
          cargando={accion.cargando}
          onConfirmar={(motivo) =>
            ejecutar(
              () => resolverClaseEnFecha(rechazando.id, { decision: 'RECHAZAR', motivo }),
              'Pedido rechazado.',
            )
          }
          onCancelar={() => setRechazando(null)}
        />
      )}
      {anulando && (
        <DialogoRechazoSolicitud
          titulo={`¿Anular la clase de ${anulando.curso.codigo} (${cuandoDeClase(anulando)})?`}
          idBase="anular-clase-un-dia"
          destinatario="el docente"
          accion="anulación"
          textoConfirmar="Anular y avisar"
          cargando={accion.cargando}
          onConfirmar={(motivo) =>
            ejecutar(() => anularClaseEnFecha(anulando.id, motivo), 'Clase anulada.')
          }
          onCancelar={() => setAnulando(null)}
        />
      )}
    </section>
  );
};

export default BandejaClasesEnFecha;
