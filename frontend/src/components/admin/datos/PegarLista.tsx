import React, { useId, useState } from 'react';
import { useAccion } from '../../../hooks/useAccion';
import { deshacerImportacion, pegarListaMatriculas } from '../../../services/importaciones';
import type { ListaMatriculasDTO } from '../../../types/admin';
import { formatearNombre } from '../../../utils/etiquetas';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { CLASE_AYUDA, CLASE_CAMPO_TEXTO, CLASE_ETIQUETA } from '../../ui/campos';

export interface PegarListaProps {
  seccionId: string;
  /** Se matriculó o se deshizo: la lista de alumnos y el listado de secciones se recargan. */
  onCambio: () => void;
  onCerrar: () => void;
  /**
   * Con un solo código se matricula directo, sin vista previa. Devuelve el error, o `null` si se
   * matriculó.
   */
  onUnCodigo: (codigo: string) => Promise<string | null>;
}

/** Las palabras de la lista: un código por línea, o separados por espacios o comas. */
const partesDe = (texto: string) => texto.split(/[\s,;]+/).filter(Boolean);

/**
 * §8.6 C — “Matricular”: uno o varios códigos (una columna copiada de cualquier lado). Con uno, se
 * matricula al instante. Con varios, primero muestra quiénes se matriculan, quiénes ya estaban y
 * qué códigos no existen; al confirmar, matricula por la importación de matrículas en modo
 * “Agregar” (nunca retira a nadie), queda en el historial y se puede deshacer.
 */
const textoMatriculados = (n: number) =>
  n === 1 ? 'Se matriculó a un alumno' : `Se matriculó a ${n} alumnos`;

export const PegarLista: React.FC<PegarListaProps> = ({
  seccionId,
  onCambio,
  onCerrar,
  onUnCodigo,
}) => {
  const idTexto = useId();
  const accion = useAccion();
  const [texto, setTexto] = useState('');
  const [vista, setVista] = useState<ListaMatriculasDTO | null>(null);
  const [guardado, setGuardado] = useState<ListaMatriculasDTO | null>(null);
  const [errorUno, setErrorUno] = useState<string | null>(null);
  const [enviandoUno, setEnviandoUno] = useState(false);
  const partes = partesDe(texto);
  const uno = partes.length === 1;

  const revisar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim()) return;
    if (uno) {
      setEnviandoUno(true);
      const error = await onUnCodigo(partes[0]);
      setEnviandoUno(false);
      setErrorUno(error);
      if (!error) setTexto('');
      return;
    }
    const r = await accion.ejecutar(() => pegarListaMatriculas(seccionId, texto, false), {
      avisarError: true,
    });
    if (r?.ok) setVista(r.valor);
  };

  const confirmar = async () => {
    const r = await accion.ejecutar(() => pegarListaMatriculas(seccionId, texto, true), {
      exito: (v) => `${textoMatriculados(v.seMatriculan.length)}.`,
    });
    if (r?.ok) {
      setGuardado(r.valor);
      setVista(null);
      setTexto('');
      onCambio();
    }
  };

  const deshacer = async () => {
    if (!guardado?.loteId) return;
    const loteId = guardado.loteId;
    const r = await accion.ejecutar(() => deshacerImportacion(loteId), {
      exito: 'Se deshizo la lista pegada.',
    });
    if (r?.ok) {
      setGuardado(null);
      onCambio();
    }
  };

  if (guardado) {
    return (
      <Aviso tono="exito" className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {textoMatriculados(guardado.seMatriculan.length)}. Queda en el historial de importaciones.
        </span>
        <span className="flex gap-2">
          {guardado.loteId && (
            <Boton variante="secundario" tamano="sm" onClick={() => void deshacer()}>
              Deshacer
            </Boton>
          )}
          <Boton variante="fantasma" tamano="sm" onClick={onCerrar}>
            Cerrar
          </Boton>
        </span>
      </Aviso>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-saie-canvas p-3">
      <form onSubmit={(e) => void revisar(e)} noValidate className="flex flex-col gap-2">
        <label htmlFor={idTexto} className={CLASE_ETIQUETA}>
          Códigos de los alumnos
        </label>
        <textarea
          id={idTexto}
          rows={3}
          // Se abre para escribir: el cursor ya está en el cuadro.
          autoFocus
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setVista(null);
            setErrorUno(null);
          }}
          aria-invalid={errorUno ? true : undefined}
          aria-describedby={`${idTexto}-ayuda`}
          placeholder={'20200001\n20200002'}
          className={CLASE_CAMPO_TEXTO}
        />
        <p
          id={`${idTexto}-ayuda`}
          className={errorUno ? 'm-0 text-sm text-saie-danger-strong' : CLASE_AYUDA}
        >
          {errorUno ??
            'Uno por línea; también puedes pegar una columna de una hoja o de un correo. Si un alumno aún no existe, créalo en Docentes y alumnos › Alumnos.'}
        </p>
        {!vista && (
          <div className="flex justify-end gap-2">
            <Boton variante="fantasma" tamano="sm" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton
              type="submit"
              tamano="sm"
              disabled={!texto.trim()}
              cargando={accion.cargando || enviandoUno}
              textoCargando={uno ? 'Matriculando…' : 'Revisando…'}
            >
              {partes.length > 1 ? `Revisar ${partes.length} códigos` : 'Matricular'}
            </Boton>
          </div>
        )}
      </form>

      {vista && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <ResumenLista titulo="Se matriculan" personas={vista.seMatriculan} />
          <ResumenLista titulo="Ya estaban matriculados" personas={vista.yaEstaban} />
          {vista.noExisten.length > 0 && (
            <Aviso tono="advertencia">
              {vista.noExisten.length === 1
                ? 'Un código no corresponde'
                : `${vista.noExisten.length} códigos no corresponden`}{' '}
              a ningún alumno ({vista.noExisten.join(', ')}). Créalos en Docentes y alumnos ›
              Alumnos y vuelve a pegarlos.
            </Aviso>
          )}
          {vista.invalidos.length > 0 && (
            <p className={CLASE_AYUDA}>
              Líneas sin un código de alumno, que se ignoran: {vista.invalidos.join(' · ')}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton variante="fantasma" tamano="sm" onClick={() => setVista(null)}>
              Corregir la lista
            </Boton>
            <Boton
              tamano="sm"
              disabled={vista.seMatriculan.length === 0}
              cargando={accion.cargando}
              textoCargando="Matriculando…"
              onClick={() => void confirmar()}
            >
              Matricular a {vista.seMatriculan.length}
            </Boton>
          </div>
        </div>
      )}
    </div>
  );
};

const ResumenLista: React.FC<{
  titulo: string;
  personas: { codigo: string; nombre: string }[];
}> = ({ titulo, personas }) => {
  if (personas.length === 0) return null;
  return (
    <details className="rounded-lg bg-white px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold text-saie-text">
        {titulo} ({personas.length})
      </summary>
      <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-sm">
        {personas.map((p) => (
          <li key={p.codigo}>
            <span className="saie-codigo">{p.codigo}</span> · {formatearNombre(p.nombre)}
          </li>
        ))}
      </ul>
    </details>
  );
};
