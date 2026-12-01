import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CredencialesIniciales } from './CredencialesIniciales';
import type { CredencialInicialDTO } from '../../types/admin';

const credencial = (o: Partial<CredencialInicialDTO> = {}): CredencialInicialDTO => ({
  codigo: '20200001',
  nombre: 'PEREZ GARCIA, ANA',
  correo: 'ana@unmsm.edu.pe',
  rol: 'ALUMNO',
  claveInicial: 'Abc123',
  seccion: {
    codigoCurso: 'IS101',
    nombreCurso: 'ALGORITMOS',
    codigoSeccion: '1',
    tipoEspacioRequerido: 'AULA_TEORICA',
  },
  ...o,
});

const docente = credencial({
  codigo: '0A0690',
  nombre: 'DOCENTE UNO',
  rol: 'DOCENTE',
  claveInicial: 'Doc"456',
  seccion: undefined,
});

/** Lee el contenido de un Blob (jsdom no trae `Blob.text`). */
const leerBlob = (blob: Blob): Promise<string> =>
  new Promise((resolver) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result));
    lector.readAsText(blob);
  });

describe('CredencialesIniciales (F-04)', () => {
  it('con una cuenta usa el singular', () => {
    render(<CredencialesIniciales credenciales={[credencial()]} />);
    expect(screen.getByText('Se creó 1 cuenta nueva.')).toBeInTheDocument();
    expect(screen.getByText(/no se volverán a mostrar/)).toBeInTheDocument();
  });

  it('con varias cuentas dice cuántas son', () => {
    render(<CredencialesIniciales credenciales={[credencial(), docente]} />);
    expect(screen.getByText('Se crearon 2 cuentas nuevas.')).toBeInTheDocument();
  });

  describe('descargar el CSV', () => {
    let blobs: Blob[];
    let descargas: string[];
    beforeEach(() => {
      blobs = [];
      descargas = [];
      vi.stubGlobal('URL', {
        createObjectURL: vi.fn((b: Blob) => {
          blobs.push(b);
          return 'blob:credenciales';
        }),
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        descargas.push(this.download);
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('arma un CSV por sección, con los docentes aparte, y lo descarga', async () => {
      render(
        <CredencialesIniciales
          credenciales={[
            credencial({ nombre: 'ZAPATA, LUIS', codigo: '20200002' }),
            credencial(),
            docente,
          ]}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Descargar credenciales (CSV)' }));

      expect(descargas).toEqual(['credenciales-iniciales.csv']);
      expect(blobs).toHaveLength(1);
      const csv = await leerBlob(blobs[0]);
      const lineas = csv.replace('﻿', '').split('\n');
      expect(lineas[0]).toBe('seccion,codigo_seccion,usuario,nombre,clave_inicial');
      // Los docentes (sin sección) van en su propio grupo, con la clave entre comillas porque
      // trae una comilla; dentro de cada grupo, por nombre.
      expect(lineas.some((l) => l === 'Docentes,,0A0690,DOCENTE UNO,"Doc""456"')).toBe(true);
      const alumnos = lineas.filter((l) => l.includes('20200001') || l.includes('20200002'));
      expect(alumnos[0]).toContain('PEREZ GARCIA');
      expect(alumnos[1]).toContain('"ZAPATA, LUIS"');
      expect(alumnos[0]).toContain('IS101 · 1');
    });

    it('si el navegador no sabe crear el enlace no descarga nada', () => {
      vi.stubGlobal('URL', {});
      render(<CredencialesIniciales credenciales={[credencial()]} />);
      fireEvent.click(screen.getByRole('button', { name: 'Descargar credenciales (CSV)' }));
      expect(descargas).toEqual([]);
    });
  });

  describe('imprimir las hojas', () => {
    afterEach(() => vi.restoreAllMocks());

    it('abre una ventana con una hoja por grupo y escapa el HTML de los nombres', () => {
      const escribir = vi.fn();
      const ventana = {
        document: { write: escribir, close: vi.fn() },
        focus: vi.fn(),
        print: vi.fn(),
      };
      vi.spyOn(window, 'open').mockReturnValue(ventana as unknown as Window);
      render(
        <CredencialesIniciales
          credenciales={[credencial({ nombre: 'O<b>BRIEN & "HIJOS"' }), docente]}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Imprimir hoja por sección' }));

      expect(window.open).toHaveBeenCalledWith('', '_blank');
      const html = String(escribir.mock.calls[0][0]);
      expect(html.match(/class="hoja"/g)).toHaveLength(2);
      expect(html).toContain('<h1>Docentes</h1>');
      expect(html).toContain('Usuario: <code>0A0690</code>');
      expect(html).toContain('Clave inicial: <code>Abc123</code>');
      // Lo que escribió la persona no puede inyectar HTML.
      expect(html).not.toContain('<b>');
      expect(html).toContain('&#60;b&#62;');
      expect(ventana.document.close).toHaveBeenCalled();
      expect(ventana.print).toHaveBeenCalled();
    });

    it('si el navegador bloquea la ventana no hace nada', () => {
      vi.spyOn(window, 'open').mockReturnValue(null);
      render(<CredencialesIniciales credenciales={[credencial()]} />);
      expect(() =>
        fireEvent.click(screen.getByRole('button', { name: 'Imprimir hoja por sección' })),
      ).not.toThrow();
    });
  });
});
