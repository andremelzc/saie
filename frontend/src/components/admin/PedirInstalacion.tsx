import React, { useCallback, useState } from 'react';
import { useCarga, invalidarCacheCarga } from '../../hooks/useCarga';
import { useAccion } from '../../hooks/useAccion';
import { crearPedidoInstalacion, obtenerCandidatosSeccion } from '../../services/admin';
import { Drawer, CLASE_PIE_DRAWER } from '../ui/Drawer';
import { Boton } from '../ui/Boton';
import { Aviso } from '../ui/Aviso';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { CLASE_AYUDA, CLASE_CAMPO, CLASE_ETIQUETA } from '../ui/campos';
import { formatearEspacio } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';
import { fechaIsoEnLima } from '../../utils/clasesEnFecha';
import type { LaboratorioCandidatoDTO, SeccionEscaladaDTO } from '../../types/admin';
import { rotuloSeccion } from '../../utils/admin';
import { GrupoAcciones } from '../ui/GrupoAcciones';

/** Los que tienen lugar para todos primero; después, los que menos programas necesitan. */
function ordenar(a: LaboratorioCandidatoDTO, b: LaboratorioCandidatoDTO): number {
  return Number(b.alcanza) - Number(a.alcanza) || a.faltan.length - b.faltan.length;
}

export interface PedirInstalacionProps {
  seccion: SeccionEscaladaDTO;
  onCerrar: () => void;
  /** Tras crear el pedido (para recargar la lista que lo muestra). */
  onPedido?: () => void;
}

/**
 * B-01: Coordinación pide a Jefatura instalar lo que le falta a una sección en revisión, en uno de
 * los laboratorios libres a su hora. El pedido queda registrado y Jefatura lo ve en «Pendientes».
 * Se monta al abrirlo, así cada pedido empieza vacío.
 */
export const PedirInstalacion: React.FC<PedirInstalacionProps> = ({
  seccion,
  onCerrar,
  onPedido,
}) => {
  const seccionId = seccion.seccion.id;
  const cargar = useCallback(() => obtenerCandidatosSeccion(seccionId), [seccionId]);
  const candidatos = useCarga(cargar, { clave: `candidatos:${seccionId}` });
  const accion = useAccion();
  const [labId, setLabId] = useState<string | null>(null);
  const [fechaLimite, setFechaLimite] = useState('');
  const [nota, setNota] = useState('');

  const opciones = (candidatos.datos?.libres ?? [])
    .filter((l) => l.faltan.length > 0)
    .sort(ordenar);
  const elegido = opciones.find((l) => l.id === labId) ?? null;
  const hoy = fechaIsoEnLima(new Date());

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!elegido) return;
    const resultado = await accion.ejecutar(
      () =>
        crearPedidoInstalacion(seccionId, {
          espacioId: elegido.id,
          softwareIds: elegido.faltanIds,
          ...(fechaLimite && { fechaLimite }),
          ...(nota.trim() && { nota: nota.trim() }),
        }),
      {
        exito: `Se pidió a Jefatura instalar ${elegido.faltan.join(', ')} en ${formatearEspacio(elegido)}.`,
        avisarError: false,
      },
    );
    if (resultado?.ok) {
      invalidarCacheCarga('escaladas');
      onCerrar();
      onPedido?.();
    }
  }

  return (
    <Drawer
      abierto
      onCerrar={onCerrar}
      titulo="Pedir instalación"
      subtitulo={`${rotuloSeccion(seccion.seccion)} · ${seccion.seccion.codigoCurso}`}
      hayCambios={labId !== null || fechaLimite !== '' || nota !== ''}
    >
      <form onSubmit={enviar} className="flex flex-col gap-5">
        {candidatos.cargando && !candidatos.datos ? (
          <EsqueletoCarga texto="Buscando laboratorios libres a esa hora…" />
        ) : candidatos.error ? (
          <Aviso tono="error">{candidatos.error}</Aviso>
        ) : opciones.length === 0 ? (
          <Aviso tono="info">
            Ningún laboratorio está libre en todas las franjas de la sección: primero hay que
            liberar uno o cambiar el horario.
          </Aviso>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className={`${CLASE_ETIQUETA} mb-1`}>¿En qué laboratorio?</legend>
            <p className={CLASE_AYUDA}>
              Los que están libres a la hora de la sección. Se pide lo que a cada uno le falta.
            </p>
            {opciones.map((lab) => (
              <label
                key={lab.id}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                  lab.id === labId ? 'border-saie-primary bg-saie-primary/5' : 'border-saie-divider'
                }`}
              >
                <input
                  type="radio"
                  name="laboratorio"
                  className="mt-0.5 h-5 w-5 accent-saie-primary"
                  checked={lab.id === labId}
                  onChange={() => setLabId(lab.id)}
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold text-saie-text">
                    {formatearEspacio(lab)} · piso {lab.piso}
                  </span>
                  <span>Instalar: {lab.faltan.join(', ')}</span>
                  <span className={lab.alcanza ? 'text-saie-muted' : 'text-saie-danger-strong'}>
                    {plural(lab.aforoReal, 'lugar', 'lugares')}
                    {!lab.alcanza &&
                      ` · no alcanza para ${seccion.seccion.alumnosMatriculados} alumnos`}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <label className="flex flex-col gap-1">
          <span className={CLASE_ETIQUETA}>Fecha límite (opcional)</span>
          <input
            type="date"
            min={hoy}
            value={fechaLimite}
            onChange={(e) => setFechaLimite(e.target.value)}
            className={CLASE_CAMPO}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={CLASE_ETIQUETA}>Nota para Jefatura (opcional)</span>
          <textarea
            value={nota}
            maxLength={500}
            rows={3}
            onChange={(e) => setNota(e.target.value)}
            className={`${CLASE_CAMPO} py-2`}
          />
        </label>

        {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

        {/* T-13: enviar al pie, a la derecha, junto a «Cancelar». */}
        <GrupoAcciones className={CLASE_PIE_DRAWER}>
          <Boton type="button" variante="cancelar" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            disabled={!elegido}
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            Pedir a Jefatura
          </Boton>
        </GrupoAcciones>
      </form>
    </Drawer>
  );
};

export default PedirInstalacion;
