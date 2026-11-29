import React from 'react';
import { Link } from 'react-router-dom';
import { RUTAS } from '../../../config/rutas';
import type { EstadoPeriodoDTO } from '../../../types/admin';
import { Boton } from '../../ui/Boton';
import { BadgeEstado } from '../../ui/BadgeEstado';
import { Aviso } from '../../ui/Aviso';
import { formatearFechaCorta } from '../../../utils/fechas';
import { plural } from '../../../utils/texto';
import { enlaceDeAviso, resumirLote, tituloTipoCarga } from '../../../utils/importacion';

/**
 * A-02 / A-03 / A-05 (auditoría): «Estado del periodo». Reemplaza las cuatro tarjetas de carga.
 * Las cifras salen de la base (vengan del seed, de un archivo o de un alta a mano), cada aviso
 * lleva a la lista que muestra lo que falta y, cuando nada bloquea, termina en «Asignar aulas».
 */
export const PanelEstadoPeriodo: React.FC<{
  estado: EstadoPeriodoDTO | null;
  cargando: boolean;
  error: string | null;
  onReintentar: () => void;
  onVerHistorial: () => void;
  onAsignar: () => void;
  asignando: boolean;
}> = ({ estado, cargando, error, onReintentar, onVerHistorial, onAsignar, asignando }) => {
  if (error && !estado) {
    return (
      <Aviso tono="error">
        No se pudo consultar el estado del periodo. {error}{' '}
        <button type="button" className="font-semibold underline" onClick={onReintentar}>
          Reintentar
        </button>
      </Aviso>
    );
  }
  if (!estado) {
    return (
      <section
        aria-busy={cargando}
        className="rounded-xl border border-saie-divider bg-white p-5 text-saie-muted"
      >
        Consultando el estado del periodo…
      </section>
    );
  }

  const { conteos, avisos } = estado;
  const bloqueos = avisos.filter((a) => a.bloquea);
  const cifras: { texto: string; ok: boolean }[] = [
    { texto: plural(conteos.cursos, 'curso', 'cursos'), ok: conteos.cursos > 0 },
    { texto: plural(conteos.secciones, 'sección', 'secciones'), ok: conteos.secciones > 0 },
    {
      texto: `${plural(conteos.docentes, 'docente', 'docentes')}${
        conteos.docentesSinCuenta > 0 ? ` (${conteos.docentesSinCuenta} sin cuenta)` : ''
      }`,
      ok: conteos.docentes > 0,
    },
    {
      texto: `${plural(conteos.alumnos, 'alumno', 'alumnos')} · ${plural(conteos.matriculas, 'matrícula', 'matrículas')}`,
      ok: conteos.matriculas > 0,
    },
  ];
  const ultima = estado.ultimaImportacion;

  return (
    <section
      aria-labelledby="titulo-estado-periodo"
      className="flex flex-col gap-4 rounded-xl border border-saie-divider bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titulo-estado-periodo" className="m-0 text-h2 text-saie-text">
          Estado del periodo{estado.periodo ? ` ${estado.periodo}` : ''}
        </h2>
        {!estado.periodo && (
          <p className="m-0 text-pequeno text-saie-muted">
            No hay un periodo vigente. Actívalo en <Link to={RUTAS.periodosAdmin}>Periodos</Link>.
          </p>
        )}
      </div>

      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {cifras.map((c) => (
          <li key={c.texto}>
            <BadgeEstado tono={c.ok ? 'exito' : 'neutro'} conIcono tamano="md">
              {c.texto}
            </BadgeEstado>
          </li>
        ))}
      </ul>

      {avisos.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Lo que falta revisar">
          {avisos.map((aviso) => {
            const destino = enlaceDeAviso(aviso);
            return (
              <li key={aviso.clave} className="flex items-center gap-2 text-cuerpo">
                <BadgeEstado tono={aviso.bloquea ? 'advertencia' : 'neutro'} conIcono>
                  {aviso.bloquea ? 'Falta' : 'Revisar'}
                </BadgeEstado>
                {destino ? (
                  <Link to={destino} className="font-semibold text-saie-primary">
                    {aviso.mensaje}
                  </Link>
                ) : (
                  <span className="text-saie-text">{aviso.mensaje}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-saie-divider pt-3">
        <p className="m-0 text-pequeno text-saie-muted">
          {ultima ? (
            <>
              Última importación: {tituloTipoCarga(ultima.tipo)} ·{' '}
              {formatearFechaCorta(ultima.fecha)}
              {ultima.cuenta ? ` · ${ultima.cuenta.nombre}` : ''} · {resumirLote(ultima)}
            </>
          ) : (
            'Todavía no hay importaciones registradas.'
          )}{' '}
          <button
            type="button"
            className="min-h-11 font-semibold text-saie-primary underline"
            onClick={onVerHistorial}
          >
            Ver importaciones
          </button>
        </p>
        {/* A-05: la lista de verificación termina en el paso siguiente. */}
        {estado.listoParaAsignar ? (
          <Boton onClick={onAsignar} cargando={asignando} textoCargando="Asignando aulas…">
            Asignar aulas
          </Boton>
        ) : (
          estado.periodo && (
            <p className="m-0 text-cuerpo font-semibold text-saie-text">
              Para asignar aulas falta: {bloqueos.map((b) => b.mensaje.toLowerCase()).join(', ')}.
            </p>
          )
        )}
      </div>
    </section>
  );
};

export default PanelEstadoPeriodo;
