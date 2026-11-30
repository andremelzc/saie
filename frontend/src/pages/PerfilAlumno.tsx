import React, { useState } from 'react';
import LayoutEstudiante from '../components/estudiante/LayoutEstudiante';
import { Aviso } from '../components/ui/Aviso';
import { EstadoError } from '../components/ui/EstadoError';
import { Icono } from '../components/estudiante/ElementosHorario';
import SeccionEditable from '../components/estudiante/SeccionEditable';
import type { CampoPerfil } from '../components/estudiante/SeccionEditable';
import type { CambiosPerfil, PerfilAlumnoDTO } from '../types/perfil';
import {
  cambiosDatosPersonales,
  formatearFecha,
  iniciales,
  validarDatosPersonales,
  valoresDatosPersonales,
} from '../utils/perfil';
import type { ValoresFormulario } from '../utils/perfil';
import { ICONOS } from '../components/ui/iconos';
import { formatearNombre } from '../utils/etiquetas';

const TRAZO_USUARIO = ICONOS.usuarioRelleno;

const CAMPOS_DATOS_PERSONALES: CampoPerfil[] = [
  {
    clave: 'dni',
    etiqueta: 'DNI',
    tipo: 'numero',
    ayuda: '8 dígitos.',
    placeholder: '12345678',
    autoComplete: 'off',
  },
  {
    clave: 'fechaNacimiento',
    etiqueta: 'Fecha de nacimiento',
    tipo: 'fecha',
    autoComplete: 'bday',
    // F-20: la consulta pública por alumno pide el código y esta fecha.
    ayuda: 'Con tu código y esta fecha puedes consultar tus aulas sin iniciar sesión.',
    formatoLectura: (valor) => formatearFecha(valor) ?? valor,
  },
  {
    clave: 'telefono',
    etiqueta: 'Teléfono',
    tipo: 'telefono',
    ayuda: 'Entre 7 y 15 dígitos, sin espacios ni guiones.',
    placeholder: '987654321',
    autoComplete: 'tel',
  },
  {
    clave: 'direccion',
    etiqueta: 'Dirección',
    tipo: 'texto',
    placeholder: 'Av. / Jr. / Calle y número, distrito',
    autoComplete: 'street-address',
  },
];

export interface PerfilAlumnoProps {
  /** Perfil del alumno (GET /v1/estudiante/perfil). Mientras sea null se muestra la carga. */
  perfil?: PerfilAlumnoDTO | null;
  cargando?: boolean;
  /** Mensaje de error de carga; muestra el botón «Reintentar» si hay `onReintentar`. */
  error?: string | null;
  onReintentar?: () => void;
  /** Guarda los cambios (PATCH /v1/estudiante/perfil) y devuelve el perfil actualizado. */
  onGuardar: (cambios: CambiosPerfil) => Promise<PerfilAlumnoDTO>;
  /** ES-07: el bloque «Accesibilidad», que carga y guarda por su cuenta. */
  accesibilidad?: React.ReactNode;
}

const EsqueletoPerfil: React.FC = () => (
  <div role="status" aria-live="polite" className="flex flex-col gap-6">
    <span className="sr-only">Cargando tu perfil…</span>
    {[0, 1, 2].map((i) => (
      <div
        key={i}
        aria-hidden="true"
        className="saie-esqueleto h-40 rounded-2xl border border-saie-divider"
      />
    ))}
  </div>
);

/**
 * Pantalla «Mi perfil» del alumno (Issue 3.17): datos institucionales (solo lectura), datos
 * personales editables y «Accesibilidad» (ES-07). SAIE no pide datos de salud (ES-06).
 */
export const PerfilAlumno: React.FC<PerfilAlumnoProps> = ({
  perfil = null,
  cargando = false,
  error = null,
  onReintentar,
  onGuardar,
  accesibilidad = null,
}) => {
  const [guardado, setGuardado] = useState<PerfilAlumnoDTO | null>(null);
  const actual = guardado ?? perfil;

  const guardar = async (cambios: CambiosPerfil): Promise<void> => {
    setGuardado(await onGuardar(cambios));
  };

  const renderCuerpo = (): React.ReactNode => {
    if (cargando) return <EsqueletoPerfil />;

    if (error) {
      return (
        <EstadoError
          mensaje={`No pudimos cargar tu perfil. ${error}`}
          onReintentar={onReintentar}
        />
      );
    }

    if (!actual) return <EsqueletoPerfil />;
    const { alumno } = actual;

    return (
      <>
        <section
          aria-label="Datos institucionales"
          className="flex flex-col gap-5 rounded-2xl border border-saie-divider bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6"
        >
          <div
            aria-hidden="true"
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-saie-primary to-saie-primary-dark text-3xl font-bold text-white"
          >
            {iniciales(alumno.nombre)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="m-0 inline-flex items-center gap-1.5 rounded-full bg-saie-primary/10 px-2.5 py-1 text-sm font-medium text-saie-primary">
              <Icono trazo={TRAZO_USUARIO} />
              Estudiante
            </p>
            <h2 className="m-0 mt-2 font-serif text-2xl font-bold leading-8">
              {formatearNombre(alumno.nombre)}
            </h2>
            <dl className="m-0 mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-saie-muted">
              <div className="flex gap-1.5">
                <dt>Código:</dt>
                <dd className="m-0 font-medium text-saie-text">{alumno.codigo}</dd>
              </div>
              <div className="flex min-w-0 gap-1.5">
                <dt>Correo:</dt>
                <dd className="m-0 min-w-0 break-all font-medium text-saie-text">
                  {alumno.correo}
                </dd>
              </div>
            </dl>
            <p className="m-0 mt-3 text-xs text-saie-muted">
              Tu nombre, código y correo institucional no se editan aquí: su actualización
              corresponde a la oficina académica.
            </p>
          </div>
        </section>

        {!alumno.fechaNacimiento && (
          <Aviso tono="info" role="status">
            Registra tu fecha de nacimiento en Datos personales para consultar tus aulas desde la
            página de consulta sin iniciar sesión.
          </Aviso>
        )}

        <SeccionEditable
          id="datos-personales"
          titulo="Datos personales"
          descripcion="Puedes mantenerlos al día cuando cambien."
          trazoIcono={TRAZO_USUARIO}
          campos={CAMPOS_DATOS_PERSONALES}
          valores={valoresDatosPersonales(alumno)}
          validar={(valores: ValoresFormulario) => validarDatosPersonales(valores)}
          onGuardar={(valores) => guardar(cambiosDatosPersonales(valores))}
        />

        {accesibilidad}
      </>
    );
  };

  return (
    <LayoutEstudiante titulo="Mi perfil" subtitulo="Tus datos personales y accesibilidad.">
      {renderCuerpo()}
    </LayoutEstudiante>
  );
};

export default PerfilAlumno;
