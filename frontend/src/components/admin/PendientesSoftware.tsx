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
import { DialogoConfirmacion } from '../ui/DialogoConfirmacion';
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
  return fechas.sort()[0] ?? null;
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

/** Qué hay que hacer y dónde, en una sola frase. */
function instruccion(plan: PlanInstalacion, programas: string, alumnos: number): React.ReactNode {
  if (plan.origen === 'SIN_GRUPO') {
    return plan.otros.length === 0
      ? 'Ningún laboratorio está libre en todo su horario.'
      : `Ningún laboratorio alcanza solo para ${alumnos} alumnos: instala ${programas} en varios que estén juntos.`;
  }
  const donde = quitarAula(formatearEspacios(plan.grupo));
  if (plan.grupo.length > 1) {
    return (
      <>
        Instala <strong>{programas}</strong> en <strong>{donde}</strong>: ninguno alcanza solo para
        los {alumnos} alumnos.
      </>
    );
  }
  const porque =
    plan.origen === 'ANTES'
      ? ', donde se dictaba'
      : plan.origen === 'PEDIDOS'
        ? ', como pidió Coordinación'
        : ', que está libre y alcanza';
  return (
    <>
      Instala <strong>{programas}</strong> en <strong>{donde}</strong>
      {porque}.
    </>
  );
}

const CLASE_ENLACE =
  'cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-saie-primary underline-offset-2 hover:underline';

/**
 * Los laboratorios como enlaces en una línea, del tamaño del texto de la fila: “Ya lo instalé en:
 * Lab 01 · Lab 02 · ✓ Lab 03”. Cada enlace abre la ventana donde se marca el software.
 */
const EnlacesLaboratorios: React.FC<{
  rotulo: string;
  labs: LaboratorioCandidatoDTO[];
  conPabellon?: boolean;
  onInstalar: (instalacion: Instalacion) => void;
}> = ({ rotulo, labs, conPabellon = false, onInstalar }) => (
  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
    <span className="text-saie-muted">{rotulo}</span>
    {labs.map((lab, i) => (
      <React.Fragment key={lab.id}>
        {i > 0 && (
          <span aria-hidden="true" className="text-saie-muted">
            ·
          </span>
        )}
        {lab.faltan.length === 0 ? (
          <span className="font-semibold text-saie-success-strong">
            <span aria-hidden="true">✓ </span>
            {nombreCorto(lab, conPabellon)}
            <span className="sr-only"> ya tiene el software</span>
          </span>
        ) : (
          <button
            type="button"
            className={CLASE_ENLACE}
            title={`Marcar el software instalado en ${formatearEspacio(lab)}`}
            onClick={() =>
              onInstalar({
                laboratorioId: lab.id,
                nombre: formatearEspacio(lab),
                marcar: lab.faltanIds,
              })
            }
          >
            {nombreCorto(lab, conPabellon)}
          </button>
        )}
      </React.Fragment>
    ))}
  </span>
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
  const visibles = [...plan.grupo, ...plan.otros];
  // Sin grupo claro, los libres son las únicas opciones: van a la vista, no plegados.
  const principales = plan.grupo.length > 0 ? plan.grupo : plan.otros;
  const otros = plan.grupo.length > 0 ? plan.otros : [];
  // Lo que puede cambiar cómo se instala, en gris. Quién lo pidió y cuándo se aprobó no cambia
  // la tarea, así que no se muestra.
  const notasPie = notas.map((n) => `Nota de Coordinación: ${n}`);

  // Todo del tamaño de la fila (14 px): el detalle no es más grande que de donde viene.
  return (
    <div className="flex flex-col gap-2 text-sm text-saie-text">
      <p className="m-0">{instruccion(plan, programas, datos.alumnosMatriculados)}</p>

      {visibles.length === 0 && datos.ocupadosConSoftware.length > 0 && (
        <p className="m-0 text-saie-muted">
          Ya lo tienen, pero están ocupados a esa hora:{' '}
          {quitarAula(formatearEspacios(datos.ocupadosConSoftware))}.
        </p>
      )}

      {notasPie.map((n) => (
        <p key={n} className="m-0 text-saie-muted">
          {n}
        </p>
      ))}

      {/* Una sola línea de acciones: dónde marcarlo instalado y, a la derecha, el rechazo. */}
      {(principales.length > 0 || pedido) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            {principales.length > 0 && (
              <EnlacesLaboratorios
                rotulo="Ya lo instalé en:"
                labs={principales}
                conPabellon={plan.grupo.length === 0}
                onInstalar={onInstalar}
              />
            )}
            {otros.length > 0 && !verOtros && (
              <button type="button" className={CLASE_ENLACE} onClick={() => setVerOtros(true)}>
                Otro laboratorio libre…
              </button>
            )}
          </span>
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

      {otros.length > 0 && verOtros && (
        <EnlacesLaboratorios
          rotulo="Otros libres a esa hora:"
          labs={otros}
          conPabellon
          onInstalar={onInstalar}
        />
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
