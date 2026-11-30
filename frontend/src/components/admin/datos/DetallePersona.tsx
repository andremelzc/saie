import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { PARAMS_SECCIONES, RUTAS } from '../../../config/rutas';
import { useAccion } from '../../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../../hooks/useCarga';
import { restablecerClave } from '../../../services/admin';
import {
  desactivarAcceso,
  editarAlumno,
  editarDocente,
  obtenerAlumnoDetalle,
  obtenerDocenteDetalle,
  reactivarAcceso,
} from '../../../services/datosAcademicos';
import type { ClaveRestablecidaDTO } from '../../../types/admin';
import type {
  AlumnoDetalleDTO,
  DocenteDetalleDTO,
  SeccionDePersonaDTO,
} from '../../../types/datosAcademicos';
import {
  formatearBloqueHorario,
  formatearNombre,
  formatearSeccion,
} from '../../../utils/etiquetas';
import { formatearFechaCivil, formatearFechaCorta } from '../../../utils/fechas';
import CampoFormulario from '../CampoFormulario';
import { AvisoError } from '../LayoutAdmin';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_TEXTO, CLASE_ETIQUETA } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { CLASE_PIE_MODAL } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ClaveGenerada } from './ClaveGenerada';
import type { TipoLista } from './ListaPersonas';

type Detalle = DocenteDetalleDTO | AlumnoDetalleDTO;

function enlaceSeccion(s: SeccionDePersonaDTO): string {
  const params = new URLSearchParams({
    [PARAMS_SECCIONES.buscar]: s.codigoCurso,
    [PARAMS_SECCIONES.seccion]: s.seccionId,
  });
  return `${RUTAS.seccionesAdmin}?${params.toString()}`;
}

/**
 * Las secciones de la persona, una por línea: el nombre enlaza a su detalle y, en gris, el horario
 * (y el docente, en las matrículas). Sin recuadros: el detalle no es más grande que la fila.
 */
const ListaSecciones: React.FC<{
  secciones: (SeccionDePersonaDTO & { docente?: string | null })[];
  vacio: string;
}> = ({ secciones, vacio }) =>
  secciones.length === 0 ? (
    <p className="m-0 text-sm text-saie-muted">{vacio}</p>
  ) : (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
      {secciones.map((s) => (
        <li key={s.seccionId}>
          <Link
            to={enlaceSeccion(s)}
            className="font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            {formatearSeccion(s)}
          </Link>
          {!s.activa && <span className="text-saie-muted"> (desactivada)</span>}
          <span className="text-saie-muted">
            {' · '}
            {s.horarios.length === 0
              ? 'sin horario'
              : s.horarios
                  .map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin))
                  .join(', ')}
            {s.docente ? ` · ${formatearNombre(s.docente)}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );

/** Datos editables: nombre, correo y (en docentes) departamento. El código no cambia. */
const EditarDatos: React.FC<{
  detalle: Detalle;
  onGuardado: () => void;
  onCancelar: () => void;
  onCambiosPendientes?: (hay: boolean) => void;
}> = ({ detalle, onGuardado, onCancelar, onCambiosPendientes }) => {
  const accion = useAccion();
  const [nombre, setNombre] = useState(detalle.nombre);
  const [correo, setCorreo] = useState(detalle.correo);
  const [departamento, setDepartamento] = useState(
    detalle.rol === 'DOCENTE' ? detalle.departamento : '',
  );

  const hayCambios =
    nombre.trim() !== detalle.nombre ||
    correo.trim().toLowerCase() !== detalle.correo ||
    (detalle.rol === 'DOCENTE' && departamento.trim() !== detalle.departamento);
  useEffect(() => {
    onCambiosPendientes?.(hayCambios);
    return () => onCambiosPendientes?.(false);
  }, [hayCambios, onCambiosPendientes]);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombreLimpio = nombre.trim();
    const correoLimpio = correo.trim().toLowerCase();
    const resultado = await accion.ejecutar(
      (): Promise<Detalle> =>
        detalle.rol === 'DOCENTE'
          ? editarDocente(detalle.id, {
              ...(nombreLimpio !== detalle.nombre && { nombre: nombreLimpio }),
              ...(correoLimpio !== detalle.correo && { correoInstitucional: correoLimpio }),
              ...(departamento.trim() !== detalle.departamento && {
                departamento: departamento.trim(),
              }),
            })
          : editarAlumno(detalle.id, {
              ...(nombreLimpio !== detalle.nombre && { nombre: nombreLimpio }),
              ...(correoLimpio !== detalle.correo && { correo: correoLimpio }),
            }),
      { exito: 'Se guardaron los datos.', avisarError: false },
    );
    if (resultado?.ok) onGuardado();
  };

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate className="flex grow flex-col gap-4">
      <p className={CLASE_AYUDA}>
        Código <span className="saie-codigo">{detalle.codigo}</span>: no se puede cambiar.
      </p>
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <CampoFormulario
        compacto
        id="persona-nombre"
        etiqueta="Nombre completo"
        valor={nombre}
        onCambio={setNombre}
        obligatorio
        maxLength={200}
      />
      <CampoFormulario
        compacto
        id="persona-correo"
        etiqueta="Correo institucional"
        type="email"
        valor={correo}
        onCambio={setCorreo}
        obligatorio
        maxLength={200}
        ayuda="Correo institucional @unmsm.edu.pe."
      />
      {detalle.rol === 'DOCENTE' && (
        <CampoFormulario
          compacto
          id="persona-departamento"
          etiqueta="Departamento académico"
          valor={departamento}
          onCambio={setDepartamento}
          obligatorio
          maxLength={200}
        />
      )}
      <div className={`${CLASE_PIE_MODAL} mt-auto! flex flex-wrap justify-end gap-2`}>
        <Boton variante="cancelar" tamano="sm" onClick={onCancelar} disabled={accion.cargando}>
          Cancelar
        </Boton>
        <Boton
          type="submit"
          tamano="sm"
          disabled={!hayCambios}
          cargando={accion.cargando}
          textoCargando="Guardando…"
        >
          Guardar cambios
        </Boton>
      </div>
    </form>
  );
};

export interface DetallePersonaProps {
  tipo: TipoLista;
  id: string;
  /** Algo cambió en la cuenta: la lista se vuelve a pedir. */
  onCambio: () => void;
  /** Fuera de su fila (llegó por un enlace) hay que decir de quién es. */
  conNombre?: boolean;
}

function useDetallePersona(tipo: TipoLista, id: string) {
  const cargar = useCallback(
    (): Promise<Detalle> =>
      tipo === 'docentes' ? obtenerDocenteDetalle(id) : obtenerAlumnoDetalle(id),
    [tipo, id],
  );
  return useCarga(cargar, { clave: `persona:${tipo}|${id}` });
}

/** La edición, dentro de un modal: se piden los datos actuales y se corrigen. */
export const EditarPersona: React.FC<{
  tipo: TipoLista;
  id: string;
  onGuardado: () => void;
  onCancelar: () => void;
  onCambiosPendientes?: (hay: boolean) => void;
}> = ({ tipo, id, ...props }) => {
  const { datos, error, recargar } = useDetallePersona(tipo, id);
  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (!datos || datos.id !== id) return <EsqueletoCarga texto="Cargando…" forma="formulario" />;
  return (
    <EditarDatos
      detalle={datos}
      {...props}
      onGuardado={() => {
        // Para que la fila y la próxima edición no muestren los datos anteriores.
        invalidarCacheCarga(`persona:${tipo}|${id}`);
        props.onGuardado();
      }}
    />
  );
};

/** Una línea del detalle: el rótulo en gris a la izquierda y el dato. */
const Dato: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
  <>
    <dt className="text-saie-muted">{rotulo}</dt>
    <dd className="m-0 min-w-0 text-saie-text">{children}</dd>
  </>
);

/** Las acciones del detalle son enlaces del tamaño del texto, no botones. */
const CLASE_ACCION =
  'cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline';

/**
 * E-02 / E-04: lo que la fila no dice de un docente o un alumno, dentro de la fila abierta: sus
 * datos, las secciones que dicta o en las que está matriculado, y las acciones de su cuenta
 * (restablecer la clave, desactivar o reactivar el acceso).
 */
export const DetallePersona: React.FC<DetallePersonaProps> = ({
  tipo,
  id,
  onCambio,
  conNombre = false,
}) => {
  const { datos, error, recargar } = useDetallePersona(tipo, id);
  const detalle = datos && datos.id === id ? datos : null;

  const [confirmarClave, setConfirmarClave] = useState(false);
  const [claveNueva, setClaveNueva] = useState<ClaveRestablecidaDTO | null>(null);
  const [desactivando, setDesactivando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [reactivando, setReactivando] = useState(false);
  const accion = useAccion();
  const idMotivo = useId();

  if (error) return <AvisoError mensaje={error} onReintentar={recargar} />;
  if (!detalle) return <EsqueletoCarga texto="Cargando…" forma="detalle" />;

  const trasCambio = () => {
    recargar();
    onCambio();
  };

  const restablecer = async () => {
    const r = await accion.ejecutar(() => restablecerClave(detalle.codigo));
    setConfirmarClave(false);
    // La lista se refresca al cerrar el aviso: la clave solo se muestra esta vez.
    if (r?.ok) setClaveNueva(r.valor);
  };

  const desactivar = async () => {
    const r = await accion.ejecutar(() => desactivarAcceso(tipo, detalle.id, motivo.trim()), {
      exito: `Se desactivó el acceso de ${formatearNombre(detalle.nombre)}.`,
    });
    setDesactivando(false);
    if (r?.ok) {
      setMotivo('');
      trasCambio();
    }
  };

  const reactivar = async () => {
    const r = await accion.ejecutar(() => reactivarAcceso(tipo, detalle.id), {
      exito: `${formatearNombre(detalle.nombre)} vuelve a tener acceso.`,
    });
    setReactivando(false);
    if (r?.ok) trasCambio();
  };

  const quien = `${formatearNombre(detalle.nombre)} (${detalle.codigo})`;
  const hasta = formatearFechaCivil(detalle.accesibilidad.condicionAccesibleHasta);
  const { cuenta } = detalle;

  return (
    <>
      {conNombre && <h2 className="m-0 text-base font-bold text-saie-text">{quien}</h2>}
      {/* Solo lo que la fila no dice: el correo, y la cuenta o la accesibilidad si hay algo. */}
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <Dato rotulo="Correo">
          <span className="break-all">{detalle.correo}</span>
        </Dato>
        {cuenta.estado === 'SIN_CUENTA' && (
          <Dato rotulo="Cuenta">
            <span className="font-semibold text-saie-warning-strong">
              No tiene cuenta: no puede iniciar sesión.
            </span>
          </Dato>
        )}
        {cuenta.estado !== 'SIN_CUENTA' && cuenta.usuarioLogin !== detalle.codigo && (
          <Dato rotulo="Usuario">
            <span className="saie-codigo">{cuenta.usuarioLogin}</span>
          </Dato>
        )}
        {cuenta.fechaBaja && (
          <Dato rotulo="Acceso">
            Desactivado el {formatearFechaCorta(cuenta.fechaBaja)}
            {cuenta.motivoBaja ? ` · ${cuenta.motivoBaja}` : ''}
          </Dato>
        )}
        {detalle.accesibilidad.condicionAccesible && (
          <Dato rotulo="Accesibilidad">
            Necesita clases en el piso 1{hasta ? ` hasta el ${hasta}` : ''}.
          </Dato>
        )}
        <Dato rotulo={detalle.rol === 'DOCENTE' ? 'Secciones' : 'Matrículas'}>
          {detalle.rol === 'DOCENTE' ? (
            <ListaSecciones
              secciones={detalle.secciones}
              vacio="Ninguna sección en el periodo vigente."
            />
          ) : (
            <ListaSecciones
              secciones={detalle.matriculas}
              vacio="Ninguna sección en el periodo vigente. Para matricularlo, abre la sección y usa Ver alumnos."
            />
          )}
        </Dato>
      </dl>

      {claveNueva ? (
        <ClaveGenerada
          resultado={claveNueva}
          onListo={() => {
            setClaveNueva(null);
            trasCambio();
          }}
        />
      ) : (
        cuenta.estado !== 'SIN_CUENTA' && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            {cuenta.estado === 'DESACTIVADA' ? (
              <button type="button" className={CLASE_ACCION} onClick={() => setReactivando(true)}>
                Reactivar acceso…
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={CLASE_ACCION}
                  onClick={() => setConfirmarClave(true)}
                >
                  Restablecer clave…
                </button>
                <button
                  type="button"
                  className={`${CLASE_ACCION} ml-auto text-saie-muted!`}
                  onClick={() => setDesactivando(true)}
                >
                  Desactivar acceso…
                </button>
              </>
            )}
          </div>
        )
      )}

      <DialogoConfirmacion
        abierto={confirmarClave}
        titulo="¿Restablecer la clave?"
        descripcion={
          <>
            Se generará una clave nueva para <strong>{quien}</strong>. La clave actual dejará de
            servir y deberá cambiarla en su próximo ingreso.
          </>
        }
        textoConfirmar="Sí, restablecer"
        variante="peligro"
        cargando={accion.cargando}
        textoCargando="Restableciendo…"
        onConfirmar={() => void restablecer()}
        onCancelar={() => setConfirmarClave(false)}
      />
      <DialogoConfirmacion
        abierto={desactivando}
        titulo="¿Desactivar el acceso?"
        descripcion={
          <span className="flex flex-col gap-3">
            <span>
              <strong>{quien}</strong> no podrá iniciar sesión. Sus datos, secciones y matrículas se
              conservan, y puedes reactivarlo cuando quieras.
            </span>
            <span className="flex flex-col gap-1">
              <label htmlFor={idMotivo} className={CLASE_ETIQUETA}>
                Motivo
              </label>
              <textarea
                id={idMotivo}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder="Ej. Dejó la Facultad"
                className={CLASE_CAMPO_TEXTO}
              />
            </span>
          </span>
        }
        textoConfirmar="Desactivar acceso"
        variante="peligro"
        confirmarDeshabilitado={motivo.trim().length < 3}
        cargando={accion.cargando}
        textoCargando="Desactivando…"
        onConfirmar={() => void desactivar()}
        onCancelar={() => setDesactivando(false)}
      />
      <DialogoConfirmacion
        abierto={reactivando}
        titulo="¿Reactivar el acceso?"
        descripcion={
          <>
            <strong>{quien}</strong> podrá volver a iniciar sesión con su clave de siempre.
          </>
        }
        textoConfirmar="Reactivar"
        cargando={accion.cargando}
        textoCargando="Reactivando…"
        onConfirmar={() => void reactivar()}
        onCancelar={() => setReactivando(false)}
      />
    </>
  );
};

export default DetallePersona;
