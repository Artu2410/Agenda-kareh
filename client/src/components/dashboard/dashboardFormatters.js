const isMissingValue = (value) => value === null || value === undefined || value === '' || value === '-';

export const formatCount = (value) => {
  if (isMissingValue(value)) return '-';

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return '-';

  return new Intl.NumberFormat('es-AR').format(numericValue);
};

export const formatRate = (value) => {
  if (isMissingValue(value)) return '-';

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return '-';

  return `${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(numericValue)}%`;
};

export const formatVolumeChange = (value) => {
  if (value === null || value === undefined) return 'Sin base';
  return `${value >= 0 ? '+' : ''}${formatRate(value)}`;
};

export const formatCurrency = (value) => {
  if (isMissingValue(value)) return '-';

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return '-';

  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(numericValue);
};
