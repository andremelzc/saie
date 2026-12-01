/**
 * DO-12 — avisos por Telegram de las clases de un solo día: qué se les dice a los alumnos según el
 * suceso y cuándo se avisa a Coordinación.
 */
import {
  avisarClaseEnFecha,
  chatDeCoordinacion,
  mensajeParaAlumnos,
} from '../../../src/telegram/avisoClaseEnFecha';
import { enviarConReintentos } from '../../../src/telegram/notificador';

jest.mock('../../../src/services/aulaEnFecha.service', () => ({
  INCLUIR_CLASE_EN_FECHA: { marca: 'incluir' },
  franjaDeClase: () => ({ horaInicio: '18:00', horaFin: '20:00' }),
  espaciosDeClase: (c: { espacios: unknown[] }) => c.espacios,
}));
jest.mock('../../../src/telegram/notificador', () => ({ enviarConReintentos: jest.fn() }));

const enviar = jest.mocked(enviarConReintentos);

// 3 dic. 2026, 07:00 en Lima: la clase de las 18:00 no es urgente.
const AHORA = new Date('2026-12-03T12:00:00Z');
// 16:30 en Lima: faltan menos de 2 horas para las 18:00.
const AHORA_URGENTE = new Date('2026-12-03T21:30:00Z');

const aula = (identificador: string) => ({
  id: identificador,
  identificador,
  tipo: 'AULA_TEORICA',
  pabellon: 'Nuevo',
  piso: 2,
});

const clase = (o: Record<string, unknown> = {}): any => ({
  id: 'cf-1',
  seccionId: 'sec-1',
  fecha: new Date('2026-12-03T00:00:00Z'),
  estado: 'APROBADA',
  horarioId: 'h1',
  motivo: 'Proyector malogrado',
  seccion: { codigoSeccion: '2', curso: { nombre: 'ALGORITMOS' } },
  espacios: [aula('Aula 201')],
  ...o,
});

const CHAT_COORD = 'chat-coord';

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.TELEGRAM_CHAT_COORDINACION;
  enviar.mockResolvedValue('ENVIADO' as never);
});
afterAll(() => {
  delete process.env.TELEGRAM_CHAT_COORDINACION;
});

describe('chatDeCoordinacion', () => {
  it('sin la variable no hay chat', () => {
    expect(chatDeCoordinacion()).toBeNull();
  });

  it('una variable en blanco tampoco', () => {
    process.env.TELEGRAM_CHAT_COORDINACION = '   ';
    expect(chatDeCoordinacion()).toBeNull();
  });

  it('devuelve el chat sin espacios', () => {
    process.env.TELEGRAM_CHAT_COORDINACION = ` ${CHAT_COORD} `;
    expect(chatDeCoordinacion()).toBe(CHAT_COORD);
  });
});

describe('mensajeParaAlumnos', () => {
  it('una clase anulada vuelve a su aula habitual', () => {
    const m = mensajeParaAlumnos(clase({ estado: 'ANULADA' }), 'ANULADA', AHORA);
    expect(m).toBe(
      'Tu clase de hoy 18:00 de ALGORITMOS (Grupo 2 · Teoría) vuelve a su aula habitual.',
    );
  });

  it('una recuperación anulada dice que se anuló', () => {
    const m = mensajeParaAlumnos(clase({ horarioId: null }), 'ANULADA', AHORA);
    expect(m).toMatch(
      /^Se anuló la recuperación de ALGORITMOS \(Grupo 2 · Teoría\) del hoy 18:00\.$/,
    );
  });

  it('un cambio aprobado dice la nueva aula', () => {
    const m = mensajeParaAlumnos(clase(), 'APROBADA', AHORA);
    expect(m).toMatch(
      /^Tu clase de hoy 18:00 de ALGORITMOS \(Grupo 2 · Teoría\) cambió de aula: ahora es en .*Aula 201/,
    );
  });

  it('una reubicación aprobada se avisa igual que un cambio', () => {
    expect(mensajeParaAlumnos(clase(), 'REUBICADA', AHORA)).toMatch(/cambió de aula/);
  });

  it('una recuperación aprobada dice cuándo y dónde', () => {
    const m = mensajeParaAlumnos(clase({ horarioId: null }), 'APROBADA', AHORA);
    expect(m).toMatch(
      /^Recuperación de ALGORITMOS \(Grupo 2 · Teoría\): hoy 18:00, en Aula 201 · Pabellón Nuevo, piso 2\.$/,
    );
  });

  it('una clase de otro día muestra la fecha y la franja', () => {
    const m = mensajeParaAlumnos(
      clase({ fecha: new Date('2026-12-10T00:00:00Z') }),
      'APROBADA',
      AHORA,
    );
    expect(m).toMatch(/18:00–20:00/);
    expect(m).not.toMatch(/hoy/);
  });

  it('una clase sin aula lo dice y que Coordinación la busca', () => {
    expect(mensajeParaAlumnos(clase(), 'SIN_AULA', AHORA)).toBe(
      'Tu clase de hoy 18:00 de ALGORITMOS (Grupo 2 · Teoría) se quedó sin aula. Coordinación la está buscando.',
    );
  });

  it('un cambio todavía pendiente no se avisa a los alumnos', () => {
    const pendiente = clase({ estado: 'PENDIENTE' });
    expect(mensajeParaAlumnos(pendiente, 'APROBADA', AHORA)).toBeNull();
    expect(mensajeParaAlumnos(pendiente, 'SIN_AULA', AHORA)).toBeNull();
  });

  it('un rechazo o un pedido urgente no cambian nada para los alumnos', () => {
    expect(mensajeParaAlumnos(clase(), 'RECHAZADA', AHORA)).toBeNull();
    expect(mensajeParaAlumnos(clase(), 'URGENTE', AHORA)).toBeNull();
  });

  it('una clase que empieza en menos de 2 horas lleva el signo de alerta', () => {
    expect(mensajeParaAlumnos(clase(), 'APROBADA', AHORA_URGENTE)).toMatch(/^⚠️ /);
    expect(mensajeParaAlumnos(clase(), 'APROBADA', AHORA)).not.toMatch(/⚠️/);
  });

  it('sin espacios dice “sin aula por ahora”', () => {
    expect(mensajeParaAlumnos(clase({ espacios: [] }), 'APROBADA', AHORA)).toMatch(
      /sin aula por ahora/,
    );
  });

  it('una sección de laboratorio se rotula como laboratorio', () => {
    const m = mensajeParaAlumnos(
      clase({ seccion: { codigoSeccion: '2-LAB', curso: { nombre: 'ALGORITMOS' } } }),
      'SIN_AULA',
      AHORA,
    );
    expect(m).toMatch(/ALGORITMOS \(Grupo 2 · Laboratorio\)/);
  });
});

describe('avisarClaseEnFecha', () => {
  const cliente: any = {};
  const crearPrisma = (c: unknown, chats: string[] = []) =>
    ({
      claseEnFecha: { findUnique: jest.fn().mockResolvedValue(c) },
      vinculacionTelegram: {
        findMany: jest.fn().mockResolvedValue(chats.map((chatId) => ({ chatId }))),
      },
    }) as any;
  const llamar = (suceso: any, prisma: any, ahora: Date = AHORA): Promise<number> =>
    avisarClaseEnFecha({ claseEnFechaId: 'cf-1', suceso }, { prisma, cliente, ahora });

  it('una clase que ya no existe no avisa a nadie', async () => {
    const prisma = crearPrisma(null);
    expect(await llamar('APROBADA', prisma)).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
    expect(prisma.vinculacionTelegram.findMany).not.toHaveBeenCalled();
  });

  it('un cambio aprobado avisa a los alumnos vinculados de la sección', async () => {
    const prisma = crearPrisma(clase(), ['chat-1', 'chat-2']);
    expect(await llamar('APROBADA', prisma)).toBe(2);
    expect(prisma.vinculacionTelegram.findMany).toHaveBeenCalledWith({
      where: { activo: true, alumno: { matriculas: { some: { seccionId: 'sec-1' } } } },
      select: { chatId: true },
    });
    expect(enviar.mock.calls.map((c) => c[1])).toEqual(['chat-1', 'chat-2']);
    expect(enviar.mock.calls[0][2]).toMatch(/cambió de aula/);
  });

  it('un pedido urgente avisa solo a Coordinación, con el motivo', async () => {
    process.env.TELEGRAM_CHAT_COORDINACION = CHAT_COORD;
    const prisma = crearPrisma(clase(), ['chat-1']);
    expect(await llamar('URGENTE', prisma, AHORA_URGENTE)).toBe(1);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][1]).toBe(CHAT_COORD);
    expect(enviar.mock.calls[0][2]).toMatch(
      /Pedido urgente: ALGORITMOS \(Grupo 2 · Teoría\), hoy 18:00, pide .*Motivo: Proyector malogrado/,
    );
    expect(prisma.vinculacionTelegram.findMany).not.toHaveBeenCalled();
  });

  it('sin chat de Coordinación no se avisa del pedido urgente', async () => {
    const prisma = crearPrisma(clase());
    expect(await llamar('URGENTE', prisma)).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('una clase aprobada que se quedó sin aula avisa a Coordinación y a los alumnos', async () => {
    process.env.TELEGRAM_CHAT_COORDINACION = CHAT_COORD;
    const prisma = crearPrisma(clase({ espacios: [] }), ['chat-1']);
    expect(await llamar('SIN_AULA', prisma)).toBe(2);
    expect(enviar.mock.calls[0][1]).toBe(CHAT_COORD);
    expect(enviar.mock.calls[0][2]).toMatch(/se quedó sin aula\. Revísala en SAIE/);
    expect(enviar.mock.calls[1][1]).toBe('chat-1');
    expect(enviar.mock.calls[1][2]).toMatch(/se quedó sin aula\. Coordinación la está buscando/);
  });

  it('solo cuenta los avisos enviados y registra los que fallaron', async () => {
    const prisma = crearPrisma(clase(), ['chat-1', 'chat-2', 'chat-3']);
    enviar
      .mockResolvedValueOnce('ENVIADO' as never)
      .mockResolvedValueOnce('BLOQUEADO' as never)
      .mockResolvedValueOnce('ENVIADO' as never);
    expect(await llamar('APROBADA', prisma)).toBe(2);
  });

  it('un rechazo no manda nada', async () => {
    const prisma = crearPrisma(clase(), ['chat-1']);
    expect(await llamar('RECHAZADA', prisma)).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });
});
