// Formato del libro de actas: "FOLIO 04". Acepta "4", "04", "folio 4", "FOLIO04".
// Cualquier otro texto se deja como lo escribieron.
export const formatActaFolio = (value) => {
  const text = String(value ?? '').trim();
  const match = text.match(/^(?:folio\s*)?(\d+)$/i);
  return match ? `FOLIO ${match[1].padStart(2, '0')}` : text;
};
