import React from 'react';
import type { CredencialInicialDTO } from '../../types/admin';
import { codigoSeccionCompleto, rotuloSeccion } from '../../utils/admin';
import { Aviso } from '../ui/Aviso';
import { Boton } from '../ui/Boton';

/**
 * F-04: credenciales iniciales de las cuentas que creó una importación. El servidor las entrega
 * una sola vez: se descargan o se imprimen aquí, antes de salir de la pantalla. Después, solo
 * queda «Restablecer clave» en Claves y contraseñas.
 */

const SIN_SECCION = 'Docentes';

function grupoDe(c: CredencialInicialDTO): string {
  return c.seccion ? rotuloSeccion(c.seccion) : SIN_SECCION;
}

/** Agrupa por sección (los docentes van aparte) y ordena por nombre dentro de cada grupo. */
function agrupar(credenciales: CredencialInicialDTO[]): [string, CredencialInicialDTO[]][] {
  const grupos = new Map<string, CredencialInicialDTO[]>();
  for (const c of credenciales) {
    const clave = grupoDe(c);
    grupos.set(clave, [...(grupos.get(clave) ?? []), c]);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([g, lista]) => [g, lista.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))]);
}

const campoCsv = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

function descargarCsv(credenciales: CredencialInicialDTO[]) {
  if (typeof URL.createObjectURL !== 'function') return;
  const filas = agrupar(credenciales).flatMap(([grupo, lista]) =>
    lista.map((c) =>
      [grupo, c.seccion ? codigoSeccionCompleto(c.seccion) : '', c.codigo, c.nombre, c.claveInicial]
        .map(campoCsv)
        .join(','),
    ),
  );
  const contenido = ['seccion,codigo_seccion,usuario,nombre,clave_inicial', ...filas].join('\n');
  // BOM para que Excel en Windows lea bien las tildes.
  const blob = new Blob(['﻿', contenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = 'credenciales-iniciales.csv';
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const escapar = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Una hoja por sección, con un recorte por persona, para entregar en la primera clase. */
function imprimirHojas(credenciales: CredencialInicialDTO[]) {
  const ventana = window.open('', '_blank');
  if (!ventana) return;
  const hojas = agrupar(credenciales)
    .map(
      ([grupo, lista]) => `
      <section class="hoja">
        <h1>${escapar(grupo)}</h1>
        <p class="nota">Credenciales iniciales de SAIE. El sistema pide una clave nueva en el primer ingreso.</p>
        ${lista
          .map(
            (c) => `
          <div class="recorte">
            <strong>${escapar(c.nombre)}</strong>
            <span>Usuario: <code>${escapar(c.codigo)}</code></span>
            <span>Clave inicial: <code>${escapar(c.claveInicial)}</code></span>
          </div>`,
          )
          .join('')}
      </section>`,
    )
    .join('');
  ventana.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>Credenciales iniciales</title>
    <style>
      body { font-family: Inter, system-ui, sans-serif; color: #1f1a17; margin: 24px; }
      .hoja { break-after: page; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .nota { font-size: 12px; color: #6b625c; margin: 0 0 12px; }
      .recorte { display: flex; flex-wrap: wrap; gap: 4px 24px; padding: 10px 0;
        border-bottom: 1px dashed #b9b0a8; font-size: 14px; break-inside: avoid; }
      .recorte strong { flex: 1 1 100%; }
      code { font-size: 15px; letter-spacing: .04em; }
    </style></head><body>${hojas}</body></html>`);
  ventana.document.close();
  ventana.focus();
  ventana.print();
}

export const CredencialesIniciales: React.FC<{ credenciales: CredencialInicialDTO[] }> = ({
  credenciales,
}) => {
  const n = credenciales.length;
  return (
    <Aviso tono="advertencia">
      <div className="flex flex-col gap-2">
        <p className="m-0">
          <strong>{n === 1 ? 'Se creó 1 cuenta nueva.' : `Se crearon ${n} cuentas nuevas.`}</strong>{' '}
          Descarga o imprime ahora sus credenciales iniciales: no se volverán a mostrar. Después,
          solo se puede restablecer la clave en Claves y contraseñas.
        </p>
        <div className="flex flex-wrap gap-2">
          <Boton variante="secundario" tamano="sm" onClick={() => descargarCsv(credenciales)}>
            Descargar credenciales (CSV)
          </Boton>
          <Boton variante="secundario" tamano="sm" onClick={() => imprimirHojas(credenciales)}>
            Imprimir hoja por sección
          </Boton>
        </div>
      </div>
    </Aviso>
  );
};

export default CredencialesIniciales;
