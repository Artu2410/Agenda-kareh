import {
  cashflowIdParamsSchema,
  createCashflowBodySchema,
  createTypedCashflowBodySchema,
} from '../src/validations/cashflowSchemas.js';

describe('cashflow schemas', () => {
  it('requires payment method for non-transfer movements', () => {
    const result = createCashflowBodySchema.safeParse({
      amount: '1000',
      category: 'Caja',
      concept: 'Pago de sesión',
      type: 'INCOME',
    });

    expect(result.success).toBe(false);
    expect(result.error.issues.some((issue) => issue.path.join('.') === 'paymentMethod')).toBe(true);
  });

  it('requires transfer accounts and rejects identical accounts', () => {
    const missingAccounts = createCashflowBodySchema.safeParse({
      amount: '1000',
      category: 'Caja',
      concept: 'Transferencia',
      type: 'TRANSFER',
    });
    const sameAccounts = createCashflowBodySchema.safeParse({
      amount: '1000',
      category: 'Caja',
      concept: 'Transferencia',
      type: 'TRANSFER',
      account: 'CASH',
      destinationAccount: 'CASH',
    });

    expect(missingAccounts.success).toBe(false);
    expect(missingAccounts.error.issues.some((issue) => issue.path.join('.') === 'account')).toBe(true);
    expect(missingAccounts.error.issues.some((issue) => issue.path.join('.') === 'destinationAccount')).toBe(true);

    expect(sameAccounts.success).toBe(false);
    expect(sameAccounts.error.issues.some((issue) => issue.message === 'La cuenta destino debe ser distinta')).toBe(true);
  });

  it('accepts typed cashflow payloads and validates ids', () => {
    const parsed = createTypedCashflowBodySchema.parse({
      amount: '1500',
      category: 'Honorarios',
      concept: 'Sesión particular',
      paymentMethod: 'Banco Provincia',
      account: 'BANCO_PROVINCIA',
    });

    expect(parsed.paymentMethod).toBe('Banco Provincia');
    expect(parsed.account).toBe('BANCO_PROVINCIA');

    expect(cashflowIdParamsSchema.parse({ id: 'movimiento-123' })).toEqual({ id: 'movimiento-123' });
    expect(() => cashflowIdParamsSchema.parse({ id: 'abc' })).toThrow('Movimiento inválido');
  });
});

describe('pagadores y hora del movimiento', () => {
  it('acepta hora HH:mm y pagadores', () => {
    const result = createCashflowBodySchema.safeParse({
      type: 'EXPENSE', amount: 1000, concept: 'Alquiler', paymentMethod: 'Efectivo', date: '2026-12-21', time: '09:30',
      fundings: [{ payer: 'KAREH', amount: 600 }, { payer: 'KATIA', amount: 400, treatment: 'REIMBURSABLE', time: '' }],
    });
    expect(result.success).toBe(true);
    expect(result.data.fundings[1].time).toBeUndefined();
  });

  it('rechaza una hora inválida y un pagador desconocido', () => {
    expect(createCashflowBodySchema.safeParse({ type: 'EXPENSE', amount: 1, concept: 'x', paymentMethod: 'Efectivo', time: '25:00' }).success).toBe(false);
    expect(createCashflowBodySchema.safeParse({ type: 'EXPENSE', amount: 1, concept: 'x', paymentMethod: 'Efectivo', fundings: [{ payer: 'OTRO', amount: 1 }] }).success).toBe(false);
  });
});
