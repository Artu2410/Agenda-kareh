import React, { useState } from 'react';
import { format } from 'date-fns';
import { X, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, CalendarDays, Clock, Users } from 'lucide-react';
import {
  BONOS_QR_CATEGORY,
  CASHFLOW_ACCOUNTS,
  DEFAULT_CATEGORY,
  EXPENSE_PAYERS,
  getArgentinaNowKeys,
  movementHasTime,
  resolveAccount,
  resolveDestinationAccount,
  resolveCategory,
  toArgentinaKeys,
  toCents,
  TRANSFER_PAYMENT_METHOD,
} from '../../utils/cashflow';
import { toDisplayDate } from '../../utils/displayDate';

const getDefaultDestinationAccount = (account) => (
  CASHFLOW_ACCOUNTS.find((accountOption) => accountOption.value !== account)?.value || 'CASH'
);
const inferPaymentMethodFromAccount = (account) => {
  if (account === 'CASH') return 'Efectivo';
  if (account === 'BANCO_PROVINCIA') return 'Banco Provincia';
  return 'Mercado Pago';
};

const applyBonosQrPreset = (draft) => ({
  ...draft,
  category: BONOS_QR_CATEGORY,
  account: 'MERCADO_PAGO',
  paymentMethod: 'QR',
  concept: draft.concept.trim() ? draft.concept : 'Ingreso bonos QR',
});

const syncIncomeCategory = (draft) => {
  if (draft.type !== 'INCOME') {
    return {
      ...draft,
      category: DEFAULT_CATEGORY,
    };
  }

  if (draft.category === BONOS_QR_CATEGORY) {
    return applyBonosQrPreset(draft);
  }

  return resolveCategory(draft) === BONOS_QR_CATEGORY
    ? applyBonosQrPreset(draft)
    : draft;
};

const todayKey = () => getArgentinaNowKeys().date;

const formatMoney = (value) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(value);

const toTimeKey = (transaction) => {
  if (!transaction) return getArgentinaNowKeys().time;
  return movementHasTime(transaction) ? toArgentinaKeys(transaction.date).time : '';
};

const emptyFundings = () => ({
  amounts: { KAREH: '', KATIA: '', ADMIN: '' },
  treatments: { KATIA: 'REIMBURSABLE', ADMIN: 'REIMBURSABLE' },
  times: { KAREH: '', KATIA: '', ADMIN: '' },
});

const createFundingState = (transaction) => {
  const state = emptyFundings();
  const fundings = transaction?.fundings || [];
  fundings.forEach((funding) => {
    state.amounts[funding.payer] = String(Number(funding.amount));
    if (funding.treatment) state.treatments[funding.payer] = funding.treatment;
    const paidTime = toArgentinaKeys(funding.paidAt).time;
    if (transaction && paidTime !== toTimeKey(transaction)) state.times[funding.payer] = paidTime;
  });
  return { ...state, split: fundings.length > 0 };
};

const toDateKey = (value) => {
  const date = value ? toDisplayDate(value) : null;
  return date && !Number.isNaN(date.getTime()) ? format(date, 'yyyy-MM-dd') : todayKey();
};

const createInitialFormState = (transaction) => {
  const type = transaction?.type || 'INCOME';
  const account = resolveAccount(transaction || { account: 'CASH', paymentMethod: 'Efectivo' });

  return {
    type,
    amount: transaction?.amount?.toString() || '',
    category: resolveCategory(transaction || { type, account }),
    concept: transaction?.concept || '',
    date: transaction ? toDateKey(transaction.date) : todayKey(),
    time: toTimeKey(transaction),
    funding: createFundingState(transaction),
    account,
    destinationAccount: type === 'TRANSFER'
      ? resolveDestinationAccount(transaction || { type, account })
      : getDefaultDestinationAccount(account),
    paymentMethod: type === 'TRANSFER'
      ? TRANSFER_PAYMENT_METHOD
      : transaction?.paymentMethod || inferPaymentMethodFromAccount(account),
  };
};

const CashflowModal = ({
  isOpen,
  isSaving = false,
  onClose,
  onSave,
  transaction,
}) => {
  const [formState, setFormState] = useState(() => createInitialFormState(transaction));
  const {
    type,
    amount,
    category,
    concept,
    account,
    destinationAccount,
    paymentMethod,
    date,
    time,
    funding,
  } = formState;
  const originalDateKey = transaction ? toDateKey(transaction.date) : todayKey();
  const originalTimeKey = transaction ? toTimeKey(transaction) : null;
  const hasReimbursements = (transaction?.fundings || []).some((item) => (item.reimbursements || []).length > 0);

  const isExpense = type === 'EXPENSE';
  const amountCents = toCents(amount);
  const assignedCents = EXPENSE_PAYERS.reduce((sum, payer) => sum + toCents(funding.amounts[payer.value]), 0);
  const missingCents = amountCents - assignedCents;
  const kareCashCents = funding.split ? toCents(funding.amounts.KAREH) : amountCents;
  const personalCents = funding.split ? assignedCents - toCents(funding.amounts.KAREH) : 0;
  const splitIsValid = !isExpense || !funding.split || (amountCents > 0 && missingCents === 0);

  const updateFunding = (updater) => setFormState((previous) => ({ ...previous, funding: updater(previous.funding) }));
  const setFundingField = (field, payer, value) => updateFunding((current) => ({
    ...current,
    [field]: { ...current[field], [payer]: value },
  }));
  const toggleSplit = () => updateFunding((current) => (
    current.split
      ? { ...emptyFundings(), split: false }
      : { ...current, split: true, amounts: { ...current.amounts, KAREH: current.amounts.KAREH || amount } }
  ));

  const isBonosQrIncome = type === 'INCOME' && category === BONOS_QR_CATEGORY;
  const availableDestinationAccounts = CASHFLOW_ACCOUNTS.filter((accountOption) => accountOption.value !== account);

  const handleTypeChange = (nextType) => {
    setFormState((previous) => {
      if (nextType === previous.type) return previous;

      if (nextType === 'TRANSFER') {
        return {
          ...previous,
          type: nextType,
          category: DEFAULT_CATEGORY,
          paymentMethod: TRANSFER_PAYMENT_METHOD,
          destinationAccount: previous.destinationAccount && previous.destinationAccount !== previous.account
            ? previous.destinationAccount
            : getDefaultDestinationAccount(previous.account),
        };
      }

      const nextDraft = {
        ...previous,
        type: nextType,
        category: nextType === 'INCOME' ? previous.category : DEFAULT_CATEGORY,
        paymentMethod: previous.paymentMethod === TRANSFER_PAYMENT_METHOD
          ? inferPaymentMethodFromAccount(previous.account)
          : previous.paymentMethod,
        destinationAccount: getDefaultDestinationAccount(previous.account),
      };

      return syncIncomeCategory(nextDraft);
    });
  };

  const handleCategoryChange = (nextCategory) => {
    setFormState((previous) => (
      nextCategory === BONOS_QR_CATEGORY
        ? applyBonosQrPreset({ ...previous, category: nextCategory })
        : { ...previous, category: DEFAULT_CATEGORY }
    ));
  };

  const handleConceptChange = (nextConcept) => {
    setFormState((previous) => syncIncomeCategory({
      ...previous,
      concept: nextConcept,
    }));
  };

  const handleAccountChange = (nextAccount) => {
    setFormState((previous) => {
      const nextDraft = {
        ...previous,
        account: nextAccount,
      };

      if (previous.type === 'TRANSFER') {
        return {
          ...nextDraft,
          paymentMethod: TRANSFER_PAYMENT_METHOD,
          destinationAccount: previous.destinationAccount && previous.destinationAccount !== nextAccount
            ? previous.destinationAccount
            : getDefaultDestinationAccount(nextAccount),
        };
      }

      if (
        previous.paymentMethod === TRANSFER_PAYMENT_METHOD
        || previous.paymentMethod === inferPaymentMethodFromAccount(previous.account)
      ) {
        nextDraft.paymentMethod = inferPaymentMethodFromAccount(nextAccount);
      }

      return syncIncomeCategory(nextDraft);
    });
  };

  const handleDestinationAccountChange = (nextDestinationAccount) => {
    setFormState((previous) => ({
      ...previous,
      destinationAccount: nextDestinationAccount,
    }));
  };

  const handlePaymentMethodChange = (nextPaymentMethod) => {
    setFormState((previous) => syncIncomeCategory({
      ...previous,
      paymentMethod: nextPaymentMethod,
    }));
  };

  const buildFundingsPayload = () => {
    if (!isExpense) return undefined;
    if (!funding.split) return [];
    return EXPENSE_PAYERS
      .filter((payer) => toCents(funding.amounts[payer.value]) > 0)
      .map((payer) => ({
        payer: payer.value,
        amount: Number(funding.amounts[payer.value]),
        treatment: payer.value === 'KAREH' ? undefined : funding.treatments[payer.value],
        time: funding.times[payer.value] || undefined,
      }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!splitIsValid) return;
    const dateChanged = date !== originalDateKey;
    const timeChanged = transaction ? time !== originalTimeKey : true;

    await onSave({
      type,
      amount: Number(amount),
      category: type === 'INCOME' ? category : DEFAULT_CATEGORY,
      concept: concept.trim(),
      account,
      destinationAccount: type === 'TRANSFER' ? destinationAccount : undefined,
      paymentMethod: type === 'TRANSFER' ? TRANSFER_PAYMENT_METHOD : paymentMethod,
      id: transaction ? transaction.id : undefined,
      // Solo se manda si cambió: así un movimiento nuevo de hoy guarda la hora real
      // y uno editado conserva su fecha original.
      // Un movimiento nuevo manda siempre fecha y hora de Argentina; uno editado, solo si cambiaron.
      date: !transaction || dateChanged || timeChanged ? date : undefined,
      time: (!transaction || dateChanged || timeChanged) && time ? time : undefined,
      fundings: buildFundingsPayload(),
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="cashflow-modal-title" className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50/50 px-5 py-4 sm:p-6">
          <h2 id="cashflow-modal-title" className="text-xl font-bold text-slate-800">
            {transaction ? 'Editar' : 'Nuevo'} Movimiento
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar"
            className="rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 sm:space-y-5 sm:p-6">
          <div>
            <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Tipo de Movimiento
            </label>
            <div className="mt-2 flex gap-3">
              <button
                type="button"
                onClick={() => handleTypeChange('INCOME')}
                className={`flex-1 rounded-xl border-2 px-4 py-3 font-bold transition-all ${
                  type === 'INCOME'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 shadow-sm'
                    : 'border-slate-100 bg-white text-slate-400 hover:border-slate-200'
                }`}
              >
                <span className="flex items-center justify-center gap-2">
                  <ArrowUpRight size={18} />
                  Ingreso
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('EXPENSE')}
                className={`flex-1 rounded-xl border-2 px-4 py-3 font-bold transition-all ${
                  type === 'EXPENSE'
                    ? 'border-red-500 bg-red-50 text-red-700 shadow-sm'
                    : 'border-slate-100 bg-white text-slate-400 hover:border-slate-200'
                }`}
              >
                <span className="flex items-center justify-center gap-2">
                  <ArrowDownLeft size={18} />
                  Egreso
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('TRANSFER')}
                className={`flex-1 rounded-xl border-2 px-4 py-3 font-bold transition-all ${
                  type === 'TRANSFER'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm'
                    : 'border-slate-100 bg-white text-slate-400 hover:border-slate-200'
                }`}
              >
                <span className="flex items-center justify-center gap-2">
                  <ArrowLeftRight size={18} />
                  Traspaso
                </span>
              </button>
            </div>
          </div>

          {type === 'INCOME' && (
            <div>
              <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Categoría
              </label>
              <select
                value={category}
                onChange={(event) => handleCategoryChange(event.target.value)}
                className="mt-1 w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
              >
                <option value={DEFAULT_CATEGORY}>Ingreso General</option>
                <option value={BONOS_QR_CATEGORY}>Bonos QR</option>
              </select>
              {isBonosQrIncome && (
                <p className="mt-2 text-xs font-semibold text-teal-700">
                  Se registrará como ingreso QR y quedará impactando en Mercado Pago.
                </p>
              )}
            </div>
          )}

          <div>
            <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Monto ($)
            </label>
            <div className="relative mt-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-lg font-bold text-slate-400">$</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setFormState((previous) => ({ ...previous, amount: event.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-8 pr-4 text-xl font-bold text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
                placeholder="0.00"
                required
                disabled={isSaving}
              />
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-3">
          <div>
            <label htmlFor="cashflow-date" className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Fecha del movimiento
            </label>
            <div className="relative mt-1">
              <CalendarDays size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-teal-600" aria-hidden="true" />
              <input
                id="cashflow-date"
                type="date"
                value={date}
                max={todayKey()}
                onChange={(event) => setFormState((previous) => ({ ...previous, date: event.target.value || originalDateKey }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 font-semibold text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
                disabled={isSaving}
              />
            </div>
            {transaction && date !== originalDateKey && (
              <p className="mt-2 text-xs font-semibold text-amber-700">El movimiento se moverá a esta fecha.</p>
            )}
          </div>
          <div>
            <label htmlFor="cashflow-time" className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Hora
            </label>
            <div className="relative mt-1">
              <Clock size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-teal-600" aria-hidden="true" />
              <input
                id="cashflow-time"
                type="time"
                value={time}
                onChange={(event) => setFormState((previous) => ({ ...previous, time: event.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-2 font-semibold text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
                disabled={isSaving}
              />
            </div>
          </div>
          {transaction && !time && (
            <p className="col-span-2 -mt-1 text-xs font-semibold text-slate-500">Movimiento anterior sin hora registrada.</p>
          )}
          </div>

          <div>
            <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Concepto
            </label>
            <input
              type="text"
              value={concept}
              onChange={(event) => handleConceptChange(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
              placeholder={isBonosQrIncome ? 'Ej: Ingreso bonos QR' : 'Ej: Pago de sesión'}
              required
              disabled={isSaving}
            />
          </div>

          {type === 'TRANSFER' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Sale de
                </label>
                <select
                  value={account}
                  onChange={(event) => handleAccountChange(event.target.value)}
                  className="mt-1 w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
                  disabled={isSaving}
                >
                  {CASHFLOW_ACCOUNTS.map((accountOption) => (
                    <option key={accountOption.value} value={accountOption.value}>
                      {accountOption.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Entra en
                </label>
                <select
                  value={destinationAccount}
                  onChange={(event) => handleDestinationAccountChange(event.target.value)}
                  className="mt-1 w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white"
                  disabled={isSaving}
                >
                  {availableDestinationAccounts.map((accountOption) => (
                    <option key={accountOption.value} value={accountOption.value}>
                      {accountOption.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs font-semibold text-slate-500 sm:col-span-2">
                El traspaso mueve saldo entre cuentas sin afectar el balance general.
              </p>
            </div>
          ) : (
            <div>
              <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Cuenta que impacta
              </label>
              <select
                value={account}
                onChange={(event) => handleAccountChange(event.target.value)}
                disabled={isSaving || isBonosQrIncome}
                className={`mt-1 w-full appearance-none rounded-xl border px-4 py-3 text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white ${
                  isBonosQrIncome
                    ? 'cursor-not-allowed border-cyan-100 bg-cyan-50 text-cyan-700'
                    : 'cursor-pointer border-slate-200 bg-slate-50'
                }`}
              >
                {CASHFLOW_ACCOUNTS.map((accountOption) => (
                  <option key={accountOption.value} value={accountOption.value}>
                    {accountOption.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs font-semibold text-slate-500">
                Esto define si el saldo sube o baja en efectivo, Mercado Pago o Banco Provincia.
              </p>
            </div>
          )}

          {type !== 'TRANSFER' && (
            <div>
              <label className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Método de Pago
              </label>
              <select
                value={paymentMethod}
                onChange={(event) => handlePaymentMethodChange(event.target.value)}
                disabled={isSaving || isBonosQrIncome}
                className={`mt-1 w-full appearance-none rounded-xl border px-4 py-3 text-slate-700 outline-none transition-all focus:border-teal-500 focus:bg-white ${
                  isBonosQrIncome
                    ? 'cursor-not-allowed border-cyan-100 bg-cyan-50 text-cyan-700'
                    : 'cursor-pointer border-slate-200 bg-slate-50'
                }`}
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Mercado Pago">Mercado Pago</option>
                <option value="Banco Provincia">Banco Provincia</option>
                <option value="QR">QR</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                <option value="Otro">Otro</option>
              </select>
              <p className="mt-2 text-xs font-semibold text-slate-500">
                El método explica cómo se cobró o pagó; la cuenta define dónde queda la plata.
              </p>
            </div>
          )}

          {isExpense && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm font-bold text-slate-700">
                  <Users size={16} className="text-teal-600" aria-hidden="true" />
                  ¿Quién pagó este gasto?
                </p>
                <button
                  type="button"
                  onClick={toggleSplit}
                  disabled={isSaving || hasReimbursements}
                  className="rounded-full border border-teal-200 bg-white px-3 py-1.5 text-xs font-bold text-teal-700 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {funding.split ? 'Todo Kareh' : 'Dividir'}
                </button>
              </div>

              {!funding.split ? (
                <p className="mt-2 text-xs font-semibold text-slate-500">Lo pagó todo Kareh: sale completo de la cuenta elegida.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {EXPENSE_PAYERS.map((payer) => {
                    const isPersonal = payer.value !== 'KAREH';
                    const hasAmount = toCents(funding.amounts[payer.value]) > 0;
                    return (
                      <div key={payer.value} className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                        <div className="flex items-center gap-3">
                          <label htmlFor={`funding-${payer.value}`} className="w-28 shrink-0 text-sm font-bold text-slate-700">{payer.label}</label>
                          <div className="relative min-w-0 flex-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400">$</span>
                            <input
                              id={`funding-${payer.value}`}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              value={funding.amounts[payer.value]}
                              onChange={(event) => setFundingField('amounts', payer.value, event.target.value)}
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-7 pr-2 text-right font-bold text-slate-700 outline-none focus:border-teal-500 focus:bg-white"
                              placeholder="0"
                              disabled={isSaving || hasReimbursements}
                            />
                          </div>
                        </div>
                        {hasAmount && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {isPersonal && (
                              <select
                                aria-label={`Qué pasa con lo que puso ${payer.label}`}
                                value={funding.treatments[payer.value]}
                                onChange={(event) => setFundingField('treatments', payer.value, event.target.value)}
                                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold text-slate-600 outline-none focus:border-teal-500"
                                disabled={isSaving || hasReimbursements}
                              >
                                <option value="REIMBURSABLE">Se le devuelve</option>
                                <option value="CONTRIBUTION">Aporte (no se devuelve)</option>
                              </select>
                            )}
                            <input
                              type="time"
                              aria-label={`Hora del pago de ${payer.label}`}
                              title="Hora de este pago, si fue en otro momento"
                              value={funding.times[payer.value] || time}
                              onChange={(event) => setFundingField('times', payer.value, event.target.value === time ? '' : event.target.value)}
                              className="w-28 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold text-slate-600 outline-none focus:border-teal-500"
                              disabled={isSaving}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="space-y-1 rounded-xl bg-white p-3 text-xs font-semibold ring-1 ring-slate-200">
                    <p className="flex justify-between text-slate-600"><span>Sale de Caja</span><span className="font-black text-slate-800">{formatMoney(kareCashCents / 100)}</span></p>
                    <p className="flex justify-between text-slate-600"><span>Plata personal</span><span className="font-black text-slate-800">{formatMoney(personalCents / 100)}</span></p>
                    {missingCents !== 0 && (
                      <p role="alert" className={`flex justify-between font-bold ${missingCents > 0 ? 'text-amber-700' : 'text-red-700'}`}>
                        <span>{missingCents > 0 ? 'Falta asignar' : 'Te pasaste por'}</span>
                        <span>{formatMoney(Math.abs(missingCents) / 100)}</span>
                      </p>
                    )}
                  </div>
                  {hasReimbursements && (
                    <p className="text-xs font-semibold text-amber-700">Este gasto ya tiene reintegros: para cambiar quién pagó, primero borralos.</p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSaving || !splitIsValid}
              className="w-full rounded-xl bg-teal-600 py-4 font-bold text-white shadow-lg shadow-teal-100 transition-all active:scale-[0.98] hover:bg-teal-700 disabled:cursor-wait disabled:opacity-75"
            >
              {isSaving
                ? 'Guardando...'
                : `${transaction ? 'Actualizar' : 'Guardar'} Movimiento`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CashflowModal;
