import React, { useState } from 'react';
import AltaCompletada from '../AltaCompletada';
import CampoFormulario from '../CampoFormulario';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
import { CLASE_PIE_MODAL } from '../../ui/Modal';
import { useAccion } from '../../../hooks/useAccion';
import { crearAlumno } from '../../../services/admin';
import type { UsuarioCreadoDTO } from '../../../types/admin';
import {
  ALUMNO_VACIO,
  AYUDA_CODIGO_ALUMNO,
  AYUDA_CORREO,
  MAXIMO_CODIGO,
  MAXIMO_TEXTO,
  cuerpoAlumno,
  hoyIso,
  validarAlumno,
  type FormularioAlumno,
} from '../../../utils/altaUsuarios';

/**
 * E-03: el alta va dentro de la lista de «Docentes y alumnos», en un modal.
 *
 * Alta individual de alumnos (Issue 4.17, solo Coordinación): para las altas tardías que no
 * vienen en la matrícula masiva. El servidor crea la cuenta con el código como usuario y una
 * clave inicial aleatoria (F-04), con `debeCambiarClave = true`; rechaza con 409 un código que ya
 * existe.
 */
export interface FormularioAltaAlumnoProps {
  /** Tras el alta: la lista se recarga para mostrar a la persona nueva. */
  onCreado?: (usuario: UsuarioCreadoDTO) => void;
  /** «Listo» del resultado: cierra el panel. */
  onCerrar: () => void;
}

export const FormularioAltaAlumno: React.FC<FormularioAltaAlumnoProps> = ({
  onCreado,
  onCerrar,
}) => {
  const accion = useAccion();
  const [form, setForm] = useState<FormularioAlumno>(ALUMNO_VACIO);
  const [intentado, setIntentado] = useState(false);
  const [creado, setCreado] = useState<UsuarioCreadoDTO | null>(null);

  const errores = validarAlumno(form);
  const error = (campo: keyof FormularioAlumno) => (intentado ? errores[campo] : undefined);
  const cambiar = (campo: keyof FormularioAlumno) => (valor: string) => {
    accion.limpiarError();
    setForm((anterior) => ({ ...anterior, [campo]: valor }));
  };

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length > 0) return;

    const resultado = await accion.ejecutar(() => crearAlumno(cuerpoAlumno(form)), {
      avisarError: false,
    });
    if (resultado?.ok) {
      setCreado(resultado.valor);
      onCreado?.(resultado.valor);
    }
  };

  const otro = () => {
    setForm(ALUMNO_VACIO);
    setIntentado(false);
    setCreado(null);
  };

  return (
    <>
      <section aria-label="Alta individual de un alumno" className="flex grow flex-col gap-4">
        {creado ? (
          <AltaCompletada usuario={creado} tipo="alumno" onOtro={otro} onCerrar={onCerrar} />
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
                id="alumno-codigo"
                etiqueta="Código de alumno"
                valor={form.codigo}
                onCambio={cambiar('codigo')}
                obligatorio
                maxLength={MAXIMO_CODIGO}
                inputMode="numeric"
                ayuda={AYUDA_CODIGO_ALUMNO}
                error={error('codigo')}
              />
              <CampoFormulario
                compacto
                id="alumno-nombre"
                etiqueta="Nombre completo"
                valor={form.nombre}
                onCambio={cambiar('nombre')}
                obligatorio
                maxLength={MAXIMO_TEXTO}
                autoComplete="off"
                error={error('nombre')}
              />
              <CampoFormulario
                compacto
                id="alumno-correo"
                etiqueta="Correo institucional"
                type="email"
                valor={form.correo}
                onCambio={cambiar('correo')}
                obligatorio
                maxLength={MAXIMO_TEXTO}
                ayuda={AYUDA_CORREO}
                error={error('correo')}
                className="sm:col-span-2"
              />
            </div>

            <fieldset className="flex flex-col gap-4 border-0 p-0">
              <legend className="mb-1 p-0 text-base font-bold text-saie-text">
                Datos personales
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <CampoFormulario
                  compacto
                  id="alumno-dni"
                  etiqueta="DNI"
                  valor={form.dni}
                  onCambio={cambiar('dni')}
                  maxLength={MAXIMO_TEXTO}
                  inputMode="numeric"
                  error={error('dni')}
                />
                <CampoFormulario
                  compacto
                  id="alumno-telefono"
                  etiqueta="Teléfono"
                  type="tel"
                  valor={form.telefono}
                  onCambio={cambiar('telefono')}
                  maxLength={MAXIMO_TEXTO}
                  error={error('telefono')}
                />
                <CampoFormulario
                  compacto
                  id="alumno-direccion"
                  etiqueta="Dirección"
                  valor={form.direccion}
                  onCambio={cambiar('direccion')}
                  maxLength={MAXIMO_TEXTO}
                  error={error('direccion')}
                />
                <CampoFormulario
                  compacto
                  id="alumno-nacimiento"
                  etiqueta="Fecha de nacimiento"
                  type="date"
                  valor={form.fechaNacimiento}
                  onCambio={cambiar('fechaNacimiento')}
                  max={hoyIso()}
                  error={error('fechaNacimiento')}
                />
              </div>
            </fieldset>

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
                Dar de alta al alumno
              </Boton>
            </div>
          </form>
        )}
      </section>
    </>
  );
};

export default FormularioAltaAlumno;
