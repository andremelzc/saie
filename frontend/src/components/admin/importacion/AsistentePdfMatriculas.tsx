import React, { useEffect, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { SelectorSegmentado } from '../../ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../ui/idsPestanas';
import { ContenidoAsistente } from './AsistenteImportacion';
import { ListaAConfirmar, VistaTabla } from './PiezasLecturaPdf';
import { useAccion } from '../../../hooks/useAccion';
import { plural } from '../../../utils/texto';
import { casosPorRevisar } from '../../../utils/importacion';
import { leerPdfMatriculas } from '../../../services/importaciones';
import type { LecturaPdfMatriculasDTO } from '../../../types/admin';

/**
 * §8.6 A (auditoría): importar el “Reporte de alumnos matriculados por asignatura” en PDF.
 *
 * El servidor lo convierte en las filas del CSV de matrículas (cada alumno, en la teoría y en el
 * laboratorio de su grupo). Aquí se revisa lo leído y luego pasa por el asistente de siempre
 * (columnas, vista previa, validadores, historial y “Deshacer”). Se abre solo desde “Importar ▾” o
 * como último paso del reporte de programación, cuando las secciones ya existen.
 */

const TAMANO_MAXIMO = 10 * 1024 * 1024;
type Pestana = 'matriculas' | 'a-confirmar';

export const AsistentePdfMatriculas: React.FC<{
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
      titulo="Importar los alumnos matriculados"
      tamano="lg"
      hayCambios={hayCambios}
    >
      {abierto && (
        <ContenidoPdfMatriculas onCerrar={onCerrar} onCambios={setHayCambios} {...resto} />
      )}
    </Modal>
  );
};

export const ContenidoPdfMatriculas: React.FC<{
  periodoVigente: string | null;
  onCerrar: () => void;
  onImportado: () => void;
  onVerHistorial: () => void;
  onDeshacer: (loteId: string) => void;
  /** Hay un reporte leído sin importar: cerrar pide confirmación. */
  onCambios?: (hay: boolean) => void;
  /** Texto del botón que sale sin importar (“Cancelar”, o “Ahora no” tras la programación). */
  textoSalir?: string;
}> = ({
  periodoVigente,
  onCerrar,
  onImportado,
  onVerHistorial,
  onDeshacer,
  onCambios,
  textoSalir = 'Cancelar',
}) => {
  const { ejecutar, cargando } = useAccion();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lectura, setLectura] = useState<LecturaPdfMatriculasDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>('matriculas');
  const [importando, setImportando] = useState(false);

  useEffect(() => {
    onCambios?.(lectura !== null);
  }, [onCambios, lectura]);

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
    const salida = await ejecutar(() => leerPdfMatriculas(nuevo), { avisarError: false });
    if (!salida) return;
    if (!salida.ok) {
      setError(salida.error);
      return;
    }
    setLectura(salida.valor);
    // Lo que hay que revisar primero, si hay algo que no sea solo informativo.
    setPestana(casosPorRevisar(salida.valor.aConfirmar) > 0 ? 'a-confirmar' : 'matriculas');
  }

  // --- La importación, con el asistente de siempre --------------------------------------------
  if (lectura && archivo && importando) {
    return (
      <ContenidoAsistente
        tipo="matriculas"
        periodoVigente={lectura.periodo ?? periodoVigente}
        inicial={{ tabla: lectura.tabla, origen: 'pdf', nombreArchivo: archivo.name }}
        onCerrar={onCerrar}
        onImportado={onImportado}
        onVerHistorial={onVerHistorial}
        onDeshacer={onDeshacer}
        onCambios={onCambios}
      />
    );
  }

  const pendientes = lectura ? casosPorRevisar(lectura.aConfirmar) : 0;

  return (
    <div className="flex grow flex-col gap-4">
      {error && <Aviso tono="error">{error}</Aviso>}
      <ZonaArchivo
        texto={
          cargando ? 'Leyendo el reporte…' : archivo ? archivo.name : 'Arrastra el PDF o elígelo'
        }
        ayuda="El “Reporte de alumnos matriculados por asignatura”: cada sección con su lista de alumnos (código, apellidos y nombres y correo). De hasta 10 MB. No se guarda: solo se leen sus listas."
        accept=".pdf,application/pdf"
        elegido={lectura !== null}
        onElegir={(f) => void elegir(f)}
      />
      {cargando && !lectura && (
        <EsqueletoCarga texto="Leyendo las listas del reporte…" forma="filas" />
      )}

      {lectura && (
        <>
          <p className="m-0 text-cuerpo text-saie-text">
            Periodo <strong>{lectura.periodo ?? 'sin indicar'}</strong>:{' '}
            {plural(lectura.resumen.alumnos, 'alumno', 'alumnos')} (
            {plural(lectura.resumen.alumnosNuevos, 'nuevo', 'nuevos')}) en{' '}
            {plural(lectura.resumen.secciones, 'sección', 'secciones')}. Cada alumno va a la teoría
            y al laboratorio de su grupo:{' '}
            {plural(lectura.resumen.matriculas, 'matrícula', 'matrículas')}.
          </p>
          <SelectorSegmentado<Pestana>
            opciones={[
              { valor: 'matriculas', etiqueta: `Matrículas (${lectura.tabla.filas.length})` },
              { valor: 'a-confirmar', etiqueta: `A confirmar (${pendientes})` },
            ]}
            valor={pestana}
            onCambiar={setPestana}
            etiquetaGrupo="Lo que se leyó del reporte"
            idBase="lectura-pdf-matriculas"
            subrayado
          />
          <div
            role="tabpanel"
            id={idPanelPestana('lectura-pdf-matriculas', pestana)}
            aria-labelledby={idPestana('lectura-pdf-matriculas', pestana)}
          >
            {pestana === 'a-confirmar' ? (
              lectura.aConfirmar.length === 0 ? (
                <p className="m-0 text-cuerpo text-saie-muted">
                  Todas las secciones del reporte están en SAIE y no hay alumnos nuevos.
                </p>
              ) : (
                <ListaAConfirmar aConfirmar={lectura.aConfirmar} />
              )
            ) : (
              <VistaTabla tabla={lectura.tabla} etiqueta="Matrículas leídas del reporte" />
            )}
          </div>
          <div className={CLASE_PIE_ASISTENTE}>
            <div className="ml-auto flex flex-wrap gap-2">
              <Boton variante="cancelar" onClick={onCerrar}>
                {textoSalir}
              </Boton>
              <Boton
                onClick={() => setImportando(true)}
                disabled={lectura.tabla.filas.length === 0}
              >
                Revisar e importar
              </Boton>
            </div>
          </div>
        </>
      )}
      {!lectura && (
        <div className={CLASE_PIE_ASISTENTE}>
          <div className="ml-auto flex flex-wrap gap-2">
            <Boton variante="cancelar" onClick={onCerrar}>
              {textoSalir}
            </Boton>
          </div>
        </div>
      )}
    </div>
  );
};

export default AsistentePdfMatriculas;
