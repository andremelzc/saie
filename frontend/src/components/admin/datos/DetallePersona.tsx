import React, { useCallback, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { PARAMS_SECCIONES, RUTAS } from '../../../config/rutas';
import { useAccion } from '../../../hooks/useAccion';
import { useCarga } from '../../../hooks/useCarga';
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
import { formatearBloqueHorario, formatearNombre } from '../../../utils/etiquetas';
import { formatearFechaCivil, formatearFechaCorta } from '../../../utils/fechas';
import CampoFormulario from '../CampoFormulario';
import { AvisoError } from '../LayoutAdmin';
import { Aviso } from '../../ui/Aviso';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO, CLASE_ETIQUETA } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { Drawer } from '../../ui/Drawer';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { NombreSeccion } from '../../ui/NombreSeccion';
import { ClaveGenerada } from './ClaveGenerada';
import { BadgeCuenta } from './BadgeCuenta';
import type { TipoLista } from './ListaPersonas';

type Detalle = DocenteDetalleDTO | AlumnoDetalleDTO;

export interface DetallePersonaProps {
  tipo: TipoLista;
  /** Persona abierta; `null` cierra el panel. */
  id: string | null;
  onCerrar: () => void;
  /** Algo cambió (datos o cuenta): la lista se vuelve a pedir. */
  onCambio: () => void;
}

const BLOQUE = 'flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4';
const TITULO_BLOQUE = 'm-0 text-h3 text-saie-text';

function enlaceSeccion(s: SeccionDePersonaDTO): string {
  const params = new URLSearchParams({
    [PARAMS_SECCIONES.buscar]: s.codigoCurso,
    [PARAMS_SECCIONES.seccion]: s.seccionId,
  });
  return `${RUTAS.seccionesAdmin}?${params.toString()}`;
}

/** Una sección de la persona: curso y grupo, horario y enlace a su detalle (navegación cruzada). */
const ListaSecciones: React.FC<{
  secciones: (SeccionDePersonaDTO & { docente?: string | null })[];
  vacio: string;
}> = ({ secciones, vacio }) =>
  secciones.length === 0 ? (
    <p className={CLASE_AYUDA}>{vacio}</p>
  ) : (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {secciones.map((s) => (
        <li key={s.seccionId} className="rounded-lg border border-saie-divider p-3 text-sm">
          <Link
            to={enlaceSeccion(s)}
            className="font-semibold text-saie-primary underline-offset-2 hover:underline"
          >
            <NombreSeccion seccion={s} conCodigo />
          </Link>
          {!s.activa && (
            <BadgeEstado tono="neutro" tamano="sm" className="ml-2">
              Desactivada
            </BadgeEstado>
          )}
          <p className="m-0 mt-1 text-saie-muted">
            {s.horarios.length === 0
              ? 'Sin horario'
              : s.horarios
                  .map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin))
                  .join(' · ')}
            {s.docente ? ` · ${formatearNombre(s.docente)}` : ''}
          </p>
        </li>
      ))}
    </ul>
  );

/** Datos editables: nombre, correo y (en docentes) departamento. El código no cambia. */
const EditarDatos: React.FC<{
  detalle: Detalle;
  onGuardado: (d: Detalle) => void;
  onCancelar: () => void;
}> = ({ detalle, onGuardado, onCancelar }) => {
  const accion = useAccion();
  const [nombre, setNombre] = useState(detalle.nombre);
  const [correo, setCorreo] = useState(detalle.correo);
  const [departamento, setDepartamento] = useState(
    detalle.rol === 'DOCENTE' ? detalle.departamento : '',
  );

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
    if (resultado?.ok) onGuardado(resultado.valor);
  };

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate className="flex flex-col gap-3">
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <CampoFormulario
        id="persona-nombre"
        etiqueta="Nombre completo"
        valor={nombre}
        onCambio={setNombre}
        obligatorio
        maxLength={200}
      />
      <CampoFormulario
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
          id="persona-departamento"
          etiqueta="Departamento académico"
          valor={departamento}
          onCambio={setDepartamento}
          obligatorio
          maxLength={200}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" tamano="sm" cargando={accion.cargando} textoCargando="Guardando…">
          Guardar
        </Boton>
        <Boton variante="cancelar" tamano="sm" onClick={onCancelar} disabled={accion.cargando}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
};

/**
 * E-01 / E-02 / E-04: detalle de un docente o un alumno. Sus datos (editables), su cuenta
 * (restablecer la clave, desactivar o reactivar el acceso), las secciones que dicta o en las que
 * está matriculado, y su condición de accesibilidad.
 */
export const DetallePersona: React.FC<DetallePersonaProps> = ({ tipo, id, onCerrar, onCambio }) => {
  const cargar = useCallback(
    (): Promise<Detalle> =>
      tipo === 'docentes' ? obtenerDocenteDetalle(id ?? '') : obtenerAlumnoDetalle(id ?? ''),
    [tipo, id],
  );
  const { datos, cargando, error, recargar } = useCarga(cargar, { habilitado: id !== null });
  const detalle = datos && datos.id === id ? datos : null;

  const [editando, setEditando] = useState(false);
  const [confirmarClave, setConfirmarClave] = useState(false);
  const [claveNueva, setClaveNueva] = useState<ClaveRestablecidaDTO | null>(null);
  const [desactivando, setDesactivando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [reactivando, setReactivando] = useState(false);
  const accion = useAccion();
  const idMotivo = useId();

  const cerrar = () => {
    setEditando(false);
    setClaveNueva(null);
    onCerrar();
  };

  const trasCambio = () => {
    recargar();
    onCambio();
  };

  const restablecer = async (d: Detalle) => {
    const r = await accion.ejecutar(() => restablecerClave(d.codigo));
    setConfirmarClave(false);
    if (r?.ok) {
      setClaveNueva(r.valor);
      trasCambio();
    }
  };

  const desactivar = async (d: Detalle) => {
    const r = await accion.ejecutar(() => desactivarAcceso(tipo, d.id, motivo.trim()), {
      exito: `Se desactivó el acceso de ${formatearNombre(d.nombre)}.`,
    });
    setDesactivando(false);
    if (r?.ok) {
      setMotivo('');
      trasCambio();
    }
  };

  const reactivar = async (d: Detalle) => {
    const r = await accion.ejecutar(() => reactivarAcceso(tipo, d.id), {
      exito: `${formatearNombre(d.nombre)} vuelve a tener acceso.`,
    });
    setReactivando(false);
    if (r?.ok) trasCambio();
  };

  const nombre = detalle ? formatearNombre(detalle.nombre) : '';
  const quien = detalle ? `${nombre} (${detalle.codigo})` : '';
  const hasta = detalle ? formatearFechaCivil(detalle.accesibilidad.condicionAccesibleHasta) : null;

  return (
    <Drawer
      abierto={id !== null}
      onCerrar={cerrar}
      titulo={detalle ? nombre : tipo === 'docentes' ? 'Docente' : 'Alumno'}
      subtitulo={
        detalle ? `${tipo === 'docentes' ? 'Docente' : 'Alumno'} · ${detalle.codigo}` : undefined
      }
      insignia={detalle && <BadgeCuenta estado={detalle.estadoCuenta} tamano="md" />}
      vista={editando ? 'editar' : 'detalle'}
      hayCambios={false}
    >
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      {!detalle && cargando && <EsqueletoCarga texto="Cargando…" />}
      {detalle && (
        <div className="flex flex-col gap-4">
          <section className={BLOQUE} aria-labelledby="persona-datos">
            <div className="flex items-center justify-between gap-2">
              <h3 id="persona-datos" className={TITULO_BLOQUE}>
                Datos
              </h3>
              {!editando && (
                <Boton variante="fantasma" tamano="sm" onClick={() => setEditando(true)}>
                  Editar
                </Boton>
              )}
            </div>
            {editando ? (
              <EditarDatos
                detalle={detalle}
                onCancelar={() => setEditando(false)}
                onGuardado={() => {
                  setEditando(false);
                  trasCambio();
                }}
              />
            ) : (
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="font-semibold text-saie-muted">Código</dt>
                <dd className="m-0 saie-codigo">{detalle.codigo}</dd>
                <dt className="font-semibold text-saie-muted">Correo</dt>
                <dd className="m-0 break-all">{detalle.correo}</dd>
                {detalle.rol === 'DOCENTE' && (
                  <>
                    <dt className="font-semibold text-saie-muted">Departamento</dt>
                    <dd className="m-0">{detalle.departamento}</dd>
                  </>
                )}
              </dl>
            )}
          </section>

          <section className={BLOQUE} aria-labelledby="persona-cuenta">
            <h3 id="persona-cuenta" className={TITULO_BLOQUE}>
              Cuenta
            </h3>
            {claveNueva ? (
              <ClaveGenerada resultado={claveNueva} onListo={() => setClaveNueva(null)} />
            ) : detalle.cuenta.estado === 'SIN_CUENTA' ? (
              <p className={CLASE_AYUDA}>
                No tiene cuenta de acceso: no puede iniciar sesión en SAIE.
              </p>
            ) : (
              <>
                <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="font-semibold text-saie-muted">Usuario</dt>
                  <dd className="m-0 saie-codigo">{detalle.cuenta.usuarioLogin}</dd>
                  <dt className="font-semibold text-saie-muted">Estado</dt>
                  <dd className="m-0">
                    <BadgeCuenta estado={detalle.cuenta.estado} />
                  </dd>
                  {detalle.cuenta.fechaBaja && (
                    <>
                      <dt className="font-semibold text-saie-muted">Desactivada</dt>
                      <dd className="m-0">
                        {formatearFechaCorta(detalle.cuenta.fechaBaja)}
                        {detalle.cuenta.motivoBaja ? ` · ${detalle.cuenta.motivoBaja}` : ''}
                      </dd>
                    </>
                  )}
                </dl>
                <div className="flex flex-wrap gap-2">
                  {detalle.cuenta.estado === 'DESACTIVADA' ? (
                    <Boton variante="secundario" tamano="sm" onClick={() => setReactivando(true)}>
                      Reactivar acceso
                    </Boton>
                  ) : (
                    <>
                      <Boton
                        variante="secundario"
                        tamano="sm"
                        onClick={() => setConfirmarClave(true)}
                      >
                        Restablecer clave
                      </Boton>
                      <Boton variante="peligro" tamano="sm" onClick={() => setDesactivando(true)}>
                        Desactivar acceso
                      </Boton>
                    </>
                  )}
                </div>
                {detalle.cuenta.estado === 'DESACTIVADA' && (
                  <p className={CLASE_AYUDA}>
                    No puede iniciar sesión. Sus datos, secciones y matrículas se conservan.
                  </p>
                )}
              </>
            )}
          </section>

          <section className={BLOQUE} aria-labelledby="persona-secciones">
            <h3 id="persona-secciones" className={TITULO_BLOQUE}>
              {detalle.rol === 'DOCENTE'
                ? `Secciones que dicta (${detalle.seccionesQueDicta})`
                : `Matrículas (${detalle.seccionesMatriculadas})`}
            </h3>
            {detalle.rol === 'DOCENTE' ? (
              <ListaSecciones
                secciones={detalle.secciones}
                vacio="No dicta ninguna sección en el periodo vigente."
              />
            ) : (
              <>
                <ListaSecciones
                  secciones={detalle.matriculas}
                  vacio="No está matriculado en ninguna sección del periodo vigente."
                />
                <p className={CLASE_AYUDA}>
                  Para matricularlo o retirarlo, abre la sección y usa «Matricular» o «Retirar».
                </p>
              </>
            )}
          </section>

          <section className={BLOQUE} aria-labelledby="persona-accesibilidad">
            <h3 id="persona-accesibilidad" className={TITULO_BLOQUE}>
              Accesibilidad
            </h3>
            <p className="m-0 text-sm text-saie-text">
              {detalle.accesibilidad.condicionAccesible
                ? `Necesita clases en el piso 1${hasta ? ` hasta el ${hasta}` : ''}.`
                : 'No pidió clases en el piso 1.'}
            </p>
          </section>
        </div>
      )}

      {detalle && (
        <>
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
            onConfirmar={() => void restablecer(detalle)}
            onCancelar={() => setConfirmarClave(false)}
          />
          <DialogoConfirmacion
            abierto={desactivando}
            titulo="¿Desactivar el acceso?"
            descripcion={
              <span className="flex flex-col gap-3">
                <span>
                  <strong>{quien}</strong> no podrá iniciar sesión. Sus datos, secciones y
                  matrículas se conservan, y puedes reactivarlo cuando quieras.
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
                    className={`${CLASE_CAMPO} py-2`}
                  />
                </span>
              </span>
            }
            textoConfirmar="Desactivar acceso"
            variante="peligro"
            confirmarDeshabilitado={motivo.trim().length < 3}
            cargando={accion.cargando}
            textoCargando="Desactivando…"
            onConfirmar={() => void desactivar(detalle)}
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
            onConfirmar={() => void reactivar(detalle)}
            onCancelar={() => setReactivando(false)}
          />
        </>
      )}
    </Drawer>
  );
};

export default DetallePersona;
