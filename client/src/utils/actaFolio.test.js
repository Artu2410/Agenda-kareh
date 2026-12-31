import { describe, expect, it } from 'vitest';
import { formatActaBookLabel, formatActaFolio } from './actaFolio';

describe('formatActaFolio', () => {
  it('normaliza al formato FOLIO 04', () => {
    expect(formatActaFolio('4')).toBe('FOLIO 04');
    expect(formatActaFolio('folio 04')).toBe('FOLIO 04');
    expect(formatActaFolio('FOLIO03')).toBe('FOLIO 03');
    expect(formatActaFolio('FOLIO 01')).toBe('FOLIO 01');
    expect(formatActaFolio('')).toBe('');
    expect(formatActaFolio('libro 2 folio 3')).toBe('LIBRO 2 - FOLIO 03');
  });

  it('muestra el libro junto al folio', () => {
    expect(formatActaBookLabel('FOLIO 04')).toBe('Libro 1 · FOLIO 04');
    expect(formatActaBookLabel('LIBRO 2 - FOLIO 01')).toBe('Libro 2 · FOLIO 01');
  });
});
