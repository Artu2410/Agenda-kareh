// Constantes y helpers visuales compartidos por las secciones del Panel de Control.

export const cardClassName = 'rounded-3xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(15,23,42,0.18)]';

export const clampPercent = (value) => Math.min(Math.max(Number(value) || 0, 0), 100);
