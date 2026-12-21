import {
  buildExpenseFundings,
  computeAccountBalances,
  getFundingPending,
  resolveMovementDateTime,
} from '../src/domain/cashflow/movements.js';
import {
  createReimbursement,
  createTransaction,
  deleteTransaction,
  updateTransaction,
} from '../src/controllers/cashflow.controller.js';

const movementDate = new Date('2026-12-21T13:30:00.000Z');

const mockRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const expenseBody = (fundings, amount = 1000000) => ({
  type: 'EXPENSE', amount, concept: 'Alquiler', paymentMethod: 'Mercado Pago', account: 'MERCADO_PAGO',
  date: '2026-12-21', time: '10:30', fundings,
});

describe('buildExpenseFundings', () => {
  it('sin pagadores es 100% Kareh, como hasta ahora', () => {
    expect(buildExpenseFundings({ amount: 5000, fundings: undefined, movementDate })).toEqual({ fundings: [], cashAmount: null });
  });

  it('100% Kareh: sale todo de la cuenta', () => {
    const result = buildExpenseFundings({ amount: 5000, fundings: [{ payer: 'KAREH', amount: 5000 }], movementDate });
    expect(result.cashAmount).toBe(5000);
  });

  it.each(['KATIA', 'ADMIN'])('100% %s: no sale nada de la cuenta', (payer) => {
    const result = buildExpenseFundings({ amount: 5000, fundings: [{ payer, amount: 5000, treatment: 'REIMBURSABLE' }], movementDate });
    expect(result.cashAmount).toBe(0);
    expect(result.fundings).toEqual([{ payer, amount: 5000, treatment: 'REIMBURSABLE', paidAt: movementDate }]);
  });

  it('dividido entre los tres: solo la parte de Kareh es salida de caja', () => {
    const result = buildExpenseFundings({
      amount: 1000000,
      fundings: [
        { payer: 'KAREH', amount: 600000 },
        { payer: 'KATIA', amount: 300000, treatment: 'REIMBURSABLE' },
        { payer: 'ADMIN', amount: 100000, treatment: 'CONTRIBUTION', time: '18:45' },
      ],
      movementDate,
    });
    expect(result.cashAmount).toBe(600000);
    expect(result.fundings.find((f) => f.payer === 'KAREH').treatment).toBeNull();
    expect(result.fundings.find((f) => f.payer === 'ADMIN').paidAt.toISOString()).toBe('2026-12-21T21:45:00.000Z');
  });

  it('Kareh y Katia, con centavos', () => {
    const result = buildExpenseFundings({
      amount: 100.3,
      fundings: [{ payer: 'KAREH', amount: 50.1 }, { payer: 'KATIA', amount: 50.2, treatment: 'CONTRIBUTION' }],
      movementDate,
    });
    expect(result.cashAmount).toBe(50.1);
  });

  it.each([
    [[{ payer: 'KAREH', amount: 600 }], 'La suma'],
    [[{ payer: 'KAREH', amount: 900 }, { payer: 'KATIA', amount: 200, treatment: 'REIMBURSABLE' }], 'La suma'],
    [[{ payer: 'KATIA', amount: 1000 }], 'reintegra o es aporte'],
    [[{ payer: 'KAREH', amount: 500 }, { payer: 'KAREH', amount: 500 }], 'una sola vez'],
  ])('rechaza distribuciones inválidas', (fundings, message) => {
    expect(buildExpenseFundings({ amount: 1000, fundings, movementDate }).error).toContain(message);
  });
});

describe('saldos', () => {
  it('egreso compartido y reintegro: la cuenta baja solo lo que salió', () => {
    const balances = computeAccountBalances([
      { type: 'INCOME', amount: 2000000, account: 'MERCADO_PAGO' },
      { type: 'EXPENSE', amount: 1000000, cashAmount: 600000, account: 'MERCADO_PAGO' },
      { type: 'EXPENSE', amount: 50000, cashAmount: 0, account: 'CASH' },
      { type: 'REIMBURSEMENT', amount: 100000, account: 'MERCADO_PAGO' },
      { type: 'EXPENSE', amount: 30000, cashAmount: null, account: 'CASH' },
      { type: 'TRANSFER', amount: 10000, account: 'CASH', destinationAccount: 'MERCADO_PAGO' },
    ], ['CASH', 'MERCADO_PAGO']);
    expect(balances.get('MERCADO_PAGO')).toBe(1310000);
    expect(balances.get('CASH')).toBe(-40000);
  });

  it('pendiente de reintegro parcial, total y aporte', () => {
    const funding = { amount: 300000, treatment: 'REIMBURSABLE', reimbursements: [{ amount: 100000 }] };
    expect(getFundingPending(funding)).toBe(200000);
    expect(getFundingPending({ ...funding, reimbursements: [{ amount: 300000 }] })).toBe(0);
    expect(getFundingPending({ ...funding, treatment: 'CONTRIBUTION' })).toBe(0);
  });
});

describe('resolveMovementDateTime', () => {
  it('fecha y hora en hora de Argentina', () => {
    expect(resolveMovementDateTime('2026-12-21', '09:05')).toEqual({ date: new Date('2026-12-21T12:05:00.000Z'), hasTime: true });
  });

  it('solo fecha: mediodía y sin hora real', () => {
    expect(resolveMovementDateTime('2026-12-21')).toEqual({ date: new Date('2026-12-21T15:00:00.000Z'), hasTime: false });
  });
});

describe('controlador de Caja', () => {
  it('crea el gasto una sola vez con su total y sus pagadores', async () => {
    const prisma = { cashFlow: { create: jest.fn(async ({ data }) => ({ id: 'cf1', ...data })) } };
    const res = mockRes();
    await createTransaction({ body: expenseBody([
      { payer: 'KAREH', amount: 600000 },
      { payer: 'KATIA', amount: 300000, treatment: 'REIMBURSABLE' },
      { payer: 'ADMIN', amount: 100000, treatment: 'CONTRIBUTION' },
    ]) }, res, prisma);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(prisma.cashFlow.create).toHaveBeenCalledTimes(1);
    const { data } = prisma.cashFlow.create.mock.calls[0][0];
    expect(data.amount).toBe(1000000);
    expect(data.cashAmount).toBe(600000);
    expect(data.hasTime).toBe(true);
    expect(data.date.toISOString()).toBe('2026-12-21T13:30:00.000Z');
    expect(data.fundings.create).toHaveLength(3);
  });

  it('no guarda una distribución incompleta', async () => {
    const prisma = { cashFlow: { create: jest.fn() } };
    const res = mockRes();
    await createTransaction({ body: expenseBody([{ payer: 'KAREH', amount: 400000 }]) }, res, prisma);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prisma.cashFlow.create).not.toHaveBeenCalled();
  });

  it('los ingresos ignoran los pagadores', async () => {
    const prisma = { cashFlow: { create: jest.fn(async ({ data }) => data) } };
    const res = mockRes();
    await createTransaction({ body: { ...expenseBody([{ payer: 'KATIA', amount: 1, treatment: 'REIMBURSABLE' }]), type: 'INCOME' } }, res, prisma);
    const { data } = prisma.cashFlow.create.mock.calls[0][0];
    expect(data.cashAmount).toBeNull();
    expect(data.fundings).toBeUndefined();
  });

  it('no se puede crear un reintegro como movimiento suelto', async () => {
    const res = mockRes();
    await createTransaction({ body: { ...expenseBody(), type: 'REIMBURSEMENT' } }, res, { cashFlow: { create: jest.fn() } });
    expect(res.status).toHaveBeenCalledWith(400);
  });

  const fundingRow = (reimbursements = []) => ({
    id: 'f1', amount: 300000, treatment: 'REIMBURSABLE', payer: 'KATIA', reimbursements, cashFlow: { concept: 'Alquiler' },
  });

  it('reintegro parcial: sale de la cuenta como reintegro, no como gasto', async () => {
    const prisma = {
      expenseFunding: { findUnique: jest.fn(async () => fundingRow([{ amount: 100000 }])) },
      cashFlow: { create: jest.fn(async ({ data }) => data) },
    };
    const res = mockRes();
    await createReimbursement({ params: { fundingId: 'f1' }, body: { amount: 150000, account: 'CASH', paymentMethod: 'Efectivo', date: '2026-12-22', time: '11:00' } }, res, prisma);
    expect(res.status).toHaveBeenCalledWith(201);
    const { data } = prisma.cashFlow.create.mock.calls[0][0];
    expect(data.type).toBe('REIMBURSEMENT');
    expect(data.account).toBe('CASH');
    expect(data.reimbursedFundingId).toBe('f1');
    expect(data.concept).toBe('Reintegro a Katia - Alquiler');
  });

  it('no deja reintegrar más de lo pendiente ni un aporte', async () => {
    const tooMuch = mockRes();
    await createReimbursement({ params: { fundingId: 'f1' }, body: { amount: 250000, account: 'CASH' } }, tooMuch, {
      expenseFunding: { findUnique: jest.fn(async () => fundingRow([{ amount: 100000 }])) }, cashFlow: { create: jest.fn() },
    });
    expect(tooMuch.status).toHaveBeenCalledWith(400);

    const contribution = mockRes();
    await createReimbursement({ params: { fundingId: 'f1' }, body: { amount: 1, account: 'CASH' } }, contribution, {
      expenseFunding: { findUnique: jest.fn(async () => ({ ...fundingRow(), treatment: 'CONTRIBUTION' })) }, cashFlow: { create: jest.fn() },
    });
    expect(contribution.status).toHaveBeenCalledWith(400);
  });

  it('no deja borrar ni cambiar pagadores de un gasto con reintegros', async () => {
    const existing = {
      date: movementDate, hasTime: true, type: 'EXPENSE',
      fundings: [
        { id: 'k', payer: 'KAREH', amount: 700000, treatment: null, reimbursements: [] },
        { ...fundingRow([{ amount: 100000 }]) },
      ],
    };
    const prisma = { cashFlow: { findUnique: jest.fn(async () => existing), delete: jest.fn() }, $transaction: jest.fn() };

    const del = mockRes();
    await deleteTransaction({ params: { id: 'cf1' } }, del, prisma);
    expect(del.status).toHaveBeenCalledWith(409);
    expect(prisma.cashFlow.delete).not.toHaveBeenCalled();

    const upd = mockRes();
    await updateTransaction({ params: { id: 'cf1' }, body: expenseBody([{ payer: 'KAREH', amount: 1000000 }]) }, upd, prisma);
    expect(upd.status).toHaveBeenCalledWith(409);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('editar sin tocar fecha ni hora conserva las originales', async () => {
    const existing = { date: new Date('2026-08-15T15:00:00.000Z'), hasTime: false, type: 'EXPENSE', fundings: [] };
    const update = jest.fn(async ({ data }) => data);
    const prisma = {
      cashFlow: { findUnique: jest.fn(async () => existing) },
      $transaction: jest.fn(async (fn) => fn({ cashFlow: { update }, expenseFunding: { deleteMany: jest.fn() } })),
    };
    const res = mockRes();
    await updateTransaction({ params: { id: 'cf1' }, body: { ...expenseBody(undefined, 5000), date: undefined, time: undefined } }, res, prisma);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(update.mock.calls[0][0].data.date).toBe(existing.date);
    expect(update.mock.calls[0][0].data.hasTime).toBe(false);
    expect(update.mock.calls[0][0].data.cashAmount).toBeNull();
  });
});
