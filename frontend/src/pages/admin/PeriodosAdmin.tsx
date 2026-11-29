import React, { useState } from 'react';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { Aviso } from '../../components/ui/Aviso';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import type { TonoBadge } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO } from '../../components/ui/campos';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { CLASE_PIE_DRAWER, Drawer } from '../../components/ui/Drawer';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { MenuAcciones } from '../../components/ui/MenuAcciones';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import {
  activarPeriodo,
  cerrarPeriodo,
  obtenerPeriodos,
  registrarPeriodo,
} from '../../services/admin';
import type { EstadoPeriodo, PeriodoListadoDTO } from '../../types/admin';
import { formatearFechaCivil } from '../../utils/fechas';

/**
 * Issue 4.64 / F-01: Coordinación decide cuándo cambia el semestre. Un periodo se activa solo si
 * tiene secciones, horarios y matrículas; el vigente anterior queda «concluido» (solo consulta) y
 * se puede volver a activar mientras no se cierre. Cerrar es una acción aparte, sin vuelta atrás,
 * que pide escribir el código del periodo.
 */

const ESTADO: Record<EstadoPeriodo, { etiqueta: string; tono: TonoBadge }> = {
  EN_PREPARACION: { etiqueta: 'En preparación', tono: 'info' },
  VIGENTE: { etiqueta: 'Vigente', tono: 'exito' },
  CONCLUIDO: { etiqueta: 'Concluido', tono: 'neutro' },
  CERRADO: { etiqueta: 'Cerrado', tono: 'neutro' },
};

type Accion = { tipo: 'activar' | 'cerrar'; periodo: PeriodoListadoDTO };

const plural = (n: number, uno: string, varios: string) =>
  `${n.toLocaleString('es-PE')} ${n === 1 ? uno : varios}`;

function textoConteos(p: PeriodoListadoDTO): string {
  const { secciones, horarios, matriculas } = p.conteos;
  return [
    plural(secciones, 'sección', 'secciones'),
    plural(horarios, 'horario', 'horarios'),
    plural(matriculas, 'matrícula', 'matrículas'),
  ].join(' · ');
}

function textoFechas(p: PeriodoListadoDTO): string {
  const inicio = formatearFechaCivil(p.fechaInicio);
  const fin = formatearFechaCivil(p.fechaFin);
  if (inicio && fin) return `${inicio} al ${fin}`;
  if (inicio) return `Desde el ${inicio}`;
  if (fin) return `Hasta el ${fin}`;
  return 'Sin fechas registradas';
}

/** F-01: al activar se muestran los conteos; si falta algo, se explica y no se deja confirmar. */
function DescripcionActivar({
  periodo,
  vigente,
}: {
  periodo: PeriodoListadoDTO;
  vigente: string | null;
}) {
  const { codigo, conteos } = periodo;
  const cifras: [string, number][] = [
    ['secciones', conteos.secciones],
    ['horarios', conteos.horarios],
    ['matrículas', conteos.matriculas],
  ];
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0">Antes de activar, revisa que el periodo tenga sus datos:</p>
      <dl className="m-0 grid grid-cols-3 gap-2 text-center">
        {cifras.map(([etiqueta, n]) => (
          <div
            key={etiqueta}
            className="flex flex-col-reverse rounded-lg border border-saie-divider p-2"
          >
            <dt className="text-xs text-saie-muted">{etiqueta}</dt>
            <dd className="m-0 text-lg font-bold">{n.toLocaleString('es-PE')}</dd>
          </div>
        ))}
      </dl>
      {periodo.listo ? (
        <p className="m-0">
          Alumnos, docentes y Telegram verán el {codigo}.
          {vigente &&
            ` ${vigente} quedará concluido: solo consulta, con sus aulas intactas. Si te equivocas, puedes volver a activarlo mientras no lo cierres.`}
        </p>
      ) : (
        <Aviso tono="advertencia">
          <strong>No se puede activar todavía.</strong> {codigo} necesita secciones, horarios y
          matrículas. Cárgalos en Datos académicos.
        </Aviso>
      )}
    </div>
  );
}

/** F-01: cerrar no tiene vuelta atrás; se confirma escribiendo el código del periodo. */
function DescripcionCerrar({
  codigo,
  confirmacion,
  onCambiar,
}: {
  codigo: string;
  confirmacion: string;
  onCambiar: (valor: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0">Al cerrar el periodo:</p>
      <ul className="m-0 flex flex-col gap-1 pl-5">
        <li>no se podrán cambiar secciones, horarios, matrículas ni aulas;</li>
        <li>sus asignaciones pasan al historial y el periodo no se puede volver a activar;</li>
        <li>el historial y el informe quedan de solo lectura.</li>
      </ul>
      <Campo etiqueta={`Para confirmar, escribe ${codigo}`}>
        <input
          className={CLASE_CAMPO}
          value={confirmacion}
          onChange={(e) => onCambiar(e.target.value)}
          autoComplete="off"
        />
      </Campo>
    </div>
  );
}

/** A-07: el vigente arriba, luego los que se preparan y al final los anteriores. */
const ORDEN_ESTADO: Record<EstadoPeriodo, number> = {
  VIGENTE: 0,
  EN_PREPARACION: 1,
  CONCLUIDO: 2,
  CERRADO: 3,
};

export const PeriodosAdmin: React.FC = () => {
  const { datos, cargando, error, recargar } = useCarga(obtenerPeriodos, { clave: 'periodos' });
  const { ejecutar, cargando: ejecutando } = useAccion();
  const [altaAbierta, setAltaAbierta] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<Accion | null>(null);
  const [confirmacion, setConfirmacion] = useState('');

  function abrir(accion: Accion) {
    setConfirmacion('');
    setPendiente(accion);
  }

  function refrescar() {
    invalidarCacheCarga('periodos');
    recargar();
  }

  function cerrarAlta() {
    setAltaAbierta(false);
    setCodigo('');
    setFechaInicio('');
    setFechaFin('');
    setErrorForm(null);
  }

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    setErrorForm(null);
    const resultado = await ejecutar(
      () =>
        registrarPeriodo({
          codigo: codigo.trim(),
          ...(fechaInicio && { fechaInicio }),
          ...(fechaFin && { fechaFin }),
        }),
      { exito: (p) => `Periodo ${p.codigo} registrado, en preparación.`, avisarError: false },
    );
    if (resultado?.ok) {
      cerrarAlta();
      refrescar();
    } else if (resultado) {
      setErrorForm(resultado.error);
    }
  }

  async function confirmar() {
    if (!pendiente) return;
    const { tipo, periodo } = pendiente;
    const escrito = confirmacion.trim();
    setPendiente(null);
    const accion =
      tipo === 'activar'
        ? () => activarPeriodo(periodo.codigo)
        : () => cerrarPeriodo(periodo.codigo, escrito);
    const resultado = await ejecutar(accion, {
      exito:
        tipo === 'activar'
          ? `Periodo ${periodo.codigo} activado.`
          : `Periodo ${periodo.codigo} cerrado.`,
    });
    if (resultado?.ok) refrescar();
  }

  const registrados = [...(datos?.registrados ?? [])].sort(
    (a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado],
  );
  const confirmarDeshabilitado = pendiente
    ? pendiente.tipo === 'activar'
      ? !pendiente.periodo.listo
      : confirmacion.trim() !== pendiente.periodo.codigo
    : false;
  const hayCambiosAlta = Boolean(codigo.trim() || fechaInicio || fechaFin);

  return (
    <LayoutAdmin
      titulo="Periodos"
      sinPeriodoVigente={Boolean(datos && !registrados.some((p) => p.estado === 'VIGENTE'))}
      subtitulo="Registra el semestre siguiente, actívalo cuando empiece y ciérralo al terminar."
      actualizar={{ onActualizar: recargar, cargando: cargando }}
      acciones={
        <Boton variante="primario" onClick={() => setAltaAbierta(true)}>
          Registrar periodo
        </Boton>
      }
    >
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}

      <section aria-labelledby="titulo-lista" className="flex flex-col gap-3">
        <h2 id="titulo-lista" className="sr-only">
          Periodos registrados
        </h2>
        {cargando && !datos ? (
          <EsqueletoCarga texto="Cargando periodos…" forma="tarjeta" />
        ) : registrados.length === 0 ? (
          <EstadoVacio
            titulo="Todavía no hay periodos"
            descripcion="Registra el primero para poder cargar datos."
            accion={
              <Boton variante="secundario" tamano="sm" onClick={() => setAltaAbierta(true)}>
                Registrar periodo
              </Boton>
            }
          />
        ) : (
          <ul aria-label="Periodos registrados" className="m-0 flex list-none flex-col gap-3 p-0">
            {registrados.map((p) => {
              const vigente = p.estado === 'VIGENTE';
              return (
                <li
                  key={p.codigo}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 ${
                    vigente ? 'border-saie-primary ring-1 ring-saie-primary' : 'border-saie-divider'
                  }`}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <strong className={`text-saie-text ${vigente ? 'text-h3' : 'text-lg'}`}>
                        {p.codigo}
                      </strong>
                      <BadgeEstado tono={ESTADO[p.estado].tono}>
                        {ESTADO[p.estado].etiqueta}
                      </BadgeEstado>
                    </div>
                    <span className="text-sm text-saie-muted">
                      {textoFechas(p)} · {textoConteos(p)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(p.estado === 'EN_PREPARACION' || p.estado === 'CONCLUIDO') && (
                      <Boton
                        variante={p.estado === 'CONCLUIDO' ? 'secundario' : 'primario'}
                        tamano="sm"
                        disabled={ejecutando}
                        onClick={() => abrir({ tipo: 'activar', periodo: p })}
                      >
                        {p.estado === 'CONCLUIDO' ? 'Volver a activar' : 'Activar periodo'}
                      </Boton>
                    )}
                    {/* A-06 / T-14: cerrar no se deshace; va en «⋯», en rojo y con confirmación. */}
                    {p.estado !== 'CERRADO' && (
                      <MenuAcciones
                        etiqueta={`Más acciones del periodo ${p.codigo}`}
                        deshabilitado={ejecutando}
                        acciones={[
                          {
                            id: 'cerrar',
                            etiqueta: 'Cerrar periodo…',
                            peligro: true,
                            onElegir: () => abrir({ tipo: 'cerrar', periodo: p }),
                          },
                        ]}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* A-07: el alta se usa dos veces al año; va en un panel y no encima de la lista. */}
      <Drawer
        abierto={altaAbierta}
        onCerrar={cerrarAlta}
        titulo="Registrar periodo"
        subtitulo="Queda en preparación hasta que lo actives."
        hayCambios={hayCambiosAlta}
        tamano="sm"
      >
        <form onSubmit={registrar} className="flex flex-col gap-4" noValidate>
          <Campo etiqueta="Código" ayuda="Por ejemplo 2027-1 (también 2027-I)">
            <input
              className={CLASE_CAMPO}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              required
              autoComplete="off"
            />
          </Campo>
          <Campo etiqueta="Fecha de inicio (opcional)">
            <input
              className={CLASE_CAMPO}
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Fecha de fin (opcional)">
            <input
              className={CLASE_CAMPO}
              type="date"
              value={fechaFin}
              onChange={(e) => setFechaFin(e.target.value)}
            />
          </Campo>
          {errorForm && <Aviso tono="error">{errorForm}</Aviso>}
          <div className={`${CLASE_PIE_DRAWER} flex justify-end gap-2`}>
            <Boton variante="cancelar" onClick={cerrarAlta}>
              Cancelar
            </Boton>
            <Boton
              type="submit"
              disabled={!codigo.trim() || ejecutando}
              cargando={ejecutando}
              textoCargando="Registrando…"
            >
              Registrar periodo
            </Boton>
          </div>
        </form>
      </Drawer>

      <DialogoConfirmacion
        abierto={pendiente !== null}
        titulo={
          pendiente?.tipo === 'activar'
            ? `¿Activar el periodo ${pendiente.periodo.codigo}?`
            : `¿Cerrar el periodo ${pendiente?.periodo.codigo ?? ''}?`
        }
        descripcion={
          pendiente?.tipo === 'activar' ? (
            <DescripcionActivar periodo={pendiente.periodo} vigente={datos?.vigente ?? null} />
          ) : pendiente ? (
            <DescripcionCerrar
              codigo={pendiente.periodo.codigo}
              confirmacion={confirmacion}
              onCambiar={setConfirmacion}
            />
          ) : (
            ''
          )
        }
        textoConfirmar={pendiente?.tipo === 'activar' ? 'Activar' : 'Cerrar periodo'}
        variante={pendiente?.tipo === 'activar' ? 'primario' : 'peligro'}
        confirmarDeshabilitado={confirmarDeshabilitado}
        onConfirmar={confirmar}
        onCancelar={() => setPendiente(null)}
      />
    </LayoutAdmin>
  );
};

export default PeriodosAdmin;
