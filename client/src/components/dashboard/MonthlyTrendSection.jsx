import { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, TrendingDown, TrendingUp } from 'lucide-react';
import { formatCount, formatRate, formatVolumeChange } from './dashboardFormatters';
import { EmptyState, SectionHeading } from './dashboardUi';
import { cardClassName } from './dashboardStyles';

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

const MonthlyTrendTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;

  const row = payload[0].payload;

  return (
    <div className="min-w-[220px] rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur">
      <p className="text-xs font-black capitalize text-slate-900">{row.label}</p>
      <div className="mt-2 space-y-1.5 text-sm font-semibold text-slate-600">
        {[
          ['Turnos', row.appointmentCount, 'text-slate-900'],
          ['Asistencias', row.completedCount, 'text-teal-700'],
          ['Inasistencias', row.noShowCount, 'text-rose-700'],
          ['Pendientes', row.scheduledCount, 'text-amber-700'],
        ].map(([label, value, className]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <span>{label}</span>
            <span className={`font-black tabular-nums ${className}`}>{formatCount(value)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500">
        Asistencia real: <span className="text-slate-900">{formatRate(row.attendanceRate)}</span>
      </p>
    </div>
  );
};

const ChangeBadge = ({ value }) => {
  if (value === null || value === undefined) {
    return <span className="text-xs font-bold text-slate-400">Sin base</span>;
  }
  const positive = value >= 0;
  const Icon = positive ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black ${positive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
      <Icon size={12} aria-hidden="true" />
      {formatVolumeChange(value)}
    </span>
  );
};

const InsuranceSummary = ({ items }) => {
  if (!items?.length) return null;
  const sorted = [...items].sort((a, b) => (b.count || 0) - (a.count || 0));
  const visible = sorted.slice(0, 3);
  const rest = sorted.slice(3);
  return (
    <p className="mt-1 text-[11px] font-medium text-slate-400" title={rest.map((item) => `${item.name}: ${item.count}`).join(' · ')}>
      {visible.map((item) => `${item.name}: ${item.count}`).join(' · ')}
      {rest.length > 0 ? ` · +${rest.length} más` : ''}
    </p>
  );
};

const ChartToggle = ({ selected, value, children, onChange }) => (
  <button
    type="button"
    aria-pressed={selected === value}
    onClick={() => onChange(value)}
    className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
      selected === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
    }`}
  >
    {children}
  </button>
);

const MonthlyTrendSection = ({ chartData, chartType, currentMonthRow, monthlyRows = [], onChartTypeChange }) => (
  <section className={`${cardClassName} min-w-0 p-5 sm:p-6`}>
    <SectionHeading
      eyebrow="Histórico de actividad"
      title="Evolución del consultorio"
      description="Turnos de cada mes, divididos en asistencias, inasistencias y pendientes. Últimos 12 meses con actividad."
      aside={(
        <div className="flex items-center gap-1 self-start rounded-xl bg-slate-100 p-1" aria-label="Tipo de gráfico">
          <ChartToggle selected={chartType} value="bar" onChange={onChartTypeChange}>Barras</ChartToggle>
          <ChartToggle selected={chartType} value="line" onChange={onChartTypeChange}>Líneas</ChartToggle>
        </div>
      )}
    />

    <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70">
        <dt className="text-xs font-bold text-slate-500">Último mes con actividad</dt>
        <dd className="mt-1 text-lg font-black capitalize text-slate-900">{currentMonthRow?.label || 'Sin datos'}</dd>
        <dd className="text-xs font-medium text-slate-500">{formatCount(currentMonthRow?.appointmentCount)} turnos cargados</dd>
      </div>
      <div className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70">
        <dt className="text-xs font-bold text-slate-500">Asistencia del mes</dt>
        <dd className="mt-1 text-2xl font-black text-emerald-700 tabular-nums">{formatRate(currentMonthRow?.attendanceRate)}</dd>
      </div>
      <div className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70">
        <dt className="text-xs font-bold text-slate-500">Cambio de volumen vs mes previo</dt>
        <dd className="mt-2"><ChangeBadge value={currentMonthRow?.volumeChange} /></dd>
      </div>
    </dl>

    <div className="mt-5">
      {chartData.length > 0 ? (
        <ChartSurface>
          {chartType === 'bar' ? (
            <BarChart data={chartData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fontWeight: 700, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={12} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={36} />
              <RechartsTooltip content={<MonthlyTrendTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
              <Legend wrapperStyle={{ paddingTop: 12, fontSize: 12, fontWeight: 600 }} iconType="circle" />
              <Bar dataKey="completedCount" name="Asistencias" stackId="turnos" fill="#14b8a6" />
              <Bar dataKey="noShowCount" name="Inasistencias" stackId="turnos" fill="#fb7185" />
              <Bar dataKey="scheduledCount" name="Pendientes" stackId="turnos" fill="#f59e0b" radius={[6, 6, 0, 0]} />
            </BarChart>
          ) : (
            <LineChart data={chartData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fontWeight: 700, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={12} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={36} />
              <RechartsTooltip content={<MonthlyTrendTooltip />} />
              <Legend wrapperStyle={{ paddingTop: 12, fontSize: 12, fontWeight: 600 }} iconType="circle" />
              <Line type="monotone" dataKey="appointmentCount" name="Turnos" stroke="#0f172a" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 6 }} />
              <Line type="monotone" dataKey="completedCount" name="Asistencias" stroke="#14b8a6" strokeWidth={3} dot={{ r: 3.5 }} activeDot={{ r: 6 }} />
              <Line type="monotone" dataKey="noShowCount" name="Inasistencias" stroke="#fb7185" strokeWidth={2.5} dot={{ r: 3.5 }} activeDot={{ r: 6 }} />
            </LineChart>
          )}
        </ChartSurface>
      ) : (
        <EmptyState>No hay meses con actividad para mostrar.</EmptyState>
      )}
    </div>

    {monthlyRows.length > 0 && (
      <details className="group mt-5 rounded-2xl border border-slate-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
          <span>
            <span className="block text-sm font-black text-slate-900">Registro mensual del consultorio</span>
            <span className="block text-xs font-medium text-slate-500">Tabla mes por mes con obras sociales y variación.</span>
          </span>
          <ChevronDown size={18} className="shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="overflow-x-auto border-t border-slate-100">
          <table className="min-w-full text-left text-sm">
            <caption className="sr-only">Registro mensual del consultorio</caption>
            <thead className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
              <tr>
                <th scope="col" className="px-4 py-3">Mes</th>
                <th scope="col" className="px-4 py-3 text-right">Turnos</th>
                <th scope="col" className="px-4 py-3 text-right">Asistieron</th>
                <th scope="col" className="px-4 py-3 text-right">Inasist.</th>
                <th scope="col" className="px-4 py-3 text-right">Pendientes</th>
                <th scope="col" className="px-4 py-3 text-right">% Asistencia</th>
                <th scope="col" className="px-4 py-3 text-right">Vs mes previo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthlyRows.map((row, index) => (
                <tr key={row.monthKey} className={index === 0 ? 'bg-teal-50/40' : ''}>
                  <th scope="row" className="min-w-[200px] px-4 py-3 align-top font-normal">
                    <span className="text-sm font-black capitalize text-slate-900">{row.label}</span>
                    {index === 0 && <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-black text-teal-800">Mes actual</span>}
                    <InsuranceSummary items={row.insuranceBreakdown} />
                  </th>
                  <td className="px-4 py-3 text-right align-top font-black tabular-nums text-slate-900">{formatCount(row.appointmentCount)}</td>
                  <td className="px-4 py-3 text-right align-top font-bold tabular-nums text-emerald-700">{formatCount(row.completedCount)}</td>
                  <td className="px-4 py-3 text-right align-top font-bold tabular-nums text-rose-700">{formatCount(row.noShowCount)}</td>
                  <td className="px-4 py-3 text-right align-top font-bold tabular-nums text-amber-700">{formatCount(row.scheduledCount)}</td>
                  <td className="px-4 py-3 text-right align-top font-black tabular-nums text-slate-900">{formatRate(row.attendanceRate)}</td>
                  <td className="px-4 py-3 text-right align-top"><ChangeBadge value={row.volumeChange} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    )}
  </section>
);

export default MonthlyTrendSection;
