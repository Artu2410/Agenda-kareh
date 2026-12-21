// Una fecha 'YYYY-MM-DD' elegida a mano se guarda al mediodía de Argentina (15:00 UTC):
// a medianoche UTC se mostraba como el día anterior.
export const parseInputDate = (value) => {
  if (!value) return null;
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(value));
  const date = new Date(isDateOnly ? `${value}T15:00:00.000Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
};
