import React, { useCallback, useId, useState } from 'react';
import { useAuth } from '../../../context/useAuth';
import { useAccion } from '../../../hooks/useAccion';
import { useCarga } from '../../../hooks/useCarga';
import { useValorDiferido } from '../../../hooks/useValorDiferido';
import { obtenerDocentes, type DocenteParaAsignarDTO } from '../../../services/admin';
import { buscarCursos, crearCurso, crearSeccion } from '../../../services/datosAcademicos';
import type { SeccionAdminDTO, TipoEspacio } from '../../../types/admin';
import type { CursoDTO } from '../../../types/datosAcademicos';
import { formatearNombre } from '../../../utils/etiquetas';
import { aFranjas, validarFranjas, type FranjaEditable } from '../../../utils/franjasSeccion';
import CampoFormulario from '../CampoFormulario';
import EditorHorarioSeccion from '../EditorHorarioSeccion';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_FILTRO, CLASE_ETIQUETA } from '../../ui/campos';
import { CLASE_PIE_MODAL, Modal } from '../../ui/Modal';
import { Desplegable } from '../../ui/Desplegable';
import { EsqueletoCarga } from '../../ui/EstadosCarga';

export interface NuevaSeccionProps {
  /** Se llegó desde un acceso directo: el formulario ya aparece abierto. */
  abiertaAlInicio?: boolean;
  /** La sección se creó: la pantalla la muestra y avisa lo que haga falta revisar. */
  onCreada: (seccion: SeccionAdminDTO, advertencias: string[]) => void;
}

const TIPOS: { valor: TipoEspacio; etiqueta: string }[] = [
  { valor: 'AULA_TEORICA', etiqueta: 'Aula teórica' },
  { valor: 'LABORATORIO', etiqueta: 'Laboratorio' },
];

const CLASE_OPCION =
  'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-saie-divider bg-white px-3 text-left text-sm text-saie-text transition-colors hover:border-saie-primary hover:bg-saie-primary/10';

/** Busca y elige el curso; si no existe, se crea en el mismo paso con su código y nombre. */
const ElegirCurso: React.FC<{
  curso: CursoDTO | null;
  onElegir: (c: CursoDTO | null) => void;
  error?: string;
}> = ({ curso, onElegir, error }) => {
  const [texto, setTexto] = useState('');
  const [creando, setCreando] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const q = useValorDiferido(texto).trim();
  const accion = useAccion();
  const idBuscar = useId();
  const cargar = useCallback(() => buscarCursos(q), [q]);
  const { datos, cargando } = useCarga(cargar, {
    clave: `cursos:${q}`,
    habilitado: curso === null && q.length > 0,
  });

  if (curso) {
    return (
      <div className="flex flex-col gap-1">
        <span className={CLASE_ETIQUETA}>Curso</span>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-saie-divider bg-white px-4 py-2">
          <span className="text-sm">
            <strong>{formatearNombre(curso.nombre)}</strong>{' '}
            <span className="saie-codigo text-saie-muted">{curso.codigo}</span>
            <span className="block text-saie-muted">
              {curso.secciones === 1 ? '1 sección' : `${curso.secciones} secciones`} en el periodo
            </span>
          </span>
          <Boton variante="fantasma" tamano="sm" onClick={() => onElegir(null)}>
            Cambiar
          </Boton>
        </div>
      </div>
    );
  }

  const crear = async () => {
    const r = await accion.ejecutar(
      () => crearCurso({ codigo: codigo.trim(), nombre: nombre.trim() }),
      {
        exito: 'Se creó el curso.',
        avisarError: false,
      },
    );
    if (r?.ok) {
      setCreando(false);
      onElegir(r.valor);
    }
  };

  const resultados = datos?.items ?? [];

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={idBuscar} className={CLASE_ETIQUETA}>
        Curso
      </label>
      <input
        id={idBuscar}
        type="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Busca por código o nombre"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${idBuscar}-error` : undefined}
        className={CLASE_CAMPO_FILTRO}
      />
      {error && (
        <p id={`${idBuscar}-error`} className="m-0 text-sm text-saie-danger-strong">
          {error}
        </p>
      )}
      {q && cargando && !datos && <EsqueletoCarga texto="Buscando…" forma="filas" filas={2} />}
      {q && resultados.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Cursos encontrados">
          {resultados.slice(0, 8).map((c) => (
            <li key={c.id}>
              <button type="button" className={CLASE_OPCION} onClick={() => onElegir(c)}>
                <span>
                  {formatearNombre(c.nombre)}{' '}
                  <span className="saie-codigo text-saie-muted">{c.codigo}</span>
                </span>
                <span className="text-xs text-saie-muted">
                  {c.secciones === 1 ? '1 sección' : `${c.secciones} secciones`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q && datos && resultados.length === 0 && !creando && (
        <p className={CLASE_AYUDA}>Ningún curso coincide.</p>
      )}
      {!creando ? (
        <div>
          <Boton
            variante="fantasma"
            tamano="sm"
            onClick={() => {
              setCreando(true);
              if (/^[A-Za-z0-9]+$/.test(texto.trim())) setCodigo(texto.trim().toUpperCase());
              else setNombre(texto.trim());
            }}
          >
            El curso no existe: crearlo
          </Boton>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-saie-canvas p-3">
          <p className="m-0 text-sm font-semibold">Curso nuevo</p>
          {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
          <CampoFormulario
            compacto
            id="curso-codigo"
            etiqueta="Código del curso"
            valor={codigo}
            onCambio={setCodigo}
            obligatorio
            maxLength={20}
            ayuda="Como figura en el SUM: letras y dígitos, sin espacios."
          />
          <CampoFormulario
            compacto
            id="curso-nombre"
            etiqueta="Nombre del curso"
            valor={nombre}
            onCambio={setNombre}
            obligatorio
            maxLength={150}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Boton variante="cancelar" tamano="sm" onClick={() => setCreando(false)}>
              Cancelar
            </Boton>
            <Boton
              tamano="sm"
              onClick={() => void crear()}
              cargando={accion.cargando}
              textoCargando="Creando…"
              disabled={!codigo.trim() || !nombre.trim()}
            >
              Crear curso
            </Boton>
          </div>
        </div>
      )}
    </div>
  );
};

/** Busca y elige al docente (opcional), con cuántas secciones dicta ya. */
const ElegirDocente: React.FC<{
  docente: DocenteParaAsignarDTO | null;
  onElegir: (d: DocenteParaAsignarDTO | null) => void;
}> = ({ docente, onElegir }) => {
  const [texto, setTexto] = useState('');
  const q = useValorDiferido(texto).trim();
  const idBuscar = useId();
  const cargar = useCallback(() => obtenerDocentes(q), [q]);
  const { datos } = useCarga(cargar, {
    clave: `docentes-buscar:${q}`,
    habilitado: docente === null && q.length > 0,
  });

  if (docente) {
    return (
      <div className="flex flex-col gap-1">
        <span className={CLASE_ETIQUETA}>Docente</span>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-saie-divider bg-white px-4 py-2 text-sm">
          <span>
            <strong>{formatearNombre(docente.nombre)}</strong>{' '}
            <span className="saie-codigo text-saie-muted">{docente.codigoDocente}</span>
          </span>
          <Boton variante="fantasma" tamano="sm" onClick={() => onElegir(null)}>
            Quitar
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={idBuscar} className={CLASE_ETIQUETA}>
        Docente <span className="font-normal text-saie-muted">(opcional)</span>
      </label>
      <input
        id={idBuscar}
        type="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Busca por código o nombre"
        className={CLASE_CAMPO_FILTRO}
      />
      {q && datos && datos.length === 0 && <p className={CLASE_AYUDA}>Ningún docente coincide.</p>}
      {q && datos && datos.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Docentes encontrados">
          {datos.slice(0, 8).map((d) => (
            <li key={d.id}>
              <button type="button" className={CLASE_OPCION} onClick={() => onElegir(d)}>
                <span>
                  {formatearNombre(d.nombre)}{' '}
                  <span className="saie-codigo text-saie-muted">{d.codigoDocente}</span>
                </span>
                {d.seccionesQueDicta !== undefined && (
                  <span className="text-xs text-saie-muted">
                    dicta{' '}
                    {d.seccionesQueDicta === 1 ? '1 sección' : `${d.seccionesQueDicta} secciones`}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * DA-02: “Nueva sección” sin CSV. Curso (se busca o se crea), código de la sección, tipo de aula,
 * docente y horario. La sección nueva queda sin aula: se asigna con la próxima asignación o desde
 * su detalle. El software que exija un laboratorio se agrega después, editándola. Solo Coordinación.
 */
export const NuevaSeccion: React.FC<NuevaSeccionProps> = ({ onCreada, abiertaAlInicio }) => {
  const { sesion } = useAuth();
  const [abierto, setAbierto] = useState(Boolean(abiertaAlInicio));
  const [curso, setCurso] = useState<CursoDTO | null>(null);
  const [codigoSeccion, setCodigoSeccion] = useState('');
  const [tipo, setTipo] = useState<TipoEspacio>('AULA_TEORICA');
  const [docente, setDocente] = useState<DocenteParaAsignarDTO | null>(null);
  const [franjas, setFranjas] = useState<FranjaEditable[]>([]);
  const [intentado, setIntentado] = useState(false);
  const accion = useAccion();

  if (sesion?.rol !== 'COORDINACION_ACADEMICA') return null;

  const erroresFranjas = validarFranjas(franjas);
  const errorCurso = intentado && !curso ? 'Elige el curso o créalo.' : undefined;
  const errorCodigo =
    intentado && !codigoSeccion.trim() ? 'Escribe el código de la sección.' : undefined;
  const hayCambios =
    curso !== null || codigoSeccion !== '' || docente !== null || franjas.length > 0;

  const reiniciar = () => {
    setCurso(null);
    setCodigoSeccion('');
    setTipo('AULA_TEORICA');
    setDocente(null);
    setFranjas([]);
    setIntentado(false);
    accion.limpiarError();
  };

  const cerrar = () => {
    setAbierto(false);
    reiniciar();
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    if (!curso || !codigoSeccion.trim() || Object.keys(erroresFranjas).length > 0) return;
    const r = await accion.ejecutar(
      () =>
        crearSeccion({
          cursoId: curso.id,
          codigoSeccion: codigoSeccion.trim(),
          tipoEspacioRequerido: tipo,
          docenteId: docente?.id ?? null,
          horarios: aFranjas(franjas),
        }),
      { avisarError: false },
    );
    if (r?.ok) {
      cerrar();
      onCreada(r.valor.seccion, r.valor.advertencias);
    }
  };

  return (
    <>
      <Boton onClick={() => setAbierto(true)}>Nueva sección</Boton>
      <Modal
        abierto={abierto}
        onCerrar={cerrar}
        titulo="Nueva sección"
        subtitulo="Se crea en el periodo vigente, sin aula hasta la próxima asignación."
        hayCambios={hayCambios}
        tamano="formulario"
      >
        <form onSubmit={(e) => void guardar(e)} noValidate className="flex grow flex-col gap-4">
          {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
          <ElegirCurso curso={curso} onElegir={setCurso} error={errorCurso} />
          {/* El código es corto: comparte la fila con el tipo de aula. */}
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <CampoFormulario
              compacto
              id="seccion-codigo"
              etiqueta="Código de la sección"
              valor={codigoSeccion}
              onCambio={setCodigoSeccion}
              obligatorio
              maxLength={20}
              ayuda="Como en el SUM (ej. 1)."
              error={errorCodigo}
            />
            <div className="flex flex-col gap-1">
              <Desplegable
                etiqueta="Tipo de aula"
                valor={tipo}
                onCambiar={(v) => setTipo(v as TipoEspacio)}
                opciones={TIPOS}
                className="[&_button]:w-full"
              />
              {tipo === 'LABORATORIO' && (
                <p className={CLASE_AYUDA}>
                  El software que necesite se agrega después, al editar la sección.
                </p>
              )}
            </div>
          </div>
          <ElegirDocente docente={docente} onElegir={setDocente} />
          <EditorHorarioSeccion
            idBase="nueva-seccion"
            franjas={franjas}
            onCambiar={setFranjas}
            errores={intentado ? erroresFranjas : {}}
          />
          {/* T-13: al pie, a la derecha: “Cancelar” y luego el envío. */}
          <div className={`${CLASE_PIE_MODAL} mt-auto! flex flex-wrap justify-end gap-2`}>
            <Boton variante="cancelar" tamano="sm" onClick={cerrar} disabled={accion.cargando}>
              Cancelar
            </Boton>
            <Boton type="submit" tamano="sm" cargando={accion.cargando} textoCargando="Creando…">
              Crear sección
            </Boton>
          </div>
        </form>
      </Modal>
    </>
  );
};

export default NuevaSeccion;
