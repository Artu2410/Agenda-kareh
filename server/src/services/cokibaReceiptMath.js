// Cuentas de un recibo de pago de COKIBA.
// COKIBA paga el bruto de cada obra social y descuenta: contribución 4%, subsidio 1%,
// comisión bancaria fija, coseguro (IOMA) y, algunos meses, la matrícula.
export const COKIBA_DEFAULT_RATES = Object.freeze({
  contribution: 0.04,
  subsidy: 0.01,
  bankFee: 0.6,
});

// Diferencia tolerada entre el neto calculado y el depositado (redondeos de COKIBA).
export const COKIBA_NET_TOLERANCE = 1;

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const roundCurrency = (value) => Math.round(toNumber(value) * 100) / 100;

export const DEDUCTION_FIELDS = Object.freeze([
  'contributionAmount',
  'subsidyAmount',
  'bankFeeAmount',
  'coinsuranceAmount',
  'matriculaAmount',
  'otherDeductions',
]);

// Descuentos que COKIBA aplica normalmente sobre un bruto (sugerencia para el formulario).
export const suggestDeductions = (grossAmount) => {
  const gross = roundCurrency(grossAmount);
  if (gross <= 0) {
    return { contributionAmount: 0, subsidyAmount: 0, bankFeeAmount: 0 };
  }
  return {
    contributionAmount: roundCurrency(gross * COKIBA_DEFAULT_RATES.contribution),
    subsidyAmount: roundCurrency(gross * COKIBA_DEFAULT_RATES.subsidy),
    bankFeeAmount: COKIBA_DEFAULT_RATES.bankFee,
  };
};

// Totales del recibo: bruto (suma de líneas), descuentos, neto esperado y la diferencia
// contra lo que realmente se depositó. `balanced` indica si cierra dentro de la tolerancia.
export const computeReceiptTotals = ({ lines = [], deductions = {}, netAmount } = {}) => {
  const grossAmount = roundCurrency(
    lines.reduce((sum, line) => sum + roundCurrency(line?.grossAmount), 0)
  );
  const normalizedDeductions = Object.fromEntries(
    DEDUCTION_FIELDS.map((field) => [field, roundCurrency(deductions[field])])
  );
  const totalDeductions = roundCurrency(
    Object.values(normalizedDeductions).reduce((sum, value) => sum + value, 0)
  );
  const expectedNet = roundCurrency(grossAmount - totalDeductions);
  const deposited = roundCurrency(netAmount);
  const difference = roundCurrency(deposited - expectedNet);

  return {
    grossAmount,
    ...normalizedDeductions,
    totalDeductions,
    expectedNet,
    netAmount: deposited,
    difference,
    balanced: Math.abs(difference) <= COKIBA_NET_TOLERANCE,
  };
};
