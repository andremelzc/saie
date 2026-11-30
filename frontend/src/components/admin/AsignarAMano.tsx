import React, { useCallback, useState } from 'react';
import { useCarga } from '../../hooks/useCarga';
import { useAccion } from '../../hooks/useAccion';
import {
  asignarSeccionAMano,
  obtenerOpcionesManual,
  type OpcionManualDTO,
} from '../../services/admin';
import { CLASE_PIE_DRAWER } from '../ui/Drawer';
import { ContenedorFormulario } from './ContenedorFormulario';
import { Boton } from '../ui/Boton';
import { Aviso } from '../ui/Aviso';
import { BadgeEstado } from '../ui/BadgeEstado';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { CLASE_AYUDA, CLASE_CAMPO_TEXTO, CLASE_ETIQUETA } from '../ui/campos';
import { formatearEspacio } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';
import { rotuloSeccion } from '../../utils/admin';
import type { SeccionEscaladaDTO } from '../../types/admin';
import { GrupoAcciones } from '../ui/GrupoAcciones';

const MIN_MOTIVO = 10;
/** Cuántas opciones se muestran antes de «Ver todas». */
const VISIBLES = 8;

/** Lo que hay que confirmar antes de fijar estos espacios: capacidad, tipo y software. */
function avisosDe(
  elegidos: OpcionManualDTO[],
  alumnos: number,
  tipo: OpcionManualDTO['tipo'],
): string[] {
  const avisos: string[] = [];
  const aforo = elegidos.reduce((t, e) => t + e.aforoReal, 0);
  if (aforo < alumnos) avisos.push(`tiene ${aforo} lugares para ${alumnos} alumnos`);
  const faltan = [...new Set(elegidos.flatMap((e) => e.faltan))];
  if (faltan.length > 0) avisos.push(`le falta ${faltan.join(', ')}`);
  if (elegidos.some((e) => e.tipo !== tipo)) {
    avisos.push(
      tipo === 'LABORATORIO' ? 'la sección pide laboratorio' : 'la sección pide aula teórica',
    );
  }
  return avisos;
}

export interface AsignarAManoProps {
  seccion: SeccionEscaladaDTO;
  onCerrar: () => void;
  /** El formulario va dentro de la página en vez de en un panel lateral. */
  enPagina?: boolean;
  onAsignada: () => void;
}

/**
 * B-02: Coordinación fija a mano el aula de una sección, con un motivo que queda en el Historial.
 * Solo ofrece espacios libres en todas sus franjas; si les falta capacidad o software, pide
 * confirmarlo. Las corridas no la mueven mientras el espacio siga habilitado.
 */
export const AsignarAMano: React.FC<AsignarAManoProps> = ({
  seccion,
  onCerrar,
  onAsignada,
  enPagina = false,
}) => {
  const seccionId = seccion.seccion.id;
  const cargar = useCallback(() => obtenerOpcionesManual(seccionId), [seccionId]);
  const opciones = useCarga(cargar);
  const accion = useAccion();
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [motivo, setMotivo] = useState('');
  const [confirmado, setConfirmado] = useState(false);
  const [verTodas, setVerTodas] = useState(false);
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);

  const datos = opciones.datos;
  const lista = datos?.opciones ?? [];
  const visibles = verTodas ? lista : lista.slice(0, VISIBLES);
  const seleccion = lista.filter((o) => elegidos.has(o.id));
  const avisos = datos
    ? avisosDe(seleccion, datos.alumnosMatriculados, datos.tipoEspacioRequerido)
    : [];

  const alternar = (id: string) => {
    const siguiente = new Set(elegidos);
    if (siguiente.has(id)) siguiente.delete(id);
    else if (siguiente.size < 4) siguiente.add(id);
    setElegidos(siguiente);
    setConfirmado(false);
  };

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (seleccion.length === 0) return;
    if (motivo.trim().length < MIN_MOTIVO) {
      setErrorMotivo(
        `Escribe el motivo (al menos ${MIN_MOTIVO} caracteres): queda en el Historial.`,
      );
      return;
    }
    const r = await accion.ejecutar(
      () =>
        asignarSeccionAMano(seccionId, {
          espacioIds: seleccion.map((s) => s.id),
          motivo: motivo.trim(),
          ...(avisos.length > 0 && { confirmar: true }),
        }),
      {
        exito: `${rotuloSeccion(seccion.seccion)} quedó en ${seleccion.map((s) => formatearEspacio(s)).join(', ')}.`,
        avisarError: false,
      },
    );
    if (r?.ok) {
      onCerrar();
      onAsignada();
    }
  }

  return (
    <ContenedorFormulario
      enPagina={enPagina}
      onCerrar={onCerrar}
      titulo="Asignar a mano"
      subtitulo={`${rotuloSeccion(seccion.seccion)} · ${seccion.seccion.codigoCurso}`}
      hayCambios={elegidos.size > 0 || motivo !== ''}
    >
      <form onSubmit={enviar} className="flex flex-col gap-5">
        {opciones.error ? (
          <Aviso tono="error">{opciones.error}</Aviso>
        ) : !datos ? (
          <EsqueletoCarga texto="Buscando espacios libres en todas sus franjas…" forma="filas" />
        ) : lista.length === 0 ? (
          <Aviso tono="info">
            Ningún espacio habilitado está libre en todas las franjas de la sección.
          </Aviso>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className={`${CLASE_ETIQUETA} mb-1`}>
              Espacios libres en todas sus franjas
            </legend>
            <p className={CLASE_AYUDA}>
              {plural(datos.alumnosMatriculados, 'alumno', 'alumnos')}. Puedes juntar hasta 4
              espacios.
            </p>
            {visibles.map((o) => {
              const alcanza = o.aforoReal >= datos.alumnosMatriculados;
              return (
                <label
                  key={o.id}
                  className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                    elegidos.has(o.id)
                      ? 'border-saie-primary bg-saie-primary/5'
                      : 'border-saie-divider'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-5 w-5 accent-saie-primary"
                    checked={elegidos.has(o.id)}
                    onChange={() => alternar(o.id)}
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-saie-text">
                      {formatearEspacio(o)} · piso {o.piso}
                      {o.actual && <BadgeEstado tono="neutro">Su aula actual</BadgeEstado>}
                    </span>
                    <span className={alcanza ? 'text-saie-muted' : 'text-saie-danger-strong'}>
                      {plural(o.aforoReal, 'lugar', 'lugares')}
                      {!alcanza && ' · no alcanza'}
                      {o.tipo !== datos.tipoEspacioRequerido &&
                        (o.tipo === 'LABORATORIO' ? ' · es laboratorio' : ' · es aula teórica')}
                    </span>
                    {o.faltan.length > 0 && (
                      <span className="text-saie-danger-strong">
                        Le falta: {o.faltan.join(', ')}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
            {!verTodas && lista.length > VISIBLES && (
              <Boton
                type="button"
                variante="fantasma"
                tamano="sm"
                onClick={() => setVerTodas(true)}
              >
                Ver los {lista.length} espacios libres
              </Boton>
            )}
          </fieldset>
        )}

        <label className="flex flex-col gap-1">
          <span className={CLASE_ETIQUETA}>Motivo (obligatorio, queda en el Historial)</span>
          <textarea
            value={motivo}
            maxLength={500}
            rows={3}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErrorMotivo(null);
            }}
            aria-invalid={errorMotivo ? true : undefined}
            className={CLASE_CAMPO_TEXTO}
          />
          {errorMotivo && (
            <span role="alert" className="text-sm text-saie-danger-strong">
              {errorMotivo}
            </span>
          )}
        </label>

        {avisos.length > 0 && (
          <div className="flex flex-col gap-2">
            <Aviso tono="advertencia">Este espacio {avisos.join('; ')}.</Aviso>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 accent-saie-primary"
                checked={confirmado}
                onChange={(e) => setConfirmado(e.target.checked)}
              />
              Asignarlo de todas formas
            </label>
          </div>
        )}

        {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

        {/* T-13: enviar al pie, a la derecha, junto a «Cancelar». */}
        <GrupoAcciones className={enPagina ? '' : CLASE_PIE_DRAWER}>
          <Boton type="button" variante="cancelar" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            disabled={seleccion.length === 0 || (avisos.length > 0 && !confirmado)}
            cargando={accion.cargando}
            textoCargando="Asignando…"
          >
            Asignar a mano
          </Boton>
        </GrupoAcciones>
      </form>
    </ContenedorFormulario>
  );
};

export default AsignarAMano;
