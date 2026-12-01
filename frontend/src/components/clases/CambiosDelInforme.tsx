import React from 'react';
import type { ReporteAsignacionesDTO } from '../../types/admin';
import { cuandoDeClase, lugarDe } from '../../utils/clasesEnFecha';
import { formatearSeccion } from '../../utils/etiquetas';

/** DO-12: “Cambios por fecha”, al final del Informe de salones. La tabla semanal no cambia. */
export const CambiosDelInforme: React.FC<{
  cambios: ReporteAsignacionesDTO['cambiosPorFecha'];
}> = ({ cambios }) =>
  cambios && cambios.length > 0 ? (
    <section aria-labelledby="titulo-cambios-fecha" className="flex flex-col gap-2">
      <h3 id="titulo-cambios-fecha" className="m-0 text-lg font-bold text-saie-text">
        Cambios por fecha
      </h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {cambios.map((c) => (
          <li
            key={`${c.fecha}-${c.horaInicio}-${c.codigoCurso}-${c.codigoSeccion}`}
            className="border-t border-saie-divider pt-1"
          >
            <strong className="font-semibold">{cuandoDeClase(c)}</strong> · {c.codigoCurso} sección{' '}
            {formatearSeccion(c)}: {c.tipo === 'RECUPERACION' ? 'recuperación en ' : 'en '}
            {c.sinAula ? 'sin aula' : lugarDe(c.espacios)}
          </li>
        ))}
      </ul>
    </section>
  ) : null;

export default CambiosDelInforme;
