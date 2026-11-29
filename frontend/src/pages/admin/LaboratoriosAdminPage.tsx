import { OCUPACION_ESPACIO } from '../../utils/diccionarios';
import React, { useState } from 'react';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { BadgeEstado } from '../../components/ui/BadgeEstado';
import type { TonoBadge } from '../../components/ui/BadgeEstado';
import { Boton } from '../../components/ui/Boton';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO_FILTRO } from '../../components/ui/campos';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { ICONOS } from '../../components/ui/iconos';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { useAuth } from '../../context/useAuth';
import { useCarga } from '../../hooks/useCarga';
import { useValorDiferido } from '../../hooks/useValorDiferido';
import { CLAVE_LABORATORIOS_ESTADO, obtenerLaboratoriosConEstado } from '../../services/admin';
import type { LaboratorioConEstadoDTO } from '../../services/admin';
import type { EstadoOcupacionEspacio } from '../../types/mapa';
import { formatearHora } from '../../utils/horario';
import { plural } from '../../utils/texto';
import { fraseDeAlerta } from '../../utils/alertas';
import {
  compararEspacios,
  formatearEspacio,
  formatearNombre,
  formatearSeccion,
  nombrePabellon,
} from '../../utils/etiquetas';
import { Drawer } from '../../components/ui/Drawer';
import { DetalleLaboratorio } from '../../components/admin/DetalleLaboratorio';

type FiltroEstado = 'TODOS' | 'ALERTA_ACTIVA' | 'DISPONIBLE' | 'OCUPADO' | 'DESHABILITADO';

const OPCIONES_ESTADO: { valor: FiltroEstado; etiqueta: string }[] = [
  { valor: 'TODOS', etiqueta: 'Todos' },
  { valor: 'ALERTA_ACTIVA', etiqueta: 'Con alerta' },
  { valor: 'DISPONIBLE', etiqueta: 'Libres ahora' },
  { valor: 'OCUPADO', etiqueta: 'Ocupados ahora' },
  { valor: 'DESHABILITADO', etiqueta: 'Fuera de servicio' },
];

// C-06: las palabras de `diccionarios.ts`, las mismas de Espacios y el Mapa.
const ETIQUETA_ESTADO: Record<EstadoOcupacionEspacio, string> = OCUPACION_ESPACIO;

/** minúsculas y sin tildes ni separadores, para buscar «lab 04» o «Lab-04» por igual. */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

const TONO_ESTADO: Record<EstadoOcupacionEspacio, TonoBadge> = {
  DISPONIBLE: 'exito',
  OCUPADO: 'neutro',
  ALERTA_ACTIVA: 'advertencia',
  DESHABILITADO: 'neutro',
};

/**
 * Tarjeta de un laboratorio: estado ahora, PCs y software. Toda la tarjeta abre el detalle (J-11).
 * J-13 / C-08: la barra de aforo solo aparece si hay PCs fuera de servicio.
 */
const TarjetaLaboratorio: React.FC<{ lab: LaboratorioConEstadoDTO; onAbrir: () => void }> = ({
  lab,
  onAbrir,
}) => {
  const inoperativas = lab.pcsMalogradas ?? 0;
  const reducido = lab.aforoNominal > 0 && lab.capacidadReal < lab.aforoNominal;
  const porcentaje =
    lab.aforoNominal > 0 ? Math.round((lab.capacidadReal / lab.aforoNominal) * 100) : 0;
  const software = lab.softwareInstalado ?? [];
  return (
    <article
      aria-label={formatearEspacio(lab)}
      className="relative flex w-full flex-col gap-3 rounded-xl border border-saie-divider bg-white p-4 transition-colors hover:border-saie-primary"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="m-0 min-w-0 text-base font-bold">
          {/* El botón cubre toda la tarjeta: se abre el detalle desde cualquier parte. */}
          <button
            type="button"
            onClick={onAbrir}
            className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-saie-primary"
          >
            {formatearEspacio(lab)}
            <span className="sr-only">: ver el detalle</span>
          </button>
        </h3>
        {lab.estado && (
          <BadgeEstado
            tono={TONO_ESTADO[lab.estado]}
            // «Ocupado» es lo normal (J-10): ícono informativo, no el de advertencia.
            icono={lab.estado === 'OCUPADO' ? ICONOS.info : undefined}
          >
            {ETIQUETA_ESTADO[lab.estado]}
          </BadgeEstado>
        )}
      </header>

      <div className="flex flex-col gap-1">
        <p className="m-0 text-sm">
          <strong className="font-semibold tabular-nums">{lab.aforoNominal}</strong> PCs
          {reducido && (
            <span className="font-semibold text-saie-warning-strong">
              {' '}
              · {inoperativas} fuera de servicio · aforo real {lab.capacidadReal}
            </span>
          )}{' '}
          <span className="text-saie-muted">
            · {plural(software.length, 'programa', 'programas')}
          </span>
        </p>
        {reducido && (
          <div
            role="meter"
            aria-label={`Aforo real de ${formatearEspacio(lab)}`}
            aria-valuemin={0}
            aria-valuemax={lab.aforoNominal}
            aria-valuenow={lab.capacidadReal}
            className="h-2 overflow-hidden rounded-full bg-saie-canvas-dark"
          >
            <div
              className="h-full rounded-full bg-saie-warning-strong"
              style={{ width: `${porcentaje}%` }}
            />
          </div>
        )}
      </div>

      {lab.asignacion && (
        <p className="m-0 rounded-lg bg-saie-canvas px-3 py-2 text-sm">
          Ahora: {formatearSeccion({ ...lab.asignacion, tipoEspacioRequerido: lab.tipo })} ·{' '}
          {lab.asignacion.docenteNombre
            ? formatearNombre(lab.asignacion.docenteNombre)
            : 'Docente por asignar'}{' '}
          · hasta las {formatearHora(lab.asignacion.horaFin)}
        </p>
      )}
      {lab.alertas.length > 0 && (
        <p className="m-0 text-sm text-saie-warning-strong">
          {plural(lab.alertas.length, 'alerta pendiente', 'alertas pendientes')}:{' '}
          {fraseDeAlerta(lab.alertas[0].tipo, lab, lab.alertas[0].asignacionesAfectadas)}
        </p>
      )}
    </article>
  );
};

/** J-12: los laboratorios de un pabellón y piso, bajo su encabezado. */
const GrupoLaboratorios: React.FC<{
  titulo: string;
  laboratorios: LaboratorioConEstadoDTO[];
  onAbrir: (lab: LaboratorioConEstadoDTO) => void;
}> = ({ titulo, laboratorios, onAbrir }) => (
  <section aria-label={titulo} className="flex flex-col gap-2">
    <h2 className="m-0 text-sm font-semibold text-saie-muted">{titulo}</h2>
    <ul className="saie-stagger m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 min-[1920px]:grid-cols-5 min-[2400px]:grid-cols-6">
      {laboratorios.map((lab) => (
        <li key={lab.id} className="flex">
          <TarjetaLaboratorio lab={lab} onAbrir={() => onAbrir(lab)} />
        </li>
      ))}
    </ul>
  </section>
);

/** Agrupa por pabellón y piso, ya en el orden de `compararEspacios`. */
function agrupar(laboratorios: LaboratorioConEstadoDTO[]) {
  const grupos = new Map<string, { titulo: string; laboratorios: LaboratorioConEstadoDTO[] }>();
  for (const lab of laboratorios) {
    const clave = `${lab.pabellon}|${lab.piso}`;
    const grupo = grupos.get(clave) ?? {
      titulo: `${nombrePabellon(lab.pabellon)} · Piso ${lab.piso}`,
      laboratorios: [],
    };
    grupo.laboratorios.push(lab);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()];
}

/**
 * Listado de laboratorios (Issue 4.16): búsqueda y filtros por piso y por estado ahora (con
 * alerta, libres…), con el aforo real frente al nominal de cada uno. Jefatura ve solo los suyos.
 */
export const LaboratoriosAdminPage: React.FC = () => {
  const { sesion } = useAuth();
  const esJefatura = sesion?.rol === 'JEFATURA_LABORATORIOS';
  const { datos, cargando, error, recargar } = useCarga(obtenerLaboratoriosConEstado, {
    clave: CLAVE_LABORATORIOS_ESTADO,
  });
  const [texto, setTexto] = useState('');
  const [piso, setPiso] = useState('TODOS');
  const [estado, setEstado] = useState<FiltroEstado>('TODOS');
  const [abierto, setAbierto] = useState<LaboratorioConEstadoDTO | null>(null);
  const textoDiferido = useValorDiferido(texto);

  const todos = datos ?? [];
  const pisos = [...new Set(todos.map((l) => l.piso))].sort((a, b) => a - b);
  const busqueda = normalizar(textoDiferido);
  const laboratorios = todos
    .filter((l) => !busqueda || normalizar(l.identificador).includes(busqueda))
    .filter((l) => piso === 'TODOS' || String(l.piso) === piso)
    .filter((l) => estado === 'TODOS' || l.estado === estado)
    .sort(compararEspacios);
  // C-07: los que no reciben clases (aforo 0, como el Data center) van aparte, plegados.
  const asignables = laboratorios.filter((l) => l.asignable !== false);
  const otros = laboratorios.filter((l) => l.asignable === false);
  const hayFiltros = texto !== '' || piso !== 'TODOS' || estado !== 'TODOS';
  // La cifra de cada pestaña: los laboratorios en ese estado, sin contar el propio filtro de estado.
  const conteoEstado = (valor: FiltroEstado) =>
    todos.filter((l) => valor === 'TODOS' || l.estado === valor).length;

  const limpiar = () => {
    setTexto('');
    setPiso('TODOS');
    setEstado('TODOS');
  };

  return (
    <LayoutAdmin
      titulo="Laboratorios y equipos"
      subtitulo={
        esJefatura
          ? 'Tus laboratorios: estado ahora, aforo real y equipos.'
          : 'Todos los laboratorios: estado ahora, aforo real y equipos.'
      }
      actualizar={{ onActualizar: recargar, cargando: cargando }}
    >
      <section aria-label="Filtros de laboratorios" className="flex flex-col gap-3">
        {/* J-32: pestañas para el estado y una fila de filtros de 40 px, como las demás bandejas. */}
        <SelectorSegmentado<FiltroEstado>
          opciones={OPCIONES_ESTADO.map((o) => ({
            valor: o.valor,
            etiqueta: datos ? `${o.etiqueta} (${conteoEstado(o.valor)})` : o.etiqueta,
          }))}
          valor={estado}
          onCambiar={setEstado}
          etiquetaGrupo="Estado de los laboratorios"
          ajustable
          className="max-w-full self-start"
        />
        <FilaFiltros etiqueta="Filtrar laboratorios">
          <Campo etiqueta="Buscar laboratorio">
            <input
              type="search"
              placeholder="Ej. Lab 04"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            />
          </Campo>
          <Campo etiqueta="Piso">
            <select
              value={piso}
              onChange={(e) => setPiso(e.target.value)}
              className={CLASE_CAMPO_FILTRO}
            >
              <option value="TODOS">Todos</option>
              {pisos.map((p) => (
                <option key={p} value={String(p)}>
                  Piso {p}
                </option>
              ))}
            </select>
          </Campo>
        </FilaFiltros>
        {datos && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-sm text-saie-muted" aria-live="polite">
              <strong className="text-saie-text">{laboratorios.length}</strong> de{' '}
              {plural(todos.length, 'laboratorio', 'laboratorios')}
            </p>
            {hayFiltros && (
              <Boton variante="fantasma" tamano="sm" onClick={limpiar}>
                Limpiar filtros
              </Boton>
            )}
          </div>
        )}
      </section>

      {error && <AvisoError mensaje={error} onReintentar={recargar} />}
      <ZonaActualizable actualizando={cargando && datos !== null}>
        {cargando && !datos ? (
          <EsqueletoCarga texto="Cargando laboratorios…" forma="tarjeta" />
        ) : laboratorios.length === 0 ? (
          <EstadoVacio
            titulo={todos.length === 0 ? 'Sin laboratorios' : 'Sin coincidencias'}
            icono={ICONOS.monitor}
            descripcion={
              todos.length === 0
                ? 'No hay laboratorios registrados a tu cargo.'
                : 'Prueba con otro piso, estado o búsqueda.'
            }
            accion={
              hayFiltros ? (
                <Boton variante="secundario" tamano="sm" onClick={limpiar}>
                  Limpiar filtros
                </Boton>
              ) : undefined
            }
          />
        ) : (
          <div className="flex flex-col gap-5">
            {agrupar(asignables).map((g) => (
              <GrupoLaboratorios
                key={g.titulo}
                titulo={g.titulo}
                laboratorios={g.laboratorios}
                onAbrir={setAbierto}
              />
            ))}
            {otros.length > 0 && (
              <details className="rounded-xl border border-saie-divider bg-white p-4">
                <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">
                  {plural(
                    otros.length,
                    'espacio que no recibe clases',
                    'espacios que no reciben clases',
                  )}
                </summary>
                <div className="mt-3">
                  <GrupoLaboratorios
                    titulo="No se asignan a clases"
                    laboratorios={otros}
                    onAbrir={setAbierto}
                  />
                </div>
              </details>
            )}
          </div>
        )}
      </ZonaActualizable>

      <Drawer
        abierto={abierto !== null}
        onCerrar={() => setAbierto(null)}
        titulo={abierto ? formatearEspacio(abierto) : ''}
        subtitulo={abierto ? formatearEspacio(abierto, 'largo') : undefined}
        tamano="lg"
      >
        {abierto && <DetalleLaboratorio laboratorioId={abierto.id} puedeEditar={esJefatura} />}
      </Drawer>
    </LayoutAdmin>
  );
};

export default LaboratoriosAdminPage;
