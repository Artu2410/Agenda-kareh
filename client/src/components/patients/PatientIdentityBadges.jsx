import { BadgeCheck, IdCard } from 'lucide-react';
import { isParticularCoverage } from '../../utils/coverage';

/**
 * N° de afiliado (solo con obra social) y CUD (si tiene número o credencial).
 * No muestra nada si no corresponde.
 */
export default function PatientIdentityBadges({ patient, className = '' }) {
  const showAffiliate = !isParticularCoverage(patient?.healthInsurance, patient?.treatAsParticular)
    && String(patient?.affiliateNumber || '').trim();
  const hasCud = String(patient?.cudNumber || '').trim() || patient?.cudCredentialUrl;
  if (!showAffiliate && !hasCud) return null;

  return (
    <span className={`inline-flex flex-wrap gap-1.5 ${className}`}>
      {showAffiliate && (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black text-slate-600">
          <IdCard size={12} /> N° afil. {patient.affiliateNumber}
        </span>
      )}
      {hasCud && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black uppercase text-amber-800">
          <BadgeCheck size={12} /> CUD{patient.cudNumber ? ` ${patient.cudNumber}` : ''}
        </span>
      )}
    </span>
  );
}
