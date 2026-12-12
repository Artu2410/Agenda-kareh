import { createInternalError, createPublicError } from '../errors/AppError.js';
import { auditActions, safeWriteAuditLog } from '../utils/audit.js';
import { updateInvoicePaymentStatus } from './billing.controller.js';
import {
  DEDUCTION_FIELDS,
  computeReceiptTotals,
  roundCurrency,
} from '../services/cokibaReceiptMath.js';

const CASHFLOW_ACCOUNTS = new Set(['CASH', 'MERCADO_PAGO', 'BANCO_PROVINCIA']);
const CLOSED_INVOICE_STATUSES = new Set(['PAID', 'CANCELLED']);
const RECEIPT_PAYMENT_METHOD = 'Recibo COKIBA';

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeText = (value) => String(value ?? '').trim();

const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatMoney = (value) => new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
}).format(toNumber(value));

const receiptInclude = {
  lines: {
    orderBy: { createdAt: 'asc' },
    include: {
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          payerName: true,
          serviceMonth: true,
        },
      },
    },
  },
};

const serializeReceipt = (receipt) => {
  const lines = (receipt.lines || []).map((line) => ({
    ...line,
    grossAmount: toNumber(line.grossAmount),
  }));
  const totals = computeReceiptTotals({
    lines,
    deductions: receipt,
    netAmount: receipt.netAmount,
  });

  return {
    ...receipt,
    ...totals,
    lines,
  };
};

const receiptAuditSnapshot = (receipt) => (receipt ? {
  id: receipt.id,
  receiptNumber: receipt.receiptNumber,
  paymentDate: receipt.paymentDate,
  grossAmount: toNumber(receipt.grossAmount),
  netAmount: toNumber(receipt.netAmount),
  account: receipt.account,
  cashFlowId: receipt.cashFlowId ?? null,
  lineCount: Array.isArray(receipt.lines) ? receipt.lines.length : undefined,
} : null);

// Valida las líneas y resuelve obra social y factura de cada una.
const resolveLines = async (prisma, rawLines = []) => {
  const obraSocialIds = [...new Set(rawLines.map((line) => line.obraSocialId).filter(Boolean))];
  const invoiceIds = [...new Set(rawLines.map((line) => line.invoiceId).filter(Boolean))];

  const [obrasSociales, invoices] = await Promise.all([
    obraSocialIds.length > 0
      ? prisma.obraSocial.findMany({ where: { id: { in: obraSocialIds } }, select: { id: true, nombreOs: true } })
      : [],
    invoiceIds.length > 0
      ? prisma.billingInvoice.findMany({
          where: { id: { in: invoiceIds } },
          select: {
            id: true,
            invoiceNumber: true,
            payerName: true,
            obraSocialId: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
          },
        })
      : [],
  ]);

  const obraSocialById = new Map(obrasSociales.map((item) => [item.id, item]));
  const invoiceById = new Map(invoices.map((item) => [item.id, item]));
  const appliedByInvoice = new Map();

  const lines = rawLines.map((line, index) => {
    const position = index + 1;
    const grossAmount = roundCurrency(line.grossAmount);
    if (grossAmount <= 0) {
      throw createPublicError(400, `La línea ${position} necesita un monto bruto mayor a cero`);
    }

    let obraSocialId = line.obraSocialId || null;
    let obraSocialName = normalizeText(line.obraSocialName);
    if (obraSocialId) {
      const obraSocial = obraSocialById.get(obraSocialId);
      if (!obraSocial) {
        throw createPublicError(400, `La obra social de la línea ${position} no existe`);
      }
      obraSocialName = obraSocialName || obraSocial.nombreOs;
    }

    const invoiceId = line.invoiceId || null;
    if (invoiceId) {
      const invoice = invoiceById.get(invoiceId);
      if (!invoice) {
        throw createPublicError(400, `La factura de la línea ${position} no existe`);
      }
      if (CLOSED_INVOICE_STATUSES.has(invoice.status)) {
        throw createPublicError(409, `La factura ${invoice.invoiceNumber || invoice.payerName} ya está cerrada`);
      }
      const alreadyApplied = appliedByInvoice.get(invoiceId) || 0;
      const pending = roundCurrency(toNumber(invoice.totalAmount) - toNumber(invoice.paidAmount) - alreadyApplied);
      if (grossAmount > pending + 0.009) {
        throw createPublicError(
          400,
          `La línea ${position} (${formatMoney(grossAmount)}) supera lo pendiente de la factura ${invoice.invoiceNumber || invoice.payerName} (${formatMoney(pending)})`
        );
      }
      appliedByInvoice.set(invoiceId, roundCurrency(alreadyApplied + grossAmount));
      obraSocialId = obraSocialId || invoice.obraSocialId || null;
      obraSocialName = obraSocialName || invoice.payerName;
    }

    if (!obraSocialName) {
      throw createPublicError(400, `La línea ${position} necesita la obra social`);
    }

    return {
      obraSocialId,
      obraSocialName,
      serviceMonth: normalizeText(line.serviceMonth) || null,
      grossAmount,
      invoiceId,
    };
  });

  return { lines, invoiceIds: [...appliedByInvoice.keys()] };
};

export const getCokibaReceipts = async (req, res, prisma) => {
  try {
    const receipts = await prisma.cokibaReceipt.findMany({
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      include: receiptInclude,
    });
    res.status(200).json(receipts.map(serializeReceipt));
  } catch (error) {
    throw createInternalError(error, 'Error al obtener recibos COKIBA');
  }
};

export const createCokibaReceipt = async (req, res, prisma) => {
  try {
    const receiptNumber = normalizeText(req.body.receiptNumber);
    const paymentDate = parseDate(req.body.paymentDate);
    if (!receiptNumber) {
      return res.status(400).json({ error: 'El número de recibo es obligatorio' });
    }
    if (!paymentDate) {
      return res.status(400).json({ error: 'La fecha de pago es obligatoria' });
    }

    const existing = await prisma.cokibaReceipt.findUnique({ where: { receiptNumber } });
    if (existing) {
      return res.status(409).json({ error: `El recibo ${receiptNumber} ya está cargado` });
    }

    const { lines, invoiceIds } = await resolveLines(prisma, req.body.lines || []);
    const totals = computeReceiptTotals({
      lines,
      deductions: req.body,
      netAmount: req.body.netAmount,
    });

    if (totals.netAmount <= 0) {
      return res.status(400).json({ error: 'El neto depositado debe ser mayor a cero' });
    }

    // Mismo control que la planilla: bruto − descuentos tiene que dar lo depositado.
    if (!totals.balanced) {
      return res.status(400).json({
        error: `El recibo no cierra: bruto ${formatMoney(totals.grossAmount)} − descuentos ${formatMoney(totals.totalDeductions)} = ${formatMoney(totals.expectedNet)}, pero el depositado es ${formatMoney(totals.netAmount)} (diferencia ${formatMoney(totals.difference)}). Revisá los montos o cargá la diferencia en "Otros descuentos".`,
        totals,
      });
    }

    const requestedAccount = normalizeText(req.body.account).toUpperCase();
    const account = CASHFLOW_ACCOUNTS.has(requestedAccount) ? requestedAccount : 'BANCO_PROVINCIA';
    const notes = normalizeText(req.body.notes) || null;
    const deductionData = Object.fromEntries(DEDUCTION_FIELDS.map((field) => [field, totals[field]]));

    const receipt = await prisma.$transaction(async (tx) => {
      // El neto es lo único que entra a caja: un movimiento por recibo.
      const cashFlow = await tx.cashFlow.create({
        data: {
          type: 'INCOME',
          amount: totals.netAmount,
          category: 'FACTURACION',
          concept: `Recibo COKIBA ${receiptNumber}`,
          paymentMethod: RECEIPT_PAYMENT_METHOD,
          account,
          destinationAccount: null,
          date: paymentDate,
        },
      });

      const createdReceipt = await tx.cokibaReceipt.create({
        data: {
          receiptNumber,
          paymentDate,
          grossAmount: totals.grossAmount,
          ...deductionData,
          netAmount: totals.netAmount,
          account,
          notes,
          cashFlowId: cashFlow.id,
        },
      });

      // Cada línea imputada a una factura la cobra por su bruto (sin movimiento de caja propio).
      for (const line of lines) {
        let billingPaymentId = null;
        if (line.invoiceId) {
          const payment = await tx.billingPayment.create({
            data: {
              invoiceId: line.invoiceId,
              amount: line.grossAmount,
              paymentDate,
              paymentMethod: RECEIPT_PAYMENT_METHOD,
              account,
              notes: `Recibo COKIBA ${receiptNumber}`,
              cashFlowId: null,
            },
          });
          billingPaymentId = payment.id;
        }

        await tx.cokibaReceiptLine.create({
          data: {
            receiptId: createdReceipt.id,
            obraSocialId: line.obraSocialId,
            obraSocialName: line.obraSocialName,
            serviceMonth: line.serviceMonth,
            grossAmount: line.grossAmount,
            invoiceId: line.invoiceId,
            billingPaymentId,
          },
        });
      }

      for (const invoiceId of invoiceIds) {
        await updateInvoicePaymentStatus(tx, invoiceId);
      }

      return tx.cokibaReceipt.findUnique({
        where: { id: createdReceipt.id },
        include: receiptInclude,
      });
    });

    await safeWriteAuditLog(prisma, req, {
      action: auditActions.cokibaReceiptCreated,
      resource: 'COKIBA_RECEIPT',
      resourceId: receipt?.id || null,
      newValues: receiptAuditSnapshot(receipt),
    });

    res.status(201).json(serializeReceipt(receipt));
  } catch (error) {
    if (error.statusCode) throw error;
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Ese número de recibo ya está cargado' });
    }
    throw createInternalError(error, 'Error al registrar recibo COKIBA');
  }
};

export const deleteCokibaReceipt = async (req, res, prisma) => {
  const { id } = req.params;

  try {
    const receipt = await prisma.cokibaReceipt.findUnique({
      where: { id },
      include: { lines: true },
    });

    if (!receipt) {
      return res.status(404).json({ error: 'Recibo no encontrado' });
    }

    const paymentIds = receipt.lines.map((line) => line.billingPaymentId).filter(Boolean);
    const invoiceIds = [...new Set(receipt.lines.map((line) => line.invoiceId).filter(Boolean))];

    await prisma.$transaction(async (tx) => {
      await tx.cokibaReceipt.delete({ where: { id } });
      if (paymentIds.length > 0) {
        await tx.billingPayment.deleteMany({ where: { id: { in: paymentIds } } });
      }
      if (receipt.cashFlowId) {
        await tx.cashFlow.deleteMany({ where: { id: receipt.cashFlowId } });
      }
      for (const invoiceId of invoiceIds) {
        await updateInvoicePaymentStatus(tx, invoiceId);
      }
    });

    await safeWriteAuditLog(prisma, req, {
      action: auditActions.cokibaReceiptDeleted,
      resource: 'COKIBA_RECEIPT',
      resourceId: id,
      oldValues: receiptAuditSnapshot(receipt),
    });

    res.status(200).json({ message: 'Recibo eliminado' });
  } catch (error) {
    throw createInternalError(error, 'Error al eliminar recibo COKIBA');
  }
};
