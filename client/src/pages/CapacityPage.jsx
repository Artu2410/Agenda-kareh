import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BriefcaseBusiness,
  CalendarClock,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Compass,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../services/api';
import { showErrorToast } from '../components/toastHelpers';
import { getHistoricalAxisMax } from '../utils/capacityChart';

const dayLabels = {
  0: 'Dom',
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
};

const formatNumber = (value, options = {}) =>
  new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: options.maximumFractionDigits ?? 1,
    minimumFractionDigits: options.minimumFractionDigits ?? 0,
  }).format(Number(value) || 0);

const formatCount = (value) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Number(value) || 0);

const formatRate = (value) => `${formatNumber(value, { maximumFractionDigits: 1 })}%`;

const clampPercent = (value) => Math.min(Math.max(Number(value) || 0, 0), 100);

const firstPositiveNumber = (...values) => {
  const positiveValue = values.find((value) => Number(value) > 0);
  return positiveValue === undefined ? 0 : Number(positiveValue);
};

const getOccupiedCount = (row = {}, { includeCompleted = false } = {}) => firstPositiveNumber(
  row.occupiedCount,
  row.monthlyAppointmentCount,
  row.appointmentCount,
  row.turns,
  ...(includeCompleted ? [row.completedCount] : []),
);

const formatDate = (value) => {
  if (!value) return 'Sin datos';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Sin datos';
  return date.toLocaleDateString('es-AR');
};

const toneStyles = {
  neutral: {
    pill: 'bg-slate-100 text-slate-700 ring-slate-200',
    soft: 'bg-slate-50 ring-slate-200',
    icon: 'bg-slate-100 text-slate-600',
    text: 'text-slate-700',
    stroke: '#14b8a6',
    bar: 'bg-teal-500',
  },
  success: {
    pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    soft: 'bg-emerald-50/60 ring-emerald-100',
    icon: 'bg-emerald-100 text-emerald-700',
    text: 'text-emerald-700',
    stroke: '#10b981',
    bar: 'bg-emerald-500',
  },
  warning: {
    pill: 'bg-amber-50 text-amber-800 ring-amber-200',
    soft: 'bg-amber-50/70 ring-amber-100',
    icon: 'bg-amber-100 text-amber-700',
    text: 'text-amber-700',
    stroke: '#f59e0b',
    bar: 'bg-amber-500',
  },
  danger: {
    pill: 'bg-rose-50 text-rose-700 ring-rose-200',
    soft: 'bg-rose-50/70 ring-rose-100',
    icon: 'bg-rose-100 text-rose-700',
    text: 'text-rose-700',
    stroke: '#f43f5e',
    bar: 'bg-rose-500',
  },
  critical: {
    pill: 'bg-red-50 text-red-800 ring-red-200',
    soft: 'bg-red-50/70 ring-red-100',
    icon: 'bg-red-100 text-red-700',
    text: 'text-red-700',
    stroke: '#dc2626',
    bar: 'bg-red-600',
  },
};

const getTone = (tone = 'neutral') => toneStyles[tone] || toneStyles.neutral;

// Nivel de uso de un día o franja, en palabras y con color.
const getLoadLevel = (rate) => {
  const value = Number(rate) || 0;
  if (value >= 90) return { label: 'Saturado', bar: 'bg-rose-500', text: 'text-rose-700' };
  if (value >= 70) return { label: 'Alto', bar: 'bg-amber-500', text: 'text-amber-700' };
  if (value >= 40) return { label: 'Medio', bar: 'bg-teal-500', text: 'text-teal-700' };
  return { label: 'Bajo', bar: 'bg-teal-300', text: 'text-slate-700' };
};

const LOAD_LEGEND = [
  { label: 'Bajo', range: '< 40%', bar: 'bg-teal-300' },
  { label: 'Medio', range: '40–69%', bar: 'bg-teal-500' },
  { label: 'Alto', range: '70–89%', bar: 'bg-amber-500' },
  { label: 'Saturado', range: '≥ 90%', bar: 'bg-rose-500' },
];

const formatWeekRange = (week) => {
  const toLabel = (key) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
  return `${toLabel(week.weekStart)} – ${toLabel(week.weekEnd)}`;
};

// "14:00" + 30 → "14:30" (para mostrar el rango de cada franja).
const addMinutesToTime = (time, minutes) => {
  const [hours, mins] = String(time || '').split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(mins) || !Number.isFinite(minutes)) return '';
  const total = hours * 60 + mins + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const cardClassName = 'rounded-3xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(15,23,42,0.18)]';

const SectionHeading = ({ eyebrow, title, description, children }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
    <div className="min-w-0">
      {eyebrow && <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-teal-700">{eyebrow}</p>}
      <h2 className="mt-1 text-lg font-black tracking-tight text-slate-900 sm:text-xl">{title}</h2>
      {description && <p className="mt-1 max-w-2xl text-sm font-medium text-slate-500">{description}</p>}
    </div>
    {children}
  </div>
);

const HowCalculated = ({ text }) => {
  if (!text) return null;
  return (
    <details className="group mt-3">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[11px] font-bold text-slate-400 transition hover:text-teal-700">
        <CircleHelp size={12} aria-hidden="true" />
        ¿Cómo se calcula?
      </summary>
      <p className="mt-1.5 text-[11px] font-medium leading-snug text-slate-500">{text}</p>
    </details>
  );
};

const OccupancyRing = ({ value, tone }) => {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const filled = (clampPercent(value) / 100) * circumference;

  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="64" cy="64" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="12" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          fill="none"
          stroke={getTone(tone).stroke}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          className="transition-[stroke-dasharray] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-3xl font-black tracking-tight text-slate-900">{formatRate(value)}</span>
        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">ocupado</span>
      </div>
    </div>
  );
};

// Barra que muestra en qué se fue cada lugar del mes.
const MonthComposition = ({ breakdown, capacity, reserved, free }) => {
  const total = Number(capacity) || 0;
  const segments = [
    { key: 'attended', label: 'Asistidos', value: breakdown.attended, color: 'bg-emerald-500', text: 'text-emerald-700' },
    { key: 'noShow', label: 'Inasistencias', value: breakdown.noShow, color: 'bg-rose-500', text: 'text-rose-700' },
    { key: 'pendingPast', label: 'Pasados sin cerrar', value: breakdown.pendingPast, color: 'bg-amber-400', text: breakdown.pendingPast > 0 ? 'text-amber-700' : 'text-slate-500' },
    { key: 'upcoming', label: 'Próximos del mes', value: breakdown.upcoming, color: 'bg-sky-500', text: 'text-sky-700' },
    ...(breakdown.otherStatus > 0
      ? [{ key: 'other', label: 'Otros estados', value: breakdown.otherStatus, color: 'bg-amber-300', text: 'text-amber-700' }]
      : []),
  ];

  return (
    <div>
      <div
        className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/60"
        role="img"
        aria-label={`${formatCount(reserved)} lugares reservados de ${formatCount(total)}`}
      >
        {total > 0 && segments.map((segment) => {
          const width = (Number(segment.value) || 0) / total * 100;
          if (width <= 0) return null;
          return <span key={segment.key} className={`${segment.color} h-full`} style={{ width: `${Math.max(width, 0.6)}%` }} />;
        })}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3" aria-label="Conciliación de capacidad del mes">
        {segments.map((segment) => (
          <div key={segment.key} className="flex items-center justify-between gap-2">
            <dt className="flex min-w-0 items-center gap-2 font-semibold text-slate-600">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${segment.color}`} aria-hidden="true" />
              <span className="truncate">{segment.label}</span>
            </dt>
            <dd className={`font-black tabular-nums ${segment.text}`}>{formatCount(segment.value)}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-2 font-semibold text-slate-600">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-200 ring-1 ring-slate-300" aria-hidden="true" />
            Libres
          </dt>
          <dd className="font-black tabular-nums text-teal-700">{formatCount(free)}</dd>
        </div>
        <div className="col-span-2 mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:col-span-3">
          <dt className="font-bold text-slate-700">= Reservados</dt>
          <dd className="font-black tabular-nums text-slate-900">{formatCount(reserved)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs font-medium text-slate-400">
        Cancelados que liberaron lugar: {formatCount(breakdown.cancelled)}
      </p>
    </div>
  );
};

const StatTile = ({ label, value, hint, icon, definition, accent = 'text-teal-600 bg-teal-50' }) => (
  <section className={`${cardClassName} flex flex-col p-5`}>
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm font-bold text-slate-500">{label}</p>
      <span className={`rounded-xl p-2 ${accent}`}>{React.createElement(icon, { size: 18, 'aria-hidden': true })}</span>
    </div>
    <p className="mt-3 text-3xl font-black tracking-tight text-slate-900 tabular-nums">{value}</p>
    <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-500">{hint}</p>
    <div className="mt-auto">
      <HowCalculated text={definition} />
    </div>
  </section>
);

const buildOperationalInsights = ({ currentMonth, bottleneck, adminAlert }) => {
  const breakdown = currentMonth?.breakdown || {};
  const insights = [];

  if (breakdown.pendingPast > 0) {
    insights.push({
      key: 'unclosed',
      icon: AlertTriangle,
      tone: 'warning',
      title: `${formatCount(breakdown.pendingPast)} turnos pasados sin cerrar`,
      detail: 'Marcalos como asistidos o inasistencias para que la asistencia del mes sea real.',
    });
  }

  insights.push({
    key: 'bottleneck',
    icon: Compass,
    tone: bottleneck?.key === 'DEMAND' || bottleneck?.key === 'NO_CRITICAL_BOTTLENECK' ? 'neutral' : 'warning',
    title: bottleneck?.label || 'Sin diagnóstico',
    detail: bottleneck?.description || 'Todavía no hay datos suficientes.',
  });

  insights.push({
    key: 'admin',
    icon: BriefcaseBusiness,
    tone: 'neutral',
    title: adminAlert?.label || 'Datos insuficientes para recomendar contratación',
    detail: adminAlert?.suggestedSupport
      ? `Según el volumen: ${adminAlert.suggestedSupport}. Falta medir la carga administrativa real.`
      : 'Falta medir la carga administrativa real.',
  });

  return insights;
};

const InsightList = ({ insights }) => (
  <ul className="mt-4 space-y-3">
    {insights.map((insight) => {
      const tone = getTone(insight.tone);
      return (
        <li key={insight.key} className={`flex gap-3 rounded-2xl p-3.5 ring-1 ${tone.soft}`}>
          <span className={`mt-0.5 h-fit shrink-0 rounded-xl p-2 ${tone.icon}`}>
            {React.createElement(insight.icon, { size: 16, 'aria-hidden': true })}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-black text-slate-900">{insight.title}</p>
            <p className="mt-0.5 text-xs font-medium leading-relaxed text-slate-600">{insight.detail}</p>
          </div>
        </li>
      );
    })}
  </ul>
);

const CriterionRow = ({ criterion, showValue }) => {
  const state = !criterion.measured ? 'missing' : criterion.met ? 'met' : 'unmet';
  const icon = state === 'met' ? Check : state === 'missing' ? CircleHelp : X;
  const iconClass = {
    met: 'bg-emerald-100 text-emerald-700',
    unmet: 'bg-slate-100 text-slate-400',
    missing: 'bg-amber-100 text-amber-700',
  }[state];
  const valueLabel = !criterion.measured
    ? 'Sin dato'
    : showValue
      ? formatNumber(criterion.value)
      : criterion.met ? 'Cumple' : 'No';

  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={`mt-0.5 shrink-0 rounded-full p-1 ${iconClass}`}>
        {React.createElement(icon, { size: 12, strokeWidth: 3, 'aria-hidden': true })}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-700">{criterion.label}</p>
        {!criterion.measured && (
          <p className="mt-0.5 text-xs font-medium text-amber-700">No disponible: dato no registrado en el sistema</p>
        )}
      </div>
      <span className="shrink-0 text-sm font-black tabular-nums text-slate-900">{valueLabel}</span>
    </li>
  );
};

const DecisionCard = ({ question, icon, recommendation, accentTone, summary, details = [] }) => {
  const criteria = recommendation?.criteria || [];
  const tone = getTone(recommendation?.recommended ? accentTone : 'neutral');
  const showValues = recommendation?.status === 'INSUFFICIENT_DATA';

  return (
    <section className={`${cardClassName} p-5 sm:p-6`}>
      <div className="flex items-start gap-3">
        <span className={`shrink-0 rounded-2xl p-2.5 ${tone.icon}`}>{React.createElement(icon, { size: 20, 'aria-hidden': true })}</span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-500">{question}</p>
          <h3 className={`mt-0.5 text-lg font-black leading-snug ${recommendation?.recommended ? tone.text : 'text-slate-900'}`}>
            {recommendation?.label || 'En observación'}
          </h3>
          {summary && <p className="mt-1 text-sm font-medium text-slate-500">{summary}</p>}
          {details.map((line) => (
            <p key={line} className="mt-1 text-xs font-medium text-slate-400">{line}</p>
          ))}
        </div>
      </div>
      {criteria.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
          {criteria.map((criterion) => (
            <CriterionRow key={criterion.key} criterion={criterion} showValue={showValues} />
          ))}
        </ul>
      )}
    </section>
  );
};

const ChartSurface = ({ children }) => {
  const containerRef = useRef(null);
  const [canRenderChart, setCanRenderChart] = useState(false);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;

    const updateAvailability = () => {
      const { width, height } = node.getBoundingClientRect();
      setCanRenderChart(width > 0 && height > 0);
    };

    updateAvailability();
    if (typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver(updateAvailability);
    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="h-[320px] min-h-[320px] w-full min-w-0">
      {canRenderChart ? (
        <ResponsiveContainer width="100%" height="100%" minWidth={280} minHeight={320}>
          {children}
        </ResponsiveContainer>
      ) : (
        <div className="h-full w-full animate-pulse rounded-2xl bg-slate-100" />
      )}
    </div>
  );
};

const CapacityTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;

  const row = payload[0].payload;

  return (
    <div className="min-w-[220px] rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur">
      <p className="text-xs font-black capitalize text-slate-900">{row.label || row.month}</p>
      <div className="mt-2 space-y-1.5 text-sm font-semibold text-slate-600">
        {[
          ['Capacidad', formatNumber(row.capacity), 'text-slate-900'],
          ['Turnos ocupados', formatCount(row.occupiedCount), 'text-slate-900'],
          ['Turnos asistidos', formatCount(row.attendedCount), 'text-teal-700'],
          ['Ocupación', formatRate(row.occupancyRate), 'text-amber-700'],
        ].map(([label, value, className]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <span>{label}</span>
            <span className={`font-black tabular-nums ${className}`}>{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const CapacityPage = () => {
  const [capacity, setCapacity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [historyView, setHistoryView] = useState('year');
  // null = semana actual; si no, índice dentro de weeklySaturation.
  const [weekIndex, setWeekIndex] = useState(null);

  const fetchCapacity = useCallback(async ({ silent = false } = {}) => {
    try {
      setLoading(true);
      const { data } = await api.get('/capacity');
      setCapacity(data);
    } catch (error) {
      if (!silent) {
        showErrorToast(error?.friendlyMessage || 'No se pudo cargar capacidad operativa.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCapacity();
  }, [fetchCapacity]);

  const currentMonth = capacity?.currentMonth || {};
  const futureCoverage = capacity?.futureCoverage || {};
  const bottleneck = capacity?.bottleneck || {};
  const adminAlert = capacity?.alerts?.admin || {};
  const kinesiologistAlert = capacity?.alerts?.kinesiologist || {};
  const operationalStatus = capacity?.operationalStatus || {};
  const definitions = capacity?.definitions || {};
  const breakdown = currentMonth?.breakdown || {};
  const patients = currentMonth?.patients || {};
  const currentWeek = capacity?.currentWeek || {};
  const weeklySaturation = capacity?.weeklySaturation || [];
  const currentWeekIndex = Math.max(weeklySaturation.findIndex((week) => week.isCurrent), 0);
  const resolvedWeekIndex = weekIndex ?? currentWeekIndex;
  const selectedWeek = weeklySaturation[resolvedWeekIndex] || null;
  const slotMinutes = Number(capacity?.config?.sessionDurationMinutes) || 30;
  const futureWindow = futureCoverage?.window || {};
  const asOfLabel = formatDate(currentMonth?.asOf ? `${currentMonth.asOf}T12:00:00` : capacity?.generatedAt);
  const operationalInsights = buildOperationalInsights({ currentMonth, bottleneck, adminAlert });
  const monthlyTrend = (capacity?.monthlyTrend || []).map((row) => ({
    ...row,
    occupiedCount: getOccupiedCount(row, { includeCompleted: true }),
    attendedCount: firstPositiveNumber(row.attendedCount, row.completedCount),
  }));
  const visibleMonthlyTrend = historyView === 'year' ? monthlyTrend : monthlyTrend.slice(-6);
  const historicalAxisMax = getHistoricalAxisMax(visibleMonthlyTrend);

  const monthCapacity = breakdown.capacity ?? currentMonth.monthlyCapacity;
  const monthReserved = breakdown.reserved ?? getOccupiedCount(currentMonth);
  const monthFree = breakdown.free ?? currentMonth.freeMonthlyCapacity;
  const statusTone = operationalStatus.tone || currentMonth?.level?.tone || 'neutral';
  const statusStyles = getTone(statusTone);
  const closuresCount = (currentWeek.closures || []).length;
  const futureRate = futureWindow.occupancyRate;
  const lastFutureDate = futureCoverage.lastAppointmentDate || futureCoverage.farthestDate;

  const statTiles = [
    {
      label: 'Turnos asistidos',
      value: formatCount(currentMonth.completedCount),
      hint: currentMonth.isPartial ? `En lo que va del mes, hasta el ${asOfLabel}` : 'Total del mes',
      definition: definitions.attended,
      icon: CheckCircle2,
      accent: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Pacientes activos',
      value: formatCount(currentMonth.activePatients),
      hint: `${formatCount(patients.attendedThisMonth)} atendidos · ${formatCount(patients.newThisMonth)} nuevos · ${formatCount(patients.withUpcoming)} con próximo turno`,
      definition: definitions.activePatients,
      icon: Users,
      accent: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Lugares esta semana',
      value: formatNumber(currentWeek.capacity),
      hint: `Semana estándar: ${formatNumber(currentWeek.standardCapacity)}${closuresCount > 0 ? ` · ${closuresCount} día(s) cerrado(s)` : ''}`,
      definition: definitions.capacity,
      icon: CalendarRange,
      accent: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Agenda próximos 60 días',
      value: futureRate === null || futureRate === undefined ? 'No disponible' : formatRate(futureRate),
      hint: lastFutureDate
        ? `${formatCount(futureWindow.reserved)} de ${formatNumber(futureWindow.capacity)} lugares · último turno ${formatDate(lastFutureDate)}`
        : `${formatCount(futureWindow.reserved)} de ${formatNumber(futureWindow.capacity)} lugares`,
      definition: [definitions.futureOccupancy, definitions.calendarDaysToLastAppointment].filter(Boolean).join(' '),
      icon: CalendarClock,
      accent: 'bg-indigo-50 text-indigo-600',
    },
  ];

  if (loading && !capacity) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-50 p-8">
        <div className="flex flex-col items-center text-center">
          <Loader2 className="animate-spin text-teal-600" size={32} />
          <p className="mt-4 text-lg font-black text-slate-900">Calculando ocupación</p>
          <p className="text-sm font-medium text-slate-500">Esto tarda unos segundos.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-teal-700">Capacidad operativa</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">¿Cuánto estamos usando la agenda?</h1>
            <p className="mt-1 text-sm font-medium text-slate-500">
              Datos al {asOfLabel}{currentMonth.isPartial !== false ? ' · el mes en curso todavía no está cerrado' : ''}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchCapacity()}
            disabled={loading}
            className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-2xl bg-slate-900 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60 sm:self-auto"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            Actualizar
          </button>
        </header>

        {/* Resumen del mes */}
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className={`${cardClassName} p-5 sm:p-7`}>
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
              <OccupancyRing value={currentMonth.occupancyRate} tone={statusTone} />
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ring-1 ${statusStyles.pill}`}>
                  <span className={`h-2 w-2 rounded-full ${statusStyles.bar}`} aria-hidden="true" />
                  {operationalStatus.label || 'Datos insuficientes'}
                </span>
                <p className="mt-3 text-xl font-black leading-snug text-slate-900 sm:text-2xl">
                  Este mes hay <span className="tabular-nums">{formatCount(monthReserved)}</span> turnos reservados de{' '}
                  <span className="tabular-nums">{formatNumber(monthCapacity)}</span> lugares.
                </p>
                <p className="mt-1 text-sm font-medium text-slate-500">
                  Quedan <strong className="font-black text-teal-700">{formatNumber(monthFree)}</strong> lugares libres
                  {operationalStatus.description ? `. ${operationalStatus.description}` : '.'}
                </p>
              </div>
            </div>
            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">En qué se usan los lugares del mes</p>
              <MonthComposition breakdown={breakdown} capacity={monthCapacity} reserved={monthReserved} free={monthFree} />
              <HowCalculated text={[definitions.occupancy, definitions.reserved].filter(Boolean).join(' ')} />
            </div>
          </div>

          <div className={`${cardClassName} p-5 sm:p-6`}>
            <div className="flex items-center gap-2">
              <span className="rounded-xl bg-teal-50 p-2 text-teal-600"><Sparkles size={18} aria-hidden="true" /></span>
              <h2 className="text-lg font-black text-slate-900">Lectura rápida</h2>
            </div>
            <p className="mt-1 text-sm font-medium text-slate-500">Lo importante del mes y qué conviene hacer.</p>
            <InsightList insights={operationalInsights} />
          </div>
        </section>

        {/* Indicadores */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores del mes">
          {statTiles.map((tile) => <StatTile key={tile.label} {...tile} />)}
        </section>

        {/* Semana */}
        <section className={`${cardClassName} p-5 sm:p-6`}>
          <SectionHeading
            eyebrow="Semana a semana"
            title="¿Qué días y horarios están más llenos?"
            description="Porcentaje de lugares ocupados por día y la cantidad de pacientes citados."
          >
            {selectedWeek && (
              <div className="flex items-center gap-2 self-start" aria-label="Recorrido semanal">
                <button
                  type="button"
                  onClick={() => setWeekIndex((index) => Math.max((index ?? currentWeekIndex) - 1, 0))}
                  disabled={resolvedWeekIndex === 0}
                  aria-label="Semana anterior"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <div className="min-w-[150px] text-center">
                  <p className="text-sm font-black text-slate-900 tabular-nums">{formatWeekRange(selectedWeek)}</p>
                  <p className="text-[11px] font-bold text-teal-700">
                    {selectedWeek.isCurrent ? 'Semana actual' : selectedWeek.isFuture ? 'Agenda futura' : `Hace ${Math.abs(selectedWeek.offset)} sem.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWeekIndex((index) => Math.min((index ?? currentWeekIndex) + 1, weeklySaturation.length - 1))}
                  disabled={resolvedWeekIndex >= weeklySaturation.length - 1}
                  aria-label="Semana siguiente"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                {!selectedWeek.isCurrent && (
                  <button
                    type="button"
                    onClick={() => setWeekIndex(null)}
                    className="min-h-10 rounded-xl bg-teal-50 px-3 text-xs font-bold text-teal-700 transition hover:bg-teal-100"
                  >
                    Hoy
                  </button>
                )}
              </div>
            )}
          </SectionHeading>

          {!selectedWeek ? (
            <p className="mt-6 rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm font-semibold text-slate-400">Datos insuficientes.</p>
          ) : (
            <>
              <div className="mt-5 flex flex-wrap gap-2 text-xs font-bold">
                <span className="rounded-full bg-slate-900 px-3 py-1.5 text-white">Ocupación de la semana: {formatRate(selectedWeek.occupancyRate)}</span>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700">{formatCount(selectedWeek.reserved)} turnos de {formatCount(selectedWeek.capacity)} lugares</span>
                <span className="rounded-full bg-violet-50 px-3 py-1.5 text-violet-700">{formatCount(selectedWeek.patients)} pacientes distintos</span>
                {selectedWeek.saturatedSlotCount > 0 && (
                  <span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700">{formatCount(selectedWeek.saturatedSlotCount)} franjas saturadas</span>
                )}
              </div>

              <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                <div>
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                    {selectedWeek.days.map((day) => {
                      const isClosed = (selectedWeek.closedDays || []).includes(day.date);
                      const level = getLoadLevel(day.occupancyRate);
                      return (
                        <div
                          key={day.dayOfWeek}
                          className={`flex flex-col rounded-2xl p-3 ring-1 ${isClosed ? 'bg-slate-50 ring-slate-200' : 'bg-white ring-slate-200'}`}
                        >
                          <p className="text-xs font-black text-slate-500">
                            {dayLabels[day.dayOfWeek]}{day.date ? ` ${day.date.slice(8, 10)}/${day.date.slice(5, 7)}` : ''}
                          </p>
                          <p className={`mt-1 text-xl font-black tabular-nums ${isClosed ? 'text-slate-400' : level.text}`}>
                            {isClosed ? 'Cerrado' : formatRate(day.occupancyRate)}
                          </p>
                          {!isClosed && (
                            <>
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div className={`h-full rounded-full ${level.bar}`} style={{ width: `${clampPercent(day.occupancyRate)}%` }} />
                              </div>
                              <p className="mt-2 text-[11px] font-semibold text-slate-500">
                                {formatCount(day.patients)} {day.patients === 1 ? 'paciente' : 'pacientes'}
                              </p>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500" aria-label="Referencias de ocupación">
                    {LOAD_LEGEND.map((item) => (
                      <span key={item.label} className="inline-flex items-center gap-1.5">
                        <span className={`h-2 w-4 rounded-full ${item.bar}`} aria-hidden="true" />
                        {item.label} <span className="text-slate-400">{item.range}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-sm font-black text-slate-900">Franjas más ocupadas</p>
                  <p className="text-xs font-medium text-slate-500">
                    Cada franja dura {slotMinutes} min y tiene {formatCount(capacity?.config?.capacityPerSlot)} lugares.
                  </p>
                  {(selectedWeek.topSlots || []).length === 0 ? (
                    <p className="mt-3 text-sm font-semibold text-slate-400">Sin turnos citados esta semana.</p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {selectedWeek.topSlots.map((slot) => {
                        const isFull = slot.reserved >= slot.capacity && slot.capacity > 0;
                        const level = getLoadLevel(slot.occupancyRate);
                        return (
                          <li key={`${slot.dayOfWeek}-${slot.time}`}>
                            <div className="flex items-baseline justify-between gap-3 text-sm">
                              <span className="font-bold text-slate-700">
                                {dayLabels[slot.dayOfWeek]} {slot.time}–{addMinutesToTime(slot.time, slotMinutes)}
                              </span>
                              <span className={`text-xs font-black ${slot.saturated ? 'text-rose-700' : 'text-slate-700'}`}>
                                {isFull
                                  ? `Franja completa · ${formatCount(slot.reserved)} de ${formatCount(slot.capacity)}`
                                  : `${formatRate(slot.occupancyRate)} · ${formatCount(slot.reserved)} de ${formatCount(slot.capacity)} lugares`}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white">
                              <div className={`h-full rounded-full ${level.bar}`} style={{ width: `${clampPercent(slot.occupancyRate)}%` }} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Histórico */}
        <section className={`${cardClassName} p-5 sm:p-6`}>
          <SectionHeading
            eyebrow="Evolución"
            title="Cómo viene cada mes"
            description="Barras: lugares disponibles y turnos atendidos. Línea: porcentaje de ocupación. La capacidad de meses pasados se estima con los horarios actuales."
          >
            <div className="flex items-center gap-1 self-start rounded-xl bg-slate-100 p-1" aria-label="Período del histórico">
              {[
                { key: 'year', label: 'Todo el año' },
                { key: 'recent', label: 'Últimos 6 meses' },
              ].map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={historyView === option.key}
                  onClick={() => setHistoryView(option.key)}
                  className={`rounded-lg px-3 py-2 text-xs font-bold transition ${historyView === option.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </SectionHeading>

          <div className="mt-5">
            {visibleMonthlyTrend.length > 0 ? (
              <ChartSurface>
                <ComposedChart data={visibleMonthlyTrend} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fontWeight: 700, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={12} />
                  <YAxis
                    yAxisId="left"
                    domain={[0, historicalAxisMax]}
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#94a3b8' }}
                    tickLine={false}
                    axisLine={false}
                    width={48}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 'auto']}
                    tickFormatter={(value) => `${value}%`}
                    tick={{ fontSize: 12, fill: '#94a3b8' }}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                  />
                  <RechartsTooltip content={<CapacityTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Legend wrapperStyle={{ paddingTop: 12, fontSize: 12, fontWeight: 600 }} iconType="circle" />
                  <Bar yAxisId="left" dataKey="capacity" name="Lugares disponibles" fill="#e2e8f0" radius={[8, 8, 0, 0]} />
                  <Bar yAxisId="left" dataKey="attendedCount" name="Turnos asistidos" fill="#14b8a6" radius={[8, 8, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="occupancyRate" name="Ocupación %" stroke="#f59e0b" strokeWidth={3} dot={{ r: 3.5, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 6 }} />
                </ComposedChart>
              </ChartSurface>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center text-sm font-semibold text-slate-400">
                No hay meses con actividad suficiente.
              </div>
            )}
          </div>

          {monthlyTrend.length > 0 && (
            <details className="group mt-5 rounded-2xl border border-slate-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                <span>
                  <span className="block text-sm font-black text-slate-900">Detalle mensual</span>
                  <span className="block text-xs font-medium text-slate-500">Tabla mes por mes desde el primer mes con turnos.</span>
                </span>
                <ChevronDown size={18} className="shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="overflow-x-auto border-t border-slate-100">
                <table className="min-w-full text-left text-sm">
                  <caption className="sr-only">Detalle mensual de capacidad y ocupación</caption>
                  <thead className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    <tr>
                      <th scope="col" className="px-4 py-3">Mes</th>
                      <th scope="col" className="px-4 py-3 text-right">Capacidad</th>
                      <th scope="col" className="px-4 py-3 text-right">Ocupados</th>
                      <th scope="col" className="px-4 py-3 text-right">Asistidos</th>
                      <th scope="col" className="px-4 py-3 text-right">Ocupación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyTrend.map((row) => (
                      <tr key={row.monthKey} className={row.isCurrentMonth ? 'bg-amber-50/60' : ''}>
                        <th scope="row" className="whitespace-nowrap px-4 py-3 font-bold capitalize text-slate-800">
                          {row.label || row.month}
                          {row.isCurrentMonth && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black normal-case text-amber-800">en curso</span>}
                        </th>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-600">{formatNumber(row.capacity)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-600">{formatCount(row.occupiedCount)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-teal-700">{formatCount(row.attendedCount)}</td>
                        <td className="px-4 py-3 text-right font-black tabular-nums text-amber-700">{formatRate(row.occupancyRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </section>

        {/* Decisiones */}
        <section aria-label="Decisiones de equipo">
          <div className="mb-3 flex items-center gap-2">
            <Info size={16} className="text-slate-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-500">¿Hace falta sumar gente? Lo que dicen los datos.</p>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <DecisionCard
              question="¿Hace falta otro kinesiólogo?"
              icon={UserPlus}
              accentTone="danger"
              recommendation={kinesiologistAlert}
              summary={kinesiologistAlert.loadExceeded
                ? `Un kinesiólogo supera ${kinesiologistAlert.maxPatientsPerKinePerDay ?? 27} pacientes por día o ${kinesiologistAlert.maxPatientsPerKinePerWeek ?? 162} por semana.`
                : `Se cumplen ${kinesiologistAlert.metCount || 0} de ${kinesiologistAlert.requiredCount || 3} criterios obligatorios.`}
            />
            <DecisionCard
              question="¿Hace falta ayuda administrativa?"
              icon={BriefcaseBusiness}
              accentTone="warning"
              recommendation={adminAlert}
              summary={adminAlert.suggestedSupport ? `Según volumen: ${adminAlert.suggestedSupport}.` : ''}
              details={adminAlert.reasons || []}
            />
          </div>
        </section>

        {/* Profesionales */}
        <section className={`${cardClassName} p-5 sm:p-6`}>
          <SectionHeading eyebrow="Por profesional" title="Ocupación de cada kinesiólogo">
            <Stethoscope className="hidden text-slate-300 sm:block" size={24} aria-hidden="true" />
          </SectionHeading>

          {(capacity?.professionals || []).length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center text-sm font-semibold text-slate-400">
              No hay profesionales activos con datos de agenda.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {capacity.professionals.map((professional) => {
                const levelTone = getTone(professional.level?.tone);
                const occupiedCount = getOccupiedCount(professional);
                const schedule = professional.workSchedule || [];
                const initials = (professional.fullName || '?')
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')
                  .toUpperCase();

                return (
                  <article key={professional.id} className="rounded-2xl border border-slate-200 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-600 text-sm font-black text-white" aria-hidden="true">
                          {initials}
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-black text-slate-900">{professional.fullName}</h3>
                          <p className="text-xs font-semibold text-slate-500">{formatNumber(professional.availableHoursWeekly)} horas por semana</p>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-black ring-1 ${levelTone.pill}`}>
                        {professional.level?.label || 'Sin datos'}
                      </span>
                    </div>

                    <div className="mt-4">
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-semibold text-slate-500">Ocupación</span>
                        <span className={`font-black tabular-nums ${levelTone.text}`}>{formatRate(professional.occupancyRate)}</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${levelTone.bar}`} style={{ width: `${clampPercent(professional.occupancyRate)}%` }} />
                      </div>
                    </div>

                    <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                      {[
                        ['Cap. mes', formatNumber(professional.monthlyCapacity), 'text-slate-900'],
                        ['Turnos ocupados', formatCount(occupiedCount), 'text-slate-900'],
                        ['Asistidos', formatCount(professional.completedCount), 'text-teal-700'],
                      ].map(([label, value, className]) => (
                        <div key={label} className="rounded-xl bg-slate-50 px-2 py-2.5">
                          <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</dt>
                          <dd className={`mt-0.5 text-lg font-black tabular-nums ${className}`}>{value}</dd>
                        </div>
                      ))}
                    </dl>

                    {schedule.length > 0 ? (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {schedule.map((item) => (
                          <span key={`${item.dayOfWeek}-${item.startTime}`} className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">
                            <span className="font-black text-slate-800">{dayLabels[item.dayOfWeek] || item.dayOfWeek}</span> {item.startTime}–{item.endTime}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-4 text-xs font-semibold text-slate-400">Sin horario configurado</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default CapacityPage;
