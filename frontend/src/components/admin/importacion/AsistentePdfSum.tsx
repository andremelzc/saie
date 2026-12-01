import React, { useEffect, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { ListaAConfirmar, PasosLectura, type PasoLectura } from './PiezasLecturaPdf';
import { ContenidoPdfMatriculas } from './AsistentePdfMatriculas';
import { ContenidoAsistente } from './AsistenteImportacion';
import { useAccion } from '../../../hooks/useAccion';
import { plural } from '../../../utils/texto';
import { tituloTipoCarga } from '../../../utils/importacion';
import { leerPdfSum } from '../../../services/importaciones';
import type { LecturaPdfSumDTO, TipoImportacion } from '../../../types/admin';

/**
 * DA-04 (auditoría): importar el “Reporte de Programación de Asignaturas” del SUM.
 *
 * El servidor lee el PDF y lo convierte en las mismas filas que los CSV de docentes, cursos y
 * secciones y horarios. Aquí se revisa lo leído, con una pestaña “A confirmar” para lo que el
 * reporte no define, y luego cada tabla pasa por el asistente de siempre (columnas, vista previa,
 * validadores, historial y “Deshacer”), en el orden en que dependen una de otra.
 */

type TablaPdf = keyof LecturaPdfSumDTO['tablas'];

/** Orden de importación: las secciones necesitan a sus docentes y los horarios, a sus secciones. */
const ORDEN: TablaPdf[] = ['docentes', 'cursos-secciones', 'horarios'];

const TAMANO_MAXIMO = 10 * 1024 * 1024;

export const AsistentePdfSum: React.FC<{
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
      titulo="Importar el reporte del SUM"
      tamano="lg"
      hayCambios={hayCambios}
    >
      {abierto && <ContenidoPdfSum onCerrar={onCerrar} onCambios={setHayCambios} {...resto} />}
    </Modal>
  );
};

const ContenidoPdfSum: React.FC<{
  periodoVigente: string | null;
  onCerrar: () => void;
  onImportado: () => void;
  onVerHistorial: () => void;
  onDeshacer: (loteId: string) => void;
  /** Hay un reporte leído sin terminar de importar: cerrar pide confirmación. */
  onCambios: (hay: boolean) => void;
}> = ({ periodoVigente, onCerrar, onImportado, onVerHistorial, onDeshacer, onCambios }) => {
  const { ejecutar, cargando } = useAccion();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lectura, setLectura] = useState<LecturaPdfSumDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Al terminar, la carga de las matrículas (el reporte de programación no trae alumnos). */
  const [conMatriculas, setConMatriculas] = useState(false);
  /** `null` mientras se revisa lo leído; luego, la tabla que se está importando. */
  const [importando, setImportando] = useState<number | null>(null);
  const [hechas, setHechas] = useState<Record<TablaPdf, 'importada' | 'omitida' | undefined>>({
    docentes: undefined,
    'cursos-secciones': undefined,
    horarios: undefined,
  });

  async function elegir(nuevo: File | null) {
    setError(null);
    setLectura(null);
    setArchivo(nuevo);
    if (!nuevo) return;
    if (!nuevo.name.toLowerCase().endsWith('.pdf') && nuevo.type !== 'application/pdf') {
      setError('El archivo debe ser el reporte en PDF.');
      return;
    }
    if (nuevo.size > TAMANO_MAXIMO) {
      setError('El archivo no puede superar 10 MB.');
      return;
    }
    const salida = await ejecutar(() => leerPdfSum(nuevo), { avisarError: false });
    if (!salida) return;
    if (!salida.ok) {
      setError(salida.error);
      return;
    }
    setLectura(salida.valor);
  }

  function siguiente(estado: 'importada' | 'omitida') {
    if (importando === null) return;
    setHechas((prev) => ({ ...prev, [ORDEN[importando]]: estado }));
    setImportando(importando + 1 < ORDEN.length ? importando + 1 : ORDEN.length);
  }

  const sinTerminar = lectura !== null && (importando === null || importando < ORDEN.length);
  useEffect(() => {
    onCambios(sinTerminar);
  }, [onCambios, sinTerminar]);

  // Revisar el reporte es el primer paso; luego, cada tabla y, al final, las matrículas.
  const terminado = importando !== null && importando >= ORDEN.length;
  const pasos: PasoLectura[] = [
    { titulo: 'Revisar el reporte', estado: importando === null ? 'actual' : 'hecho' },
    ...ORDEN.map((t, i): PasoLectura => ({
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
    {
      titulo: 'Matrículas (opcional)',
      estado: conMatriculas ? 'actual' : 'pendiente',
    },
  ];

  // --- Importación de cada tabla con el asistente de siempre ---------------------------------
  if (lectura && archivo && importando !== null) {
    const tipo: TipoImportacion | null = terminado ? null : ORDEN[importando];
    return (
      <div className="flex grow flex-col gap-4">
        <PasosLectura pasos={pasos} etiqueta="Pasos de la importación del reporte" />
        {tipo ? (
          <>
            <ContenidoAsistente
              key={tipo}
              tipo={tipo}
              periodoVigente={periodoVigente}
              inicial={{
                tabla: lectura.tablas[tipo as TablaPdf],
                origen: 'pdf',
                nombreArchivo: archivo.name,
              }}
              // Las aulas se asignan una sola vez, cuando ya están los horarios.
              asignarPorOmision={tipo === 'horarios'}
              textoListo={
                importando + 1 < ORDEN.length
                  ? `Seguir con ${tituloTipoCarga(ORDEN[importando + 1]).toLowerCase()}`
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
          </>
        ) : conMatriculas ? (
          <ContenidoPdfMatriculas
            periodoVigente={lectura.periodo ?? periodoVigente}
            onCerrar={onCerrar}
            onImportado={onImportado}
            onVerHistorial={onVerHistorial}
            onDeshacer={onDeshacer}
            onCambios={onCambios}
            textoSalir="Ahora no"
          />
        ) : (
          <>
            <Aviso tono="exito">
              <strong>Reporte importado. </strong>
              {ORDEN.filter((t) => hechas[t] === 'importada')
                .map((t) => tituloTipoCarga(t))
                .join(', ') || 'No se importó ninguna tabla'}
              . Cada importación quedó en el historial, donde se puede deshacer.
            </Aviso>
            {/* El reporte de programación no trae los alumnos: el paso siguiente natural. */}
            <section className="flex flex-col gap-1 rounded-xl border border-saie-divider bg-white px-4 py-3">
              <h3 className="m-0 text-cuerpo font-semibold text-saie-text">
                Falta cargar los alumnos
              </h3>
              <p className="m-0 text-cuerpo text-saie-muted">
                El reporte de programación solo dice cuántos matriculados tiene cada sección. Con el
                reporte de alumnos matriculados (PDF) se cargan sus listas; también puedes hacerlo
                después desde “Importar”.
              </p>
            </section>
            <div className={CLASE_PIE_ASISTENTE}>
              <Boton variante="cancelar" onClick={onVerHistorial}>
                Ver en Importaciones
              </Boton>
              <div className="ml-auto flex flex-wrap gap-2">
                <Boton variante="cancelar" onClick={onCerrar}>
                  Listo
                </Boton>
                <Boton onClick={() => setConMatriculas(true)}>Cargar los alumnos</Boton>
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
      <PasosLectura pasos={pasos} etiqueta="Pasos de la importación del reporte" />
      {error && <Aviso tono="error">{error}</Aviso>}
      <ZonaArchivo
        texto={
          cargando ? 'Leyendo el reporte…' : archivo ? archivo.name : 'Arrastra el PDF o elígelo'
        }
        ayuda="El “Reporte de Programación de Asignaturas” tal como se descarga del SUM, de hasta 10 MB. No se guarda: solo se leen sus tablas."
        accept=".pdf,application/pdf"
        elegido={lectura !== null}
        onElegir={(f) => void elegir(f)}
      />
      {cargando && !lectura && (
        <EsqueletoCarga texto="Leyendo las tablas del reporte…" forma="filas" />
      )}

      {lectura && (
        <>
          <p className="m-0 text-cuerpo text-saie-text">
            Periodo <strong>{lectura.periodo ?? 'sin indicar'}</strong>:{' '}
            {plural(lectura.resumen.cursos, 'curso', 'cursos')},{' '}
            {/* Teoría y laboratorio de un grupo son una sola sección. */}
            {plural(lectura.resumen.grupos, 'sección', 'secciones')} (
            {plural(lectura.resumen.secciones, 'clase', 'clases')} entre teoría y laboratorio),{' '}
            {plural(lectura.resumen.franjas, 'franja', 'franjas')} y{' '}
            {plural(lectura.resumen.docentes, 'docente', 'docentes')}.
          </p>
          {/* Las tablas se ven en cada paso; aquí solo lo que hay que decidir antes. */}
          {lectura.aConfirmar.length > 0 ? (
            <ListaAConfirmar aConfirmar={lectura.aConfirmar} />
          ) : (
            <p className="m-0 text-cuerpo text-saie-muted">
              El reporte define todo lo que se importa: no hay nada que confirmar.
            </p>
          )}
          <p className="m-0 text-pequeno text-saie-muted">
            Todavía no se guarda nada. En los pasos siguientes revisas cada tabla por separado
            (docentes, cursos y secciones y horarios), con sus cambios fila por fila, y la confirmas
            o la omites.
          </p>
          <div className={CLASE_PIE_ASISTENTE}>
            <div className="ml-auto flex flex-wrap gap-2">
              <Boton variante="cancelar" onClick={onCerrar}>
                Cancelar
              </Boton>
              <Boton onClick={() => setImportando(0)}>Seguir con docentes</Boton>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AsistentePdfSum;
