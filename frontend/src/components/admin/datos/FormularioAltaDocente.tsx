import React, { useState } from 'react';
import AltaCompletada from '../AltaCompletada';
import CampoFormulario from '../CampoFormulario';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { CLASE_PIE_MODAL } from '../../ui/Modal';
import { useAccion } from '../../../hooks/useAccion';
import { crearDocente } from '../../../services/admin';
import type { UsuarioCreadoDTO } from '../../../types/admin';
import {
  DOCENTE_VACIO,
  AYUDA_CODIGO_DOCENTE,
  AYUDA_CORREO,
  MAXIMO_CODIGO,
  MAXIMO_TEXTO,
  cuerpoDocente,
  validarDocente,
  type FormularioDocente,
} from '../../../utils/altaUsuarios';

/**
 * E-03: el alta va dentro de la lista de “Docentes y alumnos”, en un modal.
 *
 * Alta individual de docentes (Issue 4.18, solo Coordinación). El servidor crea la cuenta con el
 * código como usuario y una clave inicial aleatoria (F-04), con `debeCambiarClave = true`;
 * rechaza con 409 un código que ya existe.
 */
export interface FormularioAltaDocenteProps {
  /** Tras el alta: la lista se recarga para mostrar a la persona nueva. */
  onCreado?: (usuario: UsuarioCreadoDTO) => void;
  /** “Listo” del resultado: cierra el panel. */
  onCerrar: () => void;
}

export const FormularioAltaDocente: React.FC<FormularioAltaDocenteProps> = ({
  onCreado,
  onCerrar,
}) => {
  const accion = useAccion();
  const [form, setForm] = useState<FormularioDocente>(DOCENTE_VACIO);
  const [intentado, setIntentado] = useState(false);
  const [creado, setCreado] = useState<UsuarioCreadoDTO | null>(null);

  const errores = validarDocente(form);
  const error = (campo: keyof FormularioDocente) => (intentado ? errores[campo] : undefined);
  const cambiar = (campo: keyof FormularioDocente) => (valor: string) => {
    accion.limpiarError();
    setForm((anterior) => ({ ...anterior, [campo]: valor }));
  };

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length > 0) return;

    const resultado = await accion.ejecutar(() => crearDocente(cuerpoDocente(form)), {
      avisarError: false,
    });
    if (resultado?.ok) {
      setCreado(resultado.valor);
      onCreado?.(resultado.valor);
    }
  };

  const otro = () => {
    setForm(DOCENTE_VACIO);
    setIntentado(false);
    setCreado(null);
  };

  return (
    <>
      <section aria-label="Alta individual de un docente" className="flex grow flex-col gap-4">
        {creado ? (
          <AltaCompletada usuario={creado} tipo="docente" onOtro={otro} onCerrar={onCerrar} />
        ) : (
          <form
            onSubmit={(ev) => void enviar(ev)}
            noValidate
            className="flex grow flex-col gap-4"
            aria-busy={accion.cargando || undefined}
          >
            {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

            <div className="grid gap-4 sm:grid-cols-2">
              <CampoFormulario
                compacto
                id="docente-codigo"
                etiqueta="Código de docente"
                valor={form.codigoDocente}
                onCambio={cambiar('codigoDocente')}
                obligatorio
                maxLength={MAXIMO_CODIGO}
                ayuda={AYUDA_CODIGO_DOCENTE}
                error={error('codigoDocente')}
              />
              <CampoFormulario
                compacto
                id="docente-nombre"
                etiqueta="Nombre completo"
                valor={form.nombre}
                onCambio={cambiar('nombre')}
                obligatorio
                maxLength={MAXIMO_TEXTO}
                error={error('nombre')}
              />
              <CampoFormulario
                compacto
                id="docente-correo"
                etiqueta="Correo institucional"
                type="email"
                valor={form.correoInstitucional}
                onCambio={cambiar('correoInstitucional')}
                obligatorio
                maxLength={MAXIMO_TEXTO}
                ayuda={AYUDA_CORREO}
                error={error('correoInstitucional')}
              />
              <CampoFormulario
                compacto
                id="docente-departamento"
                etiqueta="Departamento académico"
                valor={form.departamento}
                onCambio={cambiar('departamento')}
                obligatorio
                maxLength={MAXIMO_TEXTO}
                error={error('departamento')}
              />
            </div>

            <div className={`${CLASE_PIE_MODAL} mt-auto! flex flex-wrap justify-end gap-2`}>
              <Boton variante="cancelar" tamano="sm" onClick={onCerrar} disabled={accion.cargando}>
                Cancelar
              </Boton>
              <Boton
                type="submit"
                cargando={accion.cargando}
                textoCargando="Dando de alta…"
                tamano="sm"
              >
                Dar de alta al docente
              </Boton>
            </div>
          </form>
        )}
      </section>
    </>
  );
};

export default FormularioAltaDocente;
