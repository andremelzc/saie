import React from 'react';
import type { HistorialImportacionesDTO, LoteImportacionDTO } from '../../../types/admin';
import { TablaDatos, CabeceraTabla } from '../../ui/TablaDatos';
import { BadgeEstado, type TonoBadge } from '../../ui/BadgeEstado';
import { Boton } from '../../ui/Boton';
import { Paginador } from '../../ui/Paginador';
import { formatearFechaCorta } from '../../../utils/fechas';
import {
  ETIQUETA_MODO,
  ETIQUETA_ORIGEN,
  resumirLote,
  tituloTipoCarga,
} from '../../../utils/importacion';

/**
 * DA-05 (auditoría): pestaña «Importaciones». Cada lote con fecha, tipo, origen, quién y
 * resultado, con «Ver errores» (también después de recargar) y «Deshacer» mientras el periodo
 * esté abierto.
 */

function estadoDeLote(lote: LoteImportacionDTO): { tono: TonoBadge; texto: string } {
  if (lote.deshecho) return { tono: 'neutro', texto: 'Deshecha' };
  if (lote.resultado === 'RECHAZADA') return { tono: 'peligro', texto: 'Rechazada' };
  if (lote.resultado === 'CON_ERRORES') return { tono: 'advertencia', texto: 'A medias' };
  return { tono: 'exito', texto: 'Guardada' };
}

export const HistorialImportaciones: React.FC<{
  historial: HistorialImportacionesDTO | null;
  cargando: boolean;
  error: string | null;
  tamano: number;
  onCambiarPagina: (pagina: number) => void;
  onCambiarTamano: (tamano: number) => void;
  onVerDetalle: (lote: LoteImportacionDTO) => void;
  onDeshacer: (lote: LoteImportacionDTO) => void;
}> = ({
  historial,
  cargando,
  error,
  tamano,
  onCambiarPagina,
  onCambiarTamano,
  onVerDetalle,
  onDeshacer,
}) => {
  if (error && !historial) {
    return <p className="m-0 text-cuerpo text-saie-danger-strong">{error}</p>;
  }
  if (!historial) {
    return (
      <p className="m-0 text-cuerpo text-saie-muted" aria-busy={cargando}>
        Cargando importaciones…
      </p>
    );
  }
  if (historial.lotes.length === 0) {
    return <p className="m-0 text-cuerpo text-saie-muted">Todavía no hay importaciones.</p>;
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={cargando}>
      <TablaDatos etiqueta="Historial de importaciones">
        <CabeceraTabla compacta columnas={['Fecha', 'Datos', 'Origen', 'Resultado', 'Acciones']} />
        <tbody>
          {historial.lotes.map((lote) => {
            const estado = estadoDeLote(lote);
            return (
              <tr key={lote.id} className="border-t border-saie-divider align-top">
                <td className="whitespace-nowrap px-3 py-2 text-saie-text">
                  {formatearFechaCorta(lote.fecha)}
                </td>
                <td className="px-3 py-2">
                  <span className="font-semibold text-saie-text">{tituloTipoCarga(lote.tipo)}</span>
                  {lote.modo && (
                    <span className="block text-pequeno text-saie-muted">
                      {ETIQUETA_MODO[lote.modo]}
                      {lote.periodo ? ` · ${lote.periodo}` : ''}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-saie-text">
                  {lote.origen ? ETIQUETA_ORIGEN[lote.origen] : '—'}
                  {lote.cuenta && ` · ${lote.cuenta.nombre}`}
                  {lote.nombreArchivo && (
                    <span className="block max-w-48 truncate text-pequeno text-saie-muted">
                      {lote.nombreArchivo}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <BadgeEstado tono={estado.tono}>{estado.texto}</BadgeEstado>
                  <span className="block text-pequeno text-saie-muted">{resumirLote(lote)}</span>
                  {lote.deshecho && (
                    <span className="block text-pequeno text-saie-muted">
                      Deshecha el {formatearFechaCorta(lote.deshecho.fecha)}
                      {lote.deshecho.cuenta ? ` · ${lote.deshecho.cuenta.nombre}` : ''}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {(lote.cantidadErrores > 0 || lote.deshecho) && (
                      <Boton variante="fantasma" tamano="sm" onClick={() => onVerDetalle(lote)}>
                        {lote.cantidadErrores > 0 ? 'Ver errores' : 'Ver detalle'}
                      </Boton>
                    )}
                    {/* Sin «Deshacer» deshabilitado en cada fila: el estado ya dice por qué. */}
                    {lote.sePuedeDeshacer && (
                      <Boton variante="secundario" tamano="sm" onClick={() => onDeshacer(lote)}>
                        Deshacer
                      </Boton>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </TablaDatos>
      <Paginador
        pagina={historial.pagina}
        tamano={tamano}
        total={historial.total}
        onCambiarPagina={onCambiarPagina}
        onCambiarTamano={onCambiarTamano}
        nombreRegistros="importaciones"
      />
    </div>
  );
};

export default HistorialImportaciones;
