import React, { useEffect, useMemo, useState } from 'react';
import { CLASE_PIE_ASISTENTE, Modal } from '../../ui/Modal';
import { Desplegable } from '../../ui/Desplegable';
import { CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../../ui/campos';
import { ZonaArchivo } from './ZonaArchivo';
import { Boton } from '../../ui/Boton';
import { Aviso } from '../../ui/Aviso';
import { EsqueletoCarga } from '../../ui/EstadosCarga';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { SelectorSegmentado } from '../../ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../ui/idsPestanas';
import { TablaDatos, CabeceraTabla } from '../../ui/TablaDatos';
import CredencialesIniciales from '../CredencialesIniciales';
import { useAccion } from '../../../hooks/useAccion';
import { leerArchivoCsv } from '../../../utils/archivoCsv';
import { textoAvanceImportacion } from '../../../utils/admin';
import { plural } from '../../../utils/texto';
import { ETIQUETA_MODO, descargarErroresCsv, tituloTipoCarga } from '../../../utils/importacion';
import { explicarErrorDeFila } from '../../../utils/erroresImportacion';
import { PLANTILLAS, descargarPlantilla } from '../../../config/plantillas';
import {
  esArchivoExcel,
  importarTabla,
  leerTablaImportacion,
  obtenerVistaPreviaTabla,
} from '../../../services/importaciones';
import type {
  EnvioImportacion,
  EstadoFilaVistaPrevia,
  FilaVistaPreviaDTO,
  ModoImportacion,
  OrigenImportacion,
  ResultadoImportacionDTO,
  TablaImportacionDTO,
  TipoImportacion,
  VistaPreviaImportacionDTO,
} from '../../../types/admin';

/**
 * §8.5 (auditoría): asistente de importación en tres pasos, igual para todos los tipos y para CSV,
 * Excel o una tabla pegada.
 *
 * 1. Archivo: se elige el archivo, qué columna es cada dato (§8.6 B) y el modo (DA-01).
 * 2. Revisar cambios: cada fila clasificada (nuevas, con cambios con su antes → después, sin
 *    cambios, con errores y, en “Sincronizar”, lo que se retira). Las filas con errores se corrigen
 *    o se excluyen aquí mismo, sin volver a editar el archivo.
 * 3. Confirmar: el resumen y “Importar”. El resultado queda en Importaciones, con “Deshacer”.
 *
 * A-04: la ayuda del formato se dice una sola vez, aquí.
 */

type Paso = 'archivo' | 'revisar' | 'confirmar' | 'resultado';
type Pestana = EstadoFilaVistaPrevia | 'se-retiran';

const TAMANO_MAXIMO = 10 * 1024 * 1024;

const DESCRIPCION_SINCRONIZAR: Record<TipoImportacion, string> = {
  matriculas:
    'Además, en cada sección del archivo se retira a los alumnos que no figuran en él. Solo para cargas completas.',
  'cursos-secciones':
    'Además, las secciones de cada curso del archivo que no figuran en él pasan a inactivas y liberan su aula.',
  horarios:
    'Además, el horario de cada sección del archivo queda como en el archivo: se quitan las franjas que no figuran.',
  docentes: '',
};

const ETIQUETA_PESTANA: Record<Pestana, string> = {
  nueva: 'Nuevas',
  'con-cambios': 'Con cambios',
  'sin-cambios': 'Sin cambios',
  'con-errores': 'Con errores',
  'se-retiran': 'Se retiran',
};

const PASOS: { id: Exclude<Paso, 'resultado'>; titulo: string }[] = [
  { id: 'archivo', titulo: 'Archivo' },
  { id: 'revisar', titulo: 'Revisar cambios' },
  { id: 'confirmar', titulo: 'Confirmar' },
];

/** Cuántas filas se pintan por pestaña: el resto se resume (un archivo puede tener miles). */
const FILAS_VISIBLES = 200;

export const Pasos: React.FC<{ actual: Paso }> = ({ actual }) => {
  const indice = actual === 'resultado' ? PASOS.length : PASOS.findIndex((p) => p.id === actual);
  return (
    <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Pasos de la importación">
      {PASOS.map((p, i) => (
        <li
          key={p.id}
          aria-current={i === indice ? 'step' : undefined}
          className={`flex items-center gap-2 rounded-full px-3 py-1 text-pequeno ${
            i === indice
              ? 'bg-saie-primary text-white'
              : i < indice
                ? 'bg-saie-success-soft text-saie-success-strong'
                : 'bg-saie-canvas text-saie-muted'
          }`}
        >
          <span aria-hidden="true">{i + 1}</span> {p.titulo}
        </li>
      ))}
    </ol>
  );
};

/**
 * Un dato que cambia, dicho en palabras: si antes no había nada, el dato “se completa”; si el
 * archivo lo deja vacío, “se quita”; si no, el valor anterior en gris y el nuevo resaltado.
 */
const CambioDeCampo: React.FC<{ cambio: FilaVistaPreviaDTO['cambios'][number] }> = ({
  cambio: { campo, antes, despues },
}) => (
  <li className="flex flex-wrap items-baseline gap-x-1.5">
    <span className="text-saie-muted">{campo}:</span>
    {antes === null || antes === '' ? (
      <>
        <strong className="font-semibold text-saie-text">{despues}</strong>
        <span className="text-pequeno text-saie-success-strong">se completa</span>
      </>
    ) : despues === null || despues === '' ? (
      <>
        <span className="text-saie-muted">{antes}</span>
        <span className="text-pequeno text-saie-danger-strong">se quita</span>
      </>
    ) : (
      <>
        <span className="text-saie-muted">{antes}</span>
        <span aria-hidden="true" className="text-saie-muted">
          →
        </span>
        <span className="sr-only">pasa a</span>
        <strong className="font-semibold text-saie-text">{despues}</strong>
      </>
    )}
  </li>
);

function textoAsignacion(asignacion: NonNullable<ResultadoImportacionDTO['asignacion']>): string {
  const r = asignacion.resumen;
  if (!asignacion.disparada || !r) return `No se asignaron aulas: ${asignacion.motivo ?? ''}`;
  return `Aulas asignadas: ${plural(r.asignadas, 'sección con aula nueva', 'secciones con aula nueva')}, ${plural(r.mantenidas, 'conserva la suya', 'conservan la suya')} y ${plural(r.escaladas, 'queda en revisión', 'quedan en revisión')}.`;
}

export const AsistenteImportacion: React.FC<{
  tipo: TipoImportacion | null;
  /** Periodo vigente: valor por omisión de la columna “Periodo” si el archivo no la trae. */
  periodoVigente: string | null;
  onCerrar: () => void;
  /** La importación terminó (con o sin errores): la pantalla recarga estado e historial. */
  onImportado: () => void;
  onVerHistorial: () => void;
  onDeshacer: (loteId: string) => void;
}> = ({ tipo, periodoVigente, onCerrar, onImportado, onVerHistorial, onDeshacer }) => {
  const [hayCambios, setHayCambios] = useState(false);
  return (
    <Modal
      abierto={tipo !== null}
      onCerrar={onCerrar}
      titulo={tipo ? `Importar ${tituloTipoCarga(tipo).toLowerCase()}` : 'Importar'}
      tamano="lg"
      hayCambios={hayCambios}
    >
      {/* La clave reinicia el asistente cada vez que se abre para otro tipo. */}
      {tipo && (
        <ContenidoAsistente
          key={tipo}
          tipo={tipo}
          periodoVigente={periodoVigente}
          onCerrar={onCerrar}
          onImportado={onImportado}
          onVerHistorial={onVerHistorial}
          onDeshacer={onDeshacer}
          onCambios={setHayCambios}
        />
      )}
    </Modal>
  );
};

/**
 * DA-04: una tabla que ya se leyó en el servidor (el reporte del SUM). El asistente arranca con
 * ella y sigue igual: columnas, vista previa, validadores, historial y “Deshacer”.
 */
export interface TablaYaLeida {
  tabla: TablaImportacionDTO;
  origen: OrigenImportacion;
  nombreArchivo: string;
}

export const ContenidoAsistente: React.FC<{
  tipo: TipoImportacion;
  periodoVigente: string | null;
  onCerrar: () => void;
  onImportado: () => void;
  onVerHistorial: () => void;
  onDeshacer: (loteId: string) => void;
  inicial?: TablaYaLeida;
  /** Si al terminar se asignan las aulas (por omisión, sí). */
  asignarPorOmision?: boolean;
  /** Texto del botón que cierra el resultado (por omisión, “Listo”). */
  textoListo?: string;
  /** Hay un archivo leído sin importar: cerrar pide confirmación. */
  onCambios?: (hay: boolean) => void;
  /** Una acción más del pie, junto a “Atrás” (p. ej. omitir la tabla). */
  accionExtra?: React.ReactNode;
  /**
   * Lo que se muestra en “Archivo” en lugar de “Filas leídas de …” (p. ej. el PDF de matriculados,
   * con su resumen y lo que hay que confirmar).
   */
  archivoLeido?: React.ReactNode;
}> = ({
  tipo,
  periodoVigente,
  onCerrar,
  onImportado,
  onVerHistorial,
  onDeshacer,
  inicial,
  asignarPorOmision = true,
  textoListo = 'Listo',
  onCambios,
  accionExtra,
  archivoLeido,
}) => {
  const { ejecutar, cargando } = useAccion();
  const [paso, setPaso] = useState<Paso>('archivo');
  const [error, setError] = useState<string | null>(null);

  // Paso 1
  const [archivo, setArchivo] = useState<File | null>(null);
  const [pegando, setPegando] = useState(false);
  const [textoPegado, setTextoPegado] = useState('');
  const [origen, setOrigen] = useState<OrigenImportacion>(inicial?.origen ?? 'csv');
  const [tabla, setTabla] = useState<TablaImportacionDTO | null>(inicial?.tabla ?? null);
  const [filas, setFilas] = useState<string[][]>(inicial?.tabla.filas ?? []);
  const [columnas, setColumnas] = useState<Record<string, string>>(
    inicial?.tabla.columnasSugeridas ?? {},
  );
  const [periodoFijo, setPeriodoFijo] = useState(periodoVigente ?? '');
  const [modo, setModo] = useState<ModoImportacion>('agregar');

  // Paso 2
  const [vista, setVista] = useState<VistaPreviaImportacionDTO | null>(null);
  const [excluidas, setExcluidas] = useState<Set<number>>(new Set());
  const [enviadas, setEnviadas] = useState<number[]>([]);
  const [corrigiendo, setCorrigiendo] = useState<number | null>(null);
  const [revisionVieja, setRevisionVieja] = useState(false);
  const [pestana, setPestana] = useState<Pestana>('nueva');
  const [retirosConfirmados, setRetirosConfirmados] = useState(false);

  // Paso 3
  const [asignar, setAsignar] = useState(asignarPorOmision);
  const [avance, setAvance] = useState<{ procesadas: number; total: number } | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacionDTO | null>(null);

  const sinImportar = tabla !== null && paso !== 'resultado';
  useEffect(() => {
    onCambios?.(sinImportar);
  }, [onCambios, sinImportar]);

  const plantilla = PLANTILLAS.find((p) => p.tipo === tipo);
  const campoPeriodo = tabla?.campos.find((c) => c.campo === 'periodo');
  const faltanRequeridos =
    tabla?.campos.filter((c) => c.requerido && !columnas[c.campo]).map((c) => c.etiqueta) ?? [];
  const faltaPeriodo = Boolean(campoPeriodo && !columnas.periodo && !periodoFijo.trim());
  // Si el archivo sigue la plantilla (o viene del PDF o del libro), cada dato ya está en su
  // columna: no hay nada que preguntar y el emparejamiento queda plegado.
  const comparable = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s*\(opcional\)$/, '');
  const columnasUsadas = new Set(Object.values(columnas));
  const todoCoincide =
    tabla !== null &&
    faltanRequeridos.length === 0 &&
    tabla.campos.every(
      (c) => !columnas[c.campo] || comparable(columnas[c.campo]) === comparable(c.etiqueta),
    ) &&
    // Una columna sin usar podría ser un dato opcional con otro nombre.
    (tabla.encabezados.every((e) => columnasUsadas.has(e)) ||
      tabla.campos.every((c) => columnas[c.campo]));
  const [verColumnas, setVerColumnas] = useState(false);
  const mostrarColumnas = !todoCoincide || verColumnas;

  async function leer(contenido: File | string, hoja?: string) {
    setError(null);
    const salida = await ejecutar(
      async () => {
        const esExcel = typeof contenido !== 'string' && esArchivoExcel(contenido);
        const cuerpo =
          typeof contenido === 'string' || esExcel ? contenido : await leerArchivoCsv(contenido);
        return {
          tabla: await leerTablaImportacion(tipo, cuerpo, hoja),
          origen: (typeof contenido === 'string'
            ? 'texto'
            : esExcel
              ? 'xlsx'
              : 'csv') as OrigenImportacion,
        };
      },
      { avisarError: false },
    );
    if (!salida) return;
    if (!salida.ok) {
      setError(salida.error);
      return;
    }
    const leida = salida.valor.tabla;
    if (leida.filas.length === 0) {
      setError('El archivo no tiene filas de datos debajo de los nombres de las columnas.');
      setTabla(null);
      return;
    }
    setTabla(leida);
    setFilas(leida.filas);
    setColumnas(leida.columnasSugeridas);
    setOrigen(salida.valor.origen);
    setExcluidas(new Set());
    setVista(null);
  }

  function elegirArchivo(nuevo: File | null) {
    setTabla(null);
    setError(null);
    setArchivo(nuevo);
    if (!nuevo) return;
    const nombre = nuevo.name.toLowerCase();
    if (!nombre.endsWith('.csv') && !nombre.endsWith('.xlsx') && !nombre.endsWith('.txt')) {
      setError('El archivo debe ser un CSV (.csv) o un Excel (.xlsx).');
      return;
    }
    if (nuevo.size > TAMANO_MAXIMO) {
      setError('El archivo no puede superar 10 MB.');
      return;
    }
    void leer(nuevo);
  }

  function construirEnvio(incluidas: number[]): EnvioImportacion {
    return {
      tabla: { encabezados: tabla!.encabezados, filas: incluidas.map((i) => filas[i]) },
      columnas,
      ...(campoPeriodo && !columnas.periodo && periodoFijo.trim()
        ? { valoresFijos: { periodo: periodoFijo.trim() } }
        : {}),
      modo,
      origen,
      nombreArchivo: archivo?.name ?? inicial?.nombreArchivo ?? null,
    };
  }

  const incluidas = useMemo(
    () => filas.map((_, i) => i).filter((i) => !excluidas.has(i)),
    [filas, excluidas],
  );

  async function revisar() {
    if (!tabla) return;
    setError(null);
    const lista = incluidas;
    if (lista.length === 0) {
      setError('Excluiste todas las filas: no queda nada que importar.');
      return;
    }
    const salida = await ejecutar(() => obtenerVistaPreviaTabla(tipo, construirEnvio(lista)), {
      avisarError: false,
    });
    if (!salida) return;
    if (!salida.ok) {
      setError(salida.error);
      return;
    }
    const v = salida.valor;
    setVista(v);
    setEnviadas(lista);
    setRevisionVieja(false);
    setCorrigiendo(null);
    setRetirosConfirmados(false);
    const c = v.conteos;
    const orden: [Pestana, number][] = c
      ? [
          ['con-errores', c.conErrores],
          ['con-cambios', c.conCambios],
          ['se-retiran', c.seRetiran],
          ['nueva', c.nuevas],
          ['sin-cambios', c.sinCambios],
        ]
      : [];
    setPestana(orden.find(([, n]) => n > 0)?.[0] ?? 'nueva');
    setPaso('revisar');
  }

  async function importar() {
    if (!tabla) return;
    setError(null);
    setAvance(null);
    const salida = await ejecutar(
      () =>
        importarTabla(
          tipo,
          construirEnvio(enviadas),
          (procesadas, total) => setAvance({ procesadas, total }),
          tipo !== 'docentes' && asignar,
        ),
      { avisarError: false },
    );
    setAvance(null);
    if (!salida) return;
    if (!salida.ok) {
      setError(salida.error);
      return;
    }
    setResultado(salida.valor);
    setPaso('resultado');
    onImportado();
  }

  /** La línea original de la hoja de la fila `n` de la vista previa (excluir corre la numeración). */
  const indiceOriginal = (fila: number) => enviadas[fila - 2];
  const lineaOriginal = (fila: number) => (indiceOriginal(fila) ?? fila - 2) + 2;
  const conLineaOriginal = (texto: string) =>
    texto.replace(/^Fila (\d+)/, (_, n: string) => `Fila ${lineaOriginal(Number(n))}`);

  function alternarExclusion(indice: number) {
    setExcluidas((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(indice)) nuevo.delete(indice);
      else nuevo.add(indice);
      return nuevo;
    });
    setRevisionVieja(true);
  }

  function corregirCelda(indice: number, columna: number, valor: string) {
    setFilas((prev) =>
      prev.map((fila, i) =>
        i === indice ? fila.map((v, j) => (j === columna ? valor : v)) : fila,
      ),
    );
    setRevisionVieja(true);
  }

  const conteos = vista?.conteos;
  const filasDePestana: FilaVistaPreviaDTO[] =
    vista?.filas?.filter((f) => pestana !== 'se-retiran' && f.estado === pestana) ?? [];
  const erroresPendientes = (conteos?.conErrores ?? 0) > 0;
  const hayRetiros = (conteos?.seRetiran ?? 0) > 0;

  const hayCambiosGuardados =
    (conteos?.nuevas ?? 0) + (conteos?.conCambios ?? 0) + (conteos?.seRetiran ?? 0) > 0;

  /** Una fila que no se pudo interpretar se muestra con sus valores, no como “Fila 3”. */
  const claveVisible = (f: FilaVistaPreviaDTO) => {
    const indice = indiceOriginal(f.fila);
    if (!f.clave.startsWith('Fila ') || indice === undefined) return f.clave;
    return (filas[indice] ?? []).filter((v) => v !== '').join(' · ') || f.clave;
  };

  // ---------------------------------------------------------------------------------------------
  if (paso === 'resultado' && resultado) {
    return (
      <div className="flex grow flex-col gap-4">
        <Pasos actual="resultado" />
        {resultado.exitosa ? (
          <Aviso tono="exito">
            <strong>Importación guardada. </strong>
            {plural(resultado.filasRecibidas, 'fila importada', 'filas importadas')} en modo “
            {ETIQUETA_MODO[resultado.modo ?? modo]}”.
          </Aviso>
        ) : resultado.parcial ? (
          <Aviso tono="error">
            <strong>Se guardó solo una parte. </strong>
            La importación falló a medias y las filas anteriores al error sí quedaron guardadas.
            Descarga los errores para corregirlos o deshaz esta importación.
          </Aviso>
        ) : (
          <Aviso tono="error">
            <strong>No se guardó ninguna fila. </strong>
            Los datos cambiaron mientras revisabas: vuelve a revisar el archivo.
          </Aviso>
        )}
        {resultado.asignacion && (
          <p className="m-0 text-cuerpo text-saie-text">
            {resultado.asignacion.disparada || asignar
              ? textoAsignacion(resultado.asignacion)
              : 'No se asignaron aulas. Puedes hacerlo desde el estado del periodo cuando termines de cargar.'}
          </p>
        )}
        {resultado.advertencias && resultado.advertencias.length > 0 && (
          <Aviso tono="info">
            <ul className="m-0 list-disc pl-5">
              {resultado.advertencias.slice(0, 10).map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Aviso>
        )}
        {resultado.errores.length > 0 && (
          <Boton
            variante="secundario"
            tamano="sm"
            onClick={() => descargarErroresCsv(tipo, resultado.errores)}
          >
            Descargar errores (CSV)
          </Boton>
        )}
        {resultado.clavesIniciales && resultado.clavesIniciales.length > 0 && (
          <CredencialesIniciales credenciales={resultado.clavesIniciales} />
        )}
        <div className={CLASE_PIE_ASISTENTE}>
          <div>
            {(resultado.exitosa || resultado.parcial) &&
              resultado.loteId &&
              hayCambiosGuardados && (
                <Boton variante="fantasma" onClick={() => onDeshacer(resultado.loteId!)}>
                  Deshacer esta importación
                </Boton>
              )}
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <Boton variante="cancelar" onClick={onVerHistorial}>
              Ver en Importaciones
            </Boton>
            <Boton onClick={onCerrar}>{textoListo}</Boton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex grow flex-col gap-4">
      <Pasos actual={paso} />
      {error && <Aviso tono="error">{error}</Aviso>}

      {paso === 'archivo' && (
        <>
          {inicial && archivoLeido ? (
            archivoLeido
          ) : inicial ? (
            <p className="m-0 text-cuerpo text-saie-text">
              Filas leídas de <strong>{inicial.nombreArchivo}</strong>.
              {todoCoincide ? '' : ' Revisa qué columna es cada dato y continúa.'}
            </p>
          ) : (
            <section aria-label="Archivo" className="flex flex-col gap-3">
              {pegando ? (
                <label className="flex flex-col gap-1">
                  <span className={CLASE_ETIQUETA}>
                    Pega la tabla copiada de Excel, con los títulos
                  </span>
                  <textarea
                    className={`${CLASE_CAMPO_FILTRO} h-40! py-2 saie-codigo text-xs!`}
                    value={textoPegado}
                    onChange={(e) => setTextoPegado(e.target.value)}
                  />
                </label>
              ) : (
                <ZonaArchivo
                  texto={archivo ? archivo.name : 'Arrastra el archivo o elígelo'}
                  // A-04: la ayuda del formato aparece una sola vez.
                  ayuda="Archivos .csv o .xlsx de hasta 10 MB, con los nombres de las columnas en la primera fila. Si no coinciden con la plantilla, indicas cuál es cada dato."
                  accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  elegido={archivo !== null && tabla !== null}
                  onElegir={elegirArchivo}
                />
              )}
              <div className="flex flex-wrap justify-center gap-2">
                {pegando ? (
                  <>
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      disabled={!textoPegado.trim()}
                      cargando={cargando}
                      onClick={() => {
                        setArchivo(null);
                        void leer(textoPegado);
                      }}
                    >
                      Leer la tabla pegada
                    </Boton>
                    <Boton variante="fantasma" tamano="sm" onClick={() => setPegando(false)}>
                      Subir un archivo
                    </Boton>
                  </>
                ) : (
                  <Boton variante="fantasma" tamano="sm" onClick={() => setPegando(true)}>
                    Pegar desde Excel
                  </Boton>
                )}
                {plantilla && (
                  <Boton
                    variante="fantasma"
                    tamano="sm"
                    onClick={() => descargarPlantilla(plantilla)}
                  >
                    Descargar plantilla
                  </Boton>
                )}
              </div>
              {cargando && !tabla && (
                <EsqueletoCarga texto="Leyendo el archivo…" forma="formulario" />
              )}
            </section>
          )}

          {tabla && (
            <section aria-labelledby="paso-columnas" className="flex flex-col gap-3">
              <h3 id="paso-columnas" className="m-0 text-sm font-bold text-saie-text">
                {mostrarColumnas ? 'Qué columna es cada dato' : 'Columnas'}
              </h3>
              <p className="m-0 flex flex-wrap items-center gap-x-2 text-pequeno text-saie-muted">
                {plural(filas.length, 'fila leída', 'filas leídas')}
                {mostrarColumnas
                  ? tabla.columnasRecordadas
                    ? ' · se usa la correspondencia de la última vez.'
                    : '.'
                  : ' · cada dato está en la columna de su nombre.'}
                {todoCoincide && (
                  <Boton
                    variante="fantasma"
                    tamano="sm"
                    aria-expanded={verColumnas}
                    onClick={() => setVerColumnas((v) => !v)}
                  >
                    {verColumnas ? 'Ocultar columnas' : 'Cambiar columnas'}
                  </Boton>
                )}
              </p>
              {tabla.hojas.length > 1 && archivo && (
                <Desplegable
                  etiqueta="Hoja"
                  className="max-w-xs"
                  valor={tabla.hoja ?? ''}
                  onCambiar={(hoja) => void leer(archivo, hoja)}
                  opciones={tabla.hojas.map((h) => ({ valor: h, etiqueta: h }))}
                />
              )}
              {mostrarColumnas && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {tabla.campos.map((c) => (
                    <Desplegable
                      key={c.campo}
                      etiqueta={`${c.etiqueta}${c.requerido ? '' : ' (opcional)'}`}
                      valor={columnas[c.campo] ?? ''}
                      invalido={c.requerido && !columnas[c.campo]}
                      onCambiar={(valor) =>
                        setColumnas((prev) => {
                          const nuevo = { ...prev };
                          if (valor) nuevo[c.campo] = valor;
                          else delete nuevo[c.campo];
                          return nuevo;
                        })
                      }
                      opciones={[
                        { valor: '', etiqueta: 'No viene en el archivo' },
                        ...tabla.encabezados.map((e) => ({ valor: e, etiqueta: e })),
                      ]}
                    />
                  ))}
                </div>
              )}
              {campoPeriodo && !columnas.periodo && (
                <label className="flex max-w-xs flex-col gap-1">
                  <span className={CLASE_ETIQUETA}>Periodo de todas las filas</span>
                  <input
                    className={CLASE_CAMPO_FILTRO}
                    value={periodoFijo}
                    placeholder="2026-2"
                    onChange={(e) => setPeriodoFijo(e.target.value)}
                  />
                </label>
              )}
              {tipo === 'matriculas' && (!columnas.nombre || !columnas.correo) && (
                <p className="m-0 text-pequeno text-saie-muted">
                  Sin columna de nombre o correo se usan los que ya tiene cada alumno. Un alumno
                  nuevo necesita ambos.
                </p>
              )}
            </section>
          )}

          {tabla && (
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 text-sm font-bold text-saie-text">
                Cómo aplicar el archivo
              </legend>
              <label className="flex cursor-pointer gap-3 rounded-xl border border-saie-divider p-3 text-sm transition-colors hover:border-saie-primary has-checked:border-saie-primary has-checked:bg-saie-primary/5">
                <input
                  type="radio"
                  name="modo"
                  className="mt-0.5 h-4 w-4 accent-saie-primary"
                  checked={modo === 'agregar'}
                  onChange={() => setModo('agregar')}
                />
                <span>
                  <span className="font-semibold">Agregar y actualizar</span> (recomendado)
                  <span className="block text-pequeno text-saie-muted">
                    Lo que viene se crea o se actualiza. No se quita nada de lo que ya existe.
                  </span>
                </span>
              </label>
              {tipo !== 'docentes' && (
                <label className="flex cursor-pointer gap-3 rounded-xl border border-saie-divider p-3 text-sm transition-colors hover:border-saie-primary has-checked:border-saie-primary has-checked:bg-saie-primary/5">
                  <input
                    type="radio"
                    name="modo"
                    className="mt-0.5 h-4 w-4 accent-saie-primary"
                    checked={modo === 'sincronizar'}
                    onChange={() => setModo('sincronizar')}
                  />
                  <span>
                    <span className="font-semibold">Sincronizar con el archivo</span>
                    <span className="block text-pequeno text-saie-muted">
                      {DESCRIPCION_SINCRONIZAR[tipo]}
                    </span>
                  </span>
                </label>
              )}
            </fieldset>
          )}

          <div className={CLASE_PIE_ASISTENTE}>
            <div>{accionExtra}</div>
            <Boton
              claseContenedor="ml-auto items-end!"
              onClick={() => void revisar()}
              disabled={!tabla || faltanRequeridos.length > 0 || faltaPeriodo}
              cargando={cargando}
              textoCargando="Revisando…"
              motivoDeshabilitado={
                !tabla
                  ? 'Elige un archivo para continuar.'
                  : faltanRequeridos.length > 0
                    ? `Indica la columna de: ${faltanRequeridos.join(', ')}.`
                    : faltaPeriodo
                      ? 'Indica el periodo de las filas.'
                      : undefined
              }
            >
              Revisar cambios
            </Boton>
          </div>
        </>
      )}

      {paso === 'revisar' && vista && conteos && (
        <>
          <p className="m-0 text-cuerpo text-saie-text">
            Modo: <strong>{ETIQUETA_MODO[modo]}</strong> ·{' '}
            {plural(enviadas.length, 'fila', 'filas')}
            {excluidas.size > 0 && ` · ${plural(excluidas.size, 'excluida', 'excluidas')}`}
          </p>
          {vista.advertencias.length > 0 && (
            <Aviso tono="info">
              <strong>Revisa estos avisos antes de seguir:</strong>
              <ul className="m-0 mt-1 max-h-40 list-disc overflow-y-auto pl-5">
                {vista.advertencias.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
          <SelectorSegmentado<Pestana>
            opciones={(
              [
                ['nueva', conteos.nuevas],
                ['con-cambios', conteos.conCambios],
                ['sin-cambios', conteos.sinCambios],
                ['con-errores', conteos.conErrores],
                ...(modo === 'sincronizar' ? [['se-retiran', conteos.seRetiran] as const] : []),
              ] as [Pestana, number][]
            ).map(([valor, n]) => ({ valor, etiqueta: `${ETIQUETA_PESTANA[valor]} (${n})` }))}
            valor={pestana}
            onCambiar={setPestana}
            etiquetaGrupo="Filas por tipo de cambio"
            idBase="revision-importacion"
            subrayado
          />
          <div
            role="tabpanel"
            id={idPanelPestana('revision-importacion', pestana)}
            aria-labelledby={idPestana('revision-importacion', pestana)}
            className="flex flex-col gap-3"
          >
            {pestana === 'se-retiran' ? (
              <>
                {(vista.seRetiran ?? []).length === 0 ? (
                  <p className="m-0 text-cuerpo text-saie-muted">No se retira nada.</p>
                ) : (
                  <>
                    <ul className="m-0 flex max-h-72 list-disc flex-col gap-0.5 overflow-y-auto pl-5 text-cuerpo">
                      {(vista.seRetiran ?? []).map((r) => (
                        <li key={r.clave}>{r.descripcion}</li>
                      ))}
                    </ul>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-saie-primary"
                        checked={retirosConfirmados}
                        onChange={(e) => setRetirosConfirmados(e.target.checked)}
                      />
                      Confirmo que se retiren estos {conteos.seRetiran} datos
                    </label>
                  </>
                )}
              </>
            ) : filasDePestana.length === 0 ? (
              <p className="m-0 text-cuerpo text-saie-muted">No hay filas en esta pestaña.</p>
            ) : (
              // Sin desplazamiento propio: ya se desplaza el modal (un solo scroll).
              <TablaDatos
                etiqueta={`Filas: ${ETIQUETA_PESTANA[pestana]}`}
                className="lg:max-h-none! lg:overflow-y-visible!"
              >
                <CabeceraTabla
                  compacta
                  columnas={[
                    'Fila',
                    'Dato',
                    pestana === 'con-errores' ? 'Problema' : 'Cambios',
                    '',
                  ]}
                />
                <tbody>
                  {filasDePestana.slice(0, FILAS_VISIBLES).map((f) => {
                    const indice = indiceOriginal(f.fila);
                    const excluida = indice !== undefined && excluidas.has(indice);
                    return (
                      <React.Fragment key={f.fila}>
                        <tr className="border-t border-saie-divider align-top">
                          <td className="px-3 py-2 text-saie-muted">{lineaOriginal(f.fila)}</td>
                          <td className="px-3 py-2 font-semibold text-saie-text">
                            {claveVisible(f)}
                          </td>
                          <td className="px-3 py-2">
                            {f.errores ? (
                              <ul className="m-0 list-none p-0 text-saie-danger-strong">
                                {f.errores.map((e) => (
                                  <li key={e}>{explicarErrorDeFila(conLineaOriginal(e))}</li>
                                ))}
                              </ul>
                            ) : f.cambios.length > 0 ? (
                              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                                {f.cambios.map((c) => (
                                  <CambioDeCampo key={c.campo} cambio={c} />
                                ))}
                              </ul>
                            ) : (
                              <span className="text-saie-muted">
                                {f.estado === 'nueva' ? 'Se crea' : 'Igual que en SAIE'}
                              </span>
                            )}
                            {f.necesitaReasignacion && (
                              <BadgeEstado tono="advertencia" className="mt-1">
                                Necesitará reasignación
                              </BadgeEstado>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {/* Cualquier fila se puede retocar aquí (una tilde, un nombre); las
                                que tienen errores, además, se pueden dejar fuera. */}
                            {indice !== undefined && (
                              <div className="flex flex-wrap justify-end gap-1">
                                <Boton
                                  variante="fantasma"
                                  tamano="sm"
                                  aria-expanded={corrigiendo === indice}
                                  onClick={() =>
                                    setCorrigiendo(corrigiendo === indice ? null : indice)
                                  }
                                  disabled={excluida}
                                >
                                  {corrigiendo === indice
                                    ? 'Listo'
                                    : pestana === 'con-errores'
                                      ? 'Corregir'
                                      : 'Editar'}
                                </Boton>
                                {pestana === 'con-errores' && (
                                  <Boton
                                    variante="fantasma"
                                    tamano="sm"
                                    onClick={() => alternarExclusion(indice)}
                                  >
                                    {excluida ? 'Incluir' : 'Excluir'}
                                  </Boton>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                        {corrigiendo === indice && indice !== undefined && tabla && (
                          <tr className="bg-saie-canvas">
                            <td colSpan={4} className="px-3 py-3">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {tabla.campos
                                  .filter((c) => columnas[c.campo])
                                  .map((c) => {
                                    const col = tabla.encabezados.indexOf(columnas[c.campo]);
                                    return (
                                      <label key={c.campo} className="flex flex-col gap-1">
                                        <span className="text-pequeno font-semibold">
                                          {c.etiqueta}
                                        </span>
                                        <input
                                          className={CLASE_CAMPO_FILTRO}
                                          value={filas[indice][col] ?? ''}
                                          onChange={(e) =>
                                            corregirCelda(indice, col, e.target.value)
                                          }
                                        />
                                      </label>
                                    );
                                  })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </TablaDatos>
            )}
            {filasDePestana.length > FILAS_VISIBLES && (
              <p className="m-0 text-pequeno text-saie-muted">
                Se muestran las primeras {FILAS_VISIBLES} de {filasDePestana.length}.
              </p>
            )}
            {pestana === 'con-errores' && vista.errores.length > 0 && (
              <div>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  onClick={() => descargarErroresCsv(tipo, vista.errores.map(conLineaOriginal))}
                >
                  Descargar errores (CSV)
                </Boton>
              </div>
            )}
          </div>

          {revisionVieja && (
            <Aviso tono="advertencia">
              Editaste o excluiste filas: vuelve a revisar para ver cómo quedan.
            </Aviso>
          )}
          <div className={CLASE_PIE_ASISTENTE}>
            <div className="flex flex-wrap gap-2">
              <Boton variante="cancelar" onClick={() => setPaso('archivo')}>
                Atrás
              </Boton>
              {accionExtra}
            </div>
            {revisionVieja ? (
              <Boton onClick={() => void revisar()} cargando={cargando} textoCargando="Revisando…">
                Volver a revisar
              </Boton>
            ) : (
              <Boton
                claseContenedor="ml-auto items-end!"
                onClick={() => setPaso('confirmar')}
                disabled={erroresPendientes || (hayRetiros && !retirosConfirmados)}
                motivoDeshabilitado={
                  erroresPendientes
                    ? 'Corrige o excluye las filas con errores.'
                    : hayRetiros && !retirosConfirmados
                      ? 'Confirma en “Se retiran” lo que se quitará.'
                      : undefined
                }
              >
                Continuar
              </Boton>
            )}
          </div>
        </>
      )}

      {paso === 'confirmar' && conteos && (
        <>
          <p className="m-0 text-sm text-saie-text">
            Se {conteos.nuevas === 1 ? 'creará' : 'crearán'} <strong>{conteos.nuevas}</strong>, se{' '}
            {conteos.conCambios === 1 ? 'actualizará' : 'actualizarán'}{' '}
            <strong>{conteos.conCambios}</strong>
            {conteos.seRetiran > 0 && (
              <>
                , se {conteos.seRetiran === 1 ? 'retirará' : 'retirarán'}{' '}
                <strong>{conteos.seRetiran}</strong>
              </>
            )}
            {excluidas.size > 0 && (
              <>
                {' '}
                y se {excluidas.size === 1 ? 'excluye' : 'excluyen'}{' '}
                <strong>{excluidas.size}</strong>
              </>
            )}
            .
          </p>
          {/* IM-04: la asignación del periodo se anuncia antes de importar. */}
          {tipo !== 'docentes' && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-saie-canvas p-3">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 accent-saie-primary"
                checked={asignar}
                onChange={(e) => setAsignar(e.target.checked)}
              />
              <span>
                Asignar las aulas del periodo al terminar
                <span className="block text-pequeno text-saie-muted">
                  {asignar
                    ? 'Si el periodo vigente ya tiene secciones, horarios y matrículas. Docentes y alumnos verán los cambios.'
                    : 'Podrás asignarlas después desde el estado del periodo.'}
                </span>
              </span>
            </label>
          )}
          <p role="status" className={cargando ? 'm-0 text-pequeno text-saie-muted' : 'sr-only'}>
            {cargando ? textoAvanceImportacion(avance) : ''}
          </p>
          <div className={CLASE_PIE_ASISTENTE}>
            <div className="flex flex-wrap gap-2">
              <Boton variante="cancelar" onClick={() => setPaso('revisar')} disabled={cargando}>
                Atrás
              </Boton>
              {accionExtra}
            </div>
            <Boton
              variante={conteos.seRetiran > 0 ? 'peligro' : 'primario'}
              onClick={() => void importar()}
              cargando={cargando}
              textoCargando="Importando…"
            >
              Importar
            </Boton>
          </div>
        </>
      )}
    </div>
  );
};

export default AsistenteImportacion;
