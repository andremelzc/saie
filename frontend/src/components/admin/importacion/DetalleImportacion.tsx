import React, { useCallback, useMemo } from 'react';
import { Acordeon } from '../../ui/Acordeon';
import { Boton } from '../../ui/Boton';
import { useCarga } from '../../../hooks/useCarga';
import { obtenerImportacion } from '../../../services/importaciones';
import type { LoteImportacionDTO } from '../../../types/admin';
import { agruparErroresPorTipo } from '../../../utils/erroresImportacion';
import { formatearFechaCorta } from '../../../utils/fechas';
import { descargarErroresCsv, ETIQUETA_ORIGEN } from '../../../utils/importacion';
import { plural } from '../../../utils/texto';
import { EsqueletoCarga } from '../../ui/EstadosCarga';

/** Cómo se nombra cada dato del resumen (`entidad.accion`). */
const ENTIDAD: Record<string, [string, string]> = {
  curso: ['curso', 'cursos'],
  seccion: ['sección', 'secciones'],
  horario: ['horario', 'horarios'],
  docente: ['docente', 'docentes'],
  alumno: ['alumno', 'alumnos'],
  matricula: ['matrícula', 'matrículas'],
};

/** El verbo va antes, así no hay que concordar género: «Se agregaron 12 secciones». */
const VERBO: Record<string, [string, string]> = {
  crear: ['Se agregó', 'Se agregaron'],
  actualizar: ['Se actualizó', 'Se actualizaron'],
  retirar: ['Se retiró', 'Se retiraron'],
  inactivar: ['Se desactivó', 'Se desactivaron'],
};

/** «Se agregaron 12 secciones», una línea por entidad y acción. */
function lineasDeCambios(resumen: Record<string, number>): string[] {
  return Object.entries(resumen)
    .filter(([, n]) => n > 0)
    .map(([clave, n]) => {
      const [entidad, accion] = clave.split('.');
      const [uno, varios] = ENTIDAD[entidad] ?? [entidad, entidad];
      const [verbo1, verboN] = VERBO[accion] ?? ['Cambió', 'Cambiaron'];
      return `${n === 1 ? verbo1 : verboN} ${n.toLocaleString('es-PE')} ${n === 1 ? uno : varios}`;
    });
}

const ErroresAgrupados: React.FC<{ errores: string[] }> = ({ errores }) => {
  const grupos = useMemo(() => agruparErroresPorTipo(errores), [errores]);
  return (
    <div className="flex flex-col gap-2">
      {grupos.map((grupo, i) => (
        <Acordeon
          key={grupo.tipo}
          titulo={`${grupo.titulo} (${plural(grupo.errores.length, 'fila', 'filas')})`}
          abiertoInicial={i === 0}
        >
          <ul className="m-0 list-disc pl-5 text-sm text-saie-text">
            {grupo.errores.slice(0, 50).map((e, j) => (
              <li key={j}>{e}</li>
            ))}
          </ul>
          {grupo.errores.length > 50 && (
            <p className="m-0 mt-2 text-sm text-saie-muted">
              Se muestran las primeras 50 de {grupo.errores.length}. Descarga el CSV para verlas
              todas.
            </p>
          )}
        </Acordeon>
      ))}
    </div>
  );
};

/**
 * DA-05 — una importación desplegada en su fila: qué cambió, los errores agrupados (si los hubo),
 * lo que quedó como estaba al deshacerla y, al pie, de dónde vino y «Deshacer» mientras se pueda.
 */
export const DetalleImportacion: React.FC<{
  lote: LoteImportacionDTO;
  onDeshacer: (lote: LoteImportacionDTO) => void;
}> = ({ lote, onDeshacer }) => {
  // Los errores y lo omitido al deshacer solo vienen en el detalle: se piden al abrir la fila.
  const necesitaDetalle = lote.cantidadErrores > 0 || lote.deshecho !== null;
  const cargar = useCallback(() => obtenerImportacion(lote.id), [lote.id]);
  const detalle = useCarga(cargar, {
    clave: `importacion:${lote.id}`,
    habilitado: necesitaDetalle,
  });
  const cambios = lineasDeCambios(lote.resumen);
  const errores = detalle.datos?.errores ?? [];
  const omitidos = detalle.datos?.deshacerOmitidos ?? [];

  const origen = [
    lote.nombreArchivo ?? (lote.origen ? ETIQUETA_ORIGEN[lote.origen] : null),
    lote.cuenta ? `por ${lote.cuenta.nombre}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
    .replace(/^./, (c) => c.toUpperCase());

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <p className="m-0 text-xs font-semibold text-saie-muted">
          {lote.deshecho ? 'Resultado (ya deshecha)' : 'Resultado'}
        </p>
        {lote.resultado === 'RECHAZADA' ? (
          <p className="m-0 text-sm font-semibold text-saie-danger-strong">
            No se guardó nada: el archivo tenía {plural(lote.cantidadErrores, 'error', 'errores')}.
            Corrígelos e impórtalo de nuevo.
          </p>
        ) : cambios.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-saie-text">
            {cambios.map((c) => (
              <li key={c}>{c}.</li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-saie-text">
            {lote.modo === null
              ? `Se guardaron ${plural(lote.filasAceptadas, 'fila', 'filas')}.`
              : 'No cambió nada: los datos ya estaban así.'}
          </p>
        )}
        {lote.resultado === 'CON_ERRORES' && (
          <p className="m-0 text-sm font-semibold text-saie-warning-strong">
            {plural(lote.cantidadErrores, 'fila no se guardó', 'filas no se guardaron')} por
            errores.
          </p>
        )}
        {lote.deshecho && (
          <p className="m-0 text-sm text-saie-text">
            Se deshizo el {formatearFechaCorta(lote.deshecho.fecha)}
            {lote.deshecho.cuenta ? `, por ${lote.deshecho.cuenta.nombre}` : ''}: se quitó lo que
            agregó y se devolvió lo que cambió.
          </p>
        )}
      </section>

      {necesitaDetalle && detalle.cargando && !detalle.datos && (
        <EsqueletoCarga texto="Cargando el detalle…" forma="filas" />
      )}
      {detalle.error && <p className="m-0 text-sm text-saie-danger-strong">{detalle.error}</p>}

      {errores.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-xs font-semibold text-saie-muted">Errores por tipo</p>
            <Boton
              variante="fantasma"
              tamano="sm"
              onClick={() => descargarErroresCsv(lote.tipo, errores)}
            >
              Descargar errores (CSV)
            </Boton>
          </div>
          <ErroresAgrupados errores={errores} />
        </section>
      )}

      {/* Los lotes anteriores al historial guardaron cuántos errores hubo, pero no cuáles. */}
      {detalle.datos && lote.cantidadErrores > 0 && errores.length === 0 && (
        <p className="m-0 text-sm text-saie-muted">
          El detalle de esos errores no se guardó: es una importación anterior al historial.
        </p>
      )}

      {omitidos.length > 0 && (
        <section className="flex flex-col gap-1">
          <p className="m-0 text-xs font-semibold text-saie-muted">
            Al deshacerla se dejaron como estaban (cambiaron después)
          </p>
          <ul className="m-0 list-disc pl-5 text-sm text-saie-text">
            {omitidos.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-saie-divider pt-3">
        <p className="m-0 text-xs text-saie-muted">
          {origen ? `${origen}.` : ''}
          {!lote.sePuedeDeshacer &&
          !lote.deshecho &&
          lote.resultado !== 'RECHAZADA' &&
          lote.motivoNoDeshacer
            ? ` No se puede deshacer: ${lote.motivoNoDeshacer.replace(/\.$/, '')}.`
            : ''}
        </p>
        {lote.sePuedeDeshacer && (
          <Boton
            variante="fantasma"
            tamano="sm"
            className="ml-auto"
            onClick={() => onDeshacer(lote)}
          >
            Deshacer
          </Boton>
        )}
      </div>
    </div>
  );
};

export default DetalleImportacion;
