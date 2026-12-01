import React, { useState } from 'react';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { useAccion } from '../../hooks/useAccion';
import { invalidarCacheCarga } from '../../hooks/useCarga';
import { crearPedidoInstalacion } from '../../services/admin';
import { ContenedorFormulario } from './ContenedorFormulario';
import { Boton } from '../ui/Boton';
import { Aviso } from '../ui/Aviso';
import { GrupoAcciones } from '../ui/GrupoAcciones';
import { CLASE_PIE_MODAL } from '../ui/Modal';
import { CLASE_CAMPO, CLASE_ETIQUETA } from '../ui/campos';
import type { AsignacionAlertaDTO } from '../../types/admin';
import { formatearEspacio, type EspacioConUbicacion } from '../../utils/etiquetas';
import { nombreAfectada, textoProgramas } from '../../utils/alertas';
import { fechaIsoEnLima } from '../../utils/clasesEnFecha';

export interface PedirInstalacionEnAulaProps {
  /** El laboratorio que la sección ya tiene asignado: no se elige, es ese. */
  espacio: EspacioConUbicacion & { id: string };
  afectada: AsignacionAlertaDTO;
  onCerrar: () => void;
  /** Tras crear el pedido, con la frase que lo confirma. */
  onPedido: (texto: string) => void;
}

/**
 * Caso 1 de “Pedir instalación”: la sección ya tiene laboratorio y ahí le falta un programa
 * (alerta de software). No se elige dónde: se pide en su laboratorio, para que siga en él. La
 * alerta se cierra sola cuando Jefatura lo instala.
 */
export const PedirInstalacionEnAula: React.FC<PedirInstalacionEnAulaProps> = ({
  espacio,
  afectada,
  onCerrar,
  onPedido,
}) => {
  const accion = useAccion();
  const [fechaLimite, setFechaLimite] = useState('');
  const [nota, setNota] = useState('');
  const faltantes = afectada.faltantes ?? [];
  const ids = faltantes.map((f) => f.softwareId).filter((id): id is string => Boolean(id));
  const lugar = formatearEspacio(espacio);
  const programas = textoProgramas(faltantes);
  const hoy = fechaIsoEnLima(new Date());

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!afectada.seccionId || ids.length === 0) return;
    const resultado = await accion.ejecutar(
      () =>
        crearPedidoInstalacion(afectada.seccionId!, {
          espacioId: espacio.id,
          softwareIds: ids,
          ...(fechaLimite && { fechaLimite }),
          ...(nota.trim() && { nota: nota.trim() }),
        }),
      { avisarError: false },
    );
    if (resultado?.ok) {
      invalidarCacheCarga('alertas');
      onPedido(
        `Se pidió a Jefatura instalar ${programas} en ${lugar}. ${nombreAfectada(afectada)} sigue en ${lugar}; la alerta se cerrará sola cuando esté instalado.`,
      );
    }
  }

  return (
    <ContenedorFormulario
      enPagina
      onCerrar={onCerrar}
      titulo="Pedir instalación"
      subtitulo={nombreAfectada(afectada)}
      hayCambios={fechaLimite !== '' || nota !== ''}
    >
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {/* El laboratorio y los programas no se eligen: son los de la alerta. */}
        <p className="m-0 text-sm text-saie-text">
          Se pedirá instalar <strong>{programas}</strong> en <strong>{lugar}</strong>, el
          laboratorio que ya tiene {nombreAfectada(afectada)}.
        </p>

        <SelectorFecha
          etiqueta="Fecha límite (opcional)"
          valor={fechaLimite}
          min={hoy}
          onCambiar={setFechaLimite}
          className="sm:max-w-xs"
        />

        <label className="flex flex-col gap-1">
          <span className={CLASE_ETIQUETA}>Nota para Jefatura (opcional)</span>
          <textarea
            value={nota}
            maxLength={500}
            rows={2}
            onChange={(e) => setNota(e.target.value)}
            className={`${CLASE_CAMPO} py-2`}
          />
        </label>

        {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

        <GrupoAcciones className={CLASE_PIE_MODAL}>
          <Boton type="button" variante="cancelar" tamano="sm" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            tamano="sm"
            disabled={ids.length === 0 || !afectada.seccionId}
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            Pedir a Jefatura
          </Boton>
        </GrupoAcciones>
      </form>
    </ContenedorFormulario>
  );
};

export default PedirInstalacionEnAula;
