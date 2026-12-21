import { describe, expect, it } from 'vitest';
import { format } from 'date-fns';
import { toDisplayDate } from './displayDate';

describe('toDisplayDate', () => {
  it('muestra el día cargado cuando la fecha se guardó a medianoche UTC', () => {
    expect(format(toDisplayDate('2026-12-21T00:00:00.000Z'), 'dd/MM/yyyy')).toBe('21/12/2026');
  });

  it('no toca las fechas que tienen hora', () => {
    expect(toDisplayDate('2026-12-21T15:00:00.000Z').toISOString()).toBe('2026-12-21T15:00:00.000Z');
  });
});
