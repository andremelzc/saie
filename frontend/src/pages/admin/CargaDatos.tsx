import React, { useCallback, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import LayoutAdmin from '../../components/admin/LayoutAdmin';
import { PanelEstadoPeriodo } from '../../components/admin/importacion/PanelEstadoPeriodo';
import { AsistenteImportacion } from '../../components/admin/importacion/AsistenteImportacion';
import { HistorialImportaciones } from '../../components/admin/importacion/HistorialImportaciones';
import { MenuImportar } from '../../components/admin/importacion/MenuImportar';
import { AsistentePdfSum } from '../../components/admin/importacion/AsistentePdfSum';
import { GuiaCarga, PlantillasCarga } from '../../components/admin/importacion/GuiaCarga';
import { Acordeon } from '../../components/ui/Acordeon';
import { Aviso } from '../../components/ui/Aviso';
import { Boton } from '../../components/ui/Boton';
import { DialogoConfirmacion } from '../../components/ui/DialogoConfirmacion';
import { Drawer } from '../../components/ui/Drawer';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { useAccion } from '../../hooks/useAccion';
import { useCarga } from '../../hooks/useCarga';
import { ejecutarCorrida } from '../../services/admin';
import {
  deshacerImportacion,
  obtenerEstadoPeriodo,
  obtenerHistorialImportaciones,
  obtenerImportacion,
} from '../../services/importaciones';
import type {
  DetalleLoteImportacionDTO,
  LoteImportacionDTO,
  ResultadoDeshacerDTO,
  TipoImportacion,
} from '../../types/admin';
import { agruparErroresPorTipo } from '../../utils/erroresImportacion';
import { formatearFechaCorta } from '../../utils/fechas';
import { plural } from '../../utils/texto';
import {
  descargarErroresCsv,
  resumirLote,
  tituloTipoCarga,
  TIPOS_CARGA,
} from '../../utils/importacion';

/**
 * «Datos académicos» (§8.3 de Coordinación; A-02, A-03, A-04, A-05, DA-01 y DA-05).
 *
 * - «Estado del periodo» reemplaza las cuatro tarjetas de carga: se calcula sobre la base, dice
 *   qué falta y termina en «Asignar aulas» cuando nada bloquea.
 * - «Importar ▾» abre el asistente de tres pasos, ordenado por frecuencia; las matrículas, la carga
 *   más repetida, tienen además su propio botón.
 * - «Importaciones» es el historial, con «Ver errores» y «Deshacer».
 *
 * Un enlace `#carga-<tipo>` (p. ej. «Cargar horario» desde el Inicio) abre el asistente de ese tipo.
 */

type Ayuda = 'guia' | 'plantillas';

const OPCIONES_AYUDA = [
  { valor: 'guia' as const, etiqueta: 'Guía' },
  { valor: 'plantillas' as const, etiqueta: 'Plantillas' },
];

const ID_HISTORIAL = 'importaciones';

function tipoDelHash(hash: string): TipoImportacion | null {
  const tipo = hash.replace(/^#carga-/, '');
  return TIPOS_CARGA.some((t) => t.tipo === tipo) && hash.startsWith('#carga-')
    ? (tipo as TipoImportacion)
    : null;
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
          <ul className="m-0 list-disc pl-5 text-pequeno text-saie-text">
            {grupo.errores.slice(0, 50).map((e, j) => (
              <li key={j}>{e}</li>
            ))}
          </ul>
          {grupo.errores.length > 50 && (
            <p className="m-0 mt-2 text-pequeno text-saie-muted">
              Se muestran las primeras 50 de {grupo.errores.length}. Descarga el CSV para verlas
              todas.
            </p>
          )}
        </Acordeon>
      ))}
    </div>
  );
};

export const CargaDatos: React.FC = () => {
  const { hash } = useLocation();
  const [asistente, setAsistente] = useState<TipoImportacion | null>(() => tipoDelHash(hash));
  const [pdfSumAbierto, setPdfSumAbierto] = useState(false);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [pestanaAyuda, setPestanaAyuda] = useState<Ayuda>('guia');
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(20);

  const estado = useCarga(obtenerEstadoPeriodo, { clave: 'datos-academicos:estado' });
  // `useCarga` vuelve a pedir cuando cambia la función: se memoriza por página y tamaño.
  const cargarHistorial = useCallback(
    () => obtenerHistorialImportaciones({ pagina, porPagina: tamano }),
    [pagina, tamano],
  );
  const historial = useCarga(cargarHistorial, {
    clave: `datos-academicos:historial|${pagina}|${tamano}`,
  });

  // Detalle de un lote («Ver errores»).
  const [detalle, setDetalle] = useState<DetalleLoteImportacionDTO | null>(null);
  const accionDetalle = useAccion();
  // Deshacer.
  const [porDeshacer, setPorDeshacer] = useState<LoteImportacionDTO | { id: string } | null>(null);
  const [deshecho, setDeshecho] = useState<ResultadoDeshacerDTO | null>(null);
  const accionDeshacer = useAccion();
  // A-05: asignar aulas desde aquí.
  const [confirmarAsignar, setConfirmarAsignar] = useState(false);
  const accionAsignar = useAccion();

  // Un enlace `#carga-<tipo>` que llega con la pantalla ya abierta también abre el asistente.
  const [hashVisto, setHashVisto] = useState(hash);
  if (hash !== hashVisto) {
    setHashVisto(hash);
    const tipo = tipoDelHash(hash);
    if (tipo) setAsistente(tipo);
  }

  function recargarTodo() {
    estado.recargar();
    historial.recargar();
  }

  function irAlHistorial() {
    setAsistente(null);
    const destino = document.getElementById(ID_HISTORIAL);
    destino?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    destino?.focus({ preventScroll: true });
  }

  async function verDetalle(lote: LoteImportacionDTO) {
    const salida = await accionDetalle.ejecutar(() => obtenerImportacion(lote.id));
    if (salida?.ok) setDetalle(salida.valor);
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

  const lotePorDeshacer =
    porDeshacer && 'tipo' in porDeshacer
      ? porDeshacer
      : (historial.datos?.lotes.find((l) => l.id === porDeshacer?.id) ?? null);

  return (
    <LayoutAdmin
      titulo="Datos académicos"
      subtitulo="Lo que tiene cargado el periodo, las importaciones y su historial."
      actualizar={{ onActualizar: recargarTodo, cargando: estado.cargando || historial.cargando }}
      acciones={
        <div className="flex flex-wrap gap-2">
          {/* §8.3: la carga más frecuente, a un clic. */}
          <Boton onClick={() => setAsistente('matriculas')}>Importar matrículas</Boton>
          <MenuImportar
            onElegir={setAsistente}
            onGuia={() => setGuiaAbierta(true)}
            onPdfSum={() => setPdfSumAbierto(true)}
          />
        </div>
      }
    >
      <PanelEstadoPeriodo
        estado={estado.datos}
        cargando={estado.cargando}
        error={estado.error}
        onReintentar={estado.recargar}
        onVerHistorial={irAlHistorial}
        onAsignar={() => setConfirmarAsignar(true)}
        asignando={accionAsignar.cargando}
      />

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
          tamano={tamano}
          onCambiarPagina={setPagina}
          onCambiarTamano={(t) => {
            setTamano(t);
            setPagina(1);
          }}
          onVerDetalle={(lote) => void verDetalle(lote)}
          onDeshacer={setPorDeshacer}
        />
      </section>

      <AsistenteImportacion
        tipo={asistente}
        periodoVigente={estado.datos?.periodo ?? null}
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
        periodoVigente={estado.datos?.periodo ?? null}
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

      <DialogoConfirmacion
        abierto={confirmarAsignar}
        titulo="¿Asignar las aulas del periodo?"
        descripcion="Se asignan las secciones del periodo vigente. Las que ya tienen un aula válida la conservan. Docentes y alumnos verán los cambios."
        textoConfirmar="Asignar aulas"
        onConfirmar={() => void asignar()}
        onCancelar={() => setConfirmarAsignar(false)}
      />

      <Drawer
        abierto={detalle !== null}
        onCerrar={() => setDetalle(null)}
        titulo={detalle ? `Importación de ${tituloTipoCarga(detalle.tipo).toLowerCase()}` : ''}
        subtitulo={
          detalle
            ? `${formatearFechaCorta(detalle.fecha)}${detalle.cuenta ? ` · ${detalle.cuenta.nombre}` : ''}${detalle.nombreArchivo ? ` · ${detalle.nombreArchivo}` : ''}`
            : undefined
        }
      >
        {detalle && (
          <div className="flex flex-col gap-4">
            <p className="m-0 text-cuerpo text-saie-text">{resumirLote(detalle)}</p>
            {detalle.errores.length > 0 && (
              <>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  onClick={() => descargarErroresCsv(detalle.tipo, detalle.errores)}
                >
                  Descargar errores (CSV)
                </Boton>
                <ErroresAgrupados errores={detalle.errores} />
              </>
            )}
            {detalle.deshacerOmitidos.length > 0 && (
              <Aviso tono="info">
                Al deshacerla se dejaron como estaban:
                <ul className="m-0 mt-1 list-disc pl-5">
                  {detalle.deshacerOmitidos.map((o) => (
                    <li key={o}>{o}</li>
                  ))}
                </ul>
              </Aviso>
            )}
          </div>
        )}
      </Drawer>

      <Drawer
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
            className="w-full"
          />
          <div
            role="tabpanel"
            id={idPanelPestana('ayuda-carga', pestanaAyuda)}
            aria-labelledby={idPestana('ayuda-carga', pestanaAyuda)}
          >
            {pestanaAyuda === 'guia' ? <GuiaCarga /> : <PlantillasCarga />}
          </div>
        </div>
      </Drawer>
    </LayoutAdmin>
  );
};

export default CargaDatos;
