// Una fecha guardada justo a medianoche UTC representa solo un día (se eligió sin hora):
// en hora argentina caería en el día anterior, así que se toma el día tal como se cargó.
export const toDisplayDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || !date.toISOString().endsWith('T00:00:00.000Z')) return date;
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12);
};
