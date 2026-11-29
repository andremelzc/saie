import React from 'react';
import { useSearchParams } from 'react-router-dom';
import LayoutAdmin from '../../components/admin/LayoutAdmin';
import { ContextoIncrustado } from '../../components/admin/contextoIncrustado';
import BandejaClasesEnFecha from '../../components/admin/BandejaClasesEnFecha';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_RESUMEN_SOLICITUDES, obtenerResumenSolicitudes } from '../../services/pendientes';
import AccesibilidadAdminPage from './AccesibilidadAdminPage';
import SolicitudesLaboratorioAdminPage from './SolicitudesLaboratorioAdminPage';
import SolicitudesSoftwareAdminPage from './SolicitudesSoftwareAdminPage';

type Tipo = 'accesibilidad' | 'tipo-aula' | 'software' | 'clases-dia';
const TIPOS: Tipo[] = ['accesibilidad', 'tipo-aula', 'software', 'clases-dia'];
const ID_BASE = 'solicitudes';

function conCifra(etiqueta: string, cifra: number | undefined): string {
  return cifra ? `${etiqueta} (${cifra})` : etiqueta;
}

/**
 * D-03: lo que piden las personas, en una sola bandeja con un filtro por tipo (accesibilidad,
 * tipo de aula, software y clases de un día). Las alertas (lo que detecta el sistema) siguen en
 * «Alertas». Cada tipo es la bandeja de antes, incrustada, con las mismas pestañas de estado (D-02).
 */
export const SolicitudesAdminPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const resumen = useCarga(obtenerResumenSolicitudes, { clave: CLAVE_RESUMEN_SOLICITUDES });
  const r = resumen.datos;
  const pedido = params.get('tipo') as Tipo | null;
  // Sin tipo en la URL, el primero con algo pendiente (o accesibilidad).
  const primeroConAlgo: Tipo =
    (r &&
      ([
        ['accesibilidad', r.accesibilidad],
        ['tipo-aula', r.tipoAula],
        ['software', r.software],
        ['clases-dia', r.clasesDia],
      ] as const).find(([, n]) => n > 0)?.[0]) ||
    'accesibilidad';
  const tipo: Tipo = pedido && TIPOS.includes(pedido) ? pedido : primeroConAlgo;

  const cambiar = (valor: Tipo) => {
    const siguientes = new URLSearchParams(params);
    siguientes.set('tipo', valor);
    setParams(siguientes, { replace: true });
    resumen.recargar();
  };

  return (
    <LayoutAdmin
      titulo="Solicitudes"
      subtitulo="Lo que piden docentes y alumnos y espera tu decisión"
    >
      <SelectorSegmentado
        idBase={ID_BASE}
        etiquetaGrupo="Tipo de solicitud"
        ajustable
        valor={tipo}
        onCambiar={cambiar}
        opciones={[
          { valor: 'accesibilidad', etiqueta: conCifra('Accesibilidad', r?.accesibilidad) },
          { valor: 'tipo-aula', etiqueta: conCifra('Tipo de aula', r?.tipoAula) },
          { valor: 'software', etiqueta: conCifra('Software', r?.software) },
          { valor: 'clases-dia', etiqueta: conCifra('Clases de un día', r?.clasesDia) },
        ]}
      />
      <div
        role="tabpanel"
        id={idPanelPestana(ID_BASE, tipo)}
        aria-labelledby={idPestana(ID_BASE, tipo)}
        className="flex flex-col gap-4"
      >
        <ContextoIncrustado.Provider value>
          {tipo === 'accesibilidad' && <AccesibilidadAdminPage />}
          {tipo === 'tipo-aula' && <SolicitudesLaboratorioAdminPage />}
          {tipo === 'software' && <SolicitudesSoftwareAdminPage />}
          {tipo === 'clases-dia' && <BandejaClasesEnFecha />}
        </ContextoIncrustado.Provider>
      </div>
    </LayoutAdmin>
  );
};

export default SolicitudesAdminPage;
