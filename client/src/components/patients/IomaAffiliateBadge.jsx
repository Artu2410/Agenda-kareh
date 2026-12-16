import React from 'react';
import { getPatientIomaType } from '../../utils/iomaAffiliate';

/**
 * Chip visual del plan IOMA (Obligatorio / Individual / Colectivo) para no presentar
 * en facturación con el plan equivocado. No renderiza nada si el paciente no es IOMA.
 * variant="hint" agrega la regla debajo, pensado para ir junto al input del N° de afiliado.
 * variant="compact" muestra sólo el plan abreviado, para las tarjetas de la agenda.
 */
export default function IomaAffiliateBadge({ patient, variant = 'chip', className = '' }) {
  const type = getPatientIomaType(patient);
  if (!type) return null;

  if (variant === 'compact') {
    return (
      <span
        className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${type.className} ${className}`}
        title={`IOMA ${type.label}: ${type.rule}`}
        data-testid="ioma-affiliate-badge"
      >
        {type.shortLabel}
      </span>
    );
  }

  const chip = (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${type.className}`}
      title={`IOMA ${type.label}: ${type.rule}`}
      data-testid="ioma-affiliate-badge"
    >
      IOMA · {type.label}
    </span>
  );

  if (variant !== 'hint') {
    return className ? <span className={className}>{chip}</span> : chip;
  }

  return (
    <div className={`mt-1.5 flex flex-wrap items-center gap-2 ${className}`} role="status">
      {chip}
      <span className="text-[10px] font-semibold text-slate-500">{type.rule}</span>
    </div>
  );
}
