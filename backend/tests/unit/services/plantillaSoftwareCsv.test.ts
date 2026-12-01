/**
 * F-12 — el software de los laboratorios y el de cada sección sale de dos CSV versionados:
 * validación por sí solos (`validarCsvSoftware`) y aplicación sobre los datos de la plantilla
 * (`aplicarSoftwareDeCsv`).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { CategoriaSoftware, TipoEspacio } from '@prisma/client';
import {
  aplicarSoftwareDeCsv,
  validarCsvSoftware,
  type DatosPlantilla,
} from '../../../src/services/plantilla.seed';

const CAT = Object.values(CategoriaSoftware)[0];
const CAB_LABS = 'pabellon,laboratorio,software,version,categoria';
const CAB_SECS = 'codigo_curso,codigo_seccion,periodo,software,version,comparacion';

let carpeta: string;
beforeAll(() => {
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'saie-csv-'));
});
afterAll(() => fs.rmSync(carpeta, { recursive: true, force: true }));

let contador = 0;
function csv(contenido: string): string {
  const ruta = path.join(carpeta, `archivo-${contador++}.csv`);
  fs.writeFileSync(ruta, contenido, 'utf-8');
  return ruta;
}
const archivos = (labs: string, secs: string) => ({
  laboratorios: csv(labs),
  secciones: csv(secs),
});

describe('validarCsvSoftware', () => {
  it('con los dos archivos correctos no hay errores', () => {
    const errores = validarCsvSoftware(
      archivos(
        `${CAB_LABS}\nAntiguo,Lab 01,Python,3.12,${CAT}\nAntiguo,Lab 01,Octave,9,${CAT}`,
        `${CAB_SECS}\nIS101,1-LAB,2026-2,Python,3.12,MINIMA`,
      ),
    );
    expect(errores).toEqual([]);
  });

  it('avisa del archivo que no se puede leer', () => {
    const errores = validarCsvSoftware({
      laboratorios: path.join(carpeta, 'no-existe.csv'),
      secciones: csv(`${CAB_SECS}\n`),
    });
    expect(errores).toHaveLength(1);
    expect(errores[0]).toMatch(/No se pudo leer .*no-existe\.csv/);
  });

  it('avisa de las columnas que faltan', () => {
    const errores = validarCsvSoftware(
      archivos('pabellon,laboratorio\nAntiguo,Lab 01', `${CAB_SECS}\n`),
    );
    expect(errores).toHaveLength(1);
    expect(errores[0]).toMatch(/faltan las columnas software, version, categoria/);
  });

  it('detecta campos vacíos, categorías inválidas y filas repetidas, con su número de fila', () => {
    const errores = validarCsvSoftware(
      archivos(
        [
          CAB_LABS,
          `Antiguo,Lab 01,,3.12,${CAT}`,
          'Antiguo,Lab 01,Python,3.12,NO_EXISTE',
          `Antiguo,Lab 01,Octave,9,${CAT}`,
          `Antiguo,Lab 01,OCTAVE,9,${CAT}`,
        ].join('\n'),
        [CAB_SECS, 'IS101,1-LAB,2026-2,,3.12,MINIMA', 'IS101,1-LAB,2026-2,Python,,MINIMA'].join(
          '\n',
        ),
      ),
    );
    expect(errores).toEqual(
      expect.arrayContaining([
        'software-laboratorios.csv fila 2: falta software',
        "software-laboratorios.csv fila 3: categoría 'NO_EXISTE' no válida",
        'software-laboratorios.csv fila 5: fila repetida',
        'software-secciones.csv fila 2: falta software',
      ]),
    );
    expect(errores.some((e) => /fila 3: falta/.test(e) && /secciones/.test(e))).toBe(false);
  });

  it('una fila de sección repetida se avisa', () => {
    const errores = validarCsvSoftware(
      archivos(
        `${CAB_LABS}\n`,
        [CAB_SECS, 'IS101,1-LAB,2026-2,Python,3.12,', 'IS101,1-LAB,2026-2,Python,3.12,'].join('\n'),
      ),
    );
    expect(errores).toEqual(['software-secciones.csv fila 3: fila repetida']);
  });
});

describe('aplicarSoftwareDeCsv', () => {
  const datosBase = (): DatosPlantilla =>
    ({
      espacios: [
        {
          identificador: 'Lab 01',
          pabellon: 'Antiguo',
          tipo: TipoEspacio.LABORATORIO,
          softwareInstalado: ['viejo'],
        },
        {
          identificador: 'Lab 02',
          pabellon: 'Antiguo',
          tipo: TipoEspacio.LABORATORIO,
          softwareInstalado: ['otro viejo'],
        },
        { identificador: 'Aula 101', pabellon: 'Antiguo', tipo: TipoEspacio.AULA_TEORICA },
      ],
      secciones: [
        {
          codigoCurso: 'IS101',
          codigoSeccion: '1-LAB',
          periodo: '2026-2',
          stackSoftwareRequerido: ['viejo'],
        },
        {
          codigoCurso: 'IS102',
          codigoSeccion: '1',
          periodo: '2026-2',
          stackSoftwareRequerido: ['viejo'],
        },
      ],
      categoriasSoftware: new Map<string, CategoriaSoftware>(),
    }) as unknown as DatosPlantilla;

  it('reemplaza el software de cada laboratorio y de cada sección, y deja vacío el que no figura', () => {
    const datos = datosBase();
    const errores: string[] = [];
    const avisos: string[] = [];
    aplicarSoftwareDeCsv(
      datos,
      archivos(
        `${CAB_LABS}\nAntiguo,Lab 01,Python,3.12,${CAT}\nAntiguo,Lab 01,Octave,,${CAT}`,
        `${CAB_SECS}\nIS101,1-LAB,2026-2,Python,3.12,MINIMA`,
      ),
      errores,
      avisos,
    );

    expect(errores).toEqual([]);
    expect(avisos).toEqual([]);
    const [lab1, lab2, aula] = datos.espacios;
    expect(lab1.softwareInstalado).toEqual(['Python 3.12', 'Octave']);
    expect(lab2.softwareInstalado).toEqual([]);
    expect(aula.softwareInstalado).toBeUndefined();
    expect(datos.secciones[0].stackSoftwareRequerido).toEqual(['Python 3.12']);
    expect(datos.secciones[1].stackSoftwareRequerido).toEqual([]);
    expect(datos.categoriasSoftware.size).toBeGreaterThan(0);
    expect([...datos.categoriasSoftware.values()]).toContain(CAT);
  });

  it('reporta como error la fila sin software, el laboratorio inexistente y la categoría inválida', () => {
    const datos = datosBase();
    const errores: string[] = [];
    aplicarSoftwareDeCsv(
      datos,
      archivos(
        [
          CAB_LABS,
          `Antiguo,Lab 01,,1,${CAT}`,
          `Antiguo,Lab 99,Python,3,${CAT}`,
          'Antiguo,Lab 01,Octave,9,RARA',
        ].join('\n'),
        `${CAB_SECS}\nIS101,1-LAB,2026-2,,3,MINIMA`,
      ),
      errores,
      [],
    );
    expect(errores).toEqual([
      'software-laboratorios.csv fila 2: falta el software',
      "software-laboratorios.csv fila 3: no hay un laboratorio 'Lab 99' en 'Antiguo'",
      "software-laboratorios.csv fila 4: categoría 'RARA' no válida",
      'software-secciones.csv fila 2: falta el software',
    ]);
    expect(datos.espacios[0].softwareInstalado).toEqual([]);
  });

  it('una sección que el Excel no tiene se ignora con un aviso, no con un error', () => {
    const datos = datosBase();
    const errores: string[] = [];
    const avisos: string[] = [];
    aplicarSoftwareDeCsv(
      datos,
      archivos(`${CAB_LABS}\n`, `${CAB_SECS}\nIS999,1,2025-1,Python,3,MINIMA`),
      errores,
      avisos,
    );
    expect(errores).toEqual([]);
    expect(avisos).toEqual([
      'software-secciones.csv fila 2: la sección IS999 / 1 (2025-1) no está en el Excel; se ignora',
    ]);
  });

  it('un archivo ilegible deja el error y no toca los datos de ese archivo', () => {
    const datos = datosBase();
    const errores: string[] = [];
    aplicarSoftwareDeCsv(
      datos,
      { laboratorios: path.join(carpeta, 'falta.csv'), secciones: csv(`${CAB_SECS}\n`) },
      errores,
      [],
    );
    expect(errores[0]).toMatch(/No se pudo leer/);
    // Sin filas, todos los laboratorios y secciones quedan sin software.
    expect(datos.espacios[0].softwareInstalado).toEqual([]);
    expect(datos.secciones[0].stackSoftwareRequerido).toEqual([]);
  });
});
