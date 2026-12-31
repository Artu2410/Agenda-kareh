// Formato del libro de actas: "FOLIO 04" (libro 1) o "LIBRO 2 - FOLIO 04".
// Acepta "4", "04", "folio 4", "FOLIO04", "libro 2 folio 4".
// Cualquier otro texto se deja como lo escribieron.
const FOLIO_PATTERN = /^(?:libro\s*(\d+)\s*[-·,/]?\s*)?(?:folio\s*)?(\d+)$/i;

export const parseActaFolio = (value) => {
  const match = String(value ?? '').trim().match(FOLIO_PATTERN);
  if (!match) return null;
  return { book: match[1] ? Number(match[1]) : 1, folio: Number(match[2]) };
};

export const formatActaFolio = (value) => {
  const text = String(value ?? '').trim();
  const parsed = parseActaFolio(text);
  if (!parsed) return text;
  const folio = `FOLIO ${String(parsed.folio).padStart(2, '0')}`;
  return parsed.book > 1 ? `LIBRO ${parsed.book} - ${folio}` : folio;
};

// Para mostrar: "Libro 1 · FOLIO 04".
export const formatActaBookLabel = (value) => {
  const parsed = parseActaFolio(value);
  if (!parsed) return String(value ?? '').trim();
  return `Libro ${parsed.book} · FOLIO ${String(parsed.folio).padStart(2, '0')}`;
};
