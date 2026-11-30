import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import InicioAdmin from './InicioAdmin';
import {
  ejecutarCorrida,
  obtenerAlertas,
  obtenerEscaladas,
  obtenerLaboratoriosConEstado,
  obtenerSecciones,
  obtenerUltimaCorrida,
} from '../../services/admin';
import type { LaboratorioConEstadoDTO } from '../../services/admin';
import { obtenerResumenPendientes, obtenerResumenSolicitudes } from '../../services/pendientes';
import {
  cargarSeccionesSinSoftware,
  type SeccionSinSoftware,
} from '../../services/seccionesSinSoftware';
import { vaciarCacheCarga } from '../../hooks/useCarga';
import type {
  AlertaDTO,
  ReglaVerificacion,
  ResultadoVerificacionDTO,
  ResumenAsignacionDTO,
  SeccionesEscaladasDTO,
} from '../../types/admin';

let rol = 'COORDINACION_ACADEMICA';
vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ sesion: { rol }, cerrarSesion: vi.fn() }),
}));
vi.mock('../../services/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/admin')>()),
  obtenerLaboratoriosConEstado: vi.fn(),
  obtenerAlertas: vi.fn(),
  obtenerEscaladas: vi.fn(),
  obtenerUltimaCorrida: vi.fn(),
  obtenerSecciones: vi.fn(),
  // Issue 2.26: fuera de la ventana el botón de reorganizar no aparece.
  obtenerReorganizacion: vi.fn().mockResolvedValue({ disponible: false, simulacion: null }),
  ejecutarReorganizacion: vi.fn(),
  ejecutarCorrida: vi.fn(),
}));
vi.mock('../../services/pendientes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/pendientes')>()),
  obtenerResumenPendientes: vi.fn(),
  obtenerResumenSolicitudes: vi.fn(),
}));
vi.mock('../../services/seccionesSinSoftware', () => ({
  cargarSeccionesSinSoftware: vi.fn(),
}));

/** Valor de una métrica: la `dd` que sigue a su `dt` (Issue 4.52). */
const valorMetrica = (etiqueta: string) => screen.getByText(etiqueta).nextElementSibling;
/** La tarjeta entera de una métrica (cifra, detalle y enlace). */
const tarjetaMetrica = (etiqueta: string) => screen.getByText(etiqueta).parentElement!;

const alertas = vi.mocked(obtenerAlertas);
const laboratorios = vi.mocked(obtenerLaboratoriosConEstado);
const escaladas = vi.mocked(obtenerEscaladas);
const ultima = vi.mocked(obtenerUltimaCorrida);
const corrida = vi.mocked(ejecutarCorrida);
const resumenPendientes = vi.mocked(obtenerResumenPendientes);
const resumenSolicitudes = vi.mocked(obtenerResumenSolicitudes);
const sinSoftware = vi.mocked(cargarSeccionesSinSoftware);

const alerta = (o: Partial<AlertaDTO>): AlertaDTO => ({
  id: 'a',
  tipo: 'SOFTWARE',
  estado: 'PENDIENTE',
  motivo: 'm',
  fechaDeteccion: '2026-10-10T10:00:00Z',
  espacio: { id: 'e', identificador: 'LAB-1', pabellon: 'A', piso: 1 },
  asignacionesAfectadas: [],
  ...o,
});

const conEscaladas: SeccionesEscaladasDTO = {
  periodo: '2026-II',
  total: 2,
  secciones: [
    {
      asignacionId: 'x1',
      fechaEscalamiento: '2026-10-10T10:00:00Z',
      motivoEscalamiento:
        '[HORARIO_BLOQUEADO] Todos los espacios están ocupados el lunes a las 08:00',
      seccion: {
        id: 'sec1',
        codigoCurso: 'IS101',
        nombreCurso: 'Algoritmos',
        codigoSeccion: '01',
        periodo: '2026-II',
        docenteNombre: null,
        tipoEspacioRequerido: 'AULA_TEORICA',
        alumnosMatriculados: 45,
      },
    },
    {
      asignacionId: 'x2',
      fechaEscalamiento: '2026-10-10T10:00:00Z',
      motivoEscalamiento: null,
      seccion: {
        id: 'sec2',
        codigoCurso: 'IS202',
        nombreCurso: 'Bases de datos',
        codigoSeccion: '02',
        periodo: '2026-II',
        docenteNombre: 'Ana',
        tipoEspacioRequerido: 'LABORATORIO',
        alumnosMatriculados: 20,
      },
    },
  ],
};

const resumen: ResumenAsignacionDTO = {
  modo: 'periodo',
  periodo: '2026-II',
  corridaId: 'c1',
  totalSecciones: 10,
  asignadas: 6,
  mantenidas: 2,
  escaladas: 2,
  verificacion: null,
  resultados: [],
};

const REGLAS: ReglaVerificacion[] = [
  'DOBLE_RESERVA',
  'CAPACIDAD_SUFICIENTE',
  'TIPO_HOMOGENEO',
  'BLOQUE_CONTIGUO',
  'SOFTWARE_COMPLETO',
  'ESCALADA_CON_MOTIVO',
  'UNA_VIGENTE_POR_SECCION',
];

const reglaConforme = (regla: ReglaVerificacion) => ({
  regla,
  descripcion: regla,
  revisadas: 8,
  cumplen: 8,
  violaciones: [],
});

const verificacionConforme: ResultadoVerificacionDTO = {
  conforme: true,
  totalRevisadas: 8,
  totalViolaciones: 0,
  reglas: REGLAS.map(reglaConforme),
};

const verificacionNoConforme: ResultadoVerificacionDTO = {
  conforme: false,
  totalRevisadas: 8,
  totalViolaciones: 1,
  reglas: REGLAS.map((regla) =>
    regla === 'CAPACIDAD_SUFICIENTE'
      ? {
          regla,
          descripcion: regla,
          revisadas: 8,
          cumplen: 7,
          violaciones: [
            {
              regla,
              asignacionId: 'a1',
              seccionId: 'sec1',
              codigoSeccion: '01',
              detalle: 'Aforo insuficiente para 45 alumnos',
            },
          ],
        }
      : reglaConforme(regla),
  ),
};

const montar = () =>
  render(
    <MemoryRouter>
      <InicioAdmin />
    </MemoryRouter>,
  );

const sinHorario: SeccionesEscaladasDTO['secciones'][number] = {
  asignacionId: 'x3',
  fechaEscalamiento: '2026-10-10T10:00:00Z',
  motivoEscalamiento: '[SIN_HORARIOS_DEFINIDOS] La sección DEMO no tiene horario',
  seccion: {
    id: 'sec3',
    codigoCurso: 'DEMO001',
    nombreCurso: 'Demo',
    codigoSeccion: 'DEMO',
    periodo: '2026-II',
    docenteNombre: null,
    tipoEspacioRequerido: 'AULA_TEORICA',
    alumnosMatriculados: 1,
  },
};

const ALGORITMOS = 'Algoritmos · Grupo 01 · Teoría';

/** Espera a que cargue la lista de alertas del Inicio (la fila de Algoritmos). */
const esperarFilas = () => screen.findByRole('link', { name: `Resolver ${ALGORITMOS}` });

/** «Asignar aulas del periodo» y luego confirmar en el diálogo. */
async function correrAsignacion() {
  await esperarFilas();
  fireEvent.click(screen.getByRole('button', { name: 'Asignar aulas del periodo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sí, asignar aulas' }));
}

const BOTON_DETALLE = 'Comprobación de la asignación: ver el detalle de las reglas';

describe('Inicio del panel administrativo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vaciarCacheCarga();
    rol = 'COORDINACION_ACADEMICA';
    alertas.mockResolvedValue([alerta({ id: '1' }), alerta({ id: '2', tipo: 'CAPACIDAD' })]);
    escaladas.mockResolvedValue(conEscaladas);
    ultima.mockResolvedValue(null);
    vi.mocked(obtenerSecciones).mockResolvedValue({ items: [], total: 0, pagina: 1, limite: 1 });
    resumenSolicitudes.mockResolvedValue({
      accesibilidad: 1,
      tipoAula: 0,
      software: 2,
      clasesDia: 0,
      total: 3,
    });
  });

  describe('Coordinación (Issue 4.20)', () => {
    it('cuenta las alertas pendientes y las solicitudes, y enlaza a cada lista', async () => {
      montar();
      await esperarFilas();

      expect(screen.getByText('Asignación de aulas · Periodo 2026-II')).toBeInTheDocument();
      // 2 secciones sin aula + 2 alertas de aula.
      expect(valorMetrica('Alertas pendientes')).toHaveTextContent('4');
      expect(tarjetaMetrica('Alertas pendientes')).toHaveTextContent(
        '2 sin aula · 2 con aula afectada',
      );
      expect(screen.getByRole('link', { name: 'Ver alertas' })).toHaveAttribute(
        'href',
        '/admin/alertas',
      );
      expect(valorMetrica('Solicitudes por atender')).toHaveTextContent('3');
      expect(screen.getByRole('link', { name: 'Atender solicitudes' })).toHaveAttribute(
        'href',
        '/admin/solicitudes',
      );
      expect(screen.getByRole('heading', { name: 'Alertas (4)' })).toBeInTheDocument();
    });

    it('lista las secciones sin aula y las alertas, cada una con «Resolver»', async () => {
      montar();
      const enlace = await esperarFilas();

      expect(enlace).toHaveAttribute('href', '/admin/alertas?seccion=sec1');
      const fila = enlace.closest('li')!;
      expect(within(fila).getByText('Sin aula')).toBeInTheDocument();
      expect(fila).toHaveTextContent('Horario ocupado');
      // La sección sin motivo registrado igual aparece.
      expect(
        screen.getByRole('link', { name: 'Resolver Bases de datos · Grupo 02 · Laboratorio' }),
      ).toHaveAttribute('href', '/admin/alertas?seccion=sec2');
      // Las alertas de aula, con su motivo dicho como lo que pasa.
      const filas = screen
        .getAllByRole('listitem')
        .filter((li) => /Aula afectada/.test(li.textContent ?? ''));
      expect(filas).toHaveLength(2);
      expect(filas[0]).toHaveTextContent('Falta software');
      expect(filas[1]).toHaveTextContent('No caben');
      expect(within(filas[0]).getByRole('link', { name: /^Resolver/ })).toHaveAttribute(
        'href',
        '/admin/alertas?alerta=1',
      );
    });

    it('rotula «2-LAB» como grupo y laboratorio, con su horario', async () => {
      escaladas.mockResolvedValue({
        periodo: '2026-2',
        total: 1,
        secciones: [
          {
            asignacionId: 'x9',
            fechaEscalamiento: '2026-11-25T10:00:00Z',
            motivoEscalamiento:
              '[SOFTWARE_FALTANTE] Ningún laboratorio disponible en la franja horaria cuenta con el stack de software requerido: [MySQL].',
            seccion: {
              id: 'sec9',
              codigoCurso: '202SW0503',
              nombreCurso: 'BASE DE DATOS I',
              codigoSeccion: '2-LAB',
              periodo: '2026-2',
              docenteNombre: null,
              tipoEspacioRequerido: 'LABORATORIO',
              alumnosMatriculados: 7,
              horarios: [{ diaSemana: 'LUNES', horaInicio: '17:00', horaFin: '19:00' }],
            },
          },
        ],
      });
      montar();

      // «2-LAB» se leía como «Laboratorio 2»: ahora es «Grupo 2 · Laboratorio».
      const enlace = await screen.findByRole('link', {
        name: 'Resolver Base de Datos I · Grupo 2 · Laboratorio',
      });
      const fila = enlace.closest('li')!;
      expect(fila).toHaveTextContent('Software faltante');
      expect(fila).toHaveTextContent('Lunes 17:00–19:00');
    });

    it('avisa de las secciones sin horario aparte, como datos incompletos (Issue 2.25)', async () => {
      alertas.mockResolvedValue([]);
      escaladas.mockResolvedValue({
        ...conEscaladas,
        total: 3,
        secciones: [...conEscaladas.secciones, sinHorario],
      });
      montar();

      expect(
        await screen.findByText('Datos incompletos: falta cargar el horario de 1 sección.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Completar horarios' })).toHaveAttribute(
        'href',
        '/admin/secciones?estado=SIN_HORARIO',
      );
      expect(screen.getByRole('link', { name: 'Cargar CSV de horarios' })).toHaveAttribute(
        'href',
        '/admin/carga#carga-horarios',
      );
      // No cuenta como alerta ni aparece en la lista.
      await waitFor(() => expect(valorMetrica('Alertas pendientes')).toHaveTextContent('2'));
      expect(screen.queryByRole('link', { name: /Resolver Demo/ })).toBeNull();
    });

    it('sin alertas lo dice', async () => {
      escaladas.mockResolvedValue({ periodo: null, total: 0, secciones: [] });
      alertas.mockResolvedValue([]);
      montar();
      expect(await screen.findByText('Nada por resolver')).toBeInTheDocument();
      expect(
        screen.getByText('Todas las secciones tienen aula y no hay alertas.'),
      ).toBeInTheDocument();
    });

    it('si solo quedan secciones con datos incompletos, no dice que todas tienen aula', async () => {
      escaladas.mockResolvedValue({ periodo: '2026-II', total: 1, secciones: [sinHorario] });
      alertas.mockResolvedValue([]);
      montar();
      expect(
        await screen.findByText(
          'Ninguna sección espera tu decisión. Las que aún no tienen aula es porque les faltan datos.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Todas las secciones tienen aula/)).toBeNull();
    });

    it('avisa de las secciones que aún no tienen aula y ofrece asignarlas', async () => {
      escaladas.mockResolvedValue({ periodo: '2026-II', total: 0, secciones: [], sinAsignar: 3 });
      alertas.mockResolvedValue([]);
      montar();
      expect(
        await screen.findByText('3 secciones todavía no tienen aula asignada.'),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Asignar aulas' }));
      expect(screen.getByRole('alertdialog')).toHaveTextContent(/Se volverán a asignar las aulas/);
    });

    it('recuerda la última asignación guardada', async () => {
      ultima.mockResolvedValue({
        corridaId: 'c0',
        periodo: '2026-II',
        fecha: '2026-11-20T10:00:00Z',
        origen: 'TIEMPO',
        totalSecciones: null,
        asignadas: null,
        mantenidas: null,
        escaladas: null,
        verificacion: null,
        conforme: true,
      });
      montar();
      expect(await screen.findByText(/^Última asignación:/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ver en el Historial' })).toHaveAttribute(
        'href',
        '/admin/auditoria',
      );
      // Sin detalle guardado, solo el veredicto.
      expect(screen.getByRole('button', { name: BOTON_DETALLE })).toHaveTextContent('Conforme');
    });

    it('pide confirmación, ejecuta la corrida y muestra el desglose', async () => {
      corrida.mockResolvedValue(resumen);
      montar();
      await esperarFilas();
      fireEvent.click(screen.getByRole('button', { name: 'Asignar aulas del periodo' }));
      expect(screen.getByText(/Se volverán a asignar las aulas/)).toBeInTheDocument();
      expect(corrida).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Sí, asignar aulas' }));
      expect(
        await screen.findByText(
          /Asignación terminada: se revisaron 10 secciones del periodo · 6 con aula nueva · 2 conservan la suya\./,
        ),
      ).toBeInTheDocument();
      await waitFor(() => expect(escaladas).toHaveBeenCalledTimes(2));
      expect(alertas).toHaveBeenCalledTimes(2);
    });

    it('avisa que la corrida puede tardar mientras se ejecuta (Issue 4.56)', async () => {
      let terminar: (r: typeof resumen) => void = () => undefined;
      corrida.mockReturnValue(new Promise((resolver) => (terminar = resolver)));
      montar();
      await correrAsignacion();

      expect(await screen.findByText(/puede tardar hasta 1 min/i)).toBeInTheDocument();
      terminar(resumen);
      await waitFor(() => expect(screen.queryByText(/puede tardar hasta 1 min/i)).toBeNull());
    });

    it('ante un tiempo agotado no afirma que falló y ofrece actualizar (Issue 4.56)', async () => {
      corrida.mockRejectedValue({ code: 'ECONNABORTED', response: undefined });
      montar();
      await correrAsignacion();

      expect(await screen.findByText(/Puede que se haya completado/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar datos' }));
      await waitFor(() => expect(escaladas).toHaveBeenCalledTimes(2));
      expect(corrida).toHaveBeenCalledTimes(1);
    });

    it('con una corrida en curso (409) deshabilita «Asignar aulas» y explica por qué (Issue 4.56)', async () => {
      corrida.mockRejectedValue({
        response: { status: 409, data: { success: false, message: 'Ya hay una corrida en curso' } },
      });
      montar();
      await correrAsignacion();

      expect(await screen.findByText(/Hay otra asignación en curso/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Asignar aulas del periodo' })).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: 'Comprobar de nuevo' }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Asignar aulas del periodo' })).toBeEnabled(),
      );
    });

    it('permite cancelar la corrida sin llamar al backend', async () => {
      montar();
      await esperarFilas();

      fireEvent.click(screen.getByRole('button', { name: 'Asignar aulas del periodo' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByText(/Se volverán a asignar las aulas/)).toBeNull();
      expect(corrida).not.toHaveBeenCalled();
    });

    it('muestra el veredicto conforme del verificador (Issue 2.17)', async () => {
      corrida.mockResolvedValue({ ...resumen, verificacion: verificacionConforme });
      montar();
      await correrAsignacion();

      // El resumen va en el distintivo…
      const boton = await screen.findByRole('button', { name: BOTON_DETALLE });
      expect(boton).toHaveTextContent('Conforme · 8 revisadas');
      // …y el detalle de las reglas, en una ventana a petición.
      fireEvent.click(boton);
      const ventana = await screen.findByRole('dialog', {
        name: 'Comprobación de la asignación',
      });
      expect(
        within(ventana).getByText('Conforme: la asignación cumple las 7 reglas.'),
      ).toBeInTheDocument();
      expect(within(ventana).getByText('Sin doble reserva')).toBeInTheDocument();
      expect(within(ventana).getByText('Capacidad suficiente')).toBeInTheDocument();
      fireEvent.click(within(ventana).getByRole('button', { name: 'Cerrar' }));
      await waitFor(() => expect(screen.queryByText('Sin doble reserva')).toBeNull());
    });

    it('detalla las violaciones cuando el verificador no es conforme', async () => {
      corrida.mockResolvedValue({ ...resumen, verificacion: verificacionNoConforme });
      montar();
      await correrAsignacion();
      const boton = await screen.findByRole('button', { name: BOTON_DETALLE });
      expect(boton).toHaveTextContent('No conforme · 1 incumplimiento');
      fireEvent.click(boton);

      const ventana = await screen.findByRole('dialog', {
        name: 'Comprobación de la asignación',
      });
      expect(
        within(ventana).getByText('No conforme: 1 incumplimiento en 1 regla.'),
      ).toBeInTheDocument();
      expect(within(ventana).getByText(/Aforo insuficiente para 45 alumnos/)).toBeInTheDocument();
    });

    it('avisa cuando la corrida no dejó asignaciones que verificar', async () => {
      corrida.mockResolvedValue({ ...resumen, verificacion: null });
      montar();
      await correrAsignacion();

      const boton = await screen.findByRole('button', { name: BOTON_DETALLE });
      expect(boton).toHaveTextContent('Sin asignaciones que comprobar');
      fireEvent.click(boton);
      expect(
        await screen.findByText(
          'No hubo asignaciones que comprobar en esta asignación automática.',
        ),
      ).toBeInTheDocument();
    });

    it('muestra el error si la corrida falla y permite reintentarla', async () => {
      corrida.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(resumen);
      montar();
      await correrAsignacion();

      const aviso = await screen.findByRole('alert');
      expect(aviso).toHaveTextContent('Inténtalo de nuevo en unos minutos.');
      fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }));
      await waitFor(() => expect(corrida).toHaveBeenCalledTimes(2));
      expect(await screen.findByText(/Asignación terminada/)).toBeInTheDocument();
    });

    it('muestra el error de carga de escaladas con opción de reintentar', async () => {
      escaladas.mockRejectedValueOnce(new Error('x'));
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
      expect(await esperarFilas()).toBeInTheDocument();
    });

    it('los accesos directos llevan a las altas e importaciones frecuentes', async () => {
      montar();
      const accesos = screen.getByRole('navigation', { name: 'Accesos directos' });
      expect(within(accesos).getByRole('link', { name: 'Nueva sección' })).toHaveAttribute(
        'href',
        '/admin/secciones?nuevo=1',
      );
      expect(within(accesos).getByRole('link', { name: 'Nuevo espacio' })).toHaveAttribute(
        'href',
        '/admin/espacios?nuevo=1',
      );
      expect(within(accesos).getByRole('link', { name: 'Nuevo docente' })).toBeInTheDocument();
      expect(within(accesos).getByRole('link', { name: 'Importar matrículas' })).toHaveAttribute(
        'href',
        '/admin/carga#carga-matriculas',
      );
      await esperarFilas();
    });
  });

  describe('Jefatura (Issue 4.16)', () => {
    const lab = (o: Partial<LaboratorioConEstadoDTO>): LaboratorioConEstadoDTO => ({
      id: 'l1',
      identificador: 'Lab 04',
      tipo: 'LABORATORIO',
      pabellon: 'Nuevo Pabellón',
      piso: 2,
      aforoNominal: 30,
      softwareInstalado: [],
      pcsMalogradas: 3,
      habilitado: true,
      descripcionUso: null,
      contiguos: [],
      camposEditables: [],
      estado: 'DISPONIBLE',
      capacidadReal: 27,
      asignacion: null,
      alertas: [],
      ...o,
    });

    const seccionSinSoftware = (o: Partial<SeccionSinSoftware>): SeccionSinSoftware => ({
      id: 'sec9',
      titulo: 'Base de Datos I · Grupo 2 · Laboratorio',
      codigoCurso: '202SW0503',
      falta: ['MySQL'],
      resumen: 'Falta MySQL',
      pedidos: [],
      escalada: null,
      aprobados: [],
      ...o,
    });

    beforeEach(() => {
      rol = 'JEFATURA_LABORATORIOS';
      alertas.mockResolvedValue([]);
      sinSoftware.mockResolvedValue([]);
      resumenPendientes.mockResolvedValue({
        seccionesSinSoftware: 0,
        pedidosInstalacion: 0,
        incidencias: 0,
        incidenciasUrgentes: 0,
        alertas: 0,
        total: 0,
      });
      laboratorios.mockResolvedValue([
        lab({}),
        lab({
          id: 'l2',
          identificador: 'Lab 02',
          pcsMalogradas: 0,
          capacidadReal: 25,
          aforoNominal: 25,
        }),
        lab({ id: 'l3', identificador: 'Lab 06', habilitado: false, pcsMalogradas: 5 }),
      ]);
    });

    it('cuenta las PCs fuera de servicio de los laboratorios habilitados y dice dónde', async () => {
      montar();
      // Solo cuentan los habilitados: el Lab 06 está fuera de servicio y no suma.
      await waitFor(() => expect(valorMetrica('PCs fuera de servicio')).toHaveTextContent('3'));
      expect(tarjetaMetrica('PCs fuera de servicio')).toHaveTextContent(/Lab 04.*: 3/);
      expect(tarjetaMetrica('PCs fuera de servicio')).not.toHaveTextContent(/Lab 06/);
      expect(screen.getByRole('link', { name: 'Ver laboratorios' })).toHaveAttribute(
        'href',
        '/admin/laboratorios',
      );
    });

    it('sin PCs fuera de servicio dice de cuántos equipos', async () => {
      laboratorios.mockResolvedValue([lab({ pcsMalogradas: 0, capacidadReal: 30 })]);
      montar();
      await waitFor(() => expect(valorMetrica('PCs fuera de servicio')).toHaveTextContent('0'));
      expect(tarjetaMetrica('PCs fuera de servicio')).toHaveTextContent('de 30 equipos');
    });

    it('muestra las cifras de lo pendiente y enlaza a cada lista (J-23)', async () => {
      resumenPendientes.mockResolvedValue({
        seccionesSinSoftware: 1,
        pedidosInstalacion: 1,
        incidencias: 2,
        incidenciasUrgentes: 1,
        alertas: 3,
        total: 6,
      });
      montar();

      await waitFor(() => expect(valorMetrica('Secciones sin software')).toHaveTextContent('1'));
      expect(valorMetrica('Incidencias pendientes')).toHaveTextContent('2');
      expect(tarjetaMetrica('Incidencias pendientes')).toHaveTextContent('1 urgente');
      expect(valorMetrica('Alertas por cambios')).toHaveTextContent('3');
      expect(screen.getByRole('link', { name: 'Ver secciones' })).toHaveAttribute(
        'href',
        '/admin/pendientes',
      );
      expect(screen.getByRole('link', { name: 'Ver incidencias' })).toHaveAttribute(
        'href',
        '/admin/pendientes?pestana=incidencias',
      );
      expect(screen.getByRole('link', { name: 'Ver alertas' })).toHaveAttribute(
        'href',
        '/admin/pendientes?pestana=alertas',
      );
    });

    it('muestra «no disponible» si no se pudo leer el resumen', async () => {
      resumenPendientes.mockRejectedValue(new Error('x'));
      montar();
      await waitFor(() =>
        expect(valorMetrica('Incidencias pendientes')).toHaveTextContent('no disponible'),
      );
      expect(valorMetrica('Secciones sin software')).toHaveTextContent('no disponible');
      expect(valorMetrica('Alertas por cambios')).toHaveTextContent('no disponible');
    });

    it('lista lo que espera su atención: secciones sin software, alertas e incidencias', async () => {
      sinSoftware.mockResolvedValue([seccionSinSoftware({})]);
      alertas.mockResolvedValue([
        alerta({
          id: '1',
          espacio: { id: 'l1', identificador: 'Lab 04', pabellon: 'N', piso: 2 },
        }),
        alerta({ id: '2', estado: 'RESUELTA' }),
      ]);
      resumenPendientes.mockResolvedValue({
        seccionesSinSoftware: 1,
        pedidosInstalacion: 0,
        incidencias: 2,
        incidenciasUrgentes: 0,
        alertas: 1,
        total: 4,
      });
      montar();

      expect(await screen.findByRole('heading', { name: 'Por atender (3)' })).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'Atender Base de Datos I · Grupo 2 · Laboratorio' }),
      ).toHaveAttribute('href', '/admin/pendientes?seccion=sec9');
      expect(screen.getByText('Falta MySQL')).toBeInTheDocument();
      // Solo las alertas pendientes.
      const enlacesAlerta = screen
        .getAllByRole('link', { name: /^Atender/ })
        .filter((a) => a.getAttribute('href') === '/admin/pendientes?pestana=alertas');
      expect(enlacesAlerta).toHaveLength(1);
      expect(
        screen.getByRole('link', { name: 'Atender 2 incidencias por atender' }),
      ).toHaveAttribute('href', '/admin/pendientes?pestana=incidencias');
      expect(screen.getByRole('link', { name: /Ver pendientes/ })).toHaveAttribute(
        'href',
        '/admin/pendientes',
      );
    });

    it('sin nada pendiente lo dice', async () => {
      montar();
      expect(await screen.findByText('Nada por atender')).toBeInTheDocument();
      expect(
        screen.getByText('No hay secciones sin software, incidencias ni alertas.'),
      ).toBeInTheDocument();
    });

    it('muestra el error de carga con opción de reintentar', async () => {
      alertas.mockRejectedValueOnce(new Error('x'));
      montar();
      fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
      expect(await screen.findByText('Nada por atender')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull());
    });

    it('los accesos directos llevan a las tareas frecuentes de Jefatura', async () => {
      montar();
      const accesos = screen.getByRole('navigation', { name: 'Accesos directos' });
      expect(within(accesos).getByRole('link', { name: 'Agregar software' })).toHaveAttribute(
        'href',
        '/admin/software?nuevo=1',
      );
      expect(within(accesos).getByRole('link', { name: 'Editar un laboratorio' })).toHaveAttribute(
        'href',
        '/admin/laboratorios',
      );
      expect(within(accesos).getByRole('link', { name: 'Ver el plano' })).toBeInTheDocument();
      expect(
        within(accesos).getByRole('link', { name: 'Salón no disponible' }),
      ).toBeInTheDocument();
      await screen.findByText('Nada por atender');
    });
  });
});
