import { parseInputDate } from '../src/utils/inputDate.js';

describe('parseInputDate', () => {
  it('guarda la fecha elegida al mediodía de Argentina para que no se corra de día', () => {
    expect(parseInputDate('2026-12-21').toISOString()).toBe('2026-12-21T15:00:00.000Z');
  });

  it('respeta fechas con hora y descarta valores vacíos o inválidos', () => {
    expect(parseInputDate('2026-12-21T09:30:00.000Z').toISOString()).toBe('2026-12-21T09:30:00.000Z');
    expect(parseInputDate('')).toBeNull();
    expect(parseInputDate('no-es-fecha')).toBeNull();
  });
});
