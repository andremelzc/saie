import React, { useState } from 'react';
import LayoutAdmin, { AvisoError } from '../../components/admin/LayoutAdmin';
import TarjetaAlerta from '../../components/admin/TarjetaAlerta';
import { ICONOS } from '../../components/ui/iconos';
import { EsqueletoCarga, EstadoVacio } from '../../components/ui/EstadosCarga';
import { Campo } from '../../components/ui/Campo';
import { CLASE_CAMPO_FILTRO } from '../../components/ui/campos';
import { FilaFiltros } from '../../components/ui/FilaFiltros';
import { ZonaActualizable } from '../../components/ui/ZonaActualizable';
import { Boton } from '../../components/ui/Boton';
import { useAuth } from '../../context/useAuth';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga, useCarga } from '../../hooks/useCarga';
import {
  obtenerAlertas,
  resolverAlerta,
  reubicarSeccionesAlerta,
  simularReubicacionAlerta,
} from '../../services/admin';
import type { AlertaDTO, ResultadoReubicacionDTO, TipoAlerta } from '../../types/admin';
import { ETIQUETA_TIPO_ALERTA, formatearEspacio } from '../../utils/etiquetas';
import { resumirReubicacion } from '../../utils/admin';

type Filtro = 'TODAS' | TipoAlerta;

const ETIQUETAS_FILTRO: Record<Filtro, string> = {
  TODAS: 'Todas',
  ...ETIQUETA_TIPO_ALERTA,
  // D-03: no es una solicitud (esas van a «Solicitudes»), sino lo que el sistema detecta: una
  // sección con alumnos con movilidad reducida que quedó fuera del piso 1.
  ACCESIBILIDAD: 'Fuera del piso 1',
};

const FILTROS: Filtro[] = [
  'TODAS',
  'SOFTWARE',
  'CAPACIDAD',
  'ESPACIO_DESHABILITADO',
  'ACCESIBILIDAD',
];

/**
 * Issue 4.10 — lista real de alertas. El backend ya restringe a Jefatura a sus laboratorios.
 * Al resolver una alerta se quita de la lista local y se confirma con un aviso; no se inventa
 * un estado «Resuelta» que el backend no devuelve.
 */
/**
 * Lista de alertas: distingue el vacío real (no hay ninguna alerta) del vacío por filtro
 * (hay alertas, pero ninguna del tipo elegido) y ofrece la acción que lo resuelve.
 */
const ListaAlertas: React.FC<{
  hayAlertas: boolean;
  hayCoincidencias: boolean;
  error: boolean;
  filtro: Filtro;
  alertas: AlertaDTO[];
  onResolver: (id: string) => void;
  onReubicar?: (id: string, dejarSinAula?: string[]) => void;
  reintentando: string | null;
  reubicando: string | null;
  onVerTodas: () => void;
}> = ({
  hayAlertas,
  hayCoincidencias,
  error,
  filtro,
  alertas,
  onResolver,
  onReubicar,
  reintentando,
  reubicando,
  onVerTodas,
}) => {
  if (!error && !hayAlertas) {
    return (
      <EstadoVacio
        titulo="No hay alertas pendientes"
        descripcion="Cuando haya una, aparecerá aquí."
        icono={ICONOS.escudo}
      />
    );
  }

  if (!error && !hayCoincidencias) {
    return (
      <EstadoVacio
        titulo="Sin alertas de este tipo"
        descripcion={`No hay alertas de ${ETIQUETAS_FILTRO[filtro].toLowerCase()} por ahora.`}
        accion={
          <Boton variante="secundario" tamano="sm" onClick={onVerTodas}>
            Ver todas
          </Boton>
        }
      />
    );
  }

  return (
    <div className="saie-stagger grid grid-cols-1 gap-4 lg:grid-cols-2">
      {alertas.map((a) => (
        <TarjetaAlerta
          key={a.id}
          alerta={a}
          onResolver={onResolver}
          resolviendo={reintentando === a.id}
          onReubicar={onReubicar}
          reubicando={reubicando === a.id}
          simularReubicacion={onReubicar ? simularReubicacionAlerta : undefined}
        />
      ))}
    </div>
  );
};

export const AlertasAdmin: React.FC = () => {
  const { sesion } = useAuth();
  const { datos, cargando, error, recargar } = useCarga(obtenerAlertas, { clave: 'alertas' });
  const { ejecutar } = useAccion();
  const [resueltasLocal, setResueltasLocal] = useState<Set<string>>(new Set());
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [reubicando, setReubicando] = useState<string | null>(null);
  const esCoordinacion = sesion?.rol === 'COORDINACION_ACADEMICA';
  const [errorAccion, setErrorAccion] = useState<{
    mensaje: string;
    /** Sin «Reintentar» cuando la causa sigue presente (AC-03): reintentar daría lo mismo. */
    reintentar?: () => void;
  } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('TODAS');

  const base = (datos ?? []).filter((a) => !resueltasLocal.has(a.id));
  const alertas = base.filter((a) => filtro === 'TODAS' || a.tipo === filtro);
  const conteos: Record<Filtro, number> = {
    TODAS: base.length,
    SOFTWARE: base.filter((a) => a.tipo === 'SOFTWARE').length,
    ACCESIBILIDAD: base.filter((a) => a.tipo === 'ACCESIBILIDAD').length,
    CAPACIDAD: base.filter((a) => a.tipo === 'CAPACIDAD').length,
    ESPACIO_DESHABILITADO: base.filter((a) => a.tipo === 'ESPACIO_DESHABILITADO').length,
  };

  async function manejarResolver(id: string) {
    if (enCurso) return;
    setEnCurso(id);
    setErrorAccion(null);
    const alerta = datos?.find((a) => a.id === id);
    const espacio = alerta && formatearEspacio(alerta.espacio);
    const resultado = await ejecutar(() => resolverAlerta(id), {
      exito: () =>
        espacio ? `Alerta de ${espacio} marcada como resuelta.` : 'Alerta marcada como resuelta.',
      // El error se muestra en línea, con su «Reintentar».
      avisarError: false,
    });
    if (resultado?.ok) {
      // La caché de alertas quedó vieja: la próxima visita no debe mostrar esta como pendiente.
      invalidarCacheCarga('alertas');
      setResueltasLocal((prev) => new Set(prev).add(id));
    } else if (resultado) {
      const causaPersiste = resultado.error.startsWith('La causa sigue presente');
      setErrorAccion({
        mensaje: resultado.error,
        reintentar: causaPersiste ? undefined : () => manejarResolver(id),
      });
    }
    setEnCurso(null);
  }

  // Issue 2.22 / F-09: reasigna las secciones afectadas; la alerta sale de la lista solo si se
  // cerró (si alguna sección conservó su espacio sin alternativa, sigue abierta por ella).
  async function manejarReubicar(id: string, dejarSinAula?: string[]) {
    if (enCurso || reubicando) return;
    setReubicando(id);
    setErrorAccion(null);
    const resultado = await ejecutar(() => reubicarSeccionesAlerta(id, dejarSinAula), {
      exito: (r: ResultadoReubicacionDTO) => resumirReubicacion(r),
      avisarError: false,
    });
    if (resultado?.ok) {
      invalidarCacheCarga('alertas');
      invalidarCacheCarga('escaladas');
      if (resultado.valor.alertaResuelta) setResueltasLocal((prev) => new Set(prev).add(id));
      else recargar();
    } else if (resultado) {
      setErrorAccion({
        mensaje: resultado.error,
        reintentar: () => manejarReubicar(id, dejarSinAula),
      });
    }
    setReubicando(null);
  }

  const subtitulo =
    sesion?.rol === 'JEFATURA_LABORATORIOS'
      ? 'Alertas de los laboratorios bajo tu responsabilidad.'
      : 'Problemas que detecta el sistema: software, capacidad, espacios deshabilitados y clases fuera del piso 1. Las solicitudes de las personas están en «Solicitudes».';

  return (
    <LayoutAdmin
      titulo="Alertas"
      subtitulo={subtitulo}
      actualizar={{ onActualizar: recargar, cargando: cargando }}
    >
      {/*
        J-32: las alertas no tienen estados (todas están pendientes), así que no llevan pestañas;
        el tipo es un filtro de 40 px, con la misma fila que Incidencias y Laboratorios.
      */}
      <FilaFiltros etiqueta="Filtrar alertas">
        <Campo etiqueta="Tipo de alerta">
          <select
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as Filtro)}
            className={CLASE_CAMPO_FILTRO}
          >
            {FILTROS.filter((f) => esCoordinacion || f !== 'ACCESIBILIDAD').map((f) => (
              <option key={f} value={f}>
                {ETIQUETAS_FILTRO[f]}
                {datos ? ` (${conteos[f]})` : ''}
              </option>
            ))}
          </select>
        </Campo>
      </FilaFiltros>

      {errorAccion && (
        <AvisoError mensaje={errorAccion.mensaje} onReintentar={errorAccion.reintentar} />
      )}
      {error && <AvisoError mensaje={error} onReintentar={recargar} />}

      <ZonaActualizable actualizando={cargando && datos !== null}>
        {cargando && !datos ? (
          <EsqueletoCarga texto="Cargando alertas…" forma="tarjeta" />
        ) : (
          <ListaAlertas
            hayAlertas={base.length > 0}
            hayCoincidencias={alertas.length > 0}
            error={Boolean(error)}
            filtro={filtro}
            alertas={alertas}
            onResolver={manejarResolver}
            onReubicar={esCoordinacion ? manejarReubicar : undefined}
            reintentando={enCurso}
            reubicando={reubicando}
            onVerTodas={() => setFiltro('TODAS')}
          />
        )}
      </ZonaActualizable>
    </LayoutAdmin>
  );
};

export default AlertasAdmin;
