export const DEFAULT_CATEGORY = 'GENERAL';
export const BONOS_QR_CATEGORY = 'BONOS_QR';
export const TRANSFER_PAYMENT_METHOD = 'Transferencia interna';
export const CASHFLOW_ACCOUNTS = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'MERCADO_PAGO', label: 'Mercado Pago' },
  { value: 'BANCO_PROVINCIA', label: 'Banco Provincia' },
];

const ACCOUNT_LABELS = new Map(CASHFLOW_ACCOUNTS.map((account) => [account.value, account.label]));
const ACCOUNT_SET = new Set(CASHFLOW_ACCOUNTS.map((account) => account.value));

const normalizeText = (value) => String(value || '').trim().toUpperCase();

export const resolveCategory = ({ type, category, paymentMethod, concept }) => {
  if (type !== 'INCOME') return DEFAULT_CATEGORY;
  if (category === BONOS_QR_CATEGORY) return BONOS_QR_CATEGORY;

  const normalizedMethod = normalizeText(paymentMethod);
  const normalizedConcept = normalizeText(concept);
  return normalizedMethod === 'QR' && /(IOMA|BONO|BONOS)/.test(normalizedConcept)
    ? BONOS_QR_CATEGORY
    : DEFAULT_CATEGORY;
};

export const resolveAccount = ({ account, paymentMethod }) => {
  const normalizedAccount = normalizeText(account);
  if (ACCOUNT_SET.has(normalizedAccount)) return normalizedAccount;
  const normalizedMethod = normalizeText(paymentMethod);
  if (normalizedMethod === 'EFECTIVO') return 'CASH';
  if (/BANCO[_\s-]*PROVINCIA|PROVINCIA/.test(normalizedMethod)) return 'BANCO_PROVINCIA';
  return 'MERCADO_PAGO';
};

export const resolveDestinationAccount = ({ type, account, destinationAccount }) => {
  const normalizedDestinationAccount = normalizeText(destinationAccount);
  if (ACCOUNT_SET.has(normalizedDestinationAccount)) return normalizedDestinationAccount;
  if (type !== 'TRANSFER') return null;

  const normalizedSourceAccount = normalizeText(account);
  const sourceAccount = ACCOUNT_SET.has(normalizedSourceAccount) ? normalizedSourceAccount : 'CASH';
  return CASHFLOW_ACCOUNTS.find((accountOption) => accountOption.value !== sourceAccount)?.value || 'CASH';
};

export const getAccountLabel = (account) => ACCOUNT_LABELS.get(account) || 'Cuenta no especificada';

export const formatAccount = (transaction) => {
  const account = resolveAccount(transaction);
  return getAccountLabel(account);
};

export const formatAccountFlow = (transaction) => {
  if (transaction?.type !== 'TRANSFER') {
    return formatAccount(transaction);
  }

  const sourceAccount = resolveAccount(transaction);
  const destinationAccount = resolveDestinationAccount(transaction);
  return `${getAccountLabel(sourceAccount)} -> ${getAccountLabel(destinationAccount)}`;
};

// --- Gastos compartidos y hora del movimiento ---

export const ARGENTINA_TIME_ZONE = 'America/Argentina/Buenos_Aires';

export const EXPENSE_PAYERS = [
  { value: 'KAREH', label: 'Kareh' },
  { value: 'KATIA', label: 'Katia' },
  { value: 'ADMIN', label: 'Administrador' },
];

const PAYER_LABELS = new Map(EXPENSE_PAYERS.map((payer) => [payer.value, payer.label]));
export const getPayerLabel = (payer) => PAYER_LABELS.get(payer) || payer;

const toAmount = (value) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const toCents = (value) => Math.round(toAmount(value) * 100);

// Lo que realmente sale de la cuenta. Sin cashAmount, el monto completo.
export const resolveCashAmount = (transaction) => (
  transaction?.cashAmount === null || transaction?.cashAmount === undefined
    ? toAmount(transaction?.amount)
    : toAmount(transaction.cashAmount)
);

// Variación de saldo por cuenta: [{ account, delta }].
export const getAccountDeltas = (transaction) => {
  const account = resolveAccount(transaction);
  const amount = toAmount(transaction?.amount);
  if (transaction?.type === 'INCOME') return [{ account, delta: amount }];
  if (transaction?.type === 'EXPENSE') return [{ account, delta: -resolveCashAmount(transaction) }];
  if (transaction?.type === 'REIMBURSEMENT') return [{ account, delta: -amount }];
  if (transaction?.type === 'TRANSFER') {
    const destinationAccount = resolveDestinationAccount(transaction);
    return destinationAccount && destinationAccount !== account
      ? [{ account, delta: -amount }, { account: destinationAccount, delta: amount }]
      : [{ account, delta: -amount }];
  }
  return [];
};

export const getPersonalFundings = (transaction) => (
  (transaction?.fundings || []).filter((funding) => funding.payer !== 'KAREH')
);

export const getFundingPending = (funding) => {
  if (funding?.treatment !== 'REIMBURSABLE') return 0;
  const reimbursed = (funding.reimbursements || []).reduce((sum, item) => sum + toCents(item.amount), 0);
  return Math.max(0, toCents(funding.amount) - reimbursed) / 100;
};

// Fecha y hora actuales en Argentina: { date: 'YYYY-MM-DD', time: 'HH:mm' }.
export const getArgentinaNowKeys = (now = new Date()) => toArgentinaKeys(now);

export const toArgentinaKeys = (value) => {
  const date = new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: ARGENTINA_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
};

// Un movimiento viejo sin hora real (hasTime false) o guardado a medianoche UTC se muestra solo con fecha.
export const movementHasTime = (transaction) => {
  if (transaction?.hasTime === false) return false;
  return !new Date(transaction?.date).toISOString?.().endsWith('T00:00:00.000Z');
};

export const formatMovementDateTime = (transaction) => {
  if (!transaction?.date || Number.isNaN(new Date(transaction.date).getTime())) return '';
  const date = new Date(transaction.date);
  if (date.toISOString().endsWith('T00:00:00.000Z')) {
    return `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
  }
  const keys = toArgentinaKeys(date);
  const [year, month, day] = keys.date.split('-');
  return movementHasTime(transaction) ? `${day}/${month}/${year} ${keys.time}` : `${day}/${month}/${year}`;
};
