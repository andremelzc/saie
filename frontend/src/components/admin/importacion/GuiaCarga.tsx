import React from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../../config/rutas';
import { PLANTILLAS, descargarPlantilla } from '../../../config/plantillas';
import type { PlantillaCSV } from '../../../config/plantillas';
import { Acordeon } from '../../ui/Acordeon';
import { Boton } from '../../ui/Boton';

/**
 * Guía y plantillas de «Datos académicos». Explica el orden de carga, los dos modos (DA-01), el
 * historial con «Deshacer» (DA-05) y los formatos, una sola vez (A-04).
 */

const ERRORES_FRECUENTES = [
  {
    mensaje: 'No existe la sección … para el curso … en el periodo …',
    causa: 'Se cargaron horarios o matrículas antes que las secciones.',
    accion: 'Carga primero «Cursos y secciones» de ese periodo.',
  },
  {
    mensaje: 'El software no está registrado',
    causa: 'El nombre del software no existe en el catálogo.',
    accion: 'Pide a Jefatura que lo agregue al catálogo o corrige el nombre.',
  },
  {
    mensaje: 'La hora de inicio debe ser menor a la hora de fin',
    causa: 'Franja con las horas invertidas.',
    accion: 'Corrige la fila en la revisión o en el archivo.',
  },
  {
    mensaje: 'Correo electrónico inválido',
    causa: 'El correo está mal escrito, trae espacios o no es institucional.',
    accion: 'Corrige la fila en la revisión o en el archivo.',
  },
];

export const GuiaCarga: React.FC = () => (
  <div className="flex flex-col gap-6 text-cuerpo text-saie-text">
    <section>
      <h3 className="m-0 text-h3">1. Orden de carga</h3>
      <ol className="m-0 mt-2 list-decimal pl-5">
        <li>
          <strong>Cursos y secciones</strong>: los otros archivos buscan la sección por curso,
          sección y periodo.
        </li>
        <li>
          <strong>Horarios</strong>.
        </li>
        <li>
          <strong>Matrículas</strong>: se pueden volver a cargar durante todo el periodo.
        </li>
        <li>
          <strong>Docentes</strong>, cuando haga falta.
        </li>
      </ol>
      <p className="m-0 mt-2">
        Cada fila lleva su periodo (por ejemplo, 2026-2). Solo se carga en un periodo registrado en{' '}
        <Link
          to={RUTAS.periodosAdmin}
          className="text-saie-primary underline underline-offset-2 hover:decoration-2"
        >
          Periodos
        </Link>{' '}
        que no haya terminado. Cargar datos nunca cambia el periodo vigente.
      </p>
    </section>

    <section>
      <h3 className="m-0 text-h3">2. Agregar o sincronizar</h3>
      <ul className="m-0 mt-2 list-disc pl-5">
        <li>
          <strong>Agregar y actualizar</strong> (recomendado): lo que viene en el archivo se crea o
          se actualiza y lo demás queda como está. Un archivo con una sola sección o un solo alumno
          no cambia nada más.
        </li>
        <li>
          <strong>Sincronizar con el archivo</strong>: además, se retira lo que no viene (alumnos de
          cada sección del archivo, franjas de su horario o secciones de cada curso). Solo para
          cargas completas: la revisión lista lo que se retirará y hay que confirmarlo.
        </li>
      </ul>
    </section>

    <section>
      <h3 className="m-0 text-h3">3. Revisar, importar y deshacer</h3>
      <p className="m-0 mt-2">
        Antes de guardar, la revisión muestra cada fila como nueva, con cambios (antes → después),
        sin cambios o con errores. Las filas con errores se corrigen o se excluyen ahí mismo:
        mientras quede una, no se guarda nada. Cada importación queda en{' '}
        <strong>Importaciones</strong>, con sus errores y la opción de <strong>Deshacer</strong>{' '}
        mientras el periodo esté abierto.
      </p>
      <p className="m-0 mt-2">
        Al terminar puedes asignar las aulas del periodo, o dejarlo para cuando hayas cargado todo.
      </p>
    </section>

    <section>
      <h3 className="m-0 text-h3">4. Formatos</h3>
      <ul className="m-0 mt-2 list-disc pl-5">
        <li>
          CSV (separado por coma o punto y coma) o Excel (.xlsx), de hasta 10 MB y 20 000 filas.
          También se puede pegar una tabla copiada de Excel.
        </li>
        <li>
          Si las columnas no se llaman como en la plantilla, indicas cuál es cada dato; el sistema
          lo recuerda para el siguiente Excel.
        </li>
        <li>
          Horas de 24 horas (08:00); días de lunes a domingo; tipo de aula: teoría o laboratorio.
        </li>
        <li>Varios programas de una sección, separados por una barra vertical (|).</li>
      </ul>
    </section>

    <section>
      <h3 className="m-0 text-h3">5. Errores frecuentes</h3>
      <div className="mt-2 flex flex-col gap-3">
        {ERRORES_FRECUENTES.map((e) => (
          <div key={e.mensaje} className="rounded-lg border border-saie-divider bg-saie-canvas p-3">
            <p className="m-0 font-semibold">{e.mensaje}</p>
            <p className="m-0 mt-1 text-pequeno">
              <strong>Causa:</strong> {e.causa}
            </p>
            <p className="m-0 text-pequeno">
              <strong>Qué hacer:</strong> {e.accion}
            </p>
          </div>
        ))}
      </div>
    </section>
  </div>
);

const TarjetaPlantilla: React.FC<{ plantilla: PlantillaCSV }> = ({ plantilla }) => (
  <article className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-5 shadow-sm">
    <header className="flex flex-col gap-1">
      <h3 className="m-0 text-h3 text-saie-text">{plantilla.titulo}</h3>
      <p className="m-0 text-pequeno text-saie-muted">{plantilla.descripcion}</p>
    </header>
    <div>
      <Boton variante="secundario" tamano="sm" onClick={() => descargarPlantilla(plantilla)}>
        Descargar plantilla
      </Boton>
    </div>
    <Acordeon titulo={`Ver columnas (${plantilla.columnas.length})`}>
      <dl className="m-0 flex flex-col gap-3">
        {plantilla.columnas.map((columna) => (
          <div
            key={columna.nombre}
            className="rounded-lg border border-saie-divider bg-saie-canvas p-3"
          >
            <dt className="saie-codigo font-semibold text-saie-text">
              {columna.nombre}{' '}
              <span className="font-sans text-pequeno font-normal text-saie-muted">
                ({columna.obligatorio ? 'obligatoria' : 'opcional'})
              </span>
            </dt>
            <dd className="m-0 mt-1 text-pequeno text-saie-text">
              {columna.descripcion}
              <span className="mt-1 block saie-codigo text-saie-muted">
                Ejemplo: {columna.ejemplo}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </Acordeon>
  </article>
);

export const PlantillasCarga: React.FC = () => (
  <div className="flex flex-col gap-4">
    <p className="m-0 text-cuerpo text-saie-muted">
      Cada plantilla trae los nombres de columna que reconoce el sistema y una fila de ejemplo.
    </p>
    {PLANTILLAS.map((p) => (
      <TarjetaPlantilla key={p.tipo} plantilla={p} />
    ))}
  </div>
);
