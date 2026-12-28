import { describe, expect, it } from 'vitest';
import { formatActaFolio } from './actaFolio';

describe('formatActaFolio', () => {
  it('normaliza al formato FOLIO 04', () => {
    expect(formatActaFolio('4')).toBe('FOLIO 04');
    expect(formatActaFolio('folio 04')).toBe('FOLIO 04');
    expect(formatActaFolio('FOLIO03')).toBe('FOLIO 03');
    expect(formatActaFolio('FOLIO 01')).toBe('FOLIO 01');
    expect(formatActaFolio('')).toBe('');
  });
});
