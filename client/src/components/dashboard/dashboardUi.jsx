import React from 'react';
import { clampPercent } from './dashboardStyles';

// Piezas visuales compartidas por las secciones del Panel de Control.

export const SectionHeading = ({ eyebrow, title, description, aside }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
    <div className="min-w-0">
      {eyebrow && <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-teal-700">{eyebrow}</p>}
      <h2 className="mt-1 text-lg font-black tracking-tight text-slate-900 sm:text-xl">{title}</h2>
      {description && <p className="mt-1 max-w-2xl text-sm font-medium text-slate-500">{description}</p>}
    </div>
    {aside}
  </div>
);

export const StatTile = ({ label, value, hint, icon, accent = 'bg-teal-50 text-teal-600', valueClassName = 'text-slate-900' }) => (
  <div className="flex flex-col rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      {icon && <span className={`rounded-lg p-1.5 ${accent}`}>{React.createElement(icon, { size: 14, 'aria-hidden': true })}</span>}
    </div>
    <p className={`mt-2 text-2xl font-black tracking-tight tabular-nums ${valueClassName}`}>{value}</p>
    {hint && <p className="mt-0.5 text-xs font-medium leading-snug text-slate-500">{hint}</p>}
  </div>
);

// Barra horizontal con etiqueta y valor; útil para rankings simples.
export const RankBar = ({ label, value, valueLabel, max, barClassName = 'bg-teal-500', sublabel }) => {
  const width = max > 0 ? (Number(value) || 0) / max * 100 : 0;
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-semibold capitalize text-slate-700">
          {label}
          {sublabel && <span className="ml-1.5 text-xs font-medium normal-case text-slate-400">{sublabel}</span>}
        </span>
        <span className="shrink-0 font-black tabular-nums text-slate-900">{valueLabel ?? value}</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${barClassName}`} style={{ width: `${clampPercent(width)}%` }} />
      </div>
    </li>
  );
};

// Barra apilada con leyenda: muestra cómo se reparte un total.
export const StackedBar = ({ segments, total, ariaLabel }) => {
  const safeTotal = Number(total) || segments.reduce((sum, segment) => sum + (Number(segment.value) || 0), 0);
  return (
    <div>
      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={ariaLabel}>
        {safeTotal > 0 && segments.map((segment) => {
          const width = (Number(segment.value) || 0) / safeTotal * 100;
          if (width <= 0) return null;
          return <span key={segment.label} className={`h-full ${segment.color}`} style={{ width: `${Math.max(width, 0.8)}%` }} />;
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${segment.color}`} aria-hidden="true" />
            <span className="font-semibold text-slate-600">{segment.label}</span>
            <span className="font-black tabular-nums text-slate-900">{segment.display ?? segment.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const EmptyState = ({ children }) => (
  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center text-sm font-semibold text-slate-400">
    {children}
  </div>
);
