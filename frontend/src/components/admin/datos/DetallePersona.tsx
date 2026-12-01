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
import { formatearBloqueHorario, formatearNombre } from '../../../utils/etiquetas';
import { formatearDiaMes, formatearFechaCivil } from '../../../utils/fechas';
import CampoFormulario from '../CampoFormulario';
import { AvisoError } from '../LayoutAdmin';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_TEXTO, CLASE_ETIQUETA } from '../../ui/campos';
import { DialogoConfirmacion } from '../../ui/DialogoConfirmacion';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ClaveGenerada } from './ClaveGenerada';
import { BadgeCuenta } from './BadgeCuenta';
import { DatosClave, SeccionDetalle } from '../detalle/PiezasDetalle';
import type { TipoLista } from './ListaPersonas';

type Detalle = DocenteDetalleDTO | AlumnoDetalleDTO;

function enlaceSeccion(s: SeccionDePersonaDTO): string {
  const params = new URLSearchParams({
    [PARAMS_SECCIONES.buscar]: s.codigoCurso,
    [PARAMS_SECCIONES.seccion]: s.seccionId,
  });
  return `${RUTAS.seccionesAdmin}?${params.toString()}`;
}

/** “Lunes 09:00–11:00, Lunes 11:00–13:00”: las franjas de una o más secciones. */
function textoHorarios(secciones: SeccionDePersonaDTO[]): string {
  const franjas = secciones.flatMap((s) => s.horarios);
  return franjas.length === 0
    ? 'sin horario'
    : franjas.map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin)).join(', ');
}

/** El grupo de una sección sin el tipo: “1” de “1-LAB”. */
const grupoDe = (s: SeccionDePersonaDTO) => s.codigoSeccion.replace(/-LAB$/i, '');

/** Cuántas secciones son de verdad: la teoría y el laboratorio de un grupo cuentan como una. */
const contarGrupos = (secciones: SeccionDePersonaDTO[]) =>
  new Set(secciones.map((s) => `${s.codigoCurso}|${grupoDe(s)}`)).size;

/**
 * Las secciones de la persona, una fila por curso y grupo: la teoría y el laboratorio de un mismo
 * grupo van juntos (antes eran dos filas casi iguales). Cada parte enlaza a su sección; debajo, en
 * gris, el horario (y el docente, en las matrículas).
 */
const ListaSecciones: React.FC<{
  secciones: (SeccionDePersonaDTO & { docente?: string | null })[];
  vacio: string;
}> = ({ secciones, vacio }) => {
  if (secciones.length === 0) return <p className="m-0 text-sm text-saie-muted">{vacio}</p>;
  const grupos = new Map<string, typeof secciones>();
  for (const s of secciones) {
    const clave = `${s.codigoCurso}|${grupoDe(s)}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), s]);
  }
  return (
    <ul className="m-0 list-none divide-y divide-saie-divider rounded-lg border border-saie-divider p-0 text-sm">
      {[...grupos.entries()].map(([clave, partes]) => {
        const primera = partes[0];
        const docente = partes.find((x) => x.docente)?.docente;
        return (
          <li key={clave} className="flex flex-col gap-0.5 px-3 py-2">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold text-saie-text">
                {formatearNombre(primera.nombreCurso)} · Grupo {grupoDe(primera)}
              </span>
              {partes.map((x, i) => (
                <React.Fragment key={x.seccionId}>
                  {i > 0 && (
                    <span aria-hidden="true" className="text-saie-muted">
                      ·
                    </span>
                  )}
                  <Link
                    to={enlaceSeccion(x)}
                    className="text-saie-primary underline-offset-2 hover:underline"
                  >
                    {x.tipoEspacioRequerido === 'LABORATORIO' ? 'Laboratorio' : 'Teoría'}
                    {!x.activa && ' (desactivada)'}
                  </Link>
                </React.Fragment>
              ))}
            </span>
            <span className="text-saie-muted">
              {textoHorarios(partes)}
              {docente ? ` · ${formatearNombre(docente)}` : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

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
    <form onSubmit={(e) => void guardar(e)} noValidate className="flex flex-col gap-3">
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
      <p className={CLASE_AYUDA}>
        El código (<span className="saie-codigo">{detalle.codigo}</span>) no se puede cambiar.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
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
  /** Se abrió con el lápiz de la fila: empieza editando sus datos. */
  editarAlAbrir?: boolean;
  /** Hay datos escritos sin guardar: cerrar el modal pide confirmar. */
  onCambiosPendientes?: (hay: boolean) => void;
  /** Cuando se cargan sus datos: su nombre y código, para el título del modal. */
  onCabecera?: (cabecera: { id: string; nombre: string; codigo: string }) => void;
}

function useDetallePersona(tipo: TipoLista, id: string) {
  const cargar = useCallback(
    (): Promise<Detalle> =>
      tipo === 'docentes' ? obtenerDocenteDetalle(id) : obtenerAlumnoDetalle(id),
    [tipo, id],
  );
  return useCarga(cargar, { clave: `persona:${tipo}|${id}` });
}

/**
 * E-02 / E-04: el detalle de un docente o un alumno, en un modal: sus datos, las secciones que
 * dicta o en las que está matriculado, y los botones de su cuenta (editar, restablecer la clave,
 * desactivar o reactivar el acceso).
 */
export const DetallePersona: React.FC<DetallePersonaProps> = ({
  tipo,
  id,
  onCambio,
  editarAlAbrir = false,
  onCambiosPendientes,
  onCabecera,
}) => {
  const { datos, error, recargar } = useDetallePersona(tipo, id);
  const [editando, setEditando] = useState(editarAlAbrir);
  const nombreCargado = datos && datos.id === id ? formatearNombre(datos.nombre) : null;
  const codigoCargado = datos && datos.id === id ? datos.codigo : null;
  useEffect(() => {
    if (nombreCargado && codigoCargado) {
      onCabecera?.({ id, nombre: nombreCargado, codigo: codigoCargado });
    }
  }, [id, nombreCargado, codigoCargado, onCabecera]);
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

  /** El estado de la cuenta en una frase, junto a sus botones. */
  const estadoCuenta =
    cuenta.estado === 'SIN_CUENTA'
      ? 'No puede iniciar sesión.'
      : cuenta.estado === 'DESACTIVADA'
        ? // El estado ya lo dice la insignia: aquí, desde cuándo y por qué.
          [
            cuenta.fechaBaja && `Desde el ${formatearDiaMes(cuenta.fechaBaja).replace(/\.$/, '')}`,
            cuenta.motivoBaja,
          ]
            .filter(Boolean)
            .join(' · ') || 'Sin motivo registrado.'
        : `Entra con el usuario ${cuenta.usuarioLogin}.`;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Sus datos; con “Editar”, se corrigen aquí mismo (sin abrir otro modal). */}
      <SeccionDetalle
        titulo="Datos"
        extremo={
          !editando && (
            <Boton variante="secundario" tamano="sm" onClick={() => setEditando(true)}>
              Editar datos
            </Boton>
          )
        }
      >
        {editando ? (
          <EditarDatos
            detalle={detalle}
            onCambiosPendientes={onCambiosPendientes}
            onCancelar={() => setEditando(false)}
            onGuardado={() => {
              setEditando(false);
              invalidarCacheCarga(`persona:${tipo}|${id}`);
              trasCambio();
            }}
          />
        ) : (
          <DatosClave
            datos={[
              { etiqueta: 'Correo', valor: <span className="break-all">{detalle.correo}</span> },
              detalle.rol === 'DOCENTE' && {
                etiqueta: 'Departamento',
                valor: detalle.departamento,
              },
              detalle.accesibilidad.condicionAccesible && {
                etiqueta: 'Accesibilidad',
                valor: `Clases en el piso 1${hasta ? ` hasta el ${hasta}` : ''}`,
              },
            ]}
          />
        )}
      </SeccionDetalle>

      {/* 2. Sus secciones del periodo: una por renglón, con su horario. */}
      <SeccionDetalle
        titulo={
          detalle.rol === 'DOCENTE'
            ? `Secciones que dicta (${contarGrupos(detalle.secciones)})`
            : `Matrículas (${contarGrupos(detalle.matriculas)})`
        }
      >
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
      </SeccionDetalle>

      {/* 3. Su cuenta: cómo está y lo que se puede hacer con ella, juntos. */}
      <SeccionDetalle titulo="Cuenta">
        {claveNueva ? (
          <ClaveGenerada
            resultado={claveNueva}
            onListo={() => {
              setClaveNueva(null);
              trasCambio();
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-saie-text">
              <BadgeCuenta estado={cuenta.estado} />
              <span className={cuenta.estado === 'SIN_CUENTA' ? 'text-saie-muted' : ''}>
                {estadoCuenta}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {cuenta.estado === 'DESACTIVADA' && (
                <Boton tamano="sm" onClick={() => setReactivando(true)}>
                  Reactivar acceso
                </Boton>
              )}
              {cuenta.estado !== 'SIN_CUENTA' && cuenta.estado !== 'DESACTIVADA' && (
                <>
                  <Boton variante="secundario" tamano="sm" onClick={() => setConfirmarClave(true)}>
                    Restablecer clave
                  </Boton>
                  <Boton variante="peligro" tamano="sm" onClick={() => setDesactivando(true)}>
                    Desactivar acceso
                  </Boton>
                </>
              )}
            </div>
          </div>
        )}
      </SeccionDetalle>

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
    </div>
  );
};

export default DetallePersona;
