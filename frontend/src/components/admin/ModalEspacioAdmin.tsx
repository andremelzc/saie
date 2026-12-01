import React, { useState } from 'react';
import { SalonNoDisponible } from './ClasesDeSalon';
import type { EspacioMapa2D } from '../mapa2d/etiquetas';
import { estadoDeEspacio } from '../mapa2d/etiquetas';
import type { EstadoOcupacion } from '../mapa3d/tipos';
import { BadgeEstado, type TonoBadge } from '../ui/BadgeEstado';
import { Boton } from '../ui/Boton';
import { BotonEnlace } from '../ui/BotonEnlace';
import { Modal } from '../ui/Modal';
import { RUTAS } from '../../config/rutas';
import type { EspacioAdminDTO } from '../../types/admin';
import { formatearEspacio, nombreEspacio } from '../../utils/etiquetas';
import { plural } from '../../utils/texto';
import { DatosClave, SeccionDetalle } from './detalle/PiezasDetalle';

const TONO: Record<EstadoOcupacion, TonoBadge> = {
  DISPONIBLE: 'exito',
  OCUPADO: 'peligro',
  ALERTA_ACTIVA: 'advertencia',
};

/**
 * Una alerta del motor en dos líneas: de qué sección es y qué le pasa. El motor la escribe como
 * “Accesibilidad en Aula 209: 202SW0804 sec. 1-LAB tiene alumnos … y quedó en el piso 2 porque …”.
 */
function partesAlerta(motivo: string): { titulo: string; texto: string } {
  const corte = motivo.indexOf(': ');
  const resto = corte >= 0 ? motivo.slice(corte + 2) : motivo;
  const tipo = corte >= 0 ? motivo.slice(0, corte).replace(/ en .*$/, '') : 'Alerta';
  const m = resto.match(/^(\S+) sec\. (\S+) (.+)$/);
  const frase = (t: string) =>
    `${t.charAt(0).toUpperCase()}${t.slice(1)}`
      .replace(/ y quedó /, '. Quedó ')
      .replace(/\.?$/, '.');
  if (!m) return { titulo: tipo, texto: frase(resto) };
  const [, curso, grupo, que] = m;
  const lab = /-LAB$/i.test(grupo);
  return {
    titulo: `${curso} · Grupo ${grupo.replace(/-LAB$/i, '')} · ${lab ? 'Laboratorio' : 'Teoría'}`,
    texto: frase(que),
  };
}

/**
 * La ficha de un espacio del plano para Coordinación y Jefatura, en un modal como la del docente:
 * si está libre u ocupado (y por qué clase), su ficha (aforo, PCs, contiguos), el software de un
 * laboratorio y, al pie, los accesos a lo que se hace con él.
 */
export const ModalEspacioAdmin: React.FC<{
  espacio: EspacioMapa2D | null;
  /** Los espacios del panel: completan lo que el plano no trae (software, PCs, contiguos). */
  espacios: EspacioAdminDTO[] | null;
  esJefatura: boolean;
  onCerrar: () => void;
  /**
   * Abierta desde la lista de Espacios (no desde el plano): sin el estado de la franja, con
   * “Ver en el plano” y la edición en la misma página.
   */
  desdeLista?: { onEditar: () => void };
}> = ({ espacio, espacios, esJefatura, onCerrar, desdeLista }) => {
  const [noDisponible, setNoDisponible] = useState(false);
  const datos = espacio ? (espacios?.find((e) => e.id === espacio.espacioId) ?? null) : null;
  const esLaboratorio = espacio?.tipo === 'LABORATORIO';
  const software = datos?.softwareInstalado ?? [];
  const fuera = datos?.pcsMalogradas ?? 0;
  const aforo = datos?.aforoNominal ?? espacio?.aforo;
  const contiguos = (datos?.contiguos ?? [])
    .map((id) => espacios?.find((e) => e.id === id))
    .filter((e): e is EspacioAdminDTO => Boolean(e))
    .map((e) => nombreEspacio(e.identificador));
  const editable = Boolean(datos && datos.camposEditables.length > 0);

  return (
    <>
      <Modal
        abierto={espacio !== null && !noDisponible}
        onCerrar={onCerrar}
        titulo={espacio ? nombreEspacio(espacio.nombre ?? espacio.id) : ''}
        subtitulo={
          espacio
            ? `${esLaboratorio ? 'Laboratorio' : 'Aula teórica'}${
                datos ? ` · ${datos.pabellon}, piso ${datos.piso}` : ''
              }`
            : undefined
        }
        tamano="formulario"
        sobreMapa={!desdeLista}
      >
        {espacio && (
          <div className="flex flex-col gap-5">
            {/* 1. Cómo está en la franja del plano y, si tiene clase o alertas, cuáles. Desde la
                lista no hay franja: el bloque solo aparece si está fuera de servicio. */}
            <div className="flex flex-col gap-1.5 empty:hidden">
              {!desdeLista && (
                <span className="self-start">
                  <BadgeEstado tono={TONO[espacio.estado]}>{estadoDeEspacio(espacio)}</BadgeEstado>
                </span>
              )}
              {/* Con alertas, una fila por cada una (no un párrafo corrido); si no, su clase. */}
              {espacio.alertas && espacio.alertas.length > 0 ? (
                <ul className="m-0 mt-1 flex list-none flex-col divide-y divide-saie-divider rounded-lg border border-saie-divider p-0 text-sm">
                  {espacio.alertas.map((motivo, i) => {
                    const { titulo, texto } = partesAlerta(motivo);
                    return (
                      <li key={`${i}-${titulo}`} className="flex flex-col gap-0.5 px-3 py-2">
                        <span className="font-semibold text-saie-text">{titulo}</span>
                        <span className="text-saie-muted">{texto}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                espacio.detalle && (
                  <p className="m-0 text-sm text-saie-text">
                    <span className="text-saie-muted">
                      {espacio.estado === 'ALERTA_ACTIVA' ? 'Alerta: ' : 'Clase: '}
                    </span>
                    {espacio.detalle}
                  </p>
                )
              )}
              {datos && !datos.habilitado && (
                <p className="m-0 text-sm font-semibold text-saie-danger-strong">
                  Fuera de servicio: no se le asignan clases.
                </p>
              )}
            </div>

            {/* 2. Sus datos, como ficha (el piso y el pabellón ya están en el encabezado). */}
            <DatosClave
              datos={[
                aforo !== undefined && {
                  etiqueta: 'Aforo',
                  valor: plural(aforo, 'lugar', 'lugares'),
                },
                esLaboratorio &&
                  datos &&
                  datos.pcsMalogradas !== null && {
                    etiqueta: 'PCs operativas',
                    valor: (
                      <span className={fuera > 0 ? 'font-semibold text-saie-warning-strong' : ''}>
                        {Math.max(0, datos.aforoNominal - fuera)} de {datos.aforoNominal}
                        {fuera > 0 && ` · ${plural(fuera, 'malograda', 'malogradas')}`}
                      </span>
                    ),
                  },
                contiguos.length > 0 && { etiqueta: 'Contiguo a', valor: contiguos.join(', ') },
                Boolean(datos?.descripcionUso) && { etiqueta: 'Uso', valor: datos!.descripcionUso },
              ]}
            />

            {/* 3. Lo que sirve para asignar un laboratorio: su software. */}
            {esLaboratorio && datos && (
              <SeccionDetalle
                titulo={`Software instalado (${plural(software.length, 'programa', 'programas')})`}
              >
                {software.length === 0 ? (
                  <p className="m-0 text-sm text-saie-muted">No hay programas registrados.</p>
                ) : (
                  <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                    {software.map((s) => (
                      <li
                        key={`${s.nombre}-${s.version ?? ''}`}
                        className="rounded-lg border border-saie-divider bg-white px-2.5 py-1 text-sm text-saie-text"
                      >
                        {s.nombre}
                        {s.version && <span className="text-saie-muted"> {s.version}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </SeccionDetalle>
            )}

            {/* 4. Los accesos a lo que se hace con este espacio. */}
            {datos && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-saie-divider pt-4">
                {desdeLista && (
                  <BotonEnlace
                    to={`${RUTAS.mapaAdmin}?espacio=${encodeURIComponent(datos.id)}&piso=${datos.piso}`}
                    variante="secundario"
                    tamano="sm"
                  >
                    Ver en el plano
                  </BotonEnlace>
                )}
                {espacio.estado === 'ALERTA_ACTIVA' && (
                  <BotonEnlace to={RUTAS.alertasAdmin} variante="secundario" tamano="sm">
                    Ver alertas
                  </BotonEnlace>
                )}
                {datos.habilitado && (
                  <Boton variante="secundario" tamano="sm" onClick={() => setNoDisponible(true)}>
                    No disponible un día
                  </Boton>
                )}
                {esJefatura && esLaboratorio && (
                  <BotonEnlace
                    to={`${RUTAS.laboratoriosAdmin}?editar=${encodeURIComponent(datos.id)}`}
                    variante="secundario"
                    tamano="sm"
                  >
                    Cambiar software o PCs
                  </BotonEnlace>
                )}
                {editable && desdeLista && (
                  <Boton tamano="sm" onClick={desdeLista.onEditar}>
                    Editar espacio
                  </Boton>
                )}
                {editable && !desdeLista && (
                  <BotonEnlace
                    to={`${RUTAS.espaciosAdmin}?espacio=${encodeURIComponent(datos.id)}&editar=1`}
                    variante="primario"
                    tamano="sm"
                  >
                    Editar espacio
                  </BotonEnlace>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        abierto={noDisponible && datos !== null}
        onCerrar={() => setNoDisponible(false)}
        titulo="No disponible un día"
        subtitulo={datos ? formatearEspacio(datos, 'largo') : undefined}
        tamano="formulario"
        sobreMapa={!desdeLista}
      >
        {datos && <SalonNoDisponible key={datos.id} espacioId={datos.id} />}
      </Modal>
    </>
  );
};

export default ModalEspacioAdmin;
