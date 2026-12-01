import { obtenerEscaladas, obtenerPedidosInstalacion } from './admin';
import { obtenerSoftwarePorInstalar } from './solicitudesSoftware';
import type { PedidoInstalacionDTO, SeccionEscaladaDTO } from '../types/admin';
import {
  describirMotivoEscalamiento,
  rotuloSeccion,
  softwareFaltanteDeMotivo,
} from '../utils/admin';

type PorInstalar = Awaited<ReturnType<typeof obtenerSoftwarePorInstalar>>[number];

/** Todo lo que Jefatura tiene pendiente de instalar para una misma sección. */
export interface SeccionSinSoftware {
  /** Id de la sección. */
  id: string;
  titulo: string;
  codigoCurso: string;
  /** Programas que faltan, sin repetir. */
  falta: string[];
  /** Una línea para las listas: qué falta y por qué está aquí. */
  resumen: string;
  /** Pedidos de instalación de Coordinación para la sección (uno por laboratorio). */
  pedidos: PedidoInstalacionDTO[];
  /** La sección sin aula por falta de software, si lo está. */
  escalada: SeccionEscaladaDTO | null;
  /** Programas aprobados para la sección que ningún laboratorio tiene. */
  aprobados: PorInstalar[];
}

/**
 * Junta las tres fuentes (pedidos de Coordinación, secciones en revisión por software y programas
 * aprobados sin instalar) en una fila por sección: así la cifra coincide con lo que se ve.
 */
export async function cargarSeccionesSinSoftware(): Promise<SeccionSinSoftware[]> {
  const [pedidos, escaladas, aprobados] = await Promise.all([
    obtenerPedidosInstalacion(),
    obtenerEscaladas(),
    obtenerSoftwarePorInstalar(),
  ]);
  const filas = new Map<string, SeccionSinSoftware>();
  const fila = (id: string, titulo: string, codigoCurso: string) => {
    let actual = filas.get(id);
    if (!actual) {
      actual = {
        id,
        titulo,
        codigoCurso,
        falta: [],
        resumen: '',
        pedidos: [],
        escalada: null,
        aprobados: [],
      };
      filas.set(id, actual);
    }
    return actual;
  };
  const sumar = (f: SeccionSinSoftware, nombres: string[]) => {
    for (const n of nombres) if (!f.falta.includes(n)) f.falta.push(n);
  };

  for (const p of pedidos) {
    const f = fila(
      p.seccion.id,
      rotuloSeccion({ ...p.seccion, tipoEspacioRequerido: 'LABORATORIO' }),
      p.seccion.codigoCurso,
    );
    f.pedidos.push(p);
    sumar(
      f,
      p.software.filter((s) => !s.instalado).map((s) => s.nombre),
    );
  }
  for (const s of escaladas.secciones) {
    const software =
      describirMotivoEscalamiento(s.motivoEscalamiento).codigo === 'SOFTWARE_FALTANTE';
    if (!software && !filas.has(s.seccion.id)) continue;
    const f = fila(s.seccion.id, rotuloSeccion(s.seccion), s.seccion.codigoCurso);
    f.escalada = s;
    if (f.falta.length === 0) sumar(f, softwareFaltanteDeMotivo(s.motivoEscalamiento));
  }
  for (const a of aprobados) {
    const f = fila(
      a.seccion.id,
      rotuloSeccion({ ...a.seccion, tipoEspacioRequerido: 'LABORATORIO' }),
      a.seccion.codigoCurso,
    );
    f.aprobados.push(a);
    sumar(f, [a.software]);
  }

  return [...filas.values()].map((f) => ({
    ...f,
    resumen: `Falta ${f.falta.join(', ') || 'software requerido'}${
      f.escalada || f.pedidos.some((p) => p.seccion.enRevision)
        ? ' · sin aula'
        : ' · conserva su aula'
    }`,
  }));
}
