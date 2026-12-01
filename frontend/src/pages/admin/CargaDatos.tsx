import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import LayoutAdmin from '../../components/admin/LayoutAdmin';
import {
  ID_TARJETA_PERIODO,
  PanelEstadoPeriodo,
} from '../../components/admin/importacion/PanelEstadoPeriodo';
import { AsistenteImportacion } from '../../components/admin/importacion/AsistenteImportacion';
import { HistorialImportaciones } from '../../components/admin/importacion/HistorialImportaciones';
import { MenuImportar } from '../../components/admin/importacion/MenuImportar';
import {
  DialogosPeriodo,
  FormularioRegistroPeriodo,
  type AccionPeriodo,
} from '../../components/admin/importacion/GestionPeriodos';
import { AsistentePdfSum } from '../../components/admin/importacion/AsistentePdfSum';
import { AsistentePdfMatriculas } from '../../components/admin/importacion/AsistentePdfMatriculas';
import { AsistenteLibroExcel } from '../../components/admin/importacion/AsistenteLibroExcel';
import { GuiaCarga, PlantillasCarga } from '../../components/admin/importacion/GuiaCarga';
import { Aviso } from '../../components/ui/Aviso';
import { Boton } from '../../components/ui/Boton';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { Modal } from '../../components/ui/Modal';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import { ejecutarCorrida, obtenerPeriodos } from '../../services/admin';
import {
  deshacerImportacion,
  obtenerEstadoPeriodo,
  obtenerHistorialImportaciones,
} from '../../services/importaciones';
import type { LoteImportacionDTO, ResultadoDeshacerDTO, TipoImportacion } from '../../types/admin';
import { formatearFechaCorta } from '../../utils/fechas';
import { ORDEN_ESTADO_PERIODO } from '../../utils/periodos';
import { plural } from '../../utils/texto';
import { resumirLote, tituloTipoCarga, TIPOS_CARGA } from '../../utils/importacion';

/**
 * “Datos académicos” (§8.3 de Coordinación; A-02, A-03, A-04, A-05, DA-01 y DA-05).
 *
 * - “Estado del periodo” reemplaza las cuatro tarjetas de carga: se calcula sobre la base, dice
 *   qué falta y termina en “Asignar aulas” cuando nada bloquea.
 * - “Importar ▾”, el único botón principal, abre el asistente de tres pasos, ordenado por
 *   frecuencia (Matrículas primero).
 * - “Importaciones” es la tabla del panel: se filtra por datos y resultado, y cada fila se
 *   despliega con lo que cambió, sus errores y “Deshacer”.
 *
 * Un enlace `#carga-<tipo>` (p. ej. “Cargar horario” desde el Inicio) abre el asistente de ese tipo.
 */

type Ayuda = 'guia' | 'plantillas';

const OPCIONES_AYUDA = [
  { valor: 'guia' as const, etiqueta: 'Guía' },
  { valor: 'plantillas' as const, etiqueta: 'Plantillas' },
];

const ID_HISTORIAL = 'importaciones';

const cargarHistorial = () => obtenerHistorialImportaciones({ pagina: 1, porPagina: 100 });

function tipoDelHash(hash: string): TipoImportacion | null {
  const tipo = hash.replace(/^#carga-/, '');
  return TIPOS_CARGA.some((t) => t.tipo === tipo) && hash.startsWith('#carga-')
    ? (tipo as TipoImportacion)
    : null;
}

export const CargaDatos: React.FC = () => {
  const { hash } = useLocation();
  const [asistente, setAsistente] = useState<TipoImportacion | null>(() => tipoDelHash(hash));
  const [pdfSumAbierto, setPdfSumAbierto] = useState(false);
  const [pdfMatriculasAbierto, setPdfMatriculasAbierto] = useState(false);
  const [libroAbierto, setLibroAbierto] = useState(false);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [pestanaAyuda, setPestanaAyuda] = useState<Ayuda>('guia');

  // La tarjeta muestra un periodo: el vigente, salvo que se elija otro en su selector.
  const periodos = useCarga(obtenerPeriodos, { clave: 'datos-academicos:periodos' });
  const [elegido, setElegido] = useState<string | null>(null);
  const registrados = useMemo(
    () =>
      [...(periodos.datos?.registrados ?? [])].sort(
        (a, b) =>
          ORDEN_ESTADO_PERIODO[a.estado] - ORDEN_ESTADO_PERIODO[b.estado] ||
          b.codigo.localeCompare(a.codigo),
      ),
    [periodos.datos],
  );
  const codigoElegido = elegido ?? periodos.datos?.vigente ?? registrados[0]?.codigo ?? null;
  const periodoElegido = registrados.find((p) => p.codigo === codigoElegido) ?? null;
  const cargarEstado = useCallback(
    () => obtenerEstadoPeriodo(codigoElegido ?? undefined),
    [codigoElegido],
  );
  const estado = useCarga(cargarEstado, {
    clave: `datos-academicos:estado|${codigoElegido ?? ''}`,
    habilitado: periodos.datos !== null,
  });
  const [registrando, setRegistrando] = useState(false);
  const [accionPeriodo, setAccionPeriodo] = useState<AccionPeriodo | null>(null);
  // Las 100 más recientes (el máximo de la API): la tabla filtra y muestra de a 20.
  const historial = useCarga(cargarHistorial, { clave: 'datos-academicos:historial' });

  // Deshacer.
  const [porDeshacer, setPorDeshacer] = useState<LoteImportacionDTO | { id: string } | null>(null);
  const [deshecho, setDeshecho] = useState<ResultadoDeshacerDTO | null>(null);
  const accionDeshacer = useAccion();
  // A-05: asignar aulas desde aquí.
  const [confirmarAsignar, setConfirmarAsignar] = useState(false);
  const accionAsignar = useAccion();

  // `#periodos` (lo que era la pantalla “Periodos”): enfoca la tarjeta del periodo.
  // Se espera al historial: mientras carga, la página todavía no tiene su altura.
  const historialListo = historial.datos !== null;
  useEffect(() => {
    if (hash !== `#${ID_TARJETA_PERIODO}` || !historialListo) return;
    const id = window.setTimeout(() => {
      const destino = document.getElementById(ID_TARJETA_PERIODO);
      destino?.scrollIntoView?.({ block: 'start' });
      destino?.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(id);
  }, [hash, historialListo]);

  // Un enlace `#carga-<tipo>` que llega con la pantalla ya abierta también abre el asistente.
  const [hashVisto, setHashVisto] = useState(hash);
  if (hash !== hashVisto) {
    setHashVisto(hash);
    const tipo = tipoDelHash(hash);
    if (tipo) setAsistente(tipo);
  }

  function recargarTodo() {
    periodos.recargar();
    estado.recargar();
    historial.recargar();
  }

  function irAlHistorial() {
    setAsistente(null);
    const destino = document.getElementById(ID_HISTORIAL);
    destino?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    destino?.focus({ preventScroll: true });
  }

  async function deshacer() {
    if (!porDeshacer) return;
    const id = porDeshacer.id;
    const salida = await accionDeshacer.ejecutar(() => deshacerImportacion(id), {
      exito: 'Importación deshecha.',
    });
    setPorDeshacer(null);
    if (salida?.ok) {
      setDeshecho(salida.valor);
      setAsistente(null);
      recargarTodo();
    }
  }

  async function asignar() {
    setConfirmarAsignar(false);
    const salida = await accionAsignar.ejecutar(() => ejecutarCorrida(), {
      exito: (r) =>
        `Aulas asignadas: ${plural(r.asignadas, 'sección con aula nueva', 'secciones con aula nueva')}, ${plural(r.mantenidas, 'conserva la suya', 'conservan la suya')} y ${plural(r.escaladas, 'en revisión', 'en revisión')}.`,
    });
    if (salida?.ok) estado.recargar();
  }

  // Se importa al periodo de la tarjeta; uno cerrado ya no admite cambios.
  const periodoDestino =
    periodoElegido && periodoElegido.estado !== 'CERRADO'
      ? periodoElegido.codigo
      : (periodos.datos?.vigente ?? null);

  const lotePorDeshacer =
    porDeshacer && 'tipo' in porDeshacer
      ? porDeshacer
      : (historial.datos?.lotes.find((l) => l.id === porDeshacer?.id) ?? null);

  return (
    <LayoutAdmin
      titulo="Datos académicos"
      subtitulo="Cada periodo, lo que le falta y sus importaciones"
      sinPeriodoVigente={Boolean(periodos.datos && !periodos.datos.vigente)}
      actualizar={{
        onActualizar: recargarTodo,
        cargando: periodos.cargando || estado.cargando || historial.cargando,
      }}
      acciones={
        <div className="flex flex-wrap gap-2">
          {/* Un solo botón principal; Matrículas, la carga más frecuente, va primera en el menú. */}
          <MenuImportar
            onElegir={setAsistente}
            onGuia={() => setGuiaAbierta(true)}
            onPdfSum={() => setPdfSumAbierto(true)}
            onPdfMatriculas={() => setPdfMatriculasAbierto(true)}
            onLibro={() => setLibroAbierto(true)}
          />
        </div>
      }
    >
      <PanelEstadoPeriodo
        estado={estado.datos}
        periodos={registrados}
        elegido={periodoElegido}
        onElegir={setElegido}
        cargando={periodos.cargando || estado.cargando}
        error={periodos.error ?? estado.error}
        onReintentar={recargarTodo}
        onAsignar={() => setConfirmarAsignar(true)}
        asignando={accionAsignar.cargando}
        onActivar={(p) => setAccionPeriodo({ tipo: 'activar', periodo: p })}
        onCerrar={(p) => setAccionPeriodo({ tipo: 'cerrar', periodo: p })}
        onRegistrar={() => setRegistrando(true)}
        onImportar={setAsistente}
        onPdf={() => setPdfSumAbierto(true)}
      />

      {/* Registrar un periodo: dos veces al año. */}
      {registrando && (
        <FormularioRegistroPeriodo
          onCerrar={() => setRegistrando(false)}
          onRegistrado={(codigo) => {
            setRegistrando(false);
            setElegido(codigo);
            periodos.recargar();
          }}
        />
      )}

      {deshecho && (
        <Aviso tono={deshecho.omitidos.length > 0 ? 'advertencia' : 'exito'}>
          <strong>
            Se deshizo la importación de {tituloTipoCarga(deshecho.lote.tipo).toLowerCase()} del{' '}
            {formatearFechaCorta(deshecho.lote.fecha)}{' '}
          </strong>
          {deshecho.omitidos.length > 0 && (
            <>
              {plural(deshecho.omitidos.length, 'dato se dejó', 'datos se dejaron')} como estaban
              porque cambiaron después:
              <ul className="m-0 mt-1 list-disc pl-5">
                {deshecho.omitidos.slice(0, 10).map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </>
          )}
          {deshecho.requiereAsignacion && (
            <span className="mt-2 block">
              Conviene volver a asignar las aulas del periodo.{' '}
              <Boton
                variante="secundario"
                tamano="sm"
                onClick={() => setConfirmarAsignar(true)}
                cargando={accionAsignar.cargando}
              >
                Asignar aulas
              </Boton>
            </span>
          )}
        </Aviso>
      )}

      <section
        id={ID_HISTORIAL}
        tabIndex={-1}
        aria-labelledby="titulo-importaciones"
        className="flex scroll-mt-24 flex-col gap-3 focus:outline-none"
      >
        <h2 id="titulo-importaciones" className="m-0 text-h2 text-saie-text">
          Importaciones
        </h2>
        <HistorialImportaciones
          historial={historial.datos}
          cargando={historial.cargando}
          error={historial.error}
          onDeshacer={setPorDeshacer}
        />
      </section>

      <AsistenteImportacion
        tipo={asistente}
        periodoVigente={periodoDestino}
        onCerrar={() => setAsistente(null)}
        onImportado={recargarTodo}
        onVerHistorial={irAlHistorial}
        onDeshacer={(id) => {
          setAsistente(null);
          setPorDeshacer({ id });
        }}
      />

      {/* DA-04: el reporte del SUM, tabla por tabla con el mismo asistente. */}
      <AsistentePdfSum
        abierto={pdfSumAbierto}
        periodoVigente={periodoDestino}
        onCerrar={() => setPdfSumAbierto(false)}
        onImportado={recargarTodo}
        onVerHistorial={() => {
          setPdfSumAbierto(false);
          irAlHistorial();
        }}
        onDeshacer={(id) => {
          setPdfSumAbierto(false);
          setPorDeshacer({ id });
        }}
      />

      {/* El libro de carga: todas las tablas en un Excel, importadas en orden. */}
      <AsistenteLibroExcel
        abierto={libroAbierto}
        periodoVigente={periodoDestino}
        onCerrar={() => setLibroAbierto(false)}
        onImportado={recargarTodo}
        onVerHistorial={() => {
          setLibroAbierto(false);
          irAlHistorial();
        }}
        onDeshacer={(id) => {
          setLibroAbierto(false);
          setPorDeshacer({ id });
        }}
      />

      {/* §8.6 A: las listas de alumnos del reporte de matriculados. */}
      <AsistentePdfMatriculas
        abierto={pdfMatriculasAbierto}
        periodoVigente={periodoDestino}
        onCerrar={() => setPdfMatriculasAbierto(false)}
        onImportado={recargarTodo}
        onVerHistorial={() => {
          setPdfMatriculasAbierto(false);
          irAlHistorial();
        }}
        onDeshacer={(id) => {
          setPdfMatriculasAbierto(false);
          setPorDeshacer({ id });
        }}
      />

      <DialogoConfirmacion
        abierto={porDeshacer !== null}
        titulo="¿Deshacer esta importación?"
        descripcion={
          <span className="flex flex-col gap-2">
            {lotePorDeshacer && (
              <span>
                {tituloTipoCarga(lotePorDeshacer.tipo)} del{' '}
                {formatearFechaCorta(lotePorDeshacer.fecha)}: {resumirLote(lotePorDeshacer)}.
              </span>
            )}
            <span>
              Se quita lo que agregó y se devuelve lo que cambió o retiró. Lo que se modificó
              después de importar se deja como está. Las secciones creadas que ya tienen alumnos u
              horarios se desactivan en lugar de borrarse.
            </span>
          </span>
        }
        textoConfirmar="Deshacer"
        variante="peligro"
        cargando={accionDeshacer.cargando}
        textoCargando="Deshaciendo…"
        onConfirmar={() => void deshacer()}
        onCancelar={() => setPorDeshacer(null)}
      />

      <DialogosPeriodo
        pendiente={accionPeriodo}
        vigente={periodos.datos?.vigente ?? null}
        onCancelar={() => setAccionPeriodo(null)}
        onHecho={(accion) => {
          if (accion.tipo === 'activar') setElegido(accion.periodo.codigo);
          recargarTodo();
        }}
      />

      <DialogoConfirmacion
        abierto={confirmarAsignar}
        titulo="¿Asignar las aulas del periodo?"
        descripcion="Se asignan las secciones del periodo vigente. Las que ya tienen un aula válida la conservan. Docentes y alumnos verán los cambios."
        textoConfirmar="Asignar aulas"
        onConfirmar={() => void asignar()}
        onCancelar={() => setConfirmarAsignar(false)}
      />

      <Modal
        abierto={guiaAbierta}
        onCerrar={() => setGuiaAbierta(false)}
        titulo="Plantillas y guía"
        tamano="lg"
      >
        <div className="flex flex-col gap-4">
          <SelectorSegmentado<Ayuda>
            opciones={OPCIONES_AYUDA}
            valor={pestanaAyuda}
            onCambiar={setPestanaAyuda}
            etiquetaGrupo="Contenido de ayuda"
            idBase="ayuda-carga"
            subrayado
          />
          <div
            role="tabpanel"
            id={idPanelPestana('ayuda-carga', pestanaAyuda)}
            aria-labelledby={idPestana('ayuda-carga', pestanaAyuda)}
          >
            {pestanaAyuda === 'guia' ? (
              <GuiaCarga
                onAbrir={(via) => {
                  setGuiaAbierta(false);
                  if (via === 'pdf-sum') setPdfSumAbierto(true);
                  else if (via === 'libro') setLibroAbierto(true);
                  else setAsistente(via);
                }}
              />
            ) : (
              <PlantillasCarga />
            )}
          </div>
        </div>
      </Modal>
    </LayoutAdmin>
  );
};

export default CargaDatos;
