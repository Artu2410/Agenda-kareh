// Reglas compartidas de Caja: cuánto mueve cada movimiento en cada cuenta,
// fecha y hora en Argentina y validación de los pagadores de un egreso.

export const ARGENTINA_UTC_OFFSET = '-03:00';
export const EXPENSE_PAYERS = ['KAREH', 'KATIA', 'ADMIN'];
export const PERSONAL_PAYERS = new Set(['KATIA', 'ADMIN']);
export const FUNDING_TREATMENTS = new Set(['REIMBURSABLE', 'CONTRIBUTION']);

const toNumber = (value) => {
  const parsed = Number(value?.toString?.() ?? value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const toCents = (value) => Math.round(toNumber(value) * 100);
export const fromCents = (cents) => cents / 100;

// Lo que realmente sale de la cuenta. Sin cashAmount es el monto completo
// (todos los movimientos anteriores a los gastos compartidos).
export const resolveCashAmount = (movement) => (
  movement?.cashAmount === null || movement?.cashAmount === undefined
    ? toNumber(movement?.amount)
    : toNumber(movement.cashAmount)
);

// Variación de saldo por cuenta de un movimiento: [{ account, delta }].
export const getAccountDeltas = (movement, defaultAccount = 'CASH') => {
  const account = String(movement?.account || defaultAccount).trim().toUpperCase() || defaultAccount;
  const amount = toNumber(movement?.amount);

  switch (movement?.type) {
    case 'INCOME':
      return [{ account, delta: amount }];
    case 'EXPENSE':
      return [{ account, delta: -resolveCashAmount(movement) }];
    case 'REIMBURSEMENT':
      return [{ account, delta: -amount }];
    case 'TRANSFER': {
      const destination = String(movement?.destinationAccount || defaultAccount).trim().toUpperCase() || defaultAccount;
      return [{ account, delta: -amount }, { account: destination, delta: amount }];
    }
    default:
      return [];
  }
};

// Saldos por cuenta. Los reintegros bajan el saldo pero no son gasto.
export const computeAccountBalances = (movements, initialAccounts = []) => {
  const balances = new Map(initialAccounts.map((account) => [account, 0]));
  movements.forEach((movement) => {
    getAccountDeltas(movement).forEach(({ account, delta }) => {
      balances.set(account, (balances.get(account) || 0) + delta);
    });
  });
  return balances;
};

// "YYYY-MM-DD" + "HH:mm" en hora de Argentina → Date. Solo fecha → mediodía (sin hora real).
export const resolveMovementDateTime = (date, time) => {
  if (!date) return { date: new Date(), hasTime: true };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return { date: new Date(date), hasTime: true };
  if (time && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))) {
    return { date: new Date(`${date}T${time}:00${ARGENTINA_UTC_OFFSET}`), hasTime: true };
  }
  return { date: new Date(`${date}T15:00:00.000Z`), hasTime: false };
};

export const toArgentinaDateKey = (date) => (
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(date)
);

// Valida y normaliza los pagadores de un egreso. Sin pagadores = 100% Kareh, como hasta ahora.
export const buildExpenseFundings = ({ amount, fundings, movementDate }) => {
  if (!Array.isArray(fundings) || fundings.length === 0) {
    return { fundings: [], cashAmount: null };
  }

  const seen = new Set();
  const normalized = [];

  for (const funding of fundings) {
    const payer = String(funding?.payer || '').trim().toUpperCase();
    if (!EXPENSE_PAYERS.includes(payer)) return { error: 'Pagador inválido' };
    if (seen.has(payer)) return { error: 'Cada pagador puede aparecer una sola vez' };
    seen.add(payer);

    const cents = toCents(funding.amount);
    if (cents < 0) return { error: 'Los importes de cada pagador no pueden ser negativos' };
    if (cents === 0) continue;

    let treatment = null;
    if (PERSONAL_PAYERS.has(payer)) {
      treatment = String(funding.treatment || '').trim().toUpperCase();
      if (!FUNDING_TREATMENTS.has(treatment)) {
        return { error: 'Indicá si lo que pusieron Katia o el administrador se reintegra o es aporte' };
      }
    }

    // Cada pago puede tener su propia hora (mismo día del gasto); si no, toma la del gasto.
    const paidAt = funding.time
      ? resolveMovementDateTime(toArgentinaDateKey(movementDate), funding.time).date
      : movementDate;

    normalized.push({ payer, cents, treatment, paidAt });
  }

  const totalCents = normalized.reduce((sum, funding) => sum + funding.cents, 0);
  if (totalCents !== toCents(amount)) {
    return { error: 'La suma de lo que puso cada uno debe ser igual al total del gasto' };
  }

  const kareh = normalized.find((funding) => funding.payer === 'KAREH');
  return {
    cashAmount: fromCents(kareh ? kareh.cents : 0),
    fundings: normalized.map(({ payer, cents, treatment, paidAt }) => ({
      payer, amount: fromCents(cents), treatment, paidAt,
    })),
  };
};

// Cuánto falta devolver de una parte personal.
export const getFundingPending = (funding) => {
  if (funding?.treatment !== 'REIMBURSABLE') return 0;
  const reimbursed = (funding.reimbursements || []).reduce((sum, item) => sum + toCents(item.amount), 0);
  return fromCents(Math.max(0, toCents(funding.amount) - reimbursed));
};
