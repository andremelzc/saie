import React, { useEffect, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { SelectorSegmentado } from '../../ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../ui/idsPestanas';
import { ListaAConfirmar, VistaTabla } from './PiezasLecturaPdf';
import { ContenidoAsistente } from './AsistenteImportacion';
import { useAccion } from '../../../hooks/useAccion';
import { plural } from '../../../utils/texto';
import { casosPorRevisar, tituloTipoCarga } from '../../../utils/importacion';
import { leerLibroCarga } from '../../../services/importaciones';
import type { LecturaLibroCargaDTO, TipoImportacion } from '../../../types/admin';

/**
 * Libro de carga: un Excel con una hoja por tabla (docentes, cursos y secciones, horarios y
 * matrículas) que se importa de una vez, como el reporte del SUM. El servidor reconoce cada hoja y
 * empareja sus columnas; aquí se revisa todo lo leído y luego cada hoja pasa por el asistente de
 * siempre (columnas, vista previa, validadores, historial y “Deshacer”), en el orden en que
 * dependen una de otra. Las aulas se asignan una sola vez, al final.
 */

type Pestana = TipoImportacion | 'a-confirmar';

/** Orden de importación: las secciones necesitan a sus docentes; horarios y matrículas, a sus secciones. */
const ORDEN: TipoImportacion[] = ['docentes', 'cursos-secciones', 'horarios', 'matriculas'];

const TAMANO_MAXIMO = 10 * 1024 * 1024;

export const AsistenteLibroExcel: React.FC<{
  abierto: boolean;
  periodoVigente: string | null;
  onCerrar: () => void;
  onImportado: () => void;
  onVerHistorial: () => void;
  onDeshacer: (loteId: string) => void;
}> = ({ abierto, onCerrar, ...resto }) => {
  const [hayCambios, setHayCambios] = useState(false);
  return (
    <Modal
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Importar el libro de carga"
      tamano="lg"
      hayCambios={hayCambios}
    >
      {abierto && <ContenidoLibro onCerrar={onCerrar} onCambios={setHayCambios} {...resto} />}
    </Modal>
  );
};

const ContenidoLibro: React.FC<{
  periodoVigente: string | null;
  onCerrar: () => void;
  onImportado: () => void;
  onVerHistorial: () => void;
  onDeshacer: (loteId: string) => void;
  onCambios: (hay: boolean) => void;
}> = ({ periodoVigente, onCerrar, onImportado, onVerHistorial, onDeshacer, onCambios }) => {
  const { ejecutar, cargando } = useAccion();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lectura, setLectura] = useState<LecturaLibroCargaDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>('a-confirmar');
  /** `null` mientras se revisa lo leído; luego, la posición de la hoja que se importa. */
  const [importando, setImportando] = useState<number | null>(null);
  const [hechas, setHechas] = useState<Partial<Record<TipoImportacion, 'importada' | 'omitida'>>>(
    {},
  );

  // Solo las tablas que trae el libro, en su orden.
  const orden = lectura ? ORDEN.filter((t) => lectura.tablas[t]) : [];

  async function elegir(nuevo: File | null) {
    setError(null);
    setLectura(null);
    setArchivo(nuevo);
    if (!nuevo) return;
    if (!nuevo.name.toLowerCase().endsWith('.xlsx')) {
      setError(
        'El archivo debe ser un Excel (.xlsx). Si lo tienes en otro formato, guárdalo como .xlsx.',
      );
      return;
    }
    if (nuevo.size > TAMANO_MAXIMO) {
      setError('El archivo no puede superar 10 MB.');
      return;
    }
    const salida = await ejecutar(() => leerLibroCarga(nuevo), { avisarError: false });
    if (!salida) return;
    if (!salida.ok) {
      setError(salida.error);
      return;
    }
    setLectura(salida.valor);
    const primera = ORDEN.find((t) => salida.valor.tablas[t]) ?? 'a-confirmar';
    setPestana(casosPorRevisar(salida.valor.aConfirmar) > 0 ? 'a-confirmar' : primera);
  }

  function siguiente(estado: 'importada' | 'omitida') {
    if (importando === null) return;
    setHechas((prev) => ({ ...prev, [orden[importando]]: estado }));
    setImportando(importando + 1);
  }

  const sinTerminar = lectura !== null && (importando === null || importando < orden.length);
  useEffect(() => {
    onCambios(sinTerminar);
  }, [onCambios, sinTerminar]);

  const pendientes = lectura ? casosPorRevisar(lectura.aConfirmar) : 0;

  // --- Importación de cada hoja con el asistente de siempre ----------------------------------
  if (lectura && archivo && importando !== null) {
    const tipo = importando < orden.length ? orden[importando] : null;
    const tabla = tipo ? lectura.tablas[tipo] : undefined;
    // Las aulas se asignan una sola vez: con la última hoja que las afecta.
    const ultimaQueAsigna = [...orden].reverse().find((t) => t !== 'docentes');
    return (
      <div className="flex grow flex-col gap-4">
        <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Hojas del libro">
          {orden.map((t, i) => (
            <li
              key={t}
              aria-current={i === importando ? 'step' : undefined}
              className={`rounded-full px-3 py-1 text-pequeno ${
                i === importando
                  ? 'bg-saie-primary text-white'
                  : hechas[t]
                    ? 'bg-saie-success-soft text-saie-success-strong'
                    : 'bg-saie-canvas text-saie-muted'
              }`}
            >
              {i + 1}. {tituloTipoCarga(t)}
              {hechas[t] === 'omitida' ? ' (omitida)' : ''}
            </li>
          ))}
        </ol>
        {tipo && tabla ? (
          <ContenidoAsistente
            key={tipo}
            tipo={tipo}
            periodoVigente={lectura.periodo ?? periodoVigente}
            // Sin la lista de hojas: cada tabla ya viene de la suya.
            inicial={{
              tabla: { ...tabla, hojas: [] },
              origen: 'xlsx',
              nombreArchivo: archivo.name,
            }}
            asignarPorOmision={tipo === ultimaQueAsigna}
            textoListo={
              importando + 1 < orden.length
                ? `Seguir con ${tituloTipoCarga(orden[importando + 1]).toLowerCase()}`
                : 'Terminar'
            }
            onCerrar={() => siguiente('importada')}
            onImportado={onImportado}
            onVerHistorial={onVerHistorial}
            onDeshacer={onDeshacer}
            accionExtra={
              <Boton variante="fantasma" onClick={() => siguiente('omitida')}>
                Omitir {tituloTipoCarga(tipo).toLowerCase()}
              </Boton>
            }
          />
        ) : (
          <>
            <Aviso tono="exito">
              <strong>Libro importado. </strong>
              {orden
                .filter((t) => hechas[t] === 'importada')
                .map((t) => tituloTipoCarga(t))
                .join(', ') || 'No se importó ninguna hoja'}
              . Cada importación quedó en el historial, donde se puede deshacer.
            </Aviso>
            <div className={CLASE_PIE_ASISTENTE}>
              <Boton variante="cancelar" onClick={onVerHistorial}>
                Ver en Importaciones
              </Boton>
              <div className="ml-auto flex flex-wrap gap-2">
                <Boton onClick={onCerrar}>Listo</Boton>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  // --- Paso 1: el archivo y lo que se leyó -----------------------------------------------------
  return (
    <div className="flex grow flex-col gap-4">
      {error && <Aviso tono="error">{error}</Aviso>}
      <ZonaArchivo
        texto={
          cargando ? 'Leyendo el libro…' : archivo ? archivo.name : 'Arrastra el Excel o elígelo'
        }
        ayuda="Un Excel (.xlsx) con una hoja por tabla: Docentes, Cursos y secciones, Horarios y Matrículas. Puedes traer solo algunas. De hasta 10 MB; la plantilla está en “Importar ▾ › Plantillas y guía”."
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        elegido={lectura !== null}
        onElegir={(f) => void elegir(f)}
      />
      {cargando && !lectura && (
        <EsqueletoCarga texto="Leyendo las hojas del libro…" forma="filas" />
      )}

      {lectura && (
        <>
          <p className="m-0 text-cuerpo text-saie-text">
            {lectura.periodo ? (
              <>
                Periodo <strong>{lectura.periodo}</strong>:{' '}
              </>
            ) : null}
            {plural(orden.length, 'hoja', 'hojas')} para importar:{' '}
            {orden
              .map((t) =>
                // La hoja solo se nombra si se llama distinto de su tabla.
                lectura.hojas[t] === tituloTipoCarga(t)
                  ? tituloTipoCarga(t)
                  : `${tituloTipoCarga(t)} (hoja “${lectura.hojas[t]}”)`,
              )
              .join(', ')}
            .
          </p>
          <SelectorSegmentado<Pestana>
            opciones={[
              ...orden.map((t) => ({
                valor: t as Pestana,
                etiqueta: `${tituloTipoCarga(t)} (${lectura.tablas[t]?.filas.length ?? 0})`,
              })),
              {
                valor: 'a-confirmar' as Pestana,
                etiqueta: `A confirmar${pendientes > 0 ? ` (${pendientes})` : ''}`,
              },
            ]}
            valor={pestana}
            onCambiar={setPestana}
            etiquetaGrupo="Lo que se leyó del libro"
            idBase="lectura-libro"
            subrayado
          />
          <div
            role="tabpanel"
            id={idPanelPestana('lectura-libro', pestana)}
            aria-labelledby={idPestana('lectura-libro', pestana)}
          >
            {pestana === 'a-confirmar' ? (
              lectura.aConfirmar.length === 0 ? (
                <p className="m-0 text-cuerpo text-saie-muted">
                  El libro trae las cuatro hojas y no hay nada que confirmar.
                </p>
              ) : (
                <ListaAConfirmar aConfirmar={lectura.aConfirmar} />
              )
            ) : lectura.tablas[pestana] ? (
              <VistaTabla
                tabla={lectura.tablas[pestana]}
                etiqueta={`${tituloTipoCarga(pestana)} leídos del libro`}
              />
            ) : null}
          </div>
          <p className="m-0 text-pequeno text-saie-muted">
            Se importa hoja por hoja, en este orden y con la revisión de siempre:{' '}
            {orden.map((t) => tituloTipoCarga(t).toLowerCase()).join(', ')}. Puedes omitir
            cualquiera.
          </p>
          <div className={CLASE_PIE_ASISTENTE}>
            <div className="ml-auto flex flex-wrap gap-2">
              <Boton variante="cancelar" onClick={onCerrar}>
                Cancelar
              </Boton>
              <Boton onClick={() => setImportando(0)}>Empezar a importar</Boton>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AsistenteLibroExcel;
