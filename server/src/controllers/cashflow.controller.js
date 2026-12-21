import { appointmentBaseSelect } from '../prisma/selects.js';
import { createInternalError } from '../errors/AppError.js';
import {
  buildExpenseFundings,
  getFundingPending,
  resolveMovementDateTime,
  toArgentinaDateKey,
  toCents,
} from '../domain/cashflow/movements.js';

const DEFAULT_CATEGORY = 'GENERAL';
const BONOS_QR_CATEGORY = 'BONOS_QR';
const TRANSFER_PAYMENT_METHOD = 'Transferencia interna';
const FLOW_TYPES = new Set(['INCOME', 'EXPENSE', 'TRANSFER', 'REIMBURSEMENT']);
const CASHFLOW_ACCOUNTS = new Set(['CASH', 'MERCADO_PAGO', 'BANCO_PROVINCIA']);

const normalizeText = (value) => String(value || '').trim().toUpperCase();
const resolveType = (type) => {
  const normalizedType = normalizeText(type);
  return FLOW_TYPES.has(normalizedType) ? normalizedType : null;
};

const looksLikeBonosQr = ({ type, paymentMethod, concept }) => {
  if (type !== 'INCOME') return false;
  const normalizedMethod = normalizeText(paymentMethod);
  const normalizedConcept = normalizeText(concept);
  return normalizedMethod === 'QR' && /(IOMA|BONO|BONOS)/.test(normalizedConcept);
};

const resolveCategory = ({ type, category, paymentMethod, concept }) => {
  if (type !== 'INCOME') return DEFAULT_CATEGORY;
  if (category === BONOS_QR_CATEGORY) return BONOS_QR_CATEGORY;
  return looksLikeBonosQr({ type, paymentMethod, concept }) ? BONOS_QR_CATEGORY : DEFAULT_CATEGORY;
};

const resolveAccount = ({ account, paymentMethod }) => {
  const normalizedAccount = normalizeText(account);
  if (CASHFLOW_ACCOUNTS.has(normalizedAccount)) return normalizedAccount;
  const normalizedMethod = normalizeText(paymentMethod);
  if (normalizedMethod === 'EFECTIVO') return 'CASH';
  if (/BANCO[_\s-]*PROVINCIA|PROVINCIA/.test(normalizedMethod)) return 'BANCO_PROVINCIA';
  return 'MERCADO_PAGO';
};

const resolveExplicitAccount = (account) => {
  const normalizedAccount = normalizeText(account);
  return CASHFLOW_ACCOUNTS.has(normalizedAccount) ? normalizedAccount : null;
};

const resolveDestinationAccount = (destinationAccount) => {
  const normalizedAccount = normalizeText(destinationAccount);
  return CASHFLOW_ACCOUNTS.has(normalizedAccount) ? normalizedAccount : null;
};

// Una fecha "YYYY-MM-DD" elegida a mano se guarda al mediodía de Argentina (15:00 UTC),
// así no se corre al día anterior al mostrarla. Sin fecha, el movimiento toma el momento actual.
export const resolveMovementDate = (date) => resolveMovementDateTime(date).date;

const fundingInclude = {
  orderBy: { createdAt: 'asc' },
  include: { reimbursements: { select: { id: true, amount: true, date: true, hasTime: true } } },
};

const movementInclude = {
  appointment: {
    select: {
      ...appointmentBaseSelect,
      patient: { select: { fullName: true } },
    },
  },
  fundings: fundingInclude,
  reimbursedFunding: {
    select: {
      id: true,
      payer: true,
      cashFlow: { select: { id: true, concept: true } },
    },
  },
};

const buildTransactionData = ({ amount, category, concept, paymentMethod, date, time, type, account, destinationAccount }) => {
  const normalizedType = resolveType(type);

  if (!normalizedType) {
    return { error: 'Tipo de movimiento inválido' };
  }

  if (normalizedType === 'REIMBURSEMENT') {
    return { error: 'Los reintegros se cargan desde el gasto que se devuelve' };
  }

  const parsedAmount = Number.parseFloat(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return { error: 'El monto debe ser mayor a cero' };
  }

  if (!concept) {
    return { error: 'El concepto es obligatorio' };
  }

  const moment = resolveMovementDateTime(date, time);

  if (normalizedType === 'TRANSFER') {
    const resolvedAccount = resolveExplicitAccount(account);
    const resolvedDestinationAccount = resolveDestinationAccount(destinationAccount);

    if (!resolvedAccount) {
      return { error: 'Debes elegir la cuenta origen del traspaso' };
    }

    if (!resolvedDestinationAccount) {
      return { error: 'Debes elegir la cuenta destino del traspaso' };
    }

    if (resolvedDestinationAccount === resolvedAccount) {
      return { error: 'La cuenta origen y destino deben ser distintas' };
    }

    return {
      data: {
        type: normalizedType,
        amount: parsedAmount,
        category: DEFAULT_CATEGORY,
        concept,
        paymentMethod: TRANSFER_PAYMENT_METHOD,
        account: resolvedAccount,
        destinationAccount: resolvedDestinationAccount,
        date: moment.date,
        hasTime: moment.hasTime,
      },
    };
  }

  if (!paymentMethod) {
    return { error: 'Faltan campos válidos (monto, concepto, método o tipo)' };
  }

  const resolvedAccount = resolveAccount({ account, paymentMethod });

  return {
    data: {
      type: normalizedType,
      amount: parsedAmount,
      category: resolveCategory({ type: normalizedType, category, paymentMethod, concept }),
      concept,
      paymentMethod,
      account: resolvedAccount,
      destinationAccount: null,
      date: moment.date,
      hasTime: moment.hasTime,
    },
  };
};

const hasReimbursements = (fundings = []) => fundings.some((funding) => (funding.reimbursements || []).length > 0);

const sameFundings = (current = [], next = []) => {
  const key = (items) => items
    .map((item) => `${item.payer}:${toCents(item.amount)}:${item.treatment || ''}`)
    .sort()
    .join('|');
  return key(current) === key(next);
};

// 1. OBTENER TRANSACCIONES (Con filtros de fecha)
export const getTransactions = async (req, res, prisma) => {
  const { startDate, endDate } = req.query;
  const where = {};

  if (startDate && endDate) {
    where.date = {
      gte: new Date(startDate),
      lte: new Date(endDate),
    };
  }

  try {
    const transactions = await prisma.cashFlow.findMany({
      where,
      orderBy: { date: 'desc' },
      include: movementInclude,
    });
    res.status(200).json(transactions);
  } catch (error) {
    throw createInternalError(error, 'Error al obtener transacciones');
  }
};

// 2. FUNCIÓN GENÉRICA PARA CREAR (Base para Income/Expense)
export const createTransaction = async (req, res, prisma) => {
  const { error: validationError, data } = buildTransactionData(req.body);

  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  let fundingResult = { fundings: [], cashAmount: null };
  if (data.type === 'EXPENSE') {
    fundingResult = buildExpenseFundings({ amount: data.amount, fundings: req.body.fundings, movementDate: data.date });
    if (fundingResult.error) return res.status(400).json({ error: fundingResult.error });
  }

  try {
    const transaction = await prisma.cashFlow.create({
      data: {
        ...data,
        cashAmount: fundingResult.cashAmount,
        ...(fundingResult.fundings.length > 0 && { fundings: { create: fundingResult.fundings } }),
      },
      include: movementInclude,
    });
    res.status(201).json(transaction);
  } catch (error) {
    throw createInternalError(error, 'Error al crear la transacción');
  }
};

// 3. WRAPPERS PARA INGRESO Y EGRESO
export const addIncome = async (req, res, prisma) => {
  req.body.type = 'INCOME';
  return createTransaction(req, res, prisma);
};

export const addExpense = async (req, res, prisma) => {
  req.body.type = 'EXPENSE';
  return createTransaction(req, res, prisma);
};

// 4. ACTUALIZAR TRANSACCIÓN
export const updateTransaction = async (req, res, prisma) => {
  const { id } = req.params;
  const { error: validationError, data } = buildTransactionData(req.body);

  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const existing = await prisma.cashFlow.findUnique({
      where: { id },
      select: { date: true, hasTime: true, type: true, fundings: fundingInclude },
    });

    if (!existing) {
      return res.status(404).json({ message: 'Movimiento no encontrado' });
    }

    if (existing.type === 'REIMBURSEMENT') {
      return res.status(409).json({ error: 'Un reintegro no se edita: borralo y cargalo de nuevo' });
    }

    // Si no se eligió otra fecha ni hora, el movimiento conserva la original.
    if (!req.body.date && !req.body.time) {
      data.date = existing.date;
      data.hasTime = existing.hasTime;
    } else if (!req.body.date) {
      const moment = resolveMovementDateTime(toArgentinaDateKey(existing.date), req.body.time);
      data.date = moment.date;
      data.hasTime = moment.hasTime;
    }

    let fundingResult = { fundings: [], cashAmount: null };
    if (data.type === 'EXPENSE') {
      const requested = req.body.fundings === undefined && existing.fundings.length > 0
        ? existing.fundings.map((funding) => ({ ...funding, time: undefined }))
        : req.body.fundings;
      fundingResult = buildExpenseFundings({ amount: data.amount, fundings: requested, movementDate: data.date });
      if (fundingResult.error) return res.status(400).json({ error: fundingResult.error });
    }

    const fundingsChanged = data.type !== 'EXPENSE' || !sameFundings(existing.fundings, fundingResult.fundings);
    if (fundingsChanged && hasReimbursements(existing.fundings)) {
      return res.status(409).json({ error: 'Este gasto ya tiene reintegros: borralos antes de cambiar quién pagó' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (fundingsChanged) {
        await tx.expenseFunding.deleteMany({ where: { cashFlowId: id } });
      } else if (req.body.fundings !== undefined) {
        // Mismos pagadores e importes: solo puede cambiar la hora de cada pago.
        for (const funding of existing.fundings) {
          const next = fundingResult.fundings.find((item) => item.payer === funding.payer);
          if (next) await tx.expenseFunding.update({ where: { id: funding.id }, data: { paidAt: next.paidAt } });
        }
      }

      return tx.cashFlow.update({
        where: { id },
        data: {
          ...data,
          cashAmount: fundingResult.cashAmount,
          ...(fundingsChanged && fundingResult.fundings.length > 0 && { fundings: { create: fundingResult.fundings } }),
        },
        include: movementInclude,
      });
    });
    res.status(200).json(updated);
  } catch (error) {
    throw createInternalError(error, 'Error al actualizar la transacción');
  }
};

// 5. ELIMINAR TRANSACCIÓN
export const deleteTransaction = async (req, res, prisma) => {
  const { id } = req.params;

  try {
    const existing = await prisma.cashFlow.findUnique({
      where: { id },
      select: { fundings: fundingInclude },
    });

    if (existing && hasReimbursements(existing.fundings)) {
      return res.status(409).json({ error: 'Este gasto ya tiene reintegros: borralos antes de eliminarlo' });
    }

    await prisma.cashFlow.delete({
      where: { id },
    });
    res.status(200).json({ message: 'Transacción eliminada con éxito' });
  } catch (error) {
    throw createInternalError(error, 'Error al eliminar la transacción');
  }
};

// 6. REINTEGRAR PLATA PERSONAL PUESTA EN UN GASTO
// Sale de una cuenta de Kareh pero no es un gasto nuevo: el gasto ya está registrado.
export const createReimbursement = async (req, res, prisma) => {
  const { fundingId } = req.params;
  const parsedAmount = Number.parseFloat(req.body.amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ error: 'El monto debe ser mayor a cero' });
  }

  try {
    const funding = await prisma.expenseFunding.findUnique({
      where: { id: fundingId },
      include: { reimbursements: { select: { amount: true } }, cashFlow: { select: { concept: true } } },
    });

    if (!funding) return res.status(404).json({ error: 'Pago no encontrado' });
    if (funding.treatment !== 'REIMBURSABLE') {
      return res.status(400).json({ error: 'Este pago se registró como aporte: no se reintegra' });
    }

    const pending = getFundingPending(funding);
    if (toCents(parsedAmount) > toCents(pending)) {
      return res.status(400).json({ error: `El reintegro supera lo pendiente (${pending})` });
    }

    const moment = resolveMovementDateTime(req.body.date, req.body.time);
    const paymentMethod = String(req.body.paymentMethod || '').trim() || 'Transferencia';
    const account = resolveAccount({ account: req.body.account, paymentMethod });
    const payerLabel = funding.payer === 'KATIA' ? 'Katia' : 'Administrador';

    const reimbursement = await prisma.cashFlow.create({
      data: {
        type: 'REIMBURSEMENT',
        amount: parsedAmount,
        category: 'REINTEGRO',
        concept: `Reintegro a ${payerLabel} - ${funding.cashFlow.concept}`.slice(0, 160),
        paymentMethod,
        account,
        destinationAccount: null,
        date: moment.date,
        hasTime: moment.hasTime,
        reimbursedFundingId: funding.id,
      },
      include: movementInclude,
    });
    res.status(201).json(reimbursement);
  } catch (error) {
    throw createInternalError(error, 'Error al registrar el reintegro');
  }
};
