import { ClienteTelegram } from '../../../src/telegram/cliente';
import { LimitadorIntentos } from '../../../src/telegram/limitador';
import {
  ActualizacionTelegram,
  MENSAJES,
  procesarActualizacion,
} from '../../../src/telegram/bot.service';
import { desvincularChat, vincularChat } from '../../../src/telegram/vinculacion.service';
import * as authService from '../../../src/services/auth.service';
import { ActualizacionesVistas } from '../../../src/telegram/actualizacionesVistas';

describe('procesarActualizacion (Issue 3.25)', () => {
  let cliente: jest.Mocked<ClienteTelegram>;
  let limitador: LimitadorIntentos;
  let prisma: any;

  beforeEach(() => {
    cliente = {
      enviarMensaje: jest.fn().mockResolvedValue(undefined),
      borrarMensaje: jest.fn().mockResolvedValue(undefined),
    };
    limitador = new LimitadorIntentos(5, 15 * 60 * 1000, 15 * 60 * 1000);
    prisma = {
      vinculacionTelegram: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn(),
        delete: jest.fn(),
      },
      alumno: { findUnique: jest.fn() },
      cuenta: { findUnique: jest.fn() },
      $transaction: jest.fn((fn: any) => fn(prisma)),
    };
    jest.clearAllMocks();
  });

  const actualizacion = (texto?: string, type = 'private', id = 12345): ActualizacionTelegram => ({
    update_id: 1,
    message: {
      message_id: 99,
      text: texto,
      chat: { id, type },
    },
  });

  it('ignora actualizaciones sin texto o que no son chats privados', async () => {
    await procesarActualizacion(actualizacion(undefined, 'private'), {
      prisma,
      cliente,
      limitador,
    });
    await procesarActualizacion(actualizacion('22200101 clave123', 'group'), {
      prisma,
      cliente,
      limitador,
    });

    expect(cliente.enviarMensaje).not.toHaveBeenCalled();
    expect(cliente.borrarMensaje).not.toHaveBeenCalled();
  });

  it('responde bienvenida ante /start, /ayuda o /help', async () => {
    await procesarActualizacion(actualizacion('/start'), { prisma, cliente, limitador });
    expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.bienvenida);

    await procesarActualizacion(actualizacion('/ayuda'), { prisma, cliente, limitador });
    expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.bienvenida);
  });

  it('procesa /baja desactivando la vinculación', async () => {
    prisma.vinculacionTelegram.updateMany.mockResolvedValue({ count: 1 });
    await procesarActualizacion(actualizacion('/baja'), { prisma, cliente, limitador });

    expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.baja);
  });

  it('responde sinVinculacion ante /baja si no había una activa', async () => {
    prisma.vinculacionTelegram.updateMany.mockResolvedValue({ count: 0 });
    await procesarActualizacion(actualizacion('/baja'), { prisma, cliente, limitador });

    expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.sinVinculacion);
  });

  it('responde noEntendido si el mensaje no es comando ni son 2 palabras', async () => {
    await procesarActualizacion(actualizacion('hola solo una palabra'), {
      prisma,
      cliente,
      limitador,
    });
    expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.noEntendido);
    expect(cliente.borrarMensaje).not.toHaveBeenCalled();
  });

  describe('Vinculación con código de un solo uso (ES-05)', () => {
    const vigente = (o: Record<string, unknown> = {}) => ({
      id: 'cod-1',
      alumnoId: 'al-1',
      venceEn: new Date(Date.now() + 60_000),
      alumno: { id: 'al-1', nombre: 'Juan Pérez' },
      ...o,
    });

    beforeEach(() => {
      prisma.codigoVinculacionTelegram = {
        findUnique: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      };
    });

    it('si el mensaje parece código y clave, lo borra y no verifica nada', async () => {
      const verificar = jest.spyOn(authService, 'verificarCredenciales');

      await procesarActualizacion(actualizacion('22200101 claveSecreta'), {
        prisma,
        cliente,
        limitador,
      });

      expect(cliente.borrarMensaje).toHaveBeenCalledWith('12345', 99);
      expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.noEnviesClave);
      expect(verificar).not.toHaveBeenCalled();
    });

    it('informa bloqueo y no busca el código si el chat está bloqueado por fuerza bruta', async () => {
      for (let i = 0; i < 5; i++) {
        limitador.registrarFallo('12345');
      }

      await procesarActualizacion(actualizacion('123456'), { prisma, cliente, limitador });

      expect(cliente.enviarMensaje).toHaveBeenCalledWith(
        '12345',
        expect.stringContaining('Demasiados intentos'),
      );
      expect(prisma.codigoVinculacionTelegram.findUnique).not.toHaveBeenCalled();
    });

    it('vincula con un código vigente y responde felicitación', async () => {
      prisma.codigoVinculacionTelegram.findUnique.mockResolvedValue(vigente());
      prisma.vinculacionTelegram.findUnique.mockResolvedValue(null);

      await procesarActualizacion(actualizacion('123456'), { prisma, cliente, limitador });

      expect(cliente.enviarMensaje).toHaveBeenCalledWith(
        '12345',
        expect.stringContaining('Listo, Juan Pérez'),
      );
    });

    it('acepta el código que llega con /start desde el enlace', async () => {
      prisma.codigoVinculacionTelegram.findUnique.mockResolvedValue(vigente());
      prisma.vinculacionTelegram.findUnique.mockResolvedValue(null);

      await procesarActualizacion(actualizacion('/start 123456'), { prisma, cliente, limitador });

      expect(cliente.enviarMensaje).toHaveBeenCalledWith(
        '12345',
        expect.stringContaining('Listo, Juan Pérez'),
      );
    });

    it('responde chatEnUso si el chat ya está vinculado activamente a otro alumno', async () => {
      prisma.codigoVinculacionTelegram.findUnique.mockResolvedValue(vigente());
      prisma.vinculacionTelegram.findUnique.mockResolvedValue({
        id: 'v-otro',
        alumnoId: 'al-otro',
        activo: true,
      });

      await procesarActualizacion(actualizacion('123456'), { prisma, cliente, limitador });

      expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.chatEnUso);
    });

    it('responde codigoInvalido si el código no existe o venció', async () => {
      await procesarActualizacion(actualizacion('123456'), { prisma, cliente, limitador });
      expect(cliente.enviarMensaje).toHaveBeenCalledWith('12345', MENSAJES.codigoInvalido);

      prisma.codigoVinculacionTelegram.findUnique.mockResolvedValue(
        vigente({ venceEn: new Date(Date.now() - 1000) }),
      );
      await procesarActualizacion(actualizacion('123456'), { prisma, cliente, limitador });
      expect(cliente.enviarMensaje).toHaveBeenLastCalledWith('12345', MENSAJES.codigoInvalido);
    });
  });
});

describe('vincularChat y desvincularChat (Issue 3.25)', () => {
  it('libera chat inactivo de otro alumno antes de vincular el nuevo', async () => {
    const prisma = {
      codigoVinculacionTelegram: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cod-1',
          alumnoId: 'al-nuevo',
          venceEn: new Date(Date.now() + 60_000),
          alumno: { id: 'al-nuevo', nombre: 'Carlos' },
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      vinculacionTelegram: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'v-viejo', alumnoId: 'al-anterior', activo: false }),
        delete: jest.fn().mockResolvedValue({}),
        upsert: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    } as any;

    const res = await vincularChat('123', '654321', prisma);

    expect(res).toEqual({ resultado: 'VINCULADO', nombre: 'Carlos' });
    expect(prisma.vinculacionTelegram.delete).toHaveBeenCalledWith({ where: { id: 'v-viejo' } });
    expect(prisma.vinculacionTelegram.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { alumnoId: 'al-nuevo' },
      }),
    );
  });

  it('un código ya usado no vincula dos veces', async () => {
    const prisma = {
      codigoVinculacionTelegram: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cod-1',
          alumnoId: 'al-nuevo',
          venceEn: new Date(Date.now() + 60_000),
          alumno: { id: 'al-nuevo', nombre: 'Carlos' },
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      vinculacionTelegram: { upsert: jest.fn() },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    } as any;

    const res = await vincularChat('123', '654321', prisma);

    expect(res).toEqual({ resultado: 'CODIGO_INVALIDO' });
    expect(prisma.vinculacionTelegram.upsert).not.toHaveBeenCalled();
  });

  it('desvincularChat retorna false si no había vinculación activa', async () => {
    const prisma = {
      vinculacionTelegram: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    } as any;

    const res = await desvincularChat('123', prisma);
    expect(res).toBe(false);
  });
});

describe('Actualizaciones repetidas de Telegram (Issue 3.64, riesgo R46)', () => {
  it('el registro reconoce un update_id ya visto', () => {
    const vistas = new ActualizacionesVistas();
    expect(vistas.yaVista(10)).toBe(false);
    expect(vistas.yaVista(10)).toBe(true);
    expect(vistas.yaVista(11)).toBe(false);
  });

  it('olvida los más antiguos al superar su capacidad', () => {
    const vistas = new ActualizacionesVistas(2);
    vistas.yaVista(1);
    vistas.yaVista(2);
    vistas.yaVista(3);
    expect(vistas.yaVista(1)).toBe(false);
    expect(vistas.yaVista(3)).toBe(true);
  });

  it('el bot responde una sola vez aunque Telegram entregue dos veces el mismo mensaje', async () => {
    const cliente = {
      enviarMensaje: jest.fn().mockResolvedValue(undefined),
      borrarMensaje: jest.fn().mockResolvedValue(undefined),
    };
    const deps = {
      prisma: {} as never,
      cliente,
      limitador: new LimitadorIntentos(5, 1000, 1000),
      vistas: new ActualizacionesVistas(),
    };
    const actualizacion: ActualizacionTelegram = {
      update_id: 77,
      message: { message_id: 1, text: '/start', chat: { id: 5, type: 'private' } },
    };

    await procesarActualizacion(actualizacion, deps);
    await procesarActualizacion(actualizacion, deps);

    expect(cliente.enviarMensaje).toHaveBeenCalledTimes(1);
    expect(cliente.enviarMensaje).toHaveBeenCalledWith('5', MENSAJES.bienvenida);
  });
});
