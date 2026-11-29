import React, { useState } from 'react';
import AltaCompletada from '../AltaCompletada';
import CampoFormulario from '../CampoFormulario';
import { Aviso } from '../../ui/Aviso';
import { Boton } from '../../ui/Boton';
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
 * E-03: el alta va dentro de la lista de «Datos académicos», en un panel lateral.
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
      <section
        aria-label="Alta individual de un alumno"
        className="flex flex-col gap-5 rounded-2xl border border-saie-divider bg-white p-5"
      >
        {creado ? (
          <AltaCompletada usuario={creado} tipo="alumno" onOtro={otro} onCerrar={onCerrar} />
        ) : (
          <form
            onSubmit={(ev) => void enviar(ev)}
            noValidate
            className="flex flex-col gap-5"
            aria-busy={accion.cargando || undefined}
          >
            <p className="m-0 text-sm text-saie-muted">
              Registra a un alumno que no venga en la carga masiva de matrículas. Su usuario es el
              código; la clave inicial se genera al guardar, se muestra una sola vez y deberá
              cambiarla en su primer ingreso.
            </p>

            {accion.error && <Aviso tono="error">{accion.error}</Aviso>}

            <div className="grid gap-4 sm:grid-cols-2">
              <CampoFormulario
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
                  id="alumno-dni"
                  etiqueta="DNI"
                  valor={form.dni}
                  onCambio={cambiar('dni')}
                  maxLength={MAXIMO_TEXTO}
                  inputMode="numeric"
                  error={error('dni')}
                />
                <CampoFormulario
                  id="alumno-telefono"
                  etiqueta="Teléfono"
                  type="tel"
                  valor={form.telefono}
                  onCambio={cambiar('telefono')}
                  maxLength={MAXIMO_TEXTO}
                  error={error('telefono')}
                />
                <CampoFormulario
                  id="alumno-direccion"
                  etiqueta="Dirección"
                  valor={form.direccion}
                  onCambio={cambiar('direccion')}
                  maxLength={MAXIMO_TEXTO}
                  error={error('direccion')}
                />
                <CampoFormulario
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

            <div>
              <Boton
                type="submit"
                cargando={accion.cargando}
                textoCargando="Dando de alta…"
                anchoCompleto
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
