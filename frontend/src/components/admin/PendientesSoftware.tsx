import React, { useCallback, useState } from 'react';
import { EditorLaboratorio } from '../../pages/admin/CambioLaboratorio';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import { useAccion } from '../../hooks/useAccion';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';
import { anularPedidoInstalacion, obtenerCandidatosSeccion } from '../../services/admin';
import { CLAVE_RESUMEN_PENDIENTES } from '../../services/pendientes';
import { cargarSeccionesSinSoftware } from '../../services/seccionesSinSoftware';
import type { SeccionSinSoftware } from '../../services/seccionesSinSoftware';
import type { LaboratorioCandidatoDTO } from '../../types/admin';
import { planDeInstalacion } from '../../utils/planInstalacion';
import type { PlanInstalacion } from '../../utils/planInstalacion';
import { formatearBloqueHorario, formatearEspacio, formatearEspacios } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';
import { fechaIsoEnLima, sumarDiasIso, textoDeFecha } from '../../utils/clasesEnFecha';
import { BadgeEstado } from '../ui/BadgeEstado';
import { Boton } from '../ui/Boton';
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
import { BloqueProblema, SeccionDetalle } from './detalle/PiezasDetalle';
import { EsqueletoCarga, EstadoVacio } from '../ui/EstadosCarga';
import { EstadoError } from '../ui/EstadoError';
import { ICONOS } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { CELDA_FILA, FilaDesplegable, TablaDesplegable } from '../ui/TablaDesplegable';
import { useAvisos } from '../ui/useAvisos';

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_9rem_6rem]';
const TITULOS = ['Sección', 'Clase', 'Falta', 'Avance'];

/** Dónde se va a instalar: el laboratorio y los programas que llegan marcados. */
interface Instalacion {
  laboratorioId: string;
  nombre: string;
  marcar: string[];
}

/** Cuánto falta para la fecha límite: vencida, hoy, en pocos días o más adelante. */
function plazo(fechaLimite: string | null): { texto: string; urgente: boolean } | null {
  if (!fechaLimite) return null;
  const hoy = fechaIsoEnLima(new Date());
  if (fechaLimite < hoy) return { texto: `Venció el ${textoDeFecha(fechaLimite)}`, urgente: true };
  if (fechaLimite === hoy) return { texto: 'Vence hoy', urgente: true };
  return {
    texto: `Hasta el ${textoDeFecha(fechaLimite)}`,
    urgente: fechaLimite <= sumarDiasIso(hoy, 2),
  };
}

function fechaLimiteDe(s: SeccionSinSoftware): string | null {
  const fechas = s.pedidos.flatMap((p) => (p.fechaLimite ? [p.fechaLimite] : []));
  return fechas.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0] ?? null;
}

function sinAula(s: SeccionSinSoftware): boolean {
  return s.escalada !== null || s.pedidos.some((p) => p.seccion.enRevision);
}

/** J-05: primero lo que vence antes; después las que llevan más tiempo sin aula. */
function ordenar(a: SeccionSinSoftware, b: SeccionSinSoftware): number {
  const limite = (s: SeccionSinSoftware) => fechaLimiteDe(s) ?? '9999';
  const espera = (s: SeccionSinSoftware) =>
    s.escalada ? (s.escalada.esperaDesde ?? s.escalada.fechaEscalamiento) : '9999';
  return (
    limite(a).localeCompare(limite(b)) ||
    espera(a).localeCompare(espera(b)) ||
    a.titulo.localeCompare(b.titulo)
  );
}

const seccionDe = (s: SeccionSinSoftware) => s.escalada?.seccion ?? s.pedidos[0]?.seccion;

function horarioDe(s: SeccionSinSoftware): string {
  return (
    seccionDe(s)
      ?.horarios?.map((h) => formatearBloqueHorario(h.diaSemana, h.horaInicio, h.horaFin))
      .join(' · ') ?? ''
  );
}

/** Los laboratorios libres a la hora de la sección y el grupo que conviene completar. */
function usePlan(s: SeccionSinSoftware, version: number) {
  const cargar = useCallback(
    () => obtenerCandidatosSeccion(s.id),
    // `version` obliga a volver a preguntar después de instalar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.id, version],
  );
  const carga = useCarga(cargar, { clave: `candidatos:${s.id}:${version}` });
  const plan = carga.datos
    ? planDeInstalacion(
        carga.datos,
        s.escalada?.asignacionAnterior ?? [],
        s.pedidos.map((p) => p.espacio),
      )
    : null;
  return { ...carga, plan };
}

const Avance: React.FC<{ s: SeccionSinSoftware; version: number }> = ({ s, version }) => {
  const { plan } = usePlan(s, version);
  if (!plan || plan.grupo.length === 0) return <>—</>;
  const faltan = plan.grupo.length - plan.listos;
  // Siempre el mismo formato: cuántos laboratorios faltan, o cuántos ya están.
  if (plan.listos === 0) return <>Falta en {plural(faltan, 'lab', 'labs')}</>;
  return (
    <>
      Listo en {plan.listos} de {plan.grupo.length}
    </>
  );
};

const Celdas: React.FC<{ s: SeccionSinSoftware; version: number }> = ({ s, version }) => {
  const limite = plazo(fechaLimiteDe(s));
  return (
    <>
      <span className={CELDA_FILA}>
        <span className="block text-sm font-semibold text-saie-text">{s.titulo}</span>
        <span className="block text-sm text-saie-muted">
          {s.codigoCurso}
          {!sinAula(s) && ' · conserva su aula'}
        </span>
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>{horarioDe(s) || '—'}</span>
      <span className={CELDA_FILA}>
        <span className="block text-sm text-saie-text">
          {s.falta.join(', ') || 'Software requerido'}
        </span>
        {/* El plazo solo aparece cuando Coordinación puso uno. */}
        {limite && (
          <span
            className={`block text-sm ${
              limite.urgente ? 'font-semibold text-saie-danger-strong' : 'text-saie-muted'
            }`}
          >
            {limite.texto}
          </span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        <Avance s={s} version={version} />
      </span>
    </>
  );
};

/**
 * El nombre del laboratorio: “Lab 01” si el pabellón ya está en la frase; “Lab 11 · Antiguo” si
 * no (los números de laboratorio se repiten entre pabellones).
 */
const nombreCorto = (lab: LaboratorioCandidatoDTO, conPabellon: boolean) =>
  conPabellon ? formatearEspacio(lab).split(' (')[0] : formatearEspacio(lab).split(' · ')[0];

/** Los laboratorios de la frase, sin el aula: “Lab 01, Lab 02 y Lab 03 · Antiguo”. */
const quitarAula = (texto: string) => texto.replace(/\s\(Aula [^)]+\)/g, '');

const CLASE_ENLACE =
  'cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline';

/** Qué hay que hacer y por qué ahí, en una frase corta: el dónde va en la lista de abajo. */
function instruccion(plan: PlanInstalacion, programas: string, alumnos: number): React.ReactNode {
  const varios = plan.grupo.length > 1;
  switch (plan.origen) {
    case 'ANTES':
      return varios
        ? `Instala ${programas} en los laboratorios donde se dictaba: juntos suman ${plan.pcs} lugares para ${alumnos} alumnos.`
        : `Instala ${programas} en el laboratorio donde se dictaba.`;
    case 'PEDIDOS':
      return varios
        ? `Instala ${programas} en los laboratorios que pidió Coordinación: juntos suman ${plan.pcs} lugares para ${alumnos} alumnos.`
        : `Instala ${programas} en el laboratorio que pidió Coordinación.`;
    case 'UNO':
      return `Instala ${programas} en este laboratorio: está libre a esa hora y alcanza para ${alumnos} alumnos.`;
    case 'CONTIGUOS':
      return varios
        ? `Ningún laboratorio alcanza solo para ${alumnos} alumnos. Instala ${programas} en estos ${plan.grupo.length}, que están juntos y suman ${plan.pcs} lugares.`
        : `Instala ${programas} en este laboratorio: está libre a esa hora y alcanza para ${alumnos} alumnos.`;
    default:
      return `Ningún laboratorio alcanza solo para ${alumnos} alumnos. Instala ${programas} en varios que estén juntos.`;
  }
}

/**
 * Un laboratorio donde instalar: su nombre y lugares, y a la derecha su estado: “Instalado” o el
 * botón para registrar que ya se instaló (abre el laboratorio con el software marcado).
 */
const FilaLaboratorio: React.FC<{
  lab: LaboratorioCandidatoDTO;
  conPabellon: boolean;
  /** Cuántos programas pide la sección. */
  todos: number;
  onInstalar: (instalacion: Instalacion) => void;
}> = ({ lab, conPabellon, todos, onInstalar }) => (
  <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold text-saie-text">{nombreCorto(lab, conPabellon)}</span>
      <span className="text-saie-muted">
        {plural(lab.aforoReal, 'lugar', 'lugares')}
        {/* Solo si le falta una parte: si le falta todo, ya lo dice la instrucción. */}
        {lab.faltan.length > 0 &&
          lab.faltan.length < todos &&
          ` · le falta ${lab.faltan.join(', ')}`}
      </span>
    </span>
    {lab.faltan.length === 0 ? (
      <BadgeEstado tono="exito" tamano="sm">
        Instalado
      </BadgeEstado>
    ) : (
      <Boton
        variante="secundario"
        tamano="sm"
        onClick={() =>
          onInstalar({
            laboratorioId: lab.id,
            nombre: formatearEspacio(lab),
            marcar: lab.faltanIds,
          })
        }
      >
        Marcar instalado
      </Boton>
    )}
  </li>
);

const ListaLaboratorios: React.FC<{
  labs: LaboratorioCandidatoDTO[];
  conPabellon: boolean;
  todos: number;
  onInstalar: (instalacion: Instalacion) => void;
}> = ({ labs, conPabellon, todos, onInstalar }) => (
  <ul className="m-0 flex list-none flex-col divide-y divide-saie-divider rounded-lg border border-saie-divider p-0">
    {labs.map((lab) => (
      <FilaLaboratorio
        key={lab.id}
        lab={lab}
        conPabellon={conPabellon}
        todos={todos}
        onInstalar={onInstalar}
      />
    ))}
  </ul>
);

const Detalle: React.FC<{
  s: SeccionSinSoftware;
  version: number;
  onInstalar: (instalacion: Instalacion) => void;
  onAnular: (seccion: SeccionSinSoftware) => void;
}> = ({ s, version, onInstalar, onAnular }) => {
  const { plan, datos, error, recargar } = usePlan(s, version);
  const [verOtros, setVerOtros] = useState(false);

  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />;
  if (!plan || !datos) {
    return <EsqueletoCarga texto="Buscando laboratorios libres a esa hora…" forma="detalle" />;
  }

  // El nombre con su versión, como lo pide la sección.
  const programas = s.falta
    .map((n) => datos.programas.find((p) => p === n || p.startsWith(`${n} `)) ?? n)
    .join(' y ');
  const [pedido] = s.pedidos;
  const notas = [...new Set(s.pedidos.flatMap((p) => (p.nota ? [p.nota] : [])))];
  // Sin grupo claro (backend antiguo), los libres son las únicas opciones.
  const principales = plan.grupo.length > 0 ? plan.grupo : plan.otros;
  const otros = plan.grupo.length > 0 ? plan.otros : [];
  // El pabellón va en el nombre si los laboratorios no son todos del mismo.
  const conPabellon =
    new Set(principales.map((l) => l.pabellon)).size > 1 || plan.grupo.length === 0;
  const faltan = plan.grupo.length - plan.listos;

  return (
    <div className="flex flex-col gap-4 text-sm text-saie-text">
      {plan.origen === 'NINGUNO' ? (
        // Instalar no lo arregla: se dice claro y de quién es la decisión.
        <BloqueProblema titulo="Instalar no basta" tono="advertencia">
          <p className="m-0">
            No hay laboratorios libres a esa hora que juntos alcancen para{' '}
            {plural(datos.alumnosMatriculados, 'alumno', 'alumnos')}. Le toca a Coordinación:
            dividir la sección o asignarla a mano.
          </p>
        </BloqueProblema>
      ) : (
        <p className="m-0">{instruccion(plan, programas, datos.alumnosMatriculados)}</p>
      )}

      {principales.length > 0 && (
        <SeccionDetalle
          titulo={
            plan.grupo.length === 0
              ? 'Laboratorios libres a esa hora'
              : conPabellon
                ? 'Dónde instalarlo'
                : `Dónde instalarlo · ${principales[0].pabellon}, piso ${principales[0].piso}`
          }
          extremo={
            plan.grupo.length > 1 && (
              <span className="text-saie-muted">
                {faltan === 0 ? 'Listo en todos' : `Faltan ${faltan} de ${plan.grupo.length}`}
              </span>
            )
          }
        >
          <ListaLaboratorios
            labs={principales}
            conPabellon={conPabellon}
            todos={s.falta.length}
            onInstalar={onInstalar}
          />
        </SeccionDetalle>
      )}

      {datos.ocupadosConSoftware.length > 0 && principales.length === 0 && (
        <p className="m-0 text-saie-muted">
          Ya lo tienen, pero están ocupados a esa hora:{' '}
          {quitarAula(formatearEspacios(datos.ocupadosConSoftware))}.
        </p>
      )}

      {notas.map((n) => (
        <p key={n} className="m-0 text-saie-muted">
          <span className="font-semibold text-saie-text">Nota de Coordinación:</span> {n}
        </p>
      ))}

      {otros.length > 0 && verOtros && (
        <SeccionDetalle titulo="Otros libres a esa hora">
          <ListaLaboratorios
            labs={otros}
            conPabellon
            todos={s.falta.length}
            onInstalar={onInstalar}
          />
        </SeccionDetalle>
      )}

      {(pedido || (otros.length > 0 && !verOtros)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-saie-divider pt-3">
          {otros.length > 0 && !verOtros ? (
            <button type="button" className={CLASE_ENLACE} onClick={() => setVerOtros(true)}>
              Ver otros laboratorios libres
            </button>
          ) : (
            <span />
          )}
          {pedido && (
            <button
              type="button"
              className={`${CLASE_ENLACE} text-saie-muted!`}
              onClick={() => onAnular(s)}
            >
              No se puede instalar
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * J-06: la pestaña “Secciones sin software” de Pendientes: una fila por sección (la cifra de la
 * pestaña coincide con lo que se ve). Al desplegarla salen los pedidos de Coordinación (B-01), lo
 * aprobado sin instalar (J-19) y dónde instalarlo (J-01); “Instalar aquí” abre el laboratorio con
 * los programas marcados, sin salir de la pantalla (J-02). Al guardar, la sección se asigna sola.
 */
export const PendientesSoftware: React.FC = () => {
  const { datos, error, recargar } = useCarga(cargarSeccionesSinSoftware, {
    clave: 'pendientes:secciones',
  });
  const detalle = useDetalleEnUrl('seccion');
  const { mostrar } = useAvisos();
  const accion = useAccion();
  const [anulando, setAnulando] = useState<SeccionSinSoftware | null>(null);
  const [version, setVersion] = useState(0);
  const [instalacion, setInstalacion] = useState<Instalacion | null>(null);
  const [hayCambios, setHayCambios] = useState(false);

  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />;
  if (!datos)
    return (
      <EsqueletoCarga
        texto="Cargando las secciones sin software…"
        forma="tabla"
        columnas={COLUMNAS}
        celdas={TITULOS.length}
      />
    );
  const filas = [...datos].sort(ordenar);

  const refrescar = () => {
    invalidarCacheCarga('pendientes:secciones');
    invalidarCacheCarga('candidatos:');
    invalidarCacheCarga(CLAVE_RESUMEN_PENDIENTES);
    setVersion((v) => v + 1);
    recargar();
  };

  const alternar = (id: string) => {
    if (id === detalle.valor) detalle.cerrar();
    else if (detalle.valor !== null) detalle.reemplazar(id);
    else detalle.abrir(id);
  };

  const cerrarInstalacion = () => {
    setInstalacion(null);
    setHayCambios(false);
  };

  async function anular() {
    if (!anulando) return;
    const ids = anulando.pedidos.map((p) => p.id);
    const r = await accion.ejecutar(
      async () => {
        for (const id of ids) await anularPedidoInstalacion(id);
      },
      { exito: ids.length === 1 ? 'Pedido anulado.' : 'Pedidos anulados.' },
    );
    setAnulando(null);
    // Aunque falle a la mitad, la lista se actualiza con lo que sí se anuló.
    if (r) refrescar();
  }

  return (
    <>
      {filas.length === 0 ? (
        <EstadoVacio
          titulo="Ninguna sección espera software"
          icono={ICONOS.escudo}
          descripcion="No hay pedidos de Coordinación ni secciones bloqueadas por falta de programas."
        />
      ) : (
        <>
          <p className="m-0 text-sm text-saie-muted">
            Cuando los laboratorios que necesita quedan con el software, la sección se asigna sola.
          </p>
          <TablaDesplegable etiqueta="Secciones sin software" columnas={COLUMNAS} titulos={TITULOS}>
            {filas.map((s) => (
              <FilaDesplegable
                key={s.id}
                columnas={COLUMNAS}
                celdas={<Celdas s={s} version={version} />}
                nombre={s.titulo}
                abierta={s.id === detalle.valor}
                onAlternar={() => alternar(s.id)}
              >
                {s.id === detalle.valor && (
                  <Detalle
                    s={s}
                    version={version}
                    onInstalar={setInstalacion}
                    onAnular={setAnulando}
                  />
                )}
              </FilaDesplegable>
            ))}
          </TablaDesplegable>
        </>
      )}

      <Modal
        abierto={instalacion !== null}
        onCerrar={cerrarInstalacion}
        titulo={instalacion ? `Instalar en ${instalacion.nombre}` : 'Instalar software'}
        subtitulo="Revisa el software marcado y guarda."
        hayCambios={hayCambios}
      >
        {instalacion && (
          <EditorLaboratorio
            key={instalacion.laboratorioId}
            laboratorioId={instalacion.laboratorioId}
            marcar={instalacion.marcar}
            onCancelar={cerrarInstalacion}
            onCambiosPendientes={setHayCambios}
            onGuardado={(mensaje) => {
              cerrarInstalacion();
              invalidarCacheCarga(`laboratorio:${instalacion.laboratorioId}`);
              refrescar();
              mostrar('exito', mensaje);
            }}
          />
        )}
      </Modal>

      <DialogoConfirmacion
        abierto={anulando !== null}
        titulo="¿No se puede instalar?"
        descripcion={`Se ${anulando && anulando.pedidos.length > 1 ? 'anulan' : 'anula'} ${
          anulando && anulando.pedidos.length > 1
            ? `los ${anulando.pedidos.length} pedidos de esta sección`
            : 'el pedido de esta sección'
        } y Coordinación verá que no se atendió.`}
        textoConfirmar={
          anulando && anulando.pedidos.length > 1 ? 'Anular pedidos' : 'Anular pedido'
        }
        variante="peligro"
        cargando={accion.cargando}
        textoCargando="Anulando…"
        onConfirmar={anular}
        onCancelar={() => setAnulando(null)}
      />
    </>
  );
};
