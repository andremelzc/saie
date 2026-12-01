import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PLANOS_SVG } from '../mapa2d/planos';
import Mapa2D from '../mapa2d/Mapa2D';
import { etiquetaDeProxima, minutosHastaSesion, ordenarPorProxima } from './clases';
import { leerOrigen, origenesDeRuta, type GrupoOrigen } from './origenes';
import { ORIGEN_ENTRADA, precalentarRutas, sinFraseBloque, type OrigenRuta } from './trazado';
import { useTrazado } from './useTrazado';
import BuscadorLugar, { type OpcionLugar } from './BuscadorLugar';
import type { RutaReferencia } from './tipos';
import VistaMapaRuta from './VistaMapaRuta';
import { Aviso } from '../ui/Aviso';
import { EstadoError } from '../ui/EstadoError';
import { ICONOS } from '../ui/iconos';
import { PARAMS_RUTA } from '../../config/rutas';
import { useCarga } from '../../hooks/useCarga';
import type { CursoMatriculadoDTO } from '../../types/horario';
import type { EspacioMapa2D } from '../mapa2d/etiquetas';
import { fechaActual } from '../../utils/horario';
import {
  formatearEspacios,
  formatearNombre,
  grupoYTipo,
  nombreEspacio,
} from '../../utils/etiquetas';

/** Valor de “desde dónde” que significa la entrada principal. */
const VALOR_ENTRADA = 'entrada';
const PREFIJO_CLASE = 'clase:';
const PREFIJO_LUGAR = 'lugar:';

const GRUPO_CLASES = 'Tus clases';
const GRUPO_FRECUENTES = 'Lugares frecuentes';

/** Lugares a los que se va sin tener clase: van primero entre los lugares. */
const CLASES_FRECUENTES = new Set(['biblioteca', 'comedor', 'auditorio']);
const NOMBRES_FRECUENTES = new Set(['Sala de profesores', 'Soporte técnico', 'Capilla', 'Tercio']);
/** No son un destino: se pasa por ellos. */
const NO_DESTINO = /^(Escalera|Ascensor)\b/;

const NOMBRE_PABELLON = { ANT: 'Pabellón antiguo', NUE: 'Pabellón nuevo' } as const;

interface LugarPlano {
  valor: string;
  figuraId: string;
  nombre: string;
  piso: number;
  /** “Pabellón antiguo · piso 1”. */
  donde: string;
  frecuente: boolean;
}

/** Todos los lugares del plano, con su ubicación escrita y si son de los frecuentes. */
function lugaresDelPlano(grupos: GrupoOrigen[]): LugarPlano[] {
  return grupos.flatMap((g) =>
    g.opciones.map((o) => {
      const pabellon = o.figuraId.slice(0, 3) as keyof typeof NOMBRE_PABELLON;
      const clase = o.figuraId.replace(/^(ANT|NUE)-/, '').replace(/-\d+[a-z]?$/, '');
      return {
        valor: o.id,
        figuraId: o.figuraId,
        nombre: o.nombre,
        piso: o.piso,
        donde: `${NOMBRE_PABELLON[pabellon] ?? 'Patio'} · piso ${o.piso}`,
        frecuente: CLASES_FRECUENTES.has(clase) || NOMBRES_FRECUENTES.has(o.nombre),
      };
    }),
  );
}

/** Una opción de lugar para los buscadores, en su grupo. */
const opcionDeLugar = (l: LugarPlano, prefijo: string, grupo: string): OpcionLugar => ({
  valor: `${prefijo}${l.valor}`,
  titulo: l.nombre,
  detalle: l.donde,
  grupo,
  pistas: l.figuraId,
});

/** Ruta hacia un lugar del plano: la arma el cliente, el servidor solo conoce las clases. */
function rutaALugar(l: LugarPlano, movilidadReducida: boolean): RutaReferencia {
  return {
    estado: 'DISPONIBLE',
    pabellon: l.donde.split(' · ')[0],
    pisoDestino: l.piso,
    tiempoEstimadoTotalSegundos: 0,
    movilidadReducida,
    tramos: [
      {
        orden: 1,
        tipo: 'ESPACIO_ASIGNADO',
        titulo: `Llegas a ${l.nombre}`,
        descripcion: `${l.nombre} · ${l.donde}.`,
        tiempoEstimadoSegundos: 0,
        esAccesible: true,
        espacioId: l.figuraId,
        identificador: l.nombre,
        piso: l.piso,
      },
    ],
  };
}

/** Ocupación sobre el plano (docente): cada espacio libre u ocupado, y qué pasa al tocar uno. */
export interface CapaOcupacion {
  espacios: EspacioMapa2D[];
  onElegirEspacio: (id: string) => void;
  /** Controles de la ocupación (p. ej. “Cuándo”), sobre el mapa. */
  controles?: React.ReactNode;
}

export interface PantallaMapaProps {
  /** Las clases de la persona; `null` mientras cargan. */
  cursos: CursoMatriculadoDTO[] | null;
  errorCursos: string | null;
  onReintentarCursos: () => void;
  /** La ruta hasta una clase. Debe ser estable (fuera del render o con `useCallback`). */
  pedirRuta: (curso: CursoMatriculadoDTO) => Promise<RutaReferencia>;
  movilidadReducida: boolean;
  ocupacion?: CapaOcupacion;
}

/**
 * Pantalla “Mapa” del alumno y del docente (Issues 3.18 a 3.20): el plano de la facultad y, sobre él, cómo
 * llegar. Primero se elige a dónde se va: por defecto la clase que toca ahora o la próxima, pero
 * también cualquier otra clase o cualquier lugar (biblioteca, comedor, un aula…). Luego, desde
 * dónde se sale: la entrada principal o cualquier lugar del plano. Las rutas a las clases las da
 * el servidor (`GET /api/v1/estudiante/ruta/:asignacionId`); a los demás lugares se arman aquí.
 * El recorrido sigue los pasillos de cada piso y es de referencia.
 */
export const PantallaMapa: React.FC<PantallaMapaProps> = ({
  cursos,
  errorCursos,
  onReintentarCursos,
  pedirRuta: pedirRutaDeCurso,
  movilidadReducida,
  ocupacion,
}) => {
  const [params, setParams] = useSearchParams();
  const [ahora] = useState(fechaActual);
  const conAula = useMemo(
    () =>
      ordenarPorProxima(
        (cursos ?? []).filter((c) => c.asignacionId),
        ahora,
      ),
    [cursos, ahora],
  );
  const lugares = useMemo(() => lugaresDelPlano(origenesDeRuta(PLANOS_SVG)), []);

  // --- Destino ----------------------------------------------------------------------------------
  const [destinoElegido, setDestinoElegido] = useState<string | null>(null);
  /** El enlace “Cómo llegar” trae el curso y la sección. */
  const delEnlace = conAula.find(
    (c) =>
      c.codigoCurso === params.get(PARAMS_RUTA.curso) &&
      c.codigoSeccion === params.get(PARAMS_RUTA.seccion),
  );
  const destino =
    destinoElegido ??
    (delEnlace ? `${PREFIJO_CLASE}${delEnlace.asignacionId}` : null) ??
    (conAula[0] ? `${PREFIJO_CLASE}${conAula[0].asignacionId}` : null);
  const asignacionId = destino?.startsWith(PREFIJO_CLASE)
    ? destino.slice(PREFIJO_CLASE.length)
    : null;
  const lugarDestino = destino?.startsWith(PREFIJO_LUGAR)
    ? (lugares.find((l) => l.valor === destino.slice(PREFIJO_LUGAR.length)) ?? null)
    : null;

  const elegirDestino = (valor: string) => {
    setDestinoElegido(valor);
    if (params.has(PARAMS_RUTA.curso)) setParams({}, { replace: true });
  };

  const opcionesDestino = useMemo<OpcionLugar[]>(() => {
    const clases = conAula.map((c: CursoMatriculadoDTO): OpcionLugar => {
      const enCurso = c.proximaSesion ? minutosHastaSesion(c.proximaSesion, ahora) === 0 : false;
      return {
        valor: `${PREFIJO_CLASE}${c.asignacionId}`,
        titulo: formatearNombre(c.nombreCurso),
        detalle: [grupoYTipo(c), formatearEspacios(c.espacios)].filter(Boolean).join(' · '),
        nota: c.proximaSesion
          ? enCurso
            ? 'Ahora'
            : etiquetaDeProxima(c.proximaSesion, ahora)
          : undefined,
        notaDestacada: enCurso,
        grupo: GRUPO_CLASES,
        pistas: `${c.codigoCurso} ${c.nombreCurso}`,
      };
    });
    const frecuentes = lugares
      .filter((l) => l.frecuente)
      .map((l) => opcionDeLugar(l, PREFIJO_LUGAR, GRUPO_FRECUENTES));
    const otros = lugares
      .filter((l) => !l.frecuente && !NO_DESTINO.test(l.nombre))
      .map((l) => opcionDeLugar(l, PREFIJO_LUGAR, 'Otros lugares'));
    return [...clases, ...frecuentes, ...otros];
  }, [conAula, lugares, ahora]);

  // --- Origen -----------------------------------------------------------------------------------
  const [desde, setDesde] = useState<string>(VALOR_ENTRADA);
  const origen: OrigenRuta = useMemo(
    () => (desde === VALOR_ENTRADA ? ORIGEN_ENTRADA : { tipo: 'espacio', ...leerOrigen(desde) }),
    [desde],
  );
  const opcionesOrigen = useMemo<OpcionLugar[]>(
    () => [
      {
        valor: VALOR_ENTRADA,
        titulo: 'Entrada principal',
        detalle: 'Pabellón antiguo · piso 1',
        grupo: 'Lo habitual',
        pistas: 'puerta calle',
      },
      ...lugares.filter((l) => l.frecuente).map((l) => opcionDeLugar(l, '', GRUPO_FRECUENTES)),
      ...lugares.filter((l) => !l.frecuente).map((l) => opcionDeLugar(l, '', 'Otros lugares')),
    ],
    [lugares],
  );

  // --- Ruta -------------------------------------------------------------------------------------
  const cursoDestino = conAula.find((c) => c.asignacionId === asignacionId) ?? null;
  const pedirRuta = useCallback(
    () => pedirRutaDeCurso(cursoDestino as CursoMatriculadoDTO),
    [pedirRutaDeCurso, cursoDestino],
  );
  const rutaCarga = useCarga(pedirRuta, {
    clave: `ruta:${asignacionId}`,
    habilitado: cursoDestino !== null,
  });
  // `useCarga` conserva lo anterior mientras llega lo nuevo (sirve en las listas). Aquí sería la
  // ruta de otra clase: solo vale la que corresponde a la clase elegida.
  const rutaDeClase =
    asignacionId &&
    rutaCarga.datos &&
    (rutaCarga.datos.asignacionId === undefined
      ? !rutaCarga.cargando
      : rutaCarga.datos.asignacionId === asignacionId)
      ? rutaCarga.datos
      : null;
  const rutaDeLugar = useMemo(
    () => (lugarDestino ? rutaALugar(lugarDestino, movilidadReducida) : null),
    [lugarDestino, movilidadReducida],
  );
  const rutaBase = rutaDeLugar ?? rutaDeClase;

  // ES-02: si la sección usa varios espacios, se va a uno solo. Por defecto el más cercano (lo
  // elige el trazado); la persona puede escoger otro, y el enlace “Cómo llegar” puede traerlo.
  const bloque = useMemo(
    () => rutaDeClase?.tramos.find((t) => (t.alternativas?.length ?? 0) > 1) ?? null,
    [rutaDeClase],
  );
  const [espacioElegido, setEspacioElegido] = useState<{ ruta: string; id: string } | null>(null);
  const idDelEnlace =
    destinoElegido === null
      ? bloque?.alternativas?.find((a) => a.identificador === params.get(PARAMS_RUTA.espacio))
          ?.espacioId
      : undefined;
  const idEspacio =
    (espacioElegido && espacioElegido.ruta === asignacionId ? espacioElegido.id : null) ??
    idDelEnlace ??
    null;
  const alternativa = bloque?.alternativas?.find((a) => a.espacioId === idEspacio) ?? null;
  const ruta = useMemo(() => {
    if (!rutaBase || !bloque || !alternativa) return rutaBase;
    return {
      ...rutaBase,
      tramos: rutaBase.tramos.map((t) =>
        t === bloque
          ? {
              ...t,
              ...alternativa,
              descripcion: sinFraseBloque(alternativa.descripcion),
              alternativas: undefined,
            }
          : t,
      ),
    };
  }, [rutaBase, bloque, alternativa]);

  // El recorrido se calcula después de pintar, para poder mostrar “Calculando…” mientras tanto.
  const { trazado, calculando } = useTrazado(ruta, PLANOS_SVG, origen);
  // Al abrir la pantalla se deja listo, en ratos libres, lo que la primera ruta tendría que calcular.
  useEffect(() => precalentarRutas(PLANOS_SVG), []);
  // Si dices que ya estás en el destino, no hay recorrido que dibujar.
  const yEstasAlli =
    desde !== VALOR_ENTRADA &&
    (rutaBase?.tramos ?? []).some(
      (t) =>
        t.tipo === 'ESPACIO_ASIGNADO' &&
        // ES-02: estar en cualquier espacio del bloque es haber llegado.
        [t, ...(t.alternativas ?? [])].some((d) => d.espacioId === leerOrigen(desde).id),
    );

  const cargandoClases = cursos === null && !errorCursos;

  const renderMapa = (): React.ReactNode => {
    if (cargandoClases) return <EsqueletoMapa texto="Cargando tus clases…" />;
    if (!destino) {
      return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Mapa2D
            espacios={ocupacion?.espacios ?? []}
            onSeleccionar={(id) => id && ocupacion?.onElegirEspacio(id)}
            estadosLeyenda={ocupacion ? ['DISPONIBLE', 'OCUPADO'] : undefined}
            planos={PLANOS_SVG}
            leyenda={Boolean(ocupacion)}
          />
          <Aviso tono="info">
            Elige arriba a dónde vas: una de tus clases o cualquier lugar de la facultad, y te
            mostramos el camino.
          </Aviso>
        </div>
      );
    }
    if (asignacionId && rutaCarga.error && !rutaDeClase) {
      return <EstadoError mensaje={rutaCarga.error} onReintentar={rutaCarga.recargar} />;
    }
    if (ruta && yEstasAlli) {
      return <Aviso tono="info">Ya estás ahí: no hay recorrido que mostrar.</Aviso>;
    }
    if (ruta && trazado && !calculando) {
      const alternativas = bloque?.alternativas?.filter((a) => a.espacioId) ?? [];
      // El espacio al que va la ruta: el elegido o, si no, el más cercano que eligió el trazado.
      const alQueVa = idEspacio ?? trazado.destinos[0] ?? null;
      return (
        <div className="flex flex-col gap-4">
          {alternativas.length > 1 && (
            <section
              aria-labelledby="titulo-cual-espacio"
              className="flex flex-col gap-2 rounded-2xl border border-saie-divider bg-white p-4"
            >
              <div>
                <h2 id="titulo-cual-espacio" className="m-0 text-sm font-semibold text-saie-text">
                  ¿A cuál vas?
                </h2>
                <p className="m-0 text-sm text-saie-muted">
                  Tu sección usa {alternativas.length}{' '}
                  {bloque?.tipoEspacio === 'AULA_TEORICA' ? 'aulas' : 'laboratorios'} y puedes
                  sentarte en cualquiera. Te llevamos solo al que elijas.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-labelledby="titulo-cual-espacio"
                className="flex flex-wrap gap-2"
              >
                {alternativas.map((a) => {
                  const activo = a.espacioId === alQueVa;
                  const masCerca = !idEspacio && a.espacioId === trazado.destinos[0];
                  return (
                    <button
                      key={a.espacioId}
                      type="button"
                      role="radio"
                      aria-checked={activo}
                      onClick={() =>
                        setEspacioElegido({
                          ruta: asignacionId as string,
                          id: a.espacioId as string,
                        })
                      }
                      className={`flex min-h-12 cursor-pointer flex-col items-start justify-center rounded-xl border px-3.5 py-1.5 text-left transition-colors ${
                        activo
                          ? 'border-saie-primary bg-saie-primary text-white'
                          : 'border-saie-divider bg-white text-saie-text hover:bg-saie-primary/5'
                      }`}
                    >
                      <span className="text-sm font-semibold">
                        {nombreEspacio(a.identificador ?? a.titulo)}
                      </span>
                      {masCerca && (
                        <span className={`text-xs ${activo ? 'text-white/85' : 'text-saie-muted'}`}>
                          El más cercano
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          <VistaMapaRuta
            ruta={ruta}
            origen={origen}
            trazado={trazado}
            espacios={ocupacion?.espacios}
            onElegirEspacio={ocupacion?.onElegirEspacio}
          />
        </div>
      );
    }
    return <EsqueletoMapa texto="Calculando la ruta…" />;
  };

  return (
    <>
      {errorCursos && cursos === null && (
        <EstadoError
          mensaje={`No pudimos cargar tus clases; igual puedes buscar cualquier lugar. ${errorCursos}`}
          onReintentar={onReintentarCursos}
        />
      )}
      <section
        aria-label="A dónde vas y desde dónde"
        className="grid gap-4 rounded-2xl border border-saie-divider bg-white p-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
      >
        <BuscadorLugar
          etiqueta="¿A dónde vas?"
          opciones={opcionesDestino}
          valor={destino}
          onCambiar={elegirDestino}
          placeholder="Tu curso, un aula, la biblioteca…"
          icono={ICONOS.mapa}
        />
        <BuscadorLugar
          etiqueta="¿Desde dónde sales?"
          opciones={opcionesOrigen}
          valor={desde}
          onCambiar={setDesde}
          placeholder="Ej.: 108, biblioteca, comedor"
          icono={ICONOS.ruta}
        />
      </section>
      {ocupacion?.controles}
      {renderMapa()}
    </>
  );
};

/**
 * Mientras llega o se calcula la ruta: la misma forma de la pantalla final (selector de vista,
 * plano con sus pisos, el resumen y los pasos), para que nada salte al aparecer.
 */
const EsqueletoMapa: React.FC<{ texto: string }> = ({ texto }) => (
  <div role="status" aria-busy="true" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
    <span className="sr-only">{texto}</span>
    <div aria-hidden="true" className="flex min-w-0 flex-col gap-3">
      <span className="saie-esqueleto block h-10 w-56 self-end rounded-xl" />
      <div className="flex flex-col gap-3 rounded-xl border border-saie-divider bg-white p-3">
        <div className="flex gap-2">
          {[0, 1, 2].map((i) => (
            <span key={i} className="saie-esqueleto block h-10 w-24 rounded-lg" />
          ))}
        </div>
        <span className="saie-esqueleto block h-[26rem] rounded-lg" />
      </div>
      <span className="saie-esqueleto block h-4 w-2/3 rounded" />
    </div>
    <div aria-hidden="true" className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-xl border border-saie-divider bg-white p-4">
        <span className="saie-esqueleto block h-5 w-24 rounded" />
        <span className="saie-esqueleto block h-4 w-40 rounded" />
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex gap-3 rounded-xl border border-saie-divider bg-white p-3">
          <span className="saie-esqueleto block h-7 w-7 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <span className="saie-esqueleto block h-4 w-3/5 rounded" />
            <span className="saie-esqueleto block h-3.5 w-4/5 rounded" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export default PantallaMapa;
