import React from 'react';
import PaginaDocente from '../../components/docente/PaginaDocente';
import CambiarTipoAula from '../../components/docente/CambiarTipoAula';
import ClasesDeUnDia from '../../components/docente/ClasesDeUnDia';
import { EsqueletoCarga } from '../../components/estudiante/ElementosHorario';
import { EstadoError } from '../../components/ui/EstadoError';
import { useCarga } from '../../hooks/useCarga';
import { CLAVE_HORARIO_DOCENTE, obtenerHorarioDocente } from '../../services/docente';

/**
 * «Mis solicitudes» (DO-11 y DO-12): lo que el docente pide a Coordinación sobre las aulas de sus
 * clases, con el estado de cada pedido.
 */
export const SolicitudesDocentePage: React.FC = () => {
  const { datos, cargando, error, recargar } = useCarga(obtenerHorarioDocente, {
    clave: CLAVE_HORARIO_DOCENTE,
  });

  const renderCuerpo = (): React.ReactNode => {
    if (cargando && !datos) return <EsqueletoCarga texto="Cargando tus clases…" />;
    if (error) {
      return (
        <EstadoError mensaje={`No pudimos cargar tus clases. ${error}`} onReintentar={recargar} />
      );
    }
    return datos ? <CambiarTipoAula horario={datos} /> : null;
  };

  return (
    <PaginaDocente
      titulo="Mis solicitudes"
      descripcion="Pide cambios sobre las aulas de tus clases"
    >
      <ClasesDeUnDia />
      {renderCuerpo()}
    </PaginaDocente>
  );
};

export default SolicitudesDocentePage;
