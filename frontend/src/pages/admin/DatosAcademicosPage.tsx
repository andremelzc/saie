import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LayoutAdmin from '../../components/admin/LayoutAdmin';
import DetallePersona, { EditarPersona } from '../../components/admin/datos/DetallePersona';
import FormularioAltaAlumno from '../../components/admin/datos/FormularioAltaAlumno';
import FormularioAltaDocente from '../../components/admin/datos/FormularioAltaDocente';
import ListaPersonas, { type FiltroEstado } from '../../components/admin/datos/ListaPersonas';
import { ORDEN_ESTADOS_CUENTA } from '../../components/admin/datos/estadoCuenta';
import { Boton } from '../../components/ui/Boton';
import { Modal } from '../../components/ui/Modal';
import { SelectorSegmentado } from '../../components/ui/SelectorSegmentado';
import { idPanelPestana, idPestana } from '../../components/ui/idsPestanas';
import { PARAMS_DATOS, type PestanaDatos } from '../../config/rutas';
import { useDetalleEnUrl } from '../../hooks/useDetalleEnUrl';

const ID_PESTANAS = 'datos-academicos';

const PESTANAS: { valor: PestanaDatos; etiqueta: string }[] = [
  { valor: 'docentes', etiqueta: 'Docentes' },
  { valor: 'alumnos', etiqueta: 'Alumnos' },
];

const esPestana = (v: string | null): v is PestanaDatos => v === 'docentes' || v === 'alumnos';

/**
 * Datos académicos (auditoría §8, E-01 y E-03): las personas del periodo en un solo lugar. Cada
 * pestaña tiene su lista con búsqueda y el estado de la cuenta, el alta (“Nuevo docente”,
 * “Nuevo alumno”) y el detalle de cada persona, desde donde se corrigen sus datos, se restablece
 * su clave y se desactiva o reactiva su acceso (E-02, E-04). La pestaña, la persona abierta y el
 * alta viven en la URL, así “Atrás” cierra el panel y el enlace se comparte.
 */
export const DatosAcademicosPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const valor = params.get(PARAMS_DATOS.pestana);
  const pestana: PestanaDatos = esPestana(valor) ? valor : 'docentes';
  // A-03: el filtro de la cuenta vive en la URL (`?cuenta=SIN_CUENTA`): el estado del periodo
  // enlaza a la lista ya filtrada.
  const valorCuenta = params.get(PARAMS_DATOS.cuenta);
  const cuenta: FiltroEstado = ORDEN_ESTADOS_CUENTA.some((e) => e === valorCuenta)
    ? (valorCuenta as FiltroEstado)
    : 'TODOS';
  const cambiarCuenta = (siguiente: FiltroEstado) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (siguiente === 'TODOS') p.delete(PARAMS_DATOS.cuenta);
        else p.set(PARAMS_DATOS.cuenta, siguiente);
        return p;
      },
      { replace: true },
    );
  const persona = useDetalleEnUrl(PARAMS_DATOS.persona);
  const alta = useDetalleEnUrl(PARAMS_DATOS.nuevo);
  /** Sube al guardar algo fuera de la lista (alta, edición, baja): la lista se vuelve a pedir. */
  const [version, setVersion] = useState(0);
  const refrescar = () => setVersion((v) => v + 1);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [cambiosPendientes, setCambiosPendientes] = useState(false);

  const alternar = (id: string) => {
    if (id === persona.valor) persona.cerrar();
    // De una fila a otra sin entrada nueva en el historial.
    else if (persona.valor !== null) persona.reemplazar(id);
    else persona.abrir(id);
  };

  const cambiarPestana = (siguiente: PestanaDatos) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set(PARAMS_DATOS.pestana, siguiente);
        p.delete(PARAMS_DATOS.persona);
        p.delete(PARAMS_DATOS.nuevo);
        p.delete(PARAMS_DATOS.cuenta);
        return p;
      },
      { replace: true },
    );
  };

  const esDocentes = pestana === 'docentes';

  return (
    <LayoutAdmin
      titulo="Docentes y alumnos"
      subtitulo="Busca a una persona, revisa sus secciones y administra su acceso."
      actualizar={{ onActualizar: refrescar, cargando: false }}
      acciones={
        <Boton onClick={() => alta.abrir('1')}>
          {esDocentes ? 'Nuevo docente' : 'Nuevo alumno'}
        </Boton>
      }
    >
      <SelectorSegmentado
        subrayado
        idBase={ID_PESTANAS}
        etiquetaGrupo="Docentes y alumnos"
        opciones={PESTANAS}
        valor={pestana}
        onCambiar={cambiarPestana}
      />
      <div
        role="tabpanel"
        id={idPanelPestana(ID_PESTANAS, pestana)}
        aria-labelledby={idPestana(ID_PESTANAS, pestana)}
      >
        <ListaPersonas
          key={pestana}
          tipo={pestana}
          version={version}
          estadoCuenta={cuenta}
          onCambiarEstadoCuenta={cambiarCuenta}
          abiertaId={persona.valor}
          onAlternar={alternar}
          onEditar={setEditandoId}
          onCerrarDetalle={persona.cerrar}
          detalle={(id, fueraDeSuFila) => (
            <DetallePersona
              key={`${id}|${version}`}
              tipo={pestana}
              id={id}
              onCambio={refrescar}
              conNombre={fueraDeSuFila}
            />
          )}
        />
      </div>

      <Modal
        abierto={editandoId !== null}
        onCerrar={() => setEditandoId(null)}
        titulo={esDocentes ? 'Editar docente' : 'Editar alumno'}
        hayCambios={cambiosPendientes}
      >
        {editandoId !== null && (
          <EditarPersona
            key={editandoId}
            tipo={pestana}
            id={editandoId}
            onCancelar={() => setEditandoId(null)}
            onCambiosPendientes={setCambiosPendientes}
            onGuardado={() => {
              setEditandoId(null);
              refrescar();
            }}
          />
        )}
      </Modal>

      <Modal
        abierto={alta.valor !== null}
        onCerrar={alta.cerrar}
        titulo={esDocentes ? 'Nuevo docente' : 'Nuevo alumno'}
        subtitulo="Su usuario será el código. La clave inicial se muestra una sola vez."
      >
        {esDocentes ? (
          <FormularioAltaDocente onCreado={refrescar} onCerrar={alta.cerrar} />
        ) : (
          <FormularioAltaAlumno onCreado={refrescar} onCerrar={alta.cerrar} />
        )}
      </Modal>
    </LayoutAdmin>
  );
};

export default DatosAcademicosPage;
