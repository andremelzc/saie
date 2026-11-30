const prismaMock: any = {
  cuenta: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  alumno: { findUnique: jest.fn(), create: jest.fn() },
  docente: { findUnique: jest.fn(), create: jest.fn() },
  espacio: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
  espacioResponsable: { findUnique: jest.fn(), findMany: jest.fn() },
  espacioContiguo: { findMany: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
  asignacion: { findUnique: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
  seccion: { findMany: jest.fn(), count: jest.fn() },
  horario: { count: jest.fn() },
  matricula: { count: jest.fn() },
  periodo: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  importacion: { findFirst: jest.fn() },
  alerta: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  incidencia: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  registroAuditoria: { create: jest.fn() },
  $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prismaMock)),
};

jest.mock('../../src/lib/prisma', () => ({
  __esModule: true,
  get prisma() {
    return prismaMock;
  },
  get default() {
    return prismaMock;
  },
}));

import request from 'supertest';
import {
  RolCuenta,
  TipoEspacio,
  EstadoAlerta,
  TipoAlerta,
  EstadoIncidencia,
  PrioridadIncidencia,
  TipoIncidencia,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { firmarToken } from '../../src/services/auth.service';

process.env.JWT_SECRET = 'secreto-de-pruebas';

const app = createApp();
const bearer = (rol: RolCuenta, sub = 'cuenta-1') => `Bearer ${firmarToken({ sub, rol })}`;

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prismaMock));
  // F-17: las listas de pendientes son del periodo vigente.
  prismaMock.periodo.findFirst.mockResolvedValue({ codigo: '2026-2' });
  // F-01: datos cargados de cada periodo (secciones, horarios y matrículas).
  for (const modelo of ['seccion', 'horario', 'matricula']) {
    prismaMock[modelo].count.mockResolvedValue(0);
  }
});

describe('Endpoints Sprint 4 (Issue #267)', () => {
  describe('Protección transversal por rol', () => {
    it('rechaza 401 sin token en rutas admin', async () => {
      const res = await request(app).get('/api/v1/admin/alertas');
      expect(res.status).toBe(401);
    });

    it('rechaza 403 para rol ALUMNO o DOCENTE en panel admin', async () => {
      const resAlumno = await request(app)
        .get('/api/v1/admin/alertas')
        .set('Authorization', bearer(RolCuenta.ALUMNO));
      expect(resAlumno.status).toBe(403);

      const resDocente = await request(app)
        .get('/api/v1/admin/espacios')
        .set('Authorization', bearer(RolCuenta.DOCENTE));
      expect(resDocente.status).toBe(403);
    });

    it('rechaza 403 a JEFATURA_LABORATORIOS en rutas exclusivas de Coordinación', async () => {
      const tokenJefatura = bearer(RolCuenta.JEFATURA_LABORATORIOS);

      const resEspacio = await request(app)
        .post('/api/v1/admin/espacios')
        .set('Authorization', tokenJefatura)
        .send({
          identificador: 'A101',
          tipo: 'AULA_TEORICA',
          pabellon: 'A',
          piso: 1,
          aforoNominal: 30,
        });
      expect(resEspacio.status).toBe(403);

      const resAlumno = await request(app)
        .post('/api/v1/admin/alumnos')
        .set('Authorization', tokenJefatura)
        .send({ codigo: 'A2026', nombre: 'Test', correo: 't@test.com' });
      expect(resAlumno.status).toBe(403);

      const resDocente = await request(app)
        .post('/api/v1/admin/docentes')
        .set('Authorization', tokenJefatura)
        .send({
          codigoDocente: 'D2026',
          nombre: 'Test',
          correoInstitucional: 't@test.com',
          departamento: 'Sistemas',
        });
      expect(resDocente.status).toBe(403);

      const resReset = await request(app)
        .post('/api/v1/admin/usuarios/restablecer-clave')
        .set('Authorization', tokenJefatura)
        .send({ usuario: 'A2026' });
      expect(resReset.status).toBe(403);
    });
  });

  describe('Alertas (GET /admin/alertas y PATCH /admin/alertas/:id/resolver)', () => {
    it('GET /admin/alertas responde 200 con la lista de alertas pendientes', async () => {
      prismaMock.alerta.findMany.mockResolvedValue([
        {
          id: 'al-1',
          tipo: TipoAlerta.CAPACIDAD,
          motivo: 'Aforo superado',
          estado: EstadoAlerta.PENDIENTE,
          fechaDeteccion: new Date(),
          espacio: {
            id: 'e1',
            identificador: 'L101',
            tipo: TipoEspacio.LABORATORIO,
            pabellon: 'B',
            piso: 1,
            aforoNominal: 20,
            softwareInstalado: [],
            pcsMalogradas: 0,
          },
          asignacionesAfectadas: [],
        },
      ]);

      const res = await request(app)
        .get('/api/v1/admin/alertas')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe('al-1');
    });

    it('PATCH /admin/alertas/:id/resolver responde 200 al resolver', async () => {
      prismaMock.alerta.findUnique.mockResolvedValue({
        id: 'al-1',
        estado: EstadoAlerta.PENDIENTE,
        espacioId: 'e1',
      });
      prismaMock.alerta.update.mockResolvedValue({
        id: 'al-1',
        tipo: TipoAlerta.CAPACIDAD,
        estado: EstadoAlerta.RESUELTA,
        motivo: 'Resuelto',
        fechaDeteccion: new Date(),
        espacio: {
          id: 'e1',
          identificador: 'L101',
          pabellon: 'B',
          piso: 1,
        },
        asignacionesAfectadas: [],
      });

      const res = await request(app)
        .patch('/api/v1/admin/alertas/al-1/resolver')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));

      expect(res.status).toBe(200);
      expect(res.body.data.estado).toBe(EstadoAlerta.RESUELTA);
    });
  });

  describe('Mapa de Ocupación (GET /admin/mapa-ocupacion)', () => {
    it('responde 400 si falta el parámetro piso', async () => {
      const res = await request(app)
        .get('/api/v1/admin/mapa-ocupacion')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));
      expect(res.status).toBe(400);
    });

    it('responde 200 con los espacios del piso', async () => {
      prismaMock.espacio.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/api/v1/admin/mapa-ocupacion?piso=2&pabellon=A')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));

      expect(res.status).toBe(200);
      expect(res.body.data.espacios).toBeDefined();
    });
  });

  describe('Mapa de Ocupación del alumno (GET /estudiante/mapa-ocupacion, Issue 3.13)', () => {
    it('responde 400 si falta pabellon o piso', async () => {
      const sinPabellon = await request(app)
        .get('/api/v1/estudiante/mapa-ocupacion?piso=2')
        .set('Authorization', bearer(RolCuenta.ALUMNO));
      expect(sinPabellon.status).toBe(400);

      const sinPiso = await request(app)
        .get('/api/v1/estudiante/mapa-ocupacion?pabellon=A')
        .set('Authorization', bearer(RolCuenta.ALUMNO));
      expect(sinPiso.status).toBe(400);
    });

    it('responde 200 con los espacios del piso en modo solo lectura', async () => {
      prismaMock.espacio.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/api/v1/estudiante/mapa-ocupacion?pabellon=A&piso=2')
        .set('Authorization', bearer(RolCuenta.ALUMNO));

      expect(res.status).toBe(200);
      expect(res.body.data.pabellon).toBe('A');
      expect(res.body.data.piso).toBe(2);
      expect(res.body.data.espacios).toEqual([]);
    });
  });

  describe('Última importación (GET /admin/importaciones/ultima, Issue 4.54)', () => {
    const ruta = '/api/v1/admin/importaciones/ultima';
    const coordinacion = () => bearer(RolCuenta.COORDINACION_ACADEMICA);

    it('Coordinación recibe la última importación de cada tipo, con null para los que no hay', async () => {
      prismaMock.importacion.findFirst.mockImplementation(async ({ where }: any) =>
        where.tipo === 'MATRICULAS'
          ? {
              tipo: 'MATRICULAS',
              cuentaId: 'cuenta-1',
              fecha: new Date('2026-11-10T15:30:00Z'),
              filasRecibidas: 10,
              filasAceptadas: 10,
              filasRechazadas: 0,
              resultado: 'EXITOSA',
            }
          : null,
      );
      prismaMock.cuenta.findMany.mockResolvedValue([
        { id: 'cuenta-1', usuarioLogin: 'coordinacion', alumno: null, docente: null },
      ]);

      const res = await request(app).get(ruta).set('Authorization', coordinacion());

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.matriculas).toMatchObject({
        tipo: 'matriculas',
        cuenta: { id: 'cuenta-1', nombre: 'coordinacion' },
        filasRechazadas: 0,
        resultado: 'EXITOSA',
      });
      expect(res.body.data.horarios).toBeNull();
      expect(res.body.data.docentes).toBeNull();
      expect(res.body.data['cursos-secciones']).toBeNull();
    });

    it('con ?tipo= devuelve solo ese tipo', async () => {
      prismaMock.importacion.findFirst.mockResolvedValue(null);
      const res = await request(app)
        .get(`${ruta}?tipo=docentes`)
        .set('Authorization', coordinacion());
      expect(res.status).toBe(200);
      expect(Object.keys(res.body.data)).toEqual(['docentes']);
    });

    it('400 si el tipo no existe o hay parámetros desconocidos', async () => {
      expect(
        (await request(app).get(`${ruta}?tipo=otro`).set('Authorization', coordinacion())).status,
      ).toBe(400);
      expect(
        (await request(app).get(`${ruta}?x=1`).set('Authorization', coordinacion())).status,
      ).toBe(400);
    });

    it('401 sin token y 403 para Jefatura, alumno y docente (solo Coordinación carga datos)', async () => {
      expect((await request(app).get(ruta)).status).toBe(401);
      for (const rol of [RolCuenta.JEFATURA_LABORATORIOS, RolCuenta.ALUMNO, RolCuenta.DOCENTE]) {
        const res = await request(app).get(ruta).set('Authorization', bearer(rol));
        expect(res.status).toBe(403);
      }
    });
  });

  describe('Periodos (GET /admin/periodos, Issue 4.42)', () => {
    it('responde 200 con vigente y la lista de periodos para Coordinación y Jefatura', async () => {
      prismaMock.periodo.findMany.mockResolvedValue([
        { codigo: '2026-2', fechaInicio: null, fechaFin: null, estado: 'VIGENTE' },
        { codigo: '2026-1', fechaInicio: null, fechaFin: null, estado: 'CERRADO' },
      ]);

      for (const rol of [RolCuenta.COORDINACION_ACADEMICA, RolCuenta.JEFATURA_LABORATORIOS]) {
        const res = await request(app)
          .get('/api/v1/admin/periodos')
          .set('Authorization', bearer(rol));
        expect(res.status).toBe(200);
        const sinDatos = { conteos: { secciones: 0, horarios: 0, matriculas: 0 }, listo: false };
        expect(res.body).toEqual({
          success: true,
          data: {
            vigente: '2026-2',
            periodos: ['2026-2', '2026-1'],
            registrados: [
              {
                codigo: '2026-2',
                fechaInicio: null,
                fechaFin: null,
                estado: 'VIGENTE',
                ...sinDatos,
              },
              {
                codigo: '2026-1',
                fechaInicio: null,
                fechaFin: null,
                estado: 'CERRADO',
                ...sinDatos,
              },
            ],
          },
        });
      }
    });

    it('responde 401 sin token y 403 para alumno y docente', async () => {
      expect((await request(app).get('/api/v1/admin/periodos')).status).toBe(401);
      for (const rol of [RolCuenta.ALUMNO, RolCuenta.DOCENTE]) {
        const res = await request(app)
          .get('/api/v1/admin/periodos')
          .set('Authorization', bearer(rol));
        expect(res.status).toBe(403);
      }
    });

    describe('gestión (Issue 4.64)', () => {
      const coordinacion = bearer(RolCuenta.COORDINACION_ACADEMICA);
      const fila = (codigo: string, estado: string) => ({
        id: `id-${codigo}`,
        codigo,
        estado,
        fechaInicio: null,
        fechaFin: null,
      });

      it('POST registra un periodo en preparación y normaliza 2027-I', async () => {
        prismaMock.periodo.findUnique.mockResolvedValue(null);
        prismaMock.periodo.create.mockImplementation(async ({ data }: any) => ({
          id: 'n',
          fechaInicio: null,
          fechaFin: null,
          ...data,
        }));

        const res = await request(app)
          .post('/api/v1/admin/periodos')
          .set('Authorization', coordinacion)
          .send({ codigo: '2027-I' });

        expect(res.status).toBe(201);
        expect(res.body.data).toMatchObject({ codigo: '2027-1', estado: 'EN_PREPARACION' });
      });

      it('POST rechaza un código inválido con 400 sin crear nada', async () => {
        const res = await request(app)
          .post('/api/v1/admin/periodos')
          .set('Authorization', coordinacion)
          .send({ codigo: '2027-9' });

        expect(res.status).toBe(400);
        expect(prismaMock.periodo.create).not.toHaveBeenCalled();
      });

      it('activar concluye el vigente y activa el indicado (F-01)', async () => {
        const anterior = fila('2026-2', 'VIGENTE');
        const nuevo = fila('2027-1', 'EN_PREPARACION');
        prismaMock.periodo.findUnique.mockResolvedValue(nuevo);
        prismaMock.periodo.findFirst.mockResolvedValue(anterior);
        prismaMock.periodo.update.mockImplementation(async ({ where, data }: any) => ({
          ...(where.id === nuevo.id ? nuevo : anterior),
          ...data,
        }));
        // El periodo a activar ya tiene secciones, horarios y matrículas.
        for (const modelo of ['seccion', 'horario', 'matricula']) {
          prismaMock[modelo].count.mockResolvedValue(3);
        }

        const res = await request(app)
          .post('/api/v1/admin/periodos/2027-I/activar')
          .set('Authorization', coordinacion);

        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ codigo: '2027-1', estado: 'VIGENTE' });
        // El anterior queda concluido y conserva sus asignaciones.
        expect(prismaMock.periodo.update).toHaveBeenCalledWith({
          where: { id: anterior.id },
          data: { estado: 'CONCLUIDO' },
        });
        expect(prismaMock.asignacion.updateMany).not.toHaveBeenCalled();
      });

      it('cerrar deja el periodo en solo consulta', async () => {
        const vigente = fila('2026-2', 'VIGENTE');
        prismaMock.periodo.findUnique.mockResolvedValue(vigente);
        prismaMock.periodo.update.mockImplementation(async ({ data }: any) => ({
          ...vigente,
          ...data,
        }));
        prismaMock.asignacion.updateMany.mockResolvedValue({ count: 0 });

        prismaMock.alerta.updateMany.mockResolvedValue({ count: 0 });

        // F-01: cerrar exige escribir el código del periodo.
        const sinConfirmar = await request(app)
          .post('/api/v1/admin/periodos/2026-2/cerrar')
          .set('Authorization', coordinacion)
          .send({ confirmacion: '2026' });
        expect(sinConfirmar.status).toBe(400);

        const res = await request(app)
          .post('/api/v1/admin/periodos/2026-2/cerrar')
          .set('Authorization', coordinacion)
          .send({ confirmacion: '2026-2' });

        expect(res.status).toBe(200);
        expect(res.body.data.estado).toBe('CERRADO');
      });

      it('activar un periodo cerrado responde 409', async () => {
        prismaMock.periodo.findUnique.mockResolvedValue(fila('2026-1', 'CERRADO'));
        const res = await request(app)
          .post('/api/v1/admin/periodos/2026-1/activar')
          .set('Authorization', coordinacion);
        expect(res.status).toBe(409);
      });

      it('Jefatura, alumno y docente no pueden gestionar periodos (403) ni sin token (401)', async () => {
        expect((await request(app).post('/api/v1/admin/periodos').send({})).status).toBe(401);
        for (const rol of [RolCuenta.JEFATURA_LABORATORIOS, RolCuenta.ALUMNO, RolCuenta.DOCENTE]) {
          for (const ruta of [
            '/api/v1/admin/periodos',
            '/api/v1/admin/periodos/2026-2/activar',
            '/api/v1/admin/periodos/2026-2/cerrar',
          ]) {
            const res = await request(app).post(ruta).set('Authorization', bearer(rol)).send({});
            expect(res.status).toBe(403);
          }
        }
      });
    });

    it('sin periodos registrados responde lista vacía y vigente null', async () => {
      prismaMock.periodo.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/api/v1/admin/periodos')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ vigente: null, periodos: [], registrados: [] });
    });
  });

  describe('Secciones Escaladas (GET /admin/secciones-escaladas)', () => {
    it('responde 200 con la lista de secciones', async () => {
      prismaMock.asignacion.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/api/v1/admin/secciones-escaladas?periodo=2026-1')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));

      expect(res.status).toBe(200);
      expect(res.body.data.secciones).toEqual([]);
      expect(res.body.data.total).toBe(0);
    });
  });

  describe('Incidencias (GET /admin/incidencias y PATCH /admin/incidencias/:id/resolver)', () => {
    it('GET /admin/incidencias responde 200 con lista', async () => {
      prismaMock.incidencia.findMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/api/v1/admin/incidencias')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA));

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });

    it('PATCH /admin/incidencias/:id/resolver responde 200 al cerrar', async () => {
      prismaMock.incidencia.findUnique.mockResolvedValue({
        id: 'inc-1',
        espacioId: 'e-1',
        estado: EstadoIncidencia.PENDIENTE,
      });
      prismaMock.incidencia.update.mockResolvedValue({
        id: 'inc-1',
        tipo: TipoIncidencia.EQUIPO_NO_OPERATIVO,
        asignacionId: 'asig-1',
        espacioId: 'e-1',
        estado: EstadoIncidencia.RESUELTA,
        docenteId: 'doc-1',
        descripcion: 'Problema resuelto',
        prioridad: PrioridadIncidencia.MEDIA,
        evidencia: null,
        fechaReporte: new Date(),
        identificadorSeguimiento: 'INC-12345678',
        comentarioCierre: 'Se reparó la PC',
        fechaCierre: new Date(),
        espacio: {
          id: 'e-1',
          identificador: 'L1',
          tipo: TipoEspacio.LABORATORIO,
          pabellon: 'B',
          piso: 1,
          aforoNominal: 20,
          softwareInstalado: [],
          pcsMalogradas: 0,
        },
        docente: { codigoDocente: 'D01', nombre: 'Profesor X' },
        asignacion: {
          seccion: {
            curso: { codigo: 'CS101', nombre: 'Intro' },
            codigoSeccion: '01',
          },
        },
      });

      const res = await request(app)
        .patch('/api/v1/admin/incidencias/inc-1/resolver')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA))
        .send({ estado: 'RESUELTA', comentario: 'Se reparó la PC con éxito' });

      expect(res.status).toBe(200);
      expect(res.body.data.estado).toBe(EstadoIncidencia.RESUELTA);
    });
  });

  describe('Altas de Alumnos y Docentes (POST /admin/alumnos y POST /admin/docentes)', () => {
    it('POST /admin/alumnos responde 201 al crear alumno', async () => {
      prismaMock.alumno.findUnique.mockResolvedValue(null);
      prismaMock.cuenta.findUnique.mockResolvedValue(null);
      prismaMock.alumno.create.mockResolvedValue({
        id: 'al-nuevo',
        codigo: '20261111',
        nombre: 'Nuevo Alumno',
      });

      const res = await request(app)
        .post('/api/v1/admin/alumnos')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA))
        .send({ codigo: '20261111', nombre: 'Nuevo Alumno', correo: 'nalumno@unmsm.edu.pe' });

      expect(res.status).toBe(201);
      expect(res.body.data.codigo).toBe('20261111');
      expect(res.body.data.debeCambiarClave).toBe(true);
    });

    it('POST /admin/docentes responde 201 al crear docente', async () => {
      prismaMock.docente.findUnique.mockResolvedValue(null);
      prismaMock.cuenta.findUnique.mockResolvedValue(null);
      prismaMock.docente.create.mockResolvedValue({
        id: 'doc-nuevo',
        codigoDocente: '0261111',
        nombre: 'Nuevo Docente',
      });

      const res = await request(app)
        .post('/api/v1/admin/docentes')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA))
        .send({
          codigoDocente: '0261111',
          nombre: 'Nuevo Docente',
          correoInstitucional: 'ndocente@unmsm.edu.pe',
          departamento: 'Sistemas',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.codigo).toBe('0261111');
      expect(res.body.data.rol).toBe(RolCuenta.DOCENTE);
    });
  });

  describe('Restablecer clave (POST /admin/usuarios/restablecer-clave)', () => {
    it('responde 200 con nueva clave generada', async () => {
      prismaMock.alumno.findUnique.mockResolvedValue({
        id: 'al-1',
        codigo: 'A2026111',
        nombre: 'Alumno Test',
        cuentaId: 'c-1',
      });
      prismaMock.cuenta.findUnique.mockResolvedValue({
        id: 'c-1',
        rol: RolCuenta.ALUMNO,
      });
      prismaMock.cuenta.update.mockResolvedValue({ id: 'c-1' });

      const res = await request(app)
        .post('/api/v1/admin/usuarios/restablecer-clave')
        .set('Authorization', bearer(RolCuenta.COORDINACION_ACADEMICA))
        .send({ usuario: 'A2026111' });

      expect(res.status).toBe(200);
      expect(res.body.data.claveInicial).toBeDefined();
      expect(res.body.data.debeCambiarClave).toBe(true);
    });
  });

  describe('Cambiar clave (POST /auth/cambiar-clave)', () => {
    it('responde 401 si no hay token', async () => {
      const res = await request(app)
        .post('/api/v1/auth/cambiar-clave')
        .send({ claveActual: '123', claveNueva: '456' });
      expect(res.status).toBe(401);
    });
  });
});
