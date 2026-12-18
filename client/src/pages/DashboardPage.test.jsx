import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from './DashboardPage';
import { server } from '../tests/msw/server';
import { getApiUrl } from '../services/apiBase';

const metricsResponse = {
  weekly: {
    total: 3,
    scheduled: 2,
    completed: 1,
    noShow: 0,
    resolved: 1,
    respiratory: 0,
    iu: 0,
    percentage: 33.3,
    attendanceRate: 100,
  },
  monthly: {
    current: 12,
    previous: 9,
    scheduled: 8,
    completed: 3,
    noShow: 1,
    resolved: 4,
    attendanceRate: 75,
    change: 33.3,
    changeLabel: '+33.3%',
    label: 'Mayo 2026',
    insuranceBreakdown: [
      { name: 'PARTICULAR', count: 6 },
      { name: 'OSDE', count: 4 },
      { name: 'IOMA', count: 2 },
    ],
    respiratory: 0,
    iu: 0,
  },
  annual: {
    patientCount: 18,
    appointmentCount: 48,
    completedCount: 30,
    noShowCount: 3,
  },
  monthlyTrend: [
    {
      monthKey: '2026-04',
      month: 'ABR 26',
      label: 'Abril 2026',
      appointmentCount: 9,
      completedCount: 5,
      noShowCount: 1,
      scheduledCount: 3,
      resolvedCount: 6,
      attendanceRate: 83.3,
      insuranceBreakdown: [{ name: 'PARTICULAR', count: 5 }],
    },
    {
      monthKey: '2026-05',
      month: 'MAY 26',
      label: 'Mayo 2026',
      appointmentCount: 12,
      completedCount: 3,
      noShowCount: 1,
      scheduledCount: 8,
      resolvedCount: 4,
      attendanceRate: 75,
      insuranceBreakdown: [{ name: 'PARTICULAR', count: 6 }],
    },
  ],
  futureAgenda: {
    farthestDate: '2026-08-05T12:00:00.000Z',
    farthestLabel: 'miércoles 5 de agosto de 2026',
    appointmentCount: 6,
    patientCount: 4,
    activePatients: {
      total: 4,
      new: 2,
      recurrent: 2,
    },
    coverageByMonth: [
      {
        monthKey: '2026-05',
        month: 'MAY 26',
        label: 'Mayo 2026',
        appointmentCount: 1,
        patientCount: 1,
      },
      {
        monthKey: '2026-06',
        month: 'JUN 26',
        label: 'Junio 2026',
        appointmentCount: 2,
        patientCount: 2,
      },
      {
        monthKey: '2026-07',
        month: 'JUL 26',
        label: 'Julio 2026',
        appointmentCount: 2,
        patientCount: 1,
      },
      {
        monthKey: '2026-08',
        month: 'AGO 26',
        label: 'Agosto 2026',
        appointmentCount: 1,
        patientCount: 1,
      },
    ],
    patientsWithoutNext: {
      count: 1,
      patients: [
        {
          patientId: 'p9',
          fullName: 'Ana Prueba',
          phone: '1100000000',
          coverage: 'IOMA',
          lastDate: '2026-05-10T12:00:00.000Z',
          sessionNumber: 4,
          totalSessions: 10,
        },
      ],
    },
  },
};

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-05-15T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the dashboard blocks in the new order', async () => {
    server.use(
      http.get(getApiUrl('/metrics'), () => HttpResponse.json(metricsResponse)),
    );

    render(<DashboardPage />);

    const weekHeading = await screen.findByRole('heading', { name: 'De domingo a sábado', level: 2 });
    const currentMonthHeading = screen.getByRole('heading', { name: 'Mes completo del consultorio', level: 2 });
    const futureHeading = screen.getByRole('heading', { name: 'Agenda futura', level: 2 });
    const historicalHeading = screen.getByRole('heading', { name: 'Evolución del consultorio', level: 2 });
    const annualHeading = screen.getByRole('heading', { name: 'Resumen anual del consultorio', level: 2 });
    const weekSection = weekHeading.closest('section');
    const currentMonthSection = currentMonthHeading.closest('section');
    const futureSection = futureHeading.closest('section');
    const historicalSection = historicalHeading.closest('section');
    const annualSectionNode = annualHeading.closest('section');

    expect(screen.getByText('1 de mayo 2026 - 31 de mayo 2026')).toBeInTheDocument();
    expect(screen.getByText('Desde 1 de enero 2026')).toBeInTheDocument();
    expect(screen.getByText('Año 2026 (incluye agenda futura)')).toBeInTheDocument();

    expect(within(currentMonthSection).getByText('Pacientes del mes')).toBeInTheDocument();
    expect(within(currentMonthSection).getByText('Turnos por obra social')).toBeInTheDocument();
    expect(within(currentMonthSection).getByText('Ingresos del mes por concepto')).toBeInTheDocument();
    expect(within(currentMonthSection).getByText('Lo que dicen los números')).toBeInTheDocument();
    expect(within(currentMonthSection).getByText('+33,3% vs mes anterior')).toBeInTheDocument();
    expect(within(currentMonthSection).getByText('osde')).toBeInTheDocument();

    expect(within(futureSection).getByText('Desde hoy')).toBeInTheDocument();
    expect(within(futureSection).getByText('Pacientes con agenda futura')).toBeInTheDocument();
    expect(within(futureSection).getByText('Días con turnos')).toBeInTheDocument();
    expect(within(futureSection).getByText('Semanas con turnos')).toBeInTheDocument();
    expect(within(futureSection).getByText('Agenda próximos 60 días')).toBeInTheDocument();
    expect(within(futureSection).getByText('Turnos a +30 días')).toBeInTheDocument();
    expect(within(futureSection).getByText('Turnos a +60 días')).toBeInTheDocument();
    expect(within(futureSection).getByText('Turnos a +90 días')).toBeInTheDocument();
    expect(within(futureSection).getByText('Turnos futuros por mes')).toBeInTheDocument();
    expect(within(futureSection).getByText('Junio 2026')).toBeInTheDocument();
    expect(within(futureSection).getByText('Agosto 2026')).toBeInTheDocument();
    expect(within(futureSection).getAllByText(/16,7%/).length).toBeGreaterThan(0);
    const withoutNextList = within(futureSection).getByRole('list', { name: 'Pacientes sin próximo turno' });
    expect(within(withoutNextList).getByText('Ana Prueba')).toBeInTheDocument();
    expect(within(withoutNextList).getByText('Sesión 4/10')).toBeInTheDocument();

    expect(within(historicalSection).getByText('Histórico de actividad')).toBeInTheDocument();
    expect(within(historicalSection).getByText('Registro mensual del consultorio', { selector: 'span' })).toBeInTheDocument();
    expect(within(historicalSection).getByRole('button', { name: 'Barras' })).toHaveAttribute('aria-pressed', 'true');

    const orderedSections = [weekSection, currentMonthSection, futureSection, historicalSection, annualSectionNode];

    for (let index = 0; index < orderedSections.length - 1; index += 1) {
      expect(
        orderedSections[index].compareDocumentPosition(orderedSections[index + 1]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});
