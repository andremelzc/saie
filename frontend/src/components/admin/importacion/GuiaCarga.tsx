import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../../config/rutas';
import { PLANTILLAS, descargarPlantilla } from '../../../config/plantillas';
import type { PlantillaCSV } from '../../../config/plantillas';
import { Acordeon } from '../../ui/Acordeon';
import { Boton } from '../../ui/Boton';
import { descargarPlantillaLibro } from '../../../services/importaciones';
import type { TipoImportacion } from '../../../types/admin';

/**
 * Guía y plantillas de “Datos académicos”. La guía responde, en este orden, lo que se pregunta
 * quien va a cargar: por dónde (y lo abre), en qué orden, si agregar o sincronizar, qué pasa antes
 * de guardar, cómo se escribe cada dato y qué hacer con los errores más comunes. Las plantillas
 * empiezan por el libro de carga y siguen con un CSV por tabla, en el orden en que se cargan.
 */

/** Lo que la guía puede abrir: el reporte del SUM, el libro de carga o el asistente de una tabla. */
export type ViaCarga = 'pdf-sum' | 'libro' | TipoImportacion;

const CLASE_TITULO = 'm-0 text-h3 font-semibold text-saie-text';
const CLASE_LISTA =
  'm-0 flex list-none flex-col divide-y divide-saie-divider rounded-xl border border-saie-divider bg-white p-0';
const CLASE_ENLACE = 'text-saie-primary underline underline-offset-2 hover:decoration-2';

const VIAS: {
  via: 'pdf-sum' | 'libro' | 'tabla';
  titulo: string;
  etiqueta?: string;
  texto: string;
  boton: string;
}[] = [
  {
    via: 'pdf-sum',
    titulo: 'Reportes del SUM (PDF)',
    etiqueta: 'Al inicio del semestre',
    texto:
      'El reporte de programación trae docentes, cursos, secciones y horarios. Al terminar, el mismo asistente pide el reporte de alumnos matriculados.',
    boton: 'Importar el reporte',
  },
  {
    via: 'libro',
    titulo: 'Libro de carga (Excel)',
    texto:
      'Las cuatro tablas en un solo archivo, una hoja por tabla. Para cuando los datos no salen del SUM o los preparas tú.',
    boton: 'Importar el libro',
  },
  {
    via: 'tabla',
    titulo: 'Una tabla por archivo (CSV o Excel)',
    texto:
      'Para corregir o completar una sola tabla durante el periodo: una rectificación de matrículas, un cambio de horario.',
    boton: '',
  },
];

const ORDEN = [
  { titulo: 'Docentes', porque: 'Cada sección busca a su docente.' },
  {
    titulo: 'Cursos y secciones',
    porque: 'Teoría y laboratorio, en filas aparte (1 y 1-LAB).',
  },
  { titulo: 'Horarios', porque: 'Buscan la sección por curso, sección y periodo.' },
  { titulo: 'Matrículas', porque: 'Igual. Se pueden volver a cargar todo el periodo.' },
];

const FORMATOS: [string, React.ReactNode][] = [
  [
    'Archivo',
    'CSV (separado por coma o punto y coma) o Excel .xlsx, hasta 10 MB y 20 000 filas. También se puede pegar una tabla copiada de Excel.',
  ],
  [
    'Columnas',
    'Si no se llaman como en la plantilla, indicas cuál es cada dato. Se recuerda para el siguiente Excel.',
  ],
  ['Periodo', <code className="saie-codigo">2026-2</code>],
  [
    'Laboratorio',
    <>
      El grupo con sufijo: <code className="saie-codigo">1-LAB</code>
    </>,
  ],
  [
    'Tipo de aula',
    <>
      <code className="saie-codigo">AULA_TEORICA</code> o{' '}
      <code className="saie-codigo">LABORATORIO</code>
    </>,
  ],
  [
    'Día',
    <>
      <code className="saie-codigo">LUNES</code> a <code className="saie-codigo">DOMINGO</code>, con
      o sin tilde
    </>,
  ],
  [
    'Hora',
    <>
      24 horas: <code className="saie-codigo">08:00</code>
    </>,
  ],
  [
    'Software',
    <>
      Del catálogo, separados por <code className="saie-codigo">|</code>
    </>,
  ],
  [
    'Sí o no',
    <>
      <code className="saie-codigo">true/false</code>, <code className="saie-codigo">1/0</code> o{' '}
      <code className="saie-codigo">si/no</code>
    </>,
  ],
  [
    'Correos',
    <>
      Institucionales: <code className="saie-codigo">@unmsm.edu.pe</code>
    </>,
  ],
];

const ERRORES_FRECUENTES = [
  {
    mensaje: 'No existe la sección … para el curso … en el periodo …',
    accion: 'Faltan las secciones: importa antes “Cursos y secciones” de ese periodo.',
  },
  {
    mensaje: 'El periodo no está registrado o ya terminó',
    accion: 'Regístralo en Periodos, o revisa que la columna diga el periodo correcto.',
  },
  {
    mensaje: 'El software no está registrado',
    accion: 'Corrige el nombre o pide a Jefatura que lo agregue al catálogo.',
  },
  {
    mensaje: 'La hora de inicio debe ser menor a la hora de fin',
    accion: 'Las horas están invertidas: corrígelas en la revisión o en el archivo.',
  },
  {
    mensaje: 'Correo electrónico inválido',
    accion: 'Tiene espacios, está mal escrito o no es @unmsm.edu.pe: corrígelo en la revisión.',
  },
];

export const GuiaCarga: React.FC<{
  /** Abre la vía elegida (cierra la guía). Sin ella, las vías no muestran botón. */
  onAbrir?: (via: ViaCarga) => void;
}> = ({ onAbrir }) => (
  <div className="flex flex-col gap-7 text-cuerpo text-saie-text">
    {/* 1. Por dónde: lo primero que se decide, y se abre desde aquí. */}
    <section className="flex flex-col gap-3">
      <h3 className={CLASE_TITULO}>Cómo cargar el periodo</h3>
      <ul className={CLASE_LISTA}>
        {VIAS.map((v) => (
          <li key={v.via} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex min-w-0 flex-1 basis-72 flex-col gap-0.5">
              <p className="m-0 flex flex-wrap items-baseline gap-x-2 font-semibold">
                {v.titulo}
                {v.etiqueta && (
                  <span className="rounded-full bg-saie-primary/10 px-2 py-0.5 text-pequeno font-semibold text-saie-primary">
                    {v.etiqueta}
                  </span>
                )}
              </p>
              <p className="m-0 text-pequeno text-saie-muted">{v.texto}</p>
            </div>
            {onAbrir && v.via !== 'tabla' && (
              <Boton
                variante="secundario"
                tamano="sm"
                onClick={() => onAbrir(v.via === 'libro' ? 'libro' : 'pdf-sum')}
              >
                {v.boton}
              </Boton>
            )}
            {/* Una tabla: un botón por cada una, en el orden de carga. */}
            {onAbrir && v.via === 'tabla' && (
              <div className="flex w-full flex-wrap gap-1.5">
                {PLANTILLAS.map((p) => (
                  <Boton
                    key={p.tipo}
                    variante="fantasma"
                    tamano="sm"
                    onClick={() => onAbrir(p.tipo)}
                  >
                    {p.titulo}
                  </Boton>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>

    {/* 2. En qué orden. */}
    <section className="flex flex-col gap-3">
      <h3 className={CLASE_TITULO}>En qué orden</h3>
      <ol className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {ORDEN.map((o, i) => (
          <li
            key={o.titulo}
            className="flex gap-3 rounded-xl border border-saie-divider bg-white p-3"
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-saie-primary text-pequeno font-bold text-white tabular-nums"
            >
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{o.titulo}</span>
              <span className="text-pequeno text-saie-muted">{o.porque}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 text-pequeno text-saie-muted">
        El reporte del SUM y el libro de carga ya siguen este orden. Cada fila lleva su periodo y
        solo se carga en uno registrado en{' '}
        <Link to={RUTAS.periodosAdmin} className={CLASE_ENLACE}>
          Periodos
        </Link>{' '}
        que no haya terminado. Cargar datos nunca cambia el periodo vigente.
      </p>
    </section>

    {/* 3. Agregar o sincronizar, lado a lado. */}
    <section className="flex flex-col gap-3">
      <h3 className={CLASE_TITULO}>Agregar o sincronizar</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-xl border border-saie-divider bg-white p-3">
          <p className="m-0 font-semibold">
            Agregar y actualizar{' '}
            <span className="text-pequeno font-normal text-saie-muted">(recomendado)</span>
          </p>
          <p className="m-0 text-pequeno text-saie-muted">
            Lo del archivo se crea o se actualiza; lo demás queda como está. Un archivo con un solo
            alumno no cambia nada más.
          </p>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border border-saie-divider bg-white p-3">
          <p className="m-0 font-semibold">Sincronizar con el archivo</p>
          <p className="m-0 text-pequeno text-saie-muted">
            Además, retira lo que no viene: alumnos de cada sección del archivo, franjas de su
            horario o secciones de cada curso. Solo para cargas completas; la revisión lista lo que
            se retira.
          </p>
        </div>
      </div>
    </section>

    {/* 4. Antes de guardar. */}
    <section className="flex flex-col gap-2">
      <h3 className={CLASE_TITULO}>Antes de guardar, y después</h3>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
        <li>
          La revisión marca cada fila como nueva, con cambios (antes → después), sin cambios o con
          errores.
        </li>
        <li>
          Las filas con error se corrigen o se excluyen ahí mismo. Mientras quede una, no se guarda
          nada.
        </li>
        <li>
          Cada importación queda en <strong>Importaciones</strong>, donde se puede{' '}
          <strong>deshacer</strong> mientras el periodo esté abierto.
        </li>
        <li>Las aulas se asignan al final, una sola vez, o cuando lo decidas.</li>
      </ul>
    </section>

    {/* 5. Cómo se escribe cada dato. */}
    <section className="flex flex-col gap-3">
      <h3 className={CLASE_TITULO}>Cómo se escribe cada dato</h3>
      <dl className="m-0 grid grid-cols-[minmax(6.5rem,auto)_1fr] overflow-hidden rounded-xl border border-saie-divider bg-white">
        {FORMATOS.map(([dato, valor], i) => (
          <React.Fragment key={dato}>
            <dt
              className={`px-3 py-2 font-semibold text-saie-text ${i > 0 ? 'border-t border-saie-divider' : ''}`}
            >
              {dato}
            </dt>
            <dd
              className={`m-0 px-3 py-2 text-saie-text ${i > 0 ? 'border-t border-saie-divider' : ''}`}
            >
              {valor}
            </dd>
          </React.Fragment>
        ))}
      </dl>
    </section>

    {/* 6. Errores frecuentes. */}
    <section className="flex flex-col gap-3">
      <h3 className={CLASE_TITULO}>Errores frecuentes</h3>
      <ul className={CLASE_LISTA}>
        {ERRORES_FRECUENTES.map((e) => (
          <li key={e.mensaje} className="flex flex-col gap-0.5 px-4 py-3">
            <p className="m-0 font-semibold">{e.mensaje}</p>
            <p className="m-0 text-pequeno text-saie-muted">{e.accion}</p>
          </li>
        ))}
      </ul>
    </section>
  </div>
);

// --- Plantillas ----------------------------------------------------------------------------------

/** Guarda un archivo que se descargó como `Blob`. */
function guardar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Revocar en el siguiente ciclo: algunos navegadores cancelan la descarga si se revoca antes.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** El libro de carga: las cuatro tablas en un Excel, una hoja por tabla. */
const TarjetaLibro: React.FC = () => {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function descargar() {
    setDescargando(true);
    setError(null);
    try {
      guardar(await descargarPlantillaLibro(), 'libro_de_carga_saie.xlsx');
    } catch {
      setError('No se pudo descargar la plantilla. Vuelve a intentarlo.');
    } finally {
      setDescargando(false);
    }
  }
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-saie-primary/30 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
          <h3 className={CLASE_TITULO}>Libro de carga (Excel)</h3>
          <p className="m-0 text-pequeno text-saie-muted">
            Todo en un archivo: una hoja por tabla, que se importan juntas y en orden. Trae una hoja
            de instrucciones y una fila de ejemplo en cada hoja.
          </p>
        </div>
        <Boton
          variante="primario"
          tamano="sm"
          onClick={() => void descargar()}
          cargando={descargando}
        >
          Descargar .xlsx
        </Boton>
      </div>
      <ol className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Hojas del libro">
        {PLANTILLAS.map((p, i) => (
          <li
            key={p.tipo}
            className="rounded-md border border-saie-divider bg-saie-canvas px-2 py-0.5 text-pequeno"
          >
            {i + 1}. {p.titulo}
          </li>
        ))}
      </ol>
      {error && <p className="m-0 text-pequeno text-saie-danger">{error}</p>}
    </article>
  );
};

/** Una plantilla CSV: qué es, sus columnas de un vistazo y el detalle de cada una. */
const FilaPlantilla: React.FC<{ plantilla: PlantillaCSV; numero: number }> = ({
  plantilla,
  numero,
}) => (
  <li className="flex flex-col gap-2 px-4 py-3">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-0.5">
        <p className="m-0 font-semibold text-saie-text">
          <span className="text-saie-muted tabular-nums">{numero}.</span> {plantilla.titulo}
        </p>
        <p className="m-0 text-pequeno text-saie-muted">{plantilla.descripcion}</p>
      </div>
      <Boton variante="secundario" tamano="sm" onClick={() => descargarPlantilla(plantilla)}>
        Descargar .csv
      </Boton>
    </div>
    {/* Las columnas de un vistazo: las obligatorias, marcadas. */}
    <ul
      className="m-0 flex list-none flex-wrap gap-1.5 p-0"
      aria-label={`Columnas de ${plantilla.titulo}`}
    >
      {plantilla.columnas.map((c) => (
        <li
          key={c.nombre}
          className={`saie-codigo rounded-md border px-1.5 py-0.5 text-pequeno ${
            c.obligatorio
              ? 'border-saie-text/30 font-semibold text-saie-text'
              : 'border-dashed border-saie-divider text-saie-muted'
          }`}
        >
          {c.nombre}
          {!c.obligatorio && <span className="sr-only"> (opcional)</span>}
        </li>
      ))}
    </ul>
    <Acordeon titulo="Qué va en cada columna">
      <table className="w-full border-collapse text-left text-pequeno">
        <thead>
          <tr className="text-saie-muted">
            <th className="py-1 pr-3 font-semibold">Columna</th>
            <th className="py-1 pr-3 font-semibold">Qué va</th>
            <th className="py-1 font-semibold">Ejemplo</th>
          </tr>
        </thead>
        <tbody>
          {plantilla.columnas.map((c) => (
            <tr key={c.nombre} className="border-t border-saie-divider align-top">
              <td className="py-1.5 pr-3">
                <span className="saie-codigo font-semibold text-saie-text">{c.nombre}</span>
                {!c.obligatorio && <span className="block text-saie-muted">opcional</span>}
              </td>
              <td className="py-1.5 pr-3 text-saie-text">{c.descripcion}</td>
              <td className="saie-codigo py-1.5 break-all text-saie-muted">{c.ejemplo || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Acordeon>
  </li>
);

export const PlantillasCarga: React.FC = () => (
  <div className="flex flex-col gap-6">
    <TarjetaLibro />
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className={CLASE_TITULO}>Una tabla por archivo (CSV)</h3>
        <p className="m-0 text-pequeno text-saie-muted">
          En el orden en que se cargan. Las columnas en negrita son obligatorias; las de borde
          punteado, opcionales.
        </p>
      </div>
      <ol className={CLASE_LISTA}>
        {PLANTILLAS.map((p, i) => (
          <FilaPlantilla key={p.tipo} plantilla={p} numero={i + 1} />
        ))}
      </ol>
    </section>
  </div>
);
