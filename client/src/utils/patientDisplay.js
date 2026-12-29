import { getCoverageLabel, isParticularCoverage } from './coverage';
import { formatPatientAge } from './patientAge';

// Color de cada paciente según la cobertura: se distingue de un vistazo.
export const COVERAGE_THEMES = {
  ioma: { tab: 'from-sky-500 to-blue-600', ring: 'hover:ring-sky-300', avatar: 'from-sky-400 to-blue-600', time: 'from-sky-500 to-blue-600', soft: 'bg-sky-50 text-sky-700', bar: 'bg-sky-500' },
  particular: { tab: 'from-violet-500 to-fuchsia-500', ring: 'hover:ring-violet-300', avatar: 'from-violet-400 to-fuchsia-500', time: 'from-violet-500 to-fuchsia-500', soft: 'bg-violet-50 text-violet-700', bar: 'bg-violet-500' },
  other: { tab: 'from-teal-500 to-emerald-500', ring: 'hover:ring-teal-300', avatar: 'from-teal-400 to-emerald-500', time: 'from-teal-500 to-emerald-500', soft: 'bg-teal-50 text-teal-700', bar: 'bg-teal-500' },
};

export const getCoverageTheme = (patient = {}) => {
  if (isParticularCoverage(patient.healthInsurance, patient.treatAsParticular)) return COVERAGE_THEMES.particular;
  if (/IOMA/i.test(getCoverageLabel(patient.healthInsurance, patient.treatAsParticular) || '')) return COVERAGE_THEMES.ioma;
  return COVERAGE_THEMES.other;
};

export const getInitials = (fullName = '') => String(fullName || '')
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((word) => word[0])
  .join('')
  .toUpperCase();

// Edad y fecha de nacimiento; null si falta o es la fecha "desconocida" (1900).
export const getBirthInfo = (birthDate) => {
  const key = String(birthDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith('1900-')) return null;
  const age = formatPatientAge(key);
  if (!age) return null;
  const [year, month, day] = key.split('-');
  return { age, date: `${day}/${month}/${year}` };
};

// Por ahora hay un solo libro de actas físico.
export const ACTA_BOOK_LABEL = 'Libro 1';

export const SEX_OPTIONS = [
  { value: 'F', label: 'Mujer' },
  { value: 'M', label: 'Hombre' },
];

export const getSexLabel = (sex) => SEX_OPTIONS.find((option) => option.value === sex)?.label || null;
