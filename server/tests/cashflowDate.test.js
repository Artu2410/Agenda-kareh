import { resolveMovementDate } from '../src/controllers/cashflow.controller.js';

describe('resolveMovementDate', () => {
  it('guarda una fecha elegida a mano al mediodía de Argentina para que no cambie de día', () => {
    expect(resolveMovementDate('2026-12-10').toISOString()).toBe('2026-12-10T15:00:00.000Z');
  });

  it('usa el momento actual cuando no se elige fecha', () => {
    const before = Date.now();
    const result = resolveMovementDate(undefined).getTime();
    expect(result).toBeGreaterThanOrEqual(before);
    expect(result).toBeLessThanOrEqual(Date.now());
  });
});
