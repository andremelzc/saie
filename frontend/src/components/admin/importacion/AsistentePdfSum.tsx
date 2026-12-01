import React, { useEffect, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { SelectorSegmentado } from '../../ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../ui/idsPestanas';
import { TablaDatos, CabeceraTabla } from '../../ui/TablaDatos';
import { ContenidoAsistente } from './AsistenteImportacion';
import { useAccion } from '../../../hooks/useAccion';
import { plural } from '../../../utils/texto';
import { tituloTipoCarga } from '../../../utils/importacion';
import { TIPO_ESPACIO } from '../../../utils/diccionarios';
import { etiquetaDia } from '../../../utils/etiquetas';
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
type Pestana = TablaPdf | 'a-confirmar';

/** Orden de importación: las secciones necesitan a sus docentes y los horarios, a sus secciones. */
const ORDEN: TablaPdf[] = ['docentes', 'cursos-secciones', 'horarios'];

const FILAS_VISIBLES = 100;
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
  const [pestana, setPestana] = useState<Pestana>('a-confirmar');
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
    setPestana(salida.valor.aConfirmar.length > 0 ? 'a-confirmar' : 'cursos-secciones');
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

  const pendientes = lectura?.aConfirmar.reduce((n, a) => n + a.detalle.length, 0) ?? 0;

  // --- Importación de cada tabla con el asistente de siempre ---------------------------------
  if (lectura && archivo && importando !== null) {
    const terminado = importando >= ORDEN.length;
    const tipo: TipoImportacion | null = terminado ? null : ORDEN[importando];
    return (
      <div className="flex grow flex-col gap-4">
        <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Tablas del reporte">
          {ORDEN.map((t, i) => (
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
        {pendientes > 0 && (
          <details className="rounded-xl border border-saie-divider p-3">
            <summary className="cursor-pointer font-semibold text-saie-text">
              A confirmar ({pendientes})
            </summary>
            <ListaAConfirmar lectura={lectura} />
          </details>
        )}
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
        ) : (
          <>
            <Aviso tono="exito">
              <strong>Reporte importado. </strong>
              {ORDEN.filter((t) => hechas[t] === 'importada')
                .map((t) => tituloTipoCarga(t))
                .join(', ') || 'No se importó ninguna tabla'}
              . Cada importación quedó en el historial, donde se puede deshacer.
            </Aviso>
            <div className={CLASE_PIE_ASISTENTE}>
              <div className="ml-auto flex flex-wrap gap-2">
                <Boton variante="cancelar" onClick={onVerHistorial}>
                  Ver en Importaciones
                </Boton>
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
            {plural(lectura.resumen.secciones, 'sección', 'secciones')} de{' '}
            {plural(lectura.resumen.grupos, 'grupo', 'grupos')},{' '}
            {plural(lectura.resumen.franjas, 'franja', 'franjas')} y{' '}
            {plural(lectura.resumen.docentes, 'docente', 'docentes')}.
          </p>
          <SelectorSegmentado<Pestana>
            opciones={[
              ...ORDEN.map((t) => ({
                valor: t as Pestana,
                etiqueta: `${tituloTipoCarga(t)} (${lectura.tablas[t].filas.length})`,
              })),
              { valor: 'a-confirmar' as Pestana, etiqueta: `A confirmar (${pendientes})` },
            ]}
            valor={pestana}
            onCambiar={setPestana}
            etiquetaGrupo="Lo que se leyó del reporte"
            idBase="lectura-pdf-sum"
            subrayado
          />
          <div
            role="tabpanel"
            id={idPanelPestana('lectura-pdf-sum', pestana)}
            aria-labelledby={idPestana('lectura-pdf-sum', pestana)}
          >
            {pestana === 'a-confirmar' ? (
              pendientes === 0 ? (
                <p className="m-0 text-cuerpo text-saie-muted">
                  El reporte define todo lo que se importa.
                </p>
              ) : (
                <ListaAConfirmar lectura={lectura} />
              )
            ) : (
              <VistaTabla lectura={lectura} tabla={pestana} />
            )}
          </div>
          <p className="m-0 text-pequeno text-saie-muted">
            Se importa en tres pasos, con la revisión de siempre: docentes, cursos y secciones y
            horarios. Puedes omitir cualquiera.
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

const ListaAConfirmar: React.FC<{ lectura: LecturaPdfSumDTO }> = ({ lectura }) => (
  <ul className="m-0 flex list-none flex-col gap-3 p-0">
    {lectura.aConfirmar.map((a) => (
      <li key={`${a.tema}-${a.titulo}`}>
        <p className="m-0 font-semibold text-saie-text">
          {a.titulo} ({a.detalle.length})
        </p>
        <ul className="m-0 mt-1 max-h-40 list-disc overflow-y-auto pl-5 text-cuerpo">
          {a.detalle.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </li>
    ))}
  </ul>
);

const VistaTabla: React.FC<{ lectura: LecturaPdfSumDTO; tabla: TablaPdf }> = ({
  lectura,
  tabla,
}) => {
  const t = lectura.tablas[tabla];
  // Los valores del sistema se muestran con su nombre (“Aula teórica”, “Miércoles”).
  const columnaTipo = t.encabezados.indexOf(t.columnasSugeridas.tipoEspacioRequerido ?? '');
  const columnaDia = t.encabezados.indexOf(t.columnasSugeridas.diaSemana ?? '');
  const mostrar = (v: string, j: number) =>
    j === columnaTipo ? (TIPO_ESPACIO[v] ?? v) : j === columnaDia ? etiquetaDia(v) : v;
  return (
    <>
      <TablaDatos etiqueta={`${tituloTipoCarga(tabla)} leídos del reporte`}>
        <CabeceraTabla compacta columnas={t.encabezados} />
        <tbody>
          {t.filas.slice(0, FILAS_VISIBLES).map((fila, i) => (
            <tr key={i} className="border-t border-saie-divider">
              {fila.map((v, j) => (
                <td key={j} className="px-3 py-2">
                  {v ? mostrar(v, j) : <span className="text-saie-muted">—</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TablaDatos>
      {t.filas.length > FILAS_VISIBLES && (
        <p className="m-0 mt-2 text-pequeno text-saie-muted">
          Se muestran las primeras {FILAS_VISIBLES} de {t.filas.length}.
        </p>
      )}
    </>
  );
};

export default AsistentePdfSum;
