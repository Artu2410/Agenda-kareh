import { describe, expect, it } from 'vitest';
import {
  formatMovementDateTime,
  getAccountDeltas,
  getArgentinaNowKeys,
  getFundingPending,
} from './cashflow';

describe('saldos de Caja', () => {
  it('un gasto compartido solo baja la parte de Kareh', () => {
    expect(getAccountDeltas({ type: 'EXPENSE', amount: '1000000', cashAmount: '600000', account: 'MERCADO_PAGO' }))
      .toEqual([{ account: 'MERCADO_PAGO', delta: -600000 }]);
  });

  it('un gasto 100% personal no baja el saldo', () => {
    expect(getAccountDeltas({ type: 'EXPENSE', amount: '50000', cashAmount: '0', account: 'CASH' }))
      .toEqual([{ account: 'CASH', delta: -0 }]);
  });

  it('los movimientos anteriores restan el monto completo', () => {
    expect(getAccountDeltas({ type: 'EXPENSE', amount: '30000', cashAmount: null, account: 'CASH' }))
      .toEqual([{ account: 'CASH', delta: -30000 }]);
  });

  it('un reintegro baja la cuenta', () => {
    expect(getAccountDeltas({ type: 'REIMBURSEMENT', amount: '100000', account: 'CASH' }))
      .toEqual([{ account: 'CASH', delta: -100000 }]);
  });

  it('pendiente de reintegro', () => {
    const funding = { amount: '300000', treatment: 'REIMBURSABLE', reimbursements: [{ amount: '100000' }] };
    expect(getFundingPending(funding)).toBe(200000);
    expect(getFundingPending({ ...funding, treatment: 'CONTRIBUTION' })).toBe(0);
  });
});

describe('fecha y hora', () => {
  it('muestra la hora de Argentina', () => {
    expect(formatMovementDateTime({ date: '2026-12-21T13:30:00.000Z', hasTime: true })).toBe('21/12/2026 10:30');
  });

  it('los históricos sin hora muestran solo el día', () => {
    expect(formatMovementDateTime({ date: '2026-08-15T15:00:00.000Z', hasTime: false })).toBe('15/08/2026');
    expect(formatMovementDateTime({ date: '2026-08-15T00:00:00.000Z' })).toBe('15/08/2026');
  });

  it('la hora actual sale en zona Argentina', () => {
    expect(getArgentinaNowKeys(new Date('2026-12-22T02:15:00.000Z'))).toEqual({ date: '2026-12-21', time: '23:15' });
  });
});
