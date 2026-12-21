import React, { useState } from 'react';
import { X, Undo2 } from 'lucide-react';
import {
  CASHFLOW_ACCOUNTS,
  getArgentinaNowKeys,
  getPayerLabel,
  toCents,
} from '../../utils/cashflow';

const formatMoney = (value) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(value);
const methodForAccount = (account) => {
  if (account === 'CASH') return 'Efectivo';
  if (account === 'BANCO_PROVINCIA') return 'Banco Provincia';
  return 'Mercado Pago';
};

// Devuelve plata personal puesta en un gasto. Sale de una cuenta de Kareh,
// pero no es un gasto nuevo: el gasto ya quedó registrado una vez.
const ReimbursementModal = ({ funding, isSaving = false, onClose, onSave }) => {
  const now = getArgentinaNowKeys();
  const [amount, setAmount] = useState(String(funding.pending));
  const [account, setAccount] = useState('MERCADO_PAGO');
  const [date, setDate] = useState(now.date);
  const [time, setTime] = useState(now.time);

  const amountCents = toCents(amount);
  const isValid = amountCents > 0 && amountCents <= toCents(funding.pending);
  const payerLabel = getPayerLabel(funding.payer);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!isValid) return;
    onSave(funding.id, {
      amount: Number(amount),
      account,
      paymentMethod: methodForAccount(account),
      date,
      time: time || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="reimbursement-modal-title" className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/50 px-5 py-4">
          <h2 id="reimbursement-modal-title" className="text-lg font-bold text-slate-800">Reintegrar a {payerLabel}</h2>
          <button type="button" onClick={onClose} disabled={isSaving} aria-label="Cerrar" className="rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <p className="text-sm font-semibold text-slate-600">
            {funding.expense.concept}: falta devolver <span className="font-black text-slate-800">{formatMoney(funding.pending)}</span>.
          </p>
          <div>
            <label htmlFor="reimbursement-amount" className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Monto ($)</label>
            <input
              id="reimbursement-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              max={funding.pending}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-lg font-bold text-slate-700 outline-none focus:border-teal-500 focus:bg-white"
              required
              disabled={isSaving}
            />
            {amountCents > toCents(funding.pending) && (
              <p role="alert" className="mt-1 text-xs font-bold text-red-700">No puede superar lo pendiente.</p>
            )}
          </div>
          <div>
            <label htmlFor="reimbursement-account" className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Sale de</label>
            <select
              id="reimbursement-account"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 outline-none focus:border-teal-500"
              disabled={isSaving}
            >
              {CASHFLOW_ACCOUNTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
            <div>
              <label htmlFor="reimbursement-date" className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Fecha</label>
              <input id="reimbursement-date" type="date" value={date} max={now.date} onChange={(event) => setDate(event.target.value || now.date)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 font-semibold text-slate-700 outline-none focus:border-teal-500" disabled={isSaving} />
            </div>
            <div>
              <label htmlFor="reimbursement-time" className="ml-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Hora</label>
              <input id="reimbursement-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 font-semibold text-slate-700 outline-none focus:border-teal-500" disabled={isSaving} />
            </div>
          </div>
          <p className="text-xs font-semibold text-slate-500">Baja el saldo de la cuenta, pero no cuenta como gasto nuevo.</p>
          <button type="submit" disabled={isSaving || !isValid} className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 py-3.5 font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60">
            <Undo2 size={18} aria-hidden="true" /> {isSaving ? 'Guardando...' : 'Registrar reintegro'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ReimbursementModal;
