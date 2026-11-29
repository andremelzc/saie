import React from 'react';
import { useSearchParams } from 'react-router-dom';
import LayoutAdmin from '../../components/admin/LayoutAdmin';
import { ContextoIncrustado } from '../../components/admin/contextoIncrustado';
import { PendientesSoftware } from '../../components/admin/PendientesSoftware';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_RESUMEN_PENDIENTES, obtenerResumenPendientes } from '../../services/pendientes';
import IncidenciasAdminPage from './IncidenciasAdminPage';
import AlertasAdmin from './AlertasAdmin';

type Pestana = 'software' | 'incidencias' | 'alertas';
const PESTANAS: Pestana[] = ['software', 'incidencias', 'alertas'];
const ID_BASE = 'pendientes';

function conCifra(etiqueta: string, cifra: number | undefined): string {
  return cifra ? `${etiqueta} (${cifra})` : etiqueta;
}

/**
 * J-06: todo lo que espera a Jefatura en una sola entrada del menú, en tres pestañas: las
 * secciones bloqueadas por software (con los pedidos de Coordinación), las incidencias de los
 * docentes y las alertas por cambios en sus laboratorios. Incidencias y Alertas son las mismas
 * pantallas de antes, incrustadas (sin su propio marco).
 */
export const PendientesAdminPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const pedida = params.get('pestana') as Pestana | null;
  const pestana: Pestana = pedida && PESTANAS.includes(pedida) ? pedida : 'software';
  const resumen = useCarga(obtenerResumenPendientes, { clave: CLAVE_RESUMEN_PENDIENTES });
  const r = resumen.datos;

  const cambiar = (valor: Pestana) => {
    const siguientes = new URLSearchParams(params);
    if (valor === 'software') siguientes.delete('pestana');
    else siguientes.set('pestana', valor);
    setParams(siguientes, { replace: true });
    // Al volver a una pestaña, las cifras se ponen al día con lo que se cerró en la otra.
    resumen.recargar();
  };

  return (
    <LayoutAdmin titulo="Pendientes" subtitulo="Secciones sin software, incidencias y alertas por atender.">
      <SelectorSegmentado
        idBase={ID_BASE}
        etiquetaGrupo="Tipo de pendiente"
        ajustable
        valor={pestana}
        onCambiar={cambiar}
        opciones={[
          { valor: 'software', etiqueta: conCifra('Secciones sin software', r?.seccionesSinSoftware) },
          {
            valor: 'incidencias',
            etiqueta: conCifra(
              r?.incidenciasUrgentes ? `Incidencias · ${r.incidenciasUrgentes} urgentes` : 'Incidencias',
              r?.incidencias,
            ),
          },
          { valor: 'alertas', etiqueta: conCifra('Alertas por cambios', r?.alertas) },
        ]}
      />
      <div
        role="tabpanel"
        id={idPanelPestana(ID_BASE, pestana)}
        aria-labelledby={idPestana(ID_BASE, pestana)}
        className="flex flex-col gap-4"
      >
        <ContextoIncrustado.Provider value>
          {pestana === 'software' && (
            <PendientesSoftware hayAlgo={r ? r.seccionesSinSoftware > 0 : null} />
          )}
          {pestana === 'incidencias' && <IncidenciasAdminPage />}
          {pestana === 'alertas' && <AlertasAdmin />}
        </ContextoIncrustado.Provider>
      </div>
    </LayoutAdmin>
  );
};

export default PendientesAdminPage;
