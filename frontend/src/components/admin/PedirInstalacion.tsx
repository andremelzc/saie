import React, { useCallback, useState } from 'react';
import { SelectorFecha } from '../ui/fechas/SelectorFecha';
import { useCarga, invalidarCacheCarga } from '../../hooks/useCarga';
import { useAccion } from '../../hooks/useAccion';
import { crearPedidoInstalacion, obtenerCandidatosSeccion } from '../../services/admin';
import { CLASE_PIE_DRAWER } from '../ui/Drawer';
import { CLASE_PIE_MODAL } from '../ui/Modal';
import { ContenedorFormulario } from './ContenedorFormulario';
import { Boton } from '../ui/Boton';
import { Aviso } from '../ui/Aviso';
import { EsqueletoCarga } from '../ui/EstadosCarga';
import { CLASE_AYUDA, CLASE_CAMPO_TEXTO, CLASE_ETIQUETA } from '../ui/campos';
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

/** “A”, “A y B” o “A, B y C”. */
function enumerar(partes: string[]): string {
  return partes.length < 2
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

export interface PedirInstalacionProps {
  seccion: SeccionEscaladaDTO;
  onCerrar: () => void;
  /** El formulario va dentro de la página en vez de en un panel lateral. */
  enPagina?: boolean;
  /** Tras crear los pedidos, con la frase que los confirma. */
  onPedido?: (texto: string) => void;
}

/**
 * B-01, caso 2 de “Pedir instalación”: la sección está sin aula porque ningún laboratorio libre a
 * su hora tiene lo que pide. Coordinación elige dónde instalarlo (uno o varios, si uno no alcanza)
 * y se pide a Jefatura en cada uno. Los que la sección usaba van primero y ya marcados. Cuando se
 * instala, hay que reintentar para asignarle esos laboratorios.
 * (El caso 1, una sección que ya tiene laboratorio, es `PedirInstalacionEnAula`.)
 */
export const PedirInstalacion: React.FC<PedirInstalacionProps> = ({
  seccion,
  onCerrar,
  onPedido,
  enPagina = false,
}) => {
  const seccionId = seccion.seccion.id;
  const alumnos = seccion.seccion.alumnosMatriculados;
  const cargar = useCallback(() => obtenerCandidatosSeccion(seccionId), [seccionId]);
  const candidatos = useCarga(cargar, { clave: `candidatos:${seccionId}` });
  const accion = useAccion();
  const [marcados, setMarcados] = useState<Set<string> | null>(null);
  const [fechaLimite, setFechaLimite] = useState('');
  const [nota, setNota] = useState('');

  const libres = candidatos.datos?.libres ?? [];
  const usaba = (l: LaboratorioCandidatoDTO) =>
    (seccion.asignacionAnterior ?? []).some(
      (e) => e.identificador === l.identificador && e.pabellon === l.pabellon,
    );
  // Donde hay que instalar algo: primero los que usaba, después el orden de siempre.
  const opciones = libres
    .filter((l) => l.faltan.length > 0)
    .sort((a, b) => Number(usaba(b)) - Number(usaba(a)) || ordenar(a, b));
  // Libres que ya lo tienen: no hace falta pedir nada en ellos, pero suman lugares.
  const yaLoTienen = libres.filter((l) => l.faltan.length === 0);
  // Sin tocar, se proponen los que usaba.
  const elegidos = marcados ?? new Set(opciones.filter(usaba).map((l) => l.id));
  const seleccion = opciones.filter((l) => elegidos.has(l.id));
  const caben = [...seleccion, ...yaLoTienen].reduce((t, l) => t + l.aforoReal, 0);
  const hoy = fechaIsoEnLima(new Date());
  const programas = (candidatos.datos?.programas ?? []).map((p) => `“${p}”`).join(', ');

  function alternar(id: string) {
    const nuevo = new Set(elegidos);
    if (nuevo.has(id)) nuevo.delete(id);
    else nuevo.add(id);
    setMarcados(nuevo);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (seleccion.length === 0) return;
    const resultado = await accion.ejecutar(
      async () => {
        // Un pedido por laboratorio, uno tras otro: Jefatura los atiende por separado.
        for (const lab of seleccion) {
          await crearPedidoInstalacion(seccionId, {
            espacioId: lab.id,
            softwareIds: lab.faltanIds,
            ...(fechaLimite && { fechaLimite }),
            ...(nota.trim() && { nota: nota.trim() }),
          });
        }
      },
      { avisarError: false },
    );
    if (resultado?.ok) {
      invalidarCacheCarga('escaladas');
      const lugares = enumerar(seleccion.map((l) => formatearEspacio(l)));
      const faltan = [...new Set(seleccion.flatMap((l) => l.faltan))].map((p) => `“${p}”`);
      const esos = seleccion.length === 1 ? 'ese laboratorio' : 'esos laboratorios';
      onPedido?.(
        `Se pidió a Jefatura instalar ${enumerar(faltan)} en ${lugares}. La sección sigue sin laboratorio: cuando Jefatura lo instale, pulsa “Reintentar” para asignarle ${esos}.`,
      );
      onCerrar();
    }
  }

  const quienes =
    yaLoTienen.length > 0
      ? 'los elegidos y los que ya lo tienen'
      : seleccion.length === 1
        ? 'este'
        : 'estos';
  const textoCaben =
    seleccion.length === 0
      ? 'Elige al menos un laboratorio.'
      : caben >= alumnos
        ? `Con ${quienes} hay ${caben} lugares para ${alumnos} alumnos: alcanza.`
        : `Con ${quienes} hay ${caben} lugares para ${alumnos} alumnos: faltan ${alumnos - caben}.`;

  return (
    <ContenedorFormulario
      enPagina={enPagina}
      onCerrar={onCerrar}
      titulo="Pedir instalación"
      subtitulo={`${rotuloSeccion(seccion.seccion)} · ${seccion.seccion.codigoCurso}`}
      hayCambios={marcados !== null || fechaLimite !== '' || nota !== ''}
    >
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {candidatos.cargando && !candidatos.datos ? (
          <EsqueletoCarga texto="Buscando laboratorios libres a esa hora…" forma="filas" />
        ) : candidatos.error ? (
          <Aviso tono="error">{candidatos.error}</Aviso>
        ) : libres.length === 0 ? (
          <Aviso tono="info">
            Ningún laboratorio está libre a la hora de la sección: primero hay que liberar uno o
            cambiar el horario.
          </Aviso>
        ) : opciones.length === 0 ? (
          // Antes decía que ningún laboratorio estaba libre, aunque los había y ya lo tenían.
          <Aviso tono="info">
            Los laboratorios libres a esa hora ya tienen {programas || 'lo que pide la sección'}: no
            hace falta instalar nada. Si juntos no alcanzan para {alumnos} alumnos, prueba “Asignar
            a mano”.
          </Aviso>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className={`${CLASE_ETIQUETA} mb-1`}>Elige dónde instalarlo</legend>
            <p className={CLASE_AYUDA}>
              Laboratorios libres a la hora de la sección. Puedes elegir varios si uno no alcanza
              para {alumnos} alumnos.
            </p>
            {/* En dos columnas: la lista entra en el modal sin hacerlo enorme. */}
            <div className="grid gap-2 sm:grid-cols-2">
              {opciones.map((lab) => {
                const marcado = elegidos.has(lab.id);
                return (
                  <label
                    key={lab.id}
                    className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-2.5 text-sm ${
                      marcado ? 'border-saie-primary bg-saie-primary/5' : 'border-saie-divider'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5 accent-saie-primary"
                      checked={marcado}
                      onChange={() => alternar(lab.id)}
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="font-semibold text-saie-text">
                        {formatearEspacio(lab)} · piso {lab.piso}
                        {usaba(lab) && (
                          <span className="font-normal text-saie-muted"> · lo usaba</span>
                        )}
                      </span>
                      <span className="text-saie-text">Instalar: {lab.faltan.join(', ')}</span>
                      <span className="text-saie-muted">
                        {plural(lab.aforoReal, 'lugar', 'lugares')}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {yaLoTienen.length > 0 && (
              <p className={CLASE_AYUDA}>
                Ya lo tienen y están libres:{' '}
                {enumerar(
                  yaLoTienen.map(
                    (l) => `${formatearEspacio(l)} (${plural(l.aforoReal, 'lugar', 'lugares')})`,
                  ),
                )}
                .
              </p>
            )}
            {/* Cuánto suman los elegidos (y los que ya lo tienen) frente a los alumnos. */}
            <p
              role="status"
              className={`m-0 text-sm font-semibold ${
                seleccion.length > 0 && caben >= alumnos
                  ? 'text-saie-success-strong'
                  : 'text-saie-danger-strong'
              }`}
            >
              {textoCaben}
            </p>
          </fieldset>
        )}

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
            className={CLASE_CAMPO_TEXTO}
          />
        </label>

        {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

        {/* T-13: enviar al pie, a la derecha, junto a “Cancelar”. */}
        <GrupoAcciones className={enPagina ? CLASE_PIE_MODAL : CLASE_PIE_DRAWER}>
          <Boton type="button" variante="cancelar" tamano="sm" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            tamano="sm"
            disabled={seleccion.length === 0}
            cargando={accion.cargando}
            textoCargando="Enviando…"
          >
            {seleccion.length > 1
              ? `Pedir en ${seleccion.length} laboratorios`
              : 'Pedir a Jefatura'}
          </Boton>
        </GrupoAcciones>
      </form>
    </ContenedorFormulario>
  );
};

export default PedirInstalacion;
