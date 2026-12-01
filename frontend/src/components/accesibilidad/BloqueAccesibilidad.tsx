import React, { useState } from 'react';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { Campo } from '../ui/Campo';
import { Icono } from '../ui/Icono';
import { ICONOS } from '../ui/iconos';
import { CLASE_CAMPO } from '../ui/campos';
import { EstadoError } from '../ui/EstadoError';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import type {
  ClasePiso1DTO,
  DeclaracionAccesibilidad,
  EstadoPersonalAccesibilidadDTO,
} from '../../types/accesibilidad';
import { formatearBloqueHorario, formatearEspacios } from '../../utils/etiquetas';
import { formatearFechaCivil, formatearFechaCorta } from '../../utils/fechas';
import { validarFechaFinCondicion } from '../../utils/perfil';
import { formatearSeccion } from '../../utils/etiquetas';

const MAX_COMENTARIO = 300;

/** “ hasta el 20 de diciembre de 2026” o vacío si no vence. */
function textoHasta(fecha: string | null | undefined): string {
  return fecha ? ` hasta el ${formatearFechaCivil(fecha) ?? fecha}` : '';
}

/** En qué quedó el último pedido. */
export function EstadoPedido({ datos }: { datos: EstadoPersonalAccesibilidadDTO }) {
  const s = datos.solicitud;
  if (datos.aprobada) {
    return (
      <Aviso tono="exito" role="status">
        <strong className="font-semibold">Aprobada.</strong> El sistema prioriza aulas del piso 1
        para tus clases{textoHasta(datos.vigenteHasta)}.
      </Aviso>
    );
  }
  if (s?.estado === 'PENDIENTE') {
    return (
      <Aviso tono="advertencia" role="status">
        <strong className="font-semibold">Pendiente.</strong> Coordinación Académica la está
        revisando (la enviaste el {formatearFechaCorta(s.fechaSolicitud)}
        {s.fechaFin ? `, la pediste${textoHasta(s.fechaFin)}` : ''}). Mientras tanto tus aulas no
        cambian.
      </Aviso>
    );
  }
  if (s?.estado === 'RECHAZADA') {
    return (
      <Aviso tono="error" role="status">
        <strong className="font-semibold">No aprobada.</strong>{' '}
        {s.motivoRechazo ?? 'Coordinación Académica no la aprobó.'} Si tu situación cambió, puedes
        volver a pedirla.
      </Aviso>
    );
  }
  return null;
}

/** ES-07 y AC-07: cuántas clases quedaron en el piso 1 y, una por una, las que siguen arriba. */
export function ResultadoPiso1({
  clases,
  notaRuta = false,
}: {
  clases: ClasePiso1DTO[];
  notaRuta?: boolean;
}) {
  if (clases.length === 0) return null;
  const fuera = clases.filter((c) => !c.enPiso1);
  const dentro = clases.length - fuera.length;
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm font-semibold text-saie-text">
        {dentro} de tus {clases.length} clases de la semana {dentro === 1 ? 'quedó' : 'quedaron'} en
        el piso 1.
      </p>
      {fuera.length > 0 && (
        <>
          <p className="m-0 text-sm text-saie-muted">
            Estas siguen fuera del piso 1{notaRuta ? '; la ruta te lleva por el ascensor' : ''}:
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {fuera.map((c) => (
              <li
                key={`${c.seccionId}-${c.diaSemana}-${c.horaInicio}`}
                className="rounded-xl border border-saie-divider p-3 text-sm"
              >
                <span className="block font-semibold">{formatearSeccion(c)}</span>
                <span className="block text-saie-muted">
                  {formatearBloqueHorario(c.diaSemana, c.horaInicio, c.horaFin)}
                </span>
                <span className="block">
                  {c.espacios.length > 0
                    ? formatearEspacios(c.espacios, 'largo')
                    : 'Sin aula por ahora'}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export interface BloqueAccesibilidadProps {
  /** Clave de la caché de carga; distinta por portal. */
  clave: string;
  obtener: () => Promise<EstadoPersonalAccesibilidadDTO>;
  declarar: (entrada: DeclaracionAccesibilidad) => Promise<EstadoPersonalAccesibilidadDTO>;
  /** En el portal del alumno, el resultado recuerda que la ruta va por el ascensor. */
  notaRuta?: boolean;
  /** DO-06: avisa a “Mis solicitudes” para que recargue su lista. */
  onEnviado?: () => void;
  /** Dentro de una ventana, que ya tiene marco y título. */
  sinMarco?: boolean;
}

/**
 * ES-07: el bloque “Accesibilidad”, igual para alumnos y docentes. Pide aulas en el piso 1,
 * permanente o hasta una fecha, con un comentario opcional y sin pedir diagnósticos; Coordinación
 * lo aprueba (Issues 3.60 y 3.61).
 */
export const BloqueAccesibilidad: React.FC<BloqueAccesibilidadProps> = ({
  clave,
  obtener,
  declarar,
  notaRuta,
  onEnviado,
  sinMarco = false,
}) => {
  const { datos, error, recargar } = useCarga(obtener, { clave });
  const accion = useAccion();
  const [fechaFin, setFechaFin] = useState('');
  const [comentario, setComentario] = useState('');
  const [errorFecha, setErrorFecha] = useState<string | null>(null);
  /** T-14: retirar el pedido se confirma antes. */
  const [confirmandoRetiro, setConfirmandoRetiro] = useState(false);

  const declarada = datos?.aprobada === true || datos?.solicitud?.estado === 'PENDIENTE';
  const idTitulo = `titulo-${clave.replace(/[^a-z0-9]+/gi, '-')}`;

  async function enviar(declarado: boolean) {
    if (declarado) {
      const errorEncontrado = validarFechaFinCondicion(fechaFin);
      setErrorFecha(errorEncontrado);
      if (errorEncontrado) return;
    }
    const nota = comentario.trim();
    const resultado = await accion.ejecutar(
      () =>
        declarar(
          declarado
            ? { declarado, fechaFin: fechaFin || null, ...(nota && { comentario: nota }) }
            : { declarado },
        ),
      {
        exito: declarado
          ? 'Solicitud enviada. Coordinación la revisará.'
          : 'Listo: ya no pides aulas en el piso 1.',
      },
    );
    setConfirmandoRetiro(false);
    if (resultado?.ok) {
      setFechaFin('');
      setComentario('');
      recargar();
      onEnviado?.();
    }
  }

  return (
    <section
      aria-labelledby={idTitulo}
      className={`flex flex-col gap-4 ${
        sinMarco ? '' : 'rounded-2xl border border-saie-divider bg-white p-5 shadow-sm sm:p-6'
      }`}
    >
      {/* La misma cabecera que “Datos personales”: ícono, título y una línea que lo explica. */}
      {sinMarco ? (
        <h2 id={idTitulo} className="sr-only">
          Accesibilidad
        </h2>
      ) : (
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-saie-primary/10 text-saie-primary"
          >
            <Icono trazo={ICONOS.edificio} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 id={idTitulo} className="m-0 font-serif text-xl font-bold leading-7">
              Accesibilidad
            </h2>
            <p className="m-0 mt-0.5 text-sm text-saie-muted">
              ¿Necesitas que tus clases sean en el piso 1?
            </p>
          </div>
        </div>
      )}
      <p className="m-0 text-sm text-saie-text">
        Pídelo aquí: cuando Coordinación Académica lo apruebe, el sistema prioriza aulas del piso 1
        para tus clases. No hace falta que expliques tu condición ni que envíes diagnósticos.
      </p>

      {error && <EstadoError mensaje={error} onReintentar={recargar} />}
      {datos && <EstadoPedido datos={datos} />}
      {datos?.aprobada && datos.clases && (
        <ResultadoPiso1 clases={datos.clases} notaRuta={notaRuta} />
      )}

      {datos && !declarada && (
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectorFecha
            etiqueta="¿Hasta cuándo? (solo si es temporal)"
            ayuda="Déjala vacía si no tiene fin."
            valor={fechaFin}
            onCambiar={(v) => {
              setFechaFin(v);
              setErrorFecha(null);
            }}
            error={errorFecha}
          />
          <Campo
            className="sm:col-span-2"
            etiqueta="Comentario (opcional)"
            ayuda="Algo que ayude a ubicarte mejor, por ejemplo “evitar escaleras”. Sin diagnósticos."
          >
            <textarea
              value={comentario}
              maxLength={MAX_COMENTARIO}
              rows={2}
              onChange={(e) => setComentario(e.target.value)}
              className={`${CLASE_CAMPO} py-3`}
            />
          </Campo>
          <Boton
            tamano="sm"
            claseContenedor="self-start sm:col-span-2"
            onClick={() => enviar(true)}
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            Pedir aulas en el piso 1
          </Boton>
        </div>
      )}

      {datos && declarada && (
        <>
          {/* T-14: acción destructiva: variante de peligro y confirmación. */}
          <Boton
            variante="peligro"
            tamano="sm"
            claseContenedor="self-start"
            onClick={() => setConfirmandoRetiro(true)}
            disabled={accion.cargando}
          >
            {datos.aprobada ? 'Ya no lo necesito' : 'Retirar la solicitud'}
          </Boton>
          <DialogoConfirmacion
            abierto={confirmandoRetiro}
            titulo={datos.aprobada ? '¿Dejar de pedir el piso 1?' : '¿Retirar la solicitud?'}
            descripcion={
              datos.aprobada
                ? 'Tus clases dejarán de ubicarse en el piso 1. Si lo vuelves a necesitar, tendrás que pedirlo otra vez y esperar la revisión de Coordinación.'
                : 'Coordinación ya no revisará tu pedido. Si lo vuelves a necesitar, tendrás que enviarlo otra vez.'
            }
            textoConfirmar={datos.aprobada ? 'Ya no lo necesito' : 'Retirar la solicitud'}
            textoCancelar="Mantener"
            variante="peligro"
            cargando={accion.cargando}
            textoCargando="Guardando…"
            onConfirmar={() => void enviar(false)}
            onCancelar={() => setConfirmandoRetiro(false)}
          />
        </>
      )}
    </section>
  );
};

export default BloqueAccesibilidad;
