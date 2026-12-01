import React, { useEffect, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { ContenidoAsistente, Pasos } from './AsistenteImportacion';
import { ListaAConfirmar } from './PiezasLecturaPdf';
import { useAccion } from '../../../hooks/useAccion';
import { plural } from '../../../utils/texto';
import { leerPdfMatriculas } from '../../../services/importaciones';
import type { LecturaPdfMatriculasDTO } from '../../../types/admin';

/**
 * §8.6 A (auditoría): importar el “Reporte de alumnos matriculados por asignatura” en PDF.
 *
 * El servidor lo convierte en las filas del CSV de matrículas (cada alumno, en la teoría y en el
 * laboratorio de su grupo). Todo ocurre en los pasos del asistente de siempre: el PDF, su resumen y
 * lo que hay que confirmar van en “Archivo”; luego la revisión fila por fila y la confirmación. Se abre solo desde “Importar ▾” o
 * como último paso del reporte de programación, cuando las secciones ya existen.
 */

const TAMANO_MAXIMO = 10 * 1024 * 1024;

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
  /** Cambia con cada PDF leído: el asistente vuelve a empezar con el nuevo. */
  const [lecturas, setLecturas] = useState(0);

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
    setLecturas((n) => n + 1);
  }

  const zona = (
    <ZonaArchivo
      texto={
        cargando ? 'Leyendo el reporte…' : archivo ? archivo.name : 'Arrastra el PDF o elígelo'
      }
      ayuda="El “Reporte de alumnos matriculados por asignatura”: cada sección con su lista de alumnos (código, apellidos y nombres y correo). De hasta 10 MB. No se guarda: solo se leen sus listas."
      accept=".pdf,application/pdf"
      elegido={lectura !== null}
      onElegir={(f) => void elegir(f)}
    />
  );
  const salir = (
    <Boton variante="cancelar" onClick={onCerrar}>
      {textoSalir}
    </Boton>
  );

  // --- Con el reporte leído: el asistente de siempre, con el PDF y lo que hay que confirmar en su
  // paso “Archivo”. Luego, la revisión fila por fila y la confirmación, como cualquier tabla.
  if (lectura && archivo) {
    return (
      <ContenidoAsistente
        key={lecturas}
        tipo="matriculas"
        periodoVigente={lectura.periodo ?? periodoVigente}
        inicial={{ tabla: lectura.tabla, origen: 'pdf', nombreArchivo: archivo.name }}
        onCerrar={onCerrar}
        onImportado={onImportado}
        onVerHistorial={onVerHistorial}
        onDeshacer={onDeshacer}
        onCambios={onCambios}
        accionExtra={salir}
        archivoLeido={
          <>
            {zona}
            <p className="m-0 text-cuerpo text-saie-text">
              Periodo <strong>{lectura.periodo ?? 'sin indicar'}</strong>:{' '}
              {plural(lectura.resumen.alumnos, 'alumno', 'alumnos')} (
              {plural(lectura.resumen.alumnosNuevos, 'nuevo', 'nuevos')}) en{' '}
              {plural(lectura.resumen.secciones, 'sección', 'secciones')}. Cada alumno va a la
              teoría y al laboratorio de su grupo:{' '}
              {plural(lectura.resumen.matriculas, 'matrícula', 'matrículas')}.
            </p>
            {lectura.aConfirmar.length > 0 && <ListaAConfirmar aConfirmar={lectura.aConfirmar} />}
          </>
        }
      />
    );
  }

  // --- Antes de leer: el mismo paso “Archivo”, con el PDF por elegir.
  return (
    <div className="flex grow flex-col gap-4">
      <Pasos actual="archivo" />
      {error && <Aviso tono="error">{error}</Aviso>}
      {zona}
      {cargando && <EsqueletoCarga texto="Leyendo las listas del reporte…" forma="filas" />}
      <div className={CLASE_PIE_ASISTENTE}>
        <div>{salir}</div>
      </div>
    </div>
  );
};

export default AsistentePdfMatriculas;
