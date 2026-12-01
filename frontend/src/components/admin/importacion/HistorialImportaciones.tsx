import React, { useState } from 'react';
import type {
  HistorialImportacionesDTO,
  LoteImportacionDTO,
  TipoImportacion,
} from '../../../types/admin';
import { BadgeEstado, type TonoBadge } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { BotonQuitarFiltros } from '../../ui/BotonQuitarFiltros';
import { Desplegable } from '../../ui/Desplegable';
import { FilaFiltros } from '../../ui/FilaFiltros';
import { CELDA_FILA, FilaDesplegable, TablaDesplegable } from '../../ui/TablaDesplegable';
import { DetalleImportacion } from './DetalleImportacion';
import { formatearFechaCorta } from '../../../utils/fechas';
import {
  ETIQUETA_MODO,
  ETIQUETA_ORIGEN,
  resumirLote,
  TIPOS_CARGA,
  tituloTipoCarga,
} from '../../../utils/importacion';
import { plural } from '../../../utils/texto';
import { EsqueletoCarga } from '../../ui/EstadosCarga';

type Resultado = 'GUARDADA' | 'A_MEDIAS' | 'RECHAZADA' | 'DESHECHA';

const RESULTADO: Record<Resultado, { tono: TonoBadge; texto: string }> = {
  GUARDADA: { tono: 'exito', texto: 'Guardada' },
  A_MEDIAS: { tono: 'advertencia', texto: 'A medias' },
  RECHAZADA: { tono: 'peligro', texto: 'Rechazada' },
  DESHECHA: { tono: 'neutro', texto: 'Deshecha' },
};

function resultadoDe(lote: LoteImportacionDTO): Resultado {
  if (lote.deshecho) return 'DESHECHA';
  if (lote.resultado === 'RECHAZADA') return 'RECHAZADA';
  if (lote.resultado === 'CON_ERRORES') return 'A_MEDIAS';
  return 'GUARDADA';
}

const COLUMNAS = 'lg:grid-cols-[minmax(0,1.6fr)_10rem_8rem_minmax(0,1.4fr)_6rem]';
const TITULOS = ['Datos', 'Cuándo', 'Resultado', 'Cambios'];
const POR_TANDA = 20;

/** Lo que dice la fila: qué datos, cuándo, cómo terminó y cuánto cambió. */
const CeldasLote: React.FC<{ lote: LoteImportacionDTO }> = ({ lote }) => {
  const resultado = RESULTADO[resultadoDe(lote)];
  // El origen solo cuando dice algo: el archivo o “Lista pegada”, nunca quién (es Coordinación).
  const detalle = [
    lote.modo ? ETIQUETA_MODO[lote.modo] : null,
    lote.periodo,
    lote.nombreArchivo ?? (lote.origen ? ETIQUETA_ORIGEN[lote.origen] : null),
  ].filter(Boolean);
  return (
    <>
      <span className={CELDA_FILA}>
        <span className="block text-sm font-semibold text-saie-text">
          {tituloTipoCarga(lote.tipo)}
        </span>
        {detalle.length > 0 && (
          <span className="block truncate text-sm text-saie-muted">{detalle.join(' · ')}</span>
        )}
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-muted`}>
        {formatearFechaCorta(lote.fecha)}
      </span>
      <span className={CELDA_FILA}>
        <BadgeEstado tono={resultado.tono}>{resultado.texto}</BadgeEstado>
      </span>
      <span className={`${CELDA_FILA} text-sm text-saie-text`}>{resumirLote(lote)}</span>
    </>
  );
};

/**
 * DA-05 — “Importaciones”: la misma tabla que el resto del panel. Se filtra por datos y por
 * resultado; cada fila se despliega con lo que cambió, los errores y “Deshacer”. Muestra de a 20.
 */
export const HistorialImportaciones: React.FC<{
  historial: HistorialImportacionesDTO | null;
  cargando: boolean;
  error: string | null;
  onDeshacer: (lote: LoteImportacionDTO) => void;
}> = ({ historial, cargando, error, onDeshacer }) => {
  const [tipo, setTipo] = useState<TipoImportacion | 'TODOS'>('TODOS');
  const [resultado, setResultado] = useState<Resultado | 'TODOS'>('TODOS');
  const [mostrar, setMostrar] = useState(POR_TANDA);
  const [abierta, setAbierta] = useState<string | null>(null);

  if (error && !historial) {
    return <p className="m-0 text-sm text-saie-danger-strong">{error}</p>;
  }
  if (!historial) {
    return (
      <EsqueletoCarga
        texto="Cargando importaciones…"
        forma="tabla"
        columnas={COLUMNAS}
        celdas={TITULOS.length}
      />
    );
  }

  const lotes = historial.lotes;
  const porTipo = lotes.filter((l) => tipo === 'TODOS' || l.tipo === tipo);
  const visibles = porTipo.filter((l) => resultado === 'TODOS' || resultadoDe(l) === resultado);
  const filtrando = tipo !== 'TODOS' || resultado !== 'TODOS';
  const cuantasTipo = (t: TipoImportacion) =>
    lotes.filter((l) => l.tipo === t && (resultado === 'TODOS' || resultadoDe(l) === resultado))
      .length;
  const cuantasResultado = (r: Resultado) => porTipo.filter((l) => resultadoDe(l) === r).length;

  function cambiarFiltro(aplicar: () => void) {
    aplicar();
    setMostrar(POR_TANDA);
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={cargando}>
      <FilaFiltros etiqueta="Filtrar importaciones" className="items-center!">
        <Desplegable
          etiqueta="Datos"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={tipo}
          onCambiar={(v) => cambiarFiltro(() => setTipo(v as TipoImportacion | 'TODOS'))}
          opciones={[
            {
              valor: 'TODOS',
              etiqueta: 'Todos los datos',
              detalle: lotes.filter((l) => resultado === 'TODOS' || resultadoDe(l) === resultado)
                .length,
            },
            ...TIPOS_CARGA.map((t) => ({
              valor: t.tipo,
              etiqueta: t.titulo,
              detalle: cuantasTipo(t.tipo),
            })),
          ]}
        />
        <Desplegable
          etiqueta="Resultado"
          etiquetaVisible={false}
          valorNeutro="TODOS"
          valor={resultado}
          onCambiar={(v) => cambiarFiltro(() => setResultado(v as Resultado | 'TODOS'))}
          opciones={[
            { valor: 'TODOS', etiqueta: 'Todos los resultados', detalle: porTipo.length },
            ...(Object.keys(RESULTADO) as Resultado[]).map((r) => ({
              valor: r,
              etiqueta: RESULTADO[r].texto,
              detalle: cuantasResultado(r),
            })),
          ]}
        />
        <BotonQuitarFiltros
          visible={filtrando}
          onQuitar={() =>
            cambiarFiltro(() => {
              setTipo('TODOS');
              setResultado('TODOS');
            })
          }
        />
        <p
          role="status"
          className="m-0 text-sm text-saie-muted sm:ml-auto sm:min-w-44 sm:text-right"
        >
          {filtrando
            ? `${visibles.length} de ${plural(lotes.length, 'importación', 'importaciones')}`
            : plural(lotes.length, 'importación', 'importaciones')}
        </p>
      </FilaFiltros>

      <TablaDesplegable
        etiqueta="Importaciones"
        columnas={COLUMNAS}
        titulos={TITULOS}
        vacio={
          visibles.length === 0 ? (
            <div role="status" className="flex flex-col items-center gap-1 px-4 py-10 text-center">
              <p className="m-0 text-sm font-semibold text-saie-text">
                {lotes.length === 0
                  ? 'Todavía no hay importaciones'
                  : 'Ninguna importación coincide con los filtros.'}
              </p>
              <p className="m-0 text-sm text-saie-muted">
                {lotes.length === 0
                  ? 'Cuando importes matrículas, docentes u horarios, aparecerán aquí.'
                  : 'Prueba con otro filtro.'}
              </p>
            </div>
          ) : undefined
        }
      >
        {visibles.slice(0, mostrar).map((lote) => (
          <FilaDesplegable
            key={lote.id}
            columnas={COLUMNAS}
            celdas={<CeldasLote lote={lote} />}
            nombre={`la importación de ${tituloTipoCarga(lote.tipo).toLowerCase()} del ${formatearFechaCorta(lote.fecha)}`}
            abierta={abierta === lote.id}
            onAlternar={() => setAbierta(abierta === lote.id ? null : lote.id)}
            enLinea
          >
            {abierta === lote.id && <DetalleImportacion lote={lote} onDeshacer={onDeshacer} />}
          </FilaDesplegable>
        ))}
      </TablaDesplegable>

      {visibles.length > mostrar && (
        <Boton
          variante="secundario"
          tamano="sm"
          className="self-center"
          onClick={() => setMostrar((n) => n + POR_TANDA)}
        >
          Ver {Math.min(POR_TANDA, visibles.length - mostrar)} más
        </Boton>
      )}
      {historial.total > lotes.length && visibles.length <= mostrar && (
        <p className="m-0 text-center text-sm text-saie-muted">
          Se muestran las {lotes.length} importaciones más recientes de {historial.total}.
        </p>
      )}
    </div>
  );
};

export default HistorialImportaciones;
