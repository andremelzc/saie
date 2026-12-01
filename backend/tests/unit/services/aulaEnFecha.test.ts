/**
 * DO-12: aula de una clase en una fecha concreta (cambios aprobados y recuperaciones).
 */
import {
  aClasePublica,
  aEspacioAsignado,
  aplicarClasesEnFecha,
  aulaDeClaseEnFecha,
  cargarClasesEnFecha,
  espaciosDeClase,
  franjaDeClase,
  nombreDeSeccion,
  ocupacionEnFecha,
  proximaSesionConFechas,
} from '../../../src/services/aulaEnFecha.service';

// Martes 1 dic. 2026, 10:00 en Lima.
const AHORA = new Date('2026-12-01T15:00:00Z');

const espacio = (id: string, piso = 1, distanciaAscensor: number | null = null) => ({
  id,
  identificador: `Aula ${id}`,
  tipo: 'AULA_TEORICA' as const,
  pabellon: 'NUEVO',
  piso,
  distanciaAscensor,
});

const seccion = (o: Record<string, unknown> = {}) => ({
  id: 's1',
  periodo: '2026-2',
  codigoSeccion: '1',
  tipoEspacioRequerido: 'AULA_TEORICA',
  curso: { codigo: 'IS101', nombre: 'Algoritmos' },
  docente: { nombre: 'Dra. García' },
  ...o,
});

const clase = (o: Record<string, unknown> = {}): any => ({
  id: 'cl1',
  seccionId: 's1',
  horarioId: 'h1',
  horario: { id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' },
  fecha: new Date('2026-12-03T00:00:00Z'),
  horaInicio: null,
  horaFin: null,
  estado: 'APROBADA',
  sinAula: false,
  seccion: seccion(),
  espacios: [{ espacioId: 'e2', espacio: espacio('e2') }],
  ...o,
});

const recuperacion = (o: Record<string, unknown> = {}) =>
  clase({
    id: 'rec1',
    horarioId: null,
    horario: null,
    fecha: new Date('2026-12-02T00:00:00Z'),
    horaInicio: '14:00',
    horaFin: '16:00',
    ...o,
  });

const sesion = (o: Record<string, unknown> = {}): any => ({
  seccionId: 's1',
  diaSemana: 'JUEVES',
  horaInicio: '08:00',
  horaFin: '10:00',
  espacios: [aEspacioAsignado(espacio('e1'))],
  ...o,
});

function dbMock(clases: any[] = []): any {
  return {
    claseEnFecha: { findMany: jest.fn().mockResolvedValue(clases) },
    asignacion: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  };
}

describe('helpers de espacios y franjas', () => {
  it('marca la accesibilidad según el piso y el ascensor', () => {
    expect(aEspacioAsignado(espacio('a', 1))).toMatchObject({
      accesible: true,
      accesoPorAscensor: false,
    });
    expect(aEspacioAsignado(espacio('b', 3, 12))).toMatchObject({
      accesible: true,
      accesoPorAscensor: true,
    });
    expect(aEspacioAsignado(espacio('c', 3, null))).toMatchObject({ accesible: false });
  });

  it('espaciosDeClase mapea los espacios de la clase', () => {
    expect(espaciosDeClase(clase()).map((e) => e.id)).toEqual(['e2']);
  });

  it('franjaDeClase usa la franja semanal o, en una recuperación, la propia', () => {
    expect(franjaDeClase(clase())).toEqual({
      diaSemana: 'JUEVES',
      horaInicio: '08:00',
      horaFin: '10:00',
    });
    expect(franjaDeClase(recuperacion())).toEqual({
      diaSemana: 'MIERCOLES',
      horaInicio: '14:00',
      horaFin: '16:00',
    });
    expect(franjaDeClase(recuperacion({ horaInicio: null, horaFin: null }))).toMatchObject({
      horaInicio: '00:00',
      horaFin: '00:00',
    });
  });

  it('nombreDeSeccion arma el texto de los mensajes', () => {
    expect(nombreDeSeccion(seccion() as any)).toBe('Algoritmos (sección 1)');
  });
});

describe('cargarClasesEnFecha', () => {
  it('no consulta nada con una lista de secciones vacía', async () => {
    const db = dbMock();
    expect(await cargarClasesEnFecha(db, { desde: '2026-12-01', seccionIds: [] })).toEqual([]);
    expect(db.claseEnFecha.findMany).not.toHaveBeenCalled();
  });

  it('filtra por rango, secciones y, por defecto, solo las aprobadas', async () => {
    const db = dbMock([clase()]);
    const r = await cargarClasesEnFecha(db, {
      desde: '2026-12-01',
      hasta: '2026-12-08',
      seccionIds: ['s1'],
    });
    expect(r).toHaveLength(1);
    const { where } = db.claseEnFecha.findMany.mock.calls[0][0];
    expect(where.fecha).toEqual({
      gte: new Date('2026-12-01T00:00:00.000Z'),
      lte: new Date('2026-12-08T00:00:00.000Z'),
    });
    expect(where.estado).toEqual({ in: ['APROBADA'] });
    expect(where.seccionId).toEqual({ in: ['s1'] });
  });

  it('acepta estados propios y omite hasta y secciones', async () => {
    const db = dbMock();
    await cargarClasesEnFecha(db, { desde: '2026-12-01', estados: ['PENDIENTE'] as any });
    const { where } = db.claseEnFecha.findMany.mock.calls[0][0];
    expect(where.fecha).toEqual({ gte: new Date('2026-12-01T00:00:00.000Z') });
    expect(where.estado).toEqual({ in: ['PENDIENTE'] });
    expect(where).not.toHaveProperty('seccionId');
  });

  it('devuelve vacío si el cliente no tiene el modelo', async () => {
    expect(await cargarClasesEnFecha({} as any, { desde: '2026-12-01' })).toEqual([]);
  });
});

describe('aulaDeClaseEnFecha', () => {
  it('devuelve el espacio del cambio aprobado', async () => {
    const db = dbMock([clase()]);
    const r = await aulaDeClaseEnFecha('s1', 'h1', '2026-12-03', db);
    expect(r.cambio?.id).toBe('cl1');
    expect(r.espacios.map((e) => e.id)).toEqual(['e2']);
    expect(db.asignacion.findFirst).not.toHaveBeenCalled();
  });

  it('cae a la asignación semanal si no hay cambio de esa franja', async () => {
    const db = dbMock([clase({ horarioId: 'otro' })]);
    db.asignacion.findFirst.mockResolvedValue({
      espacios: [{ espacio: espacio('e1') }],
    });
    const r = await aulaDeClaseEnFecha('s1', 'h1', '2026-12-03', db);
    expect(r.cambio).toBeNull();
    expect(r.espacios.map((e) => e.id)).toEqual(['e1']);
  });

  it('sin asignación vigente no hay aula', async () => {
    const db = dbMock();
    db.asignacion.findFirst.mockResolvedValue(null);
    const r = await aulaDeClaseEnFecha('s1', 'h1', '2026-12-03', db);
    expect(r).toEqual({ espacios: [], cambio: null });
  });
});

describe('aplicarClasesEnFecha', () => {
  it('sin clases por fecha devuelve las sesiones tal cual', async () => {
    const sesiones = [sesion()];
    expect(await aplicarClasesEnFecha(sesiones, ['s1'], dbMock(), AHORA)).toBe(sesiones);
  });

  it('pide solo los próximos 7 días de las secciones dadas', async () => {
    const db = dbMock();
    await aplicarClasesEnFecha([sesion()], ['s1'], db, AHORA);
    const { where } = db.claseEnFecha.findMany.mock.calls[0][0];
    expect(where.fecha.gte).toEqual(new Date('2026-12-01T00:00:00.000Z'));
    expect(where.fecha.lte).toEqual(new Date('2026-12-08T00:00:00.000Z'));
  });

  it('reemplaza el aula de la sesión con el cambio y guarda la habitual', async () => {
    const habitual = sesion().espacios;
    const r = await aplicarClasesEnFecha(
      [sesion(), sesion({ seccionId: 'otra' })],
      ['s1'],
      dbMock([clase()]),
      AHORA,
    );
    expect(r).toHaveLength(2);
    expect(r[0].espacios.map((e) => e.id)).toEqual(['e2']);
    expect(r[0].cambioEnFecha).toEqual({
      id: 'cl1',
      fecha: '2026-12-03',
      tipo: 'CAMBIO',
      sinAula: false,
      espaciosHabituales: habitual,
    });
    // La sesión de otra sección no cambia.
    expect(r[1].cambioEnFecha).toBeUndefined();
  });

  it('agrega las recuperaciones vigentes de la ventana', async () => {
    const lejana = recuperacion({ id: 'lejana', fecha: new Date('2026-12-08T00:00:00Z') });
    const pasada = recuperacion({
      id: 'pasada',
      fecha: new Date('2026-12-01T00:00:00Z'),
      horaInicio: '07:00',
      horaFin: '09:00',
    });
    const sinDocente = recuperacion({
      id: 'sin-doc',
      seccion: seccion({ docente: null }),
    });
    const r = await aplicarClasesEnFecha(
      [],
      ['s1'],
      dbMock([recuperacion(), lejana, pasada, sinDocente]),
      AHORA,
    );
    expect(r.map((s) => s.cambioEnFecha?.id)).toEqual(['rec1', 'sin-doc']);
    expect(r[0]).toMatchObject({
      seccionId: 's1',
      codigoCurso: 'IS101',
      nombreCurso: 'Algoritmos',
      codigoSeccion: '1',
      docenteNombre: 'Dra. García',
      diaSemana: 'MIERCOLES',
      horaInicio: '14:00',
      horaFin: '16:00',
      estadoAsignacion: 'VIGENTE',
      cambioEnFecha: { tipo: 'RECUPERACION', fecha: '2026-12-02', espaciosHabituales: [] },
    });
    expect(r[1].docenteNombre).toBeNull();
  });
});

describe('aClasePublica', () => {
  it('publica un cambio de aula', () => {
    expect(aClasePublica(clase({ sinAula: true }))).toMatchObject({
      fecha: '2026-12-03',
      diaSemana: 'JUEVES',
      tipo: 'CAMBIO',
      sinAula: true,
    });
  });

  it('publica una recuperación', () => {
    const r = aClasePublica(recuperacion());
    expect(r.tipo).toBe('RECUPERACION');
    expect(r.espacios.map((e) => e.id)).toEqual(['e2']);
  });
});

describe('proximaSesionConFechas', () => {
  const proxima = () =>
    ({
      diaSemana: 'JUEVES',
      horaInicio: '08:00',
      horaFin: '10:00',
      espacios: [aEspacioAsignado(espacio('e1'))],
    }) as any;

  it('sin sesión ni clases devuelve null', () => {
    expect(proximaSesionConFechas(null, [], AHORA)).toBeNull();
  });

  it('sin clases devuelve la próxima tal cual', () => {
    const p = proxima();
    expect(proximaSesionConFechas(p, [], AHORA)).toBe(p);
  });

  it('una recuperación anterior a la próxima franja la reemplaza', () => {
    const r = proximaSesionConFechas(proxima(), [recuperacion()], AHORA);
    expect(r?.cambioEnFecha).toMatchObject({ id: 'rec1', tipo: 'RECUPERACION' });
    expect(r?.horaInicio).toBe('14:00');
  });

  it('una recuperación sin sesión semanal es la próxima', () => {
    const r = proximaSesionConFechas(null, [recuperacion()], AHORA);
    expect(r?.cambioEnFecha?.id).toBe('rec1');
  });

  it('ignora recuperaciones que ya terminaron o vienen después', () => {
    const pasada = recuperacion({
      fecha: new Date('2026-12-01T00:00:00Z'),
      horaInicio: '07:00',
      horaFin: '09:00',
    });
    const posterior = recuperacion({ id: 'tarde', fecha: new Date('2026-12-04T00:00:00Z') });
    const p = proxima();
    expect(proximaSesionConFechas(p, [pasada, posterior], AHORA)).toBe(p);
  });

  it('aplica el cambio de aula de la fecha de la próxima sesión', () => {
    const p = proxima();
    const r = proximaSesionConFechas(p, [clase()], AHORA);
    expect(r?.espacios.map((e) => e.id)).toEqual(['e2']);
    expect(r?.cambioEnFecha).toEqual({
      id: 'cl1',
      fecha: '2026-12-03',
      tipo: 'CAMBIO',
      sinAula: false,
      espaciosHabituales: p.espacios,
    });
  });

  it('un cambio de otra fecha no se aplica', () => {
    const p = proxima();
    const otraSemana = clase({ fecha: new Date('2026-12-10T00:00:00Z') });
    expect(proximaSesionConFechas(p, [otraSemana], AHORA)).toBe(p);
  });
});

describe('ocupacionEnFecha', () => {
  const asignacion = {
    id: 'a1',
    seccionId: 's1',
    espacios: [{ espacioId: 'e1' }],
    seccion: {
      ...seccion(),
      horarios: [
        { id: 'h1', diaSemana: 'JUEVES', horaInicio: '08:00', horaFin: '10:00' },
        { id: 'h2', diaSemana: 'LUNES', horaInicio: '08:00', horaFin: '10:00' },
        { id: 'h3', diaSemana: 'JUEVES', horaInicio: '12:00', horaFin: '14:00' },
      ],
    },
  };

  function db(clases: any[]): any {
    const d = dbMock(clases);
    d.asignacion.findMany = jest.fn().mockResolvedValue([asignacion]);
    return d;
  }

  it('lista las franjas semanales de ese día', async () => {
    const d = db([]);
    const r = await ocupacionEnFecha(d, '2026-12-03', '2026-2');
    expect(r.map((o) => o.horarioId)).toEqual(['h1', 'h3']);
    expect(r[0]).toMatchObject({
      seccionId: 's1',
      asignacionId: 'a1',
      claseEnFecha: null,
      espacioIds: ['e1'],
      nombre: 'Algoritmos (sección 1)',
    });
    const { where } = d.asignacion.findMany.mock.calls[0][0];
    expect(where.seccion.horarios).toEqual({ some: { diaSemana: 'JUEVES' } });
    // Por defecto cuentan las pendientes.
    expect(d.claseEnFecha.findMany.mock.calls[0][0].where.estado).toEqual({
      in: ['PENDIENTE', 'APROBADA'],
    });
  });

  it('una franja movida por un cambio aprobado no ocupa su aula habitual', async () => {
    const r = await ocupacionEnFecha(db([clase()]), '2026-12-03', '2026-2');
    expect(r.map((o) => o.horarioId)).toEqual(['h3', 'h1']);
    const cambio = r[1];
    expect(cambio.claseEnFecha?.id).toBe('cl1');
    expect(cambio.asignacionId).toBeNull();
    expect(cambio.espacioIds).toEqual(['e2']);
    expect(cambio).toMatchObject({ horaInicio: '08:00', horaFin: '10:00' });
  });

  it('un cambio pendiente no libera el aula habitual', async () => {
    const r = await ocupacionEnFecha(db([clase({ estado: 'PENDIENTE' })]), '2026-12-03', '2026-2');
    expect(r.map((o) => o.horarioId)).toEqual(['h1', 'h3', 'h1']);
  });

  it('descarta otras clases de otro periodo o excluidas', async () => {
    const otroPeriodo = clase({ id: 'x', seccion: seccion({ periodo: '2026-1' }) });
    const excluida = recuperacion({ id: 'ex', fecha: new Date('2026-12-03T00:00:00Z') });
    const r = await ocupacionEnFecha(db([otroPeriodo, excluida]), '2026-12-03', '2026-2', {
      excluirClaseIds: ['ex'],
    });
    expect(r.map((o) => o.horarioId)).toEqual(['h1', 'h3']);
  });

  it('sin pendientes pide solo las aprobadas', async () => {
    const d = db([]);
    await ocupacionEnFecha(d, '2026-12-03', '2026-2', { incluirPendientes: false });
    expect(d.claseEnFecha.findMany.mock.calls[0][0].where.estado).toEqual({ in: ['APROBADA'] });
  });
});
