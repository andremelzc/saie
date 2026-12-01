import React, { useEffect, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { ListaAConfirmar, PasosLectura, type PasoLectura } from './PiezasLecturaPdf';
import { ContenidoAsistente } from './AsistenteImportacion';
import { useAccion } from '../../../hooks/useAccion';
import { plural } from '../../../utils/texto';
import { tituloTipoCarga } from '../../../utils/importacion';
import { leerLibroCarga } from '../../../services/importaciones';
import type { LecturaLibroCargaDTO, TipoImportacion } from '../../../types/admin';

/**
 * Libro de carga: un Excel con una hoja por tabla (docentes, cursos y secciones, horarios y
 * matrículas) que se importa de una vez, como el reporte del SUM. El servidor reconoce cada hoja y
 * empareja sus columnas; aquí se revisa todo lo leído y luego cada hoja pasa por el asistente de
 * siempre (columnas, vista previa, validadores, historial y “Deshacer”), en el orden en que
 * dependen una de otra. Las aulas se asignan una sola vez, al final.
 */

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

  // Revisar el libro es el primer paso; luego, cada hoja que trae.
  const pasos: PasoLectura[] = [
    { titulo: 'Revisar el libro', estado: importando === null ? 'actual' : 'hecho' },
    ...(lectura ? orden : ORDEN).map((t, i): PasoLectura => ({
      titulo: tituloTipoCarga(t),
      estado:
        i === importando
          ? 'actual'
          : hechas[t] === 'omitida'
            ? 'omitido'
            : hechas[t]
              ? 'hecho'
              : 'pendiente',
    })),
  ];

  // --- Importación de cada hoja con el asistente de siempre ----------------------------------
  if (lectura && archivo && importando !== null) {
    const tipo = importando < orden.length ? orden[importando] : null;
    const tabla = tipo ? lectura.tablas[tipo] : undefined;
    // Las aulas se asignan una sola vez: con la última hoja que las afecta.
    const ultimaQueAsigna = [...orden].reverse().find((t) => t !== 'docentes');
    return (
      <div className="flex grow flex-col gap-4">
        <PasosLectura pasos={pasos} etiqueta="Pasos de la importación del libro" />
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
      <PasosLectura pasos={pasos} etiqueta="Pasos de la importación del libro" />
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
          {/* Las filas de cada hoja se ven en su paso; aquí solo lo que hay que decidir antes. */}
          {lectura.aConfirmar.length > 0 ? (
            <ListaAConfirmar aConfirmar={lectura.aConfirmar} />
          ) : (
            <p className="m-0 text-cuerpo text-saie-muted">
              El libro trae las cuatro hojas y no hay nada que confirmar.
            </p>
          )}
          <p className="m-0 text-pequeno text-saie-muted">
            Todavía no se guarda nada. En los pasos siguientes revisas cada hoja por separado (
            {orden.map((t) => tituloTipoCarga(t).toLowerCase()).join(', ')}), con sus cambios fila
            por fila, y la confirmas o la omites.
          </p>
          <div className={CLASE_PIE_ASISTENTE}>
            <div className="ml-auto flex flex-wrap gap-2">
              <Boton variante="cancelar" onClick={onCerrar}>
                Cancelar
              </Boton>
              <Boton onClick={() => setImportando(0)} disabled={orden.length === 0}>
                {orden.length > 0
                  ? `Seguir con ${tituloTipoCarga(orden[0]).toLowerCase()}`
                  : 'Seguir'}
              </Boton>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AsistenteLibroExcel;
