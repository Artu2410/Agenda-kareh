import { normalizeCoverage } from './coverage';

// Tipos de afiliado IOMA según el primer carácter del N° de afiliado.
// Sirve para presentar en facturación sin devoluciones por plan mal identificado.
export const IOMA_AFFILIATE_TYPES = {
  OBLIGATORIO: {
    key: 'OBLIGATORIO',
    label: 'Obligatorio',
    shortLabel: 'Oblig.',
    rule: 'N° de afiliado numérico',
    className: 'border-blue-700 bg-blue-600 text-white',
  },
  INDIVIDUAL: {
    key: 'INDIVIDUAL',
    label: 'Individual',
    shortLabel: 'Indiv.',
    rule: 'N° de afiliado que empieza con A–I',
    className: 'border-violet-700 bg-violet-600 text-white',
  },
  COLECTIVO: {
    key: 'COLECTIVO',
    label: 'Colectivo',
    shortLabel: 'Colect.',
    rule: 'N° de afiliado que empieza con J–Z',
    className: 'border-orange-600 bg-orange-500 text-white',
  },
};

export const IOMA_MISSING_AFFILIATE = {
  key: 'SIN_NUMERO',
  label: 'Falta N° afiliado',
  shortLabel: 'Sin N° afil.',
  rule: 'Cargá el N° de afiliado para identificar el plan',
  className: 'border-rose-700 bg-rose-600 text-white',
};

export const IOMA_UNKNOWN_AFFILIATE = {
  key: 'DESCONOCIDO',
  label: 'N° afiliado inválido',
  shortLabel: 'N° inválido',
  rule: 'Debe empezar con un número o con una letra A–Z',
  className: 'border-rose-700 bg-rose-600 text-white',
};

export const isIomaCoverage = (patient = {}) => {
  if (!patient || patient.treatAsParticular) return false;
  const names = [patient.healthInsurance, patient.obraSocial?.nombreOs, patient.obraSocialName];
  return names.some((name) => /\bioma\b/i.test(normalizeCoverage(name)));
};

/** Devuelve el tipo de afiliado IOMA según el primer carácter del número. */
export const getIomaAffiliateType = (affiliateNumber) => {
  const first = String(affiliateNumber || '').trim().charAt(0).toUpperCase();
  if (!first) return IOMA_MISSING_AFFILIATE;
  if (/[0-9]/.test(first)) return IOMA_AFFILIATE_TYPES.OBLIGATORIO;
  if (/[A-I]/.test(first)) return IOMA_AFFILIATE_TYPES.INDIVIDUAL;
  if (/[J-Z]/.test(first)) return IOMA_AFFILIATE_TYPES.COLECTIVO;
  return IOMA_UNKNOWN_AFFILIATE;
};

/** Tipo IOMA del paciente, o null si el paciente no es de IOMA. */
export const getPatientIomaType = (patient = {}) => (
  isIomaCoverage(patient) ? getIomaAffiliateType(patient?.affiliateNumber) : null
);
