import {
  computeReceiptTotals,
  suggestDeductions,
} from '../src/services/cokibaReceiptMath.js';
import {
  createCokibaReceipt,
  deleteCokibaReceipt,
} from '../src/controllers/cokibaReceipts.controller.js';
import { deleteBillingPayment } from '../src/controllers/billing.controller.js';

const createResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

// Recibo típico: dos obras sociales, 4% + 1% + $0,60 de banco.
const baseBody = () => ({
  receiptNumber: '1154911',
  paymentDate: '2026-12-10',
  account: 'BANCO_PROVINCIA',
  lines: [
    { obraSocialId: 'os-swiss', grossAmount: 60000, serviceMonth: '2026-10', invoiceId: 'inv-swiss' },
    { obraSocialName: 'SANCOR SALUD', grossAmount: 40000, serviceMonth: '2026-10' },
  ],
  contributionAmount: 4000,
  subsidyAmount: 1000,
  bankFeeAmount: 0.6,
  netAmount: 94999.4,
});

const createPrismaMock = ({ invoice } = {}) => {
  const tx = {
    cashFlow: { create: jest.fn().mockResolvedValue({ id: 'cf-1' }), deleteMany: jest.fn() },
    cokibaReceipt: {
      create: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      findUnique: jest.fn().mockResolvedValue({
        id: 'rec-1', receiptNumber: '1154911', grossAmount: 100000, netAmount: 94999.4,
        contributionAmount: 4000, subsidyAmount: 1000, bankFeeAmount: 0.6, lines: [],
      }),
      delete: jest.fn(),
    },
    cokibaReceiptLine: { create: jest.fn().mockResolvedValue({}) },
    billingPayment: {
      create: jest.fn().mockResolvedValue({ id: 'pay-1' }),
      deleteMany: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 60000 } }),
    },
    billingInvoice: {
      findUnique: jest.fn().mockResolvedValue({ id: 'inv-swiss', totalAmount: 60000, status: 'ISSUED' }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    cokibaReceipt: { findUnique: jest.fn().mockResolvedValue(null) },
    obraSocial: { findMany: jest.fn().mockResolvedValue([{ id: 'os-swiss', nombreOs: 'SWISS MEDICAL' }]) },
    billingInvoice: {
      findMany: jest.fn().mockResolvedValue([invoice || {
        id: 'inv-swiss', invoiceNumber: 'F-10', payerName: 'SWISS MEDICAL', obraSocialId: 'os-swiss',
        totalAmount: 60000, paidAmount: 0, status: 'ISSUED',
      }]),
    },
    $transaction: jest.fn(async (fn) => fn(tx)),
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return { prisma, tx };
};

describe('cokibaReceiptMath', () => {
  it('suggests the usual COKIBA deductions over the gross amount', () => {
    expect(suggestDeductions(100000)).toEqual({
      contributionAmount: 4000,
      subsidyAmount: 1000,
      bankFeeAmount: 0.6,
    });
    expect(suggestDeductions(0)).toEqual({ contributionAmount: 0, subsidyAmount: 0, bankFeeAmount: 0 });
  });

  it('balances when gross minus deductions equals the deposit (tolerating cents)', () => {
    const totals = computeReceiptTotals({
      lines: [{ grossAmount: 60000 }, { grossAmount: '40000' }],
      deductions: { contributionAmount: 4000, subsidyAmount: 1000, bankFeeAmount: 0.6, matriculaAmount: 0 },
      netAmount: 94999.39,
    });
    expect(totals.grossAmount).toBe(100000);
    expect(totals.totalDeductions).toBe(5000.6);
    expect(totals.expectedNet).toBe(94999.4);
    expect(totals.difference).toBe(-0.01);
    expect(totals.balanced).toBe(true);
  });

  it('flags a receipt that does not balance', () => {
    const totals = computeReceiptTotals({
      lines: [{ grossAmount: 100000 }],
      deductions: { contributionAmount: 4000, subsidyAmount: 1000, bankFeeAmount: 0.6 },
      netAmount: 46054.34,
    });
    expect(totals.balanced).toBe(false);
    expect(totals.difference).toBe(-48945.06);
  });
});

describe('createCokibaReceipt', () => {
  it('books one cash income for the net and pays the linked invoice for its gross', async () => {
    const { prisma, tx } = createPrismaMock();
    const res = createResponse();

    await createCokibaReceipt({ body: baseBody(), headers: {}, user: { userId: 'u1' } }, res, prisma);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(tx.cashFlow.create).toHaveBeenCalledTimes(1);
    expect(tx.cashFlow.create.mock.calls[0][0].data).toMatchObject({
      type: 'INCOME', amount: 94999.4, account: 'BANCO_PROVINCIA', concept: 'Recibo COKIBA 1154911',
    });
    expect(tx.cokibaReceipt.create.mock.calls[0][0].data).toMatchObject({
      grossAmount: 100000, contributionAmount: 4000, subsidyAmount: 1000, bankFeeAmount: 0.6, netAmount: 94999.4, cashFlowId: 'cf-1',
    });
    // Solo la línea con factura genera un cobro, por su bruto y sin caja propia.
    expect(tx.billingPayment.create).toHaveBeenCalledTimes(1);
    expect(tx.billingPayment.create.mock.calls[0][0].data).toMatchObject({
      invoiceId: 'inv-swiss', amount: 60000, cashFlowId: null,
    });
    expect(tx.cokibaReceiptLine.create).toHaveBeenCalledTimes(2);
    expect(tx.cokibaReceiptLine.create.mock.calls[0][0].data).toMatchObject({
      obraSocialName: 'SWISS MEDICAL', billingPaymentId: 'pay-1',
    });
    expect(tx.cokibaReceiptLine.create.mock.calls[1][0].data).toMatchObject({
      obraSocialName: 'SANCOR SALUD', billingPaymentId: null, invoiceId: null,
    });
    expect(tx.billingInvoice.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'inv-swiss' },
      data: expect.objectContaining({ paidAmount: 60000, status: 'PAID' }),
    }));
    expect(prisma.auditLog.create.mock.calls[0][0].data.action).toBe('COKIBA_RECEIPT_CREATED');
  });

  it('rejects a receipt that does not balance and saves nothing', async () => {
    const { prisma } = createPrismaMock();
    const res = createResponse();
    const body = { ...baseBody(), netAmount: 90000 };

    await createCokibaReceipt({ body, headers: {} }, res, prisma);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].error).toMatch(/no cierra/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a duplicated receipt number', async () => {
    const { prisma } = createPrismaMock();
    prisma.cokibaReceipt.findUnique.mockResolvedValue({ id: 'old' });
    const res = createResponse();

    await createCokibaReceipt({ body: baseBody(), headers: {} }, res, prisma);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not let a line pay more than what the invoice still owes', async () => {
    const { prisma } = createPrismaMock({
      invoice: {
        id: 'inv-swiss', invoiceNumber: 'F-10', payerName: 'SWISS MEDICAL', obraSocialId: 'os-swiss',
        totalAmount: 60000, paidAmount: 30000, status: 'PARTIALLY_PAID',
      },
    });

    await expect(createCokibaReceipt({ body: baseBody(), headers: {} }, createResponse(), prisma))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('deleteCokibaReceipt', () => {
  it('removes the receipt, its invoice payments and its cash income, and reopens the invoices', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.billingPayment.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
    prisma.cokibaReceipt.findUnique.mockResolvedValue({
      id: 'rec-1', receiptNumber: '1154911', cashFlowId: 'cf-1', grossAmount: 100000, netAmount: 94999.4,
      lines: [
        { invoiceId: 'inv-swiss', billingPaymentId: 'pay-1' },
        { invoiceId: null, billingPaymentId: null },
      ],
    });
    const res = createResponse();

    await deleteCokibaReceipt({ params: { id: 'rec-1' }, headers: {} }, res, prisma);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(tx.cokibaReceipt.delete).toHaveBeenCalledWith({ where: { id: 'rec-1' } });
    expect(tx.billingPayment.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['pay-1'] } } });
    expect(tx.cashFlow.deleteMany).toHaveBeenCalledWith({ where: { id: 'cf-1' } });
    expect(tx.billingInvoice.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'inv-swiss' },
      data: expect.objectContaining({ paidAmount: 0 }),
    }));
    expect(prisma.auditLog.create.mock.calls[0][0].data.action).toBe('COKIBA_RECEIPT_DELETED');
  });
});

describe('deleteBillingPayment with COKIBA receipts', () => {
  it('refuses to delete a single payment that belongs to a receipt', async () => {
    const prisma = {
      billingPayment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pay-1', invoiceId: 'inv-swiss', cokibaReceiptLine: { receipt: { receiptNumber: '1154911' } },
        }),
      },
      $transaction: jest.fn(),
    };
    const res = createResponse();

    await deleteBillingPayment({ params: { id: 'pay-1' }, headers: {} }, res, prisma);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].error).toContain('1154911');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
