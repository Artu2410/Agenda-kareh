import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Landmark, Plus, Trash2, X } from 'lucide-react';
import api from '../../services/api';
import { showErrorToast, showSuccessToast } from '../toastHelpers';
import { useConfirmModal } from '../../hooks/useConfirmModal';

// Descuentos habituales de COKIBA sobre el bruto de cada recibo.
const CONTRIBUTION_RATE = 0.04;
const SUBSIDY_RATE = 0.01;
const BANK_FEE = 0.6;
const NET_TOLERANCE = 1;

const DEDUCTIONS = [
  { key: 'contributionAmount', label: 'Contribución 4%' },
  { key: 'subsidyAmount', label: 'Subsidio 1%' },
  { key: 'bankFeeAmount', label: 'Comisión banco' },
  { key: 'coinsuranceAmount', label: 'Coseguro (IOMA)' },
  { key: 'matriculaAmount', label: 'Matrícula' },
  { key: 'otherDeductions', label: 'Otros descuentos' },
];

const accountLabels = {
  BANCO_PROVINCIA: 'Banco Provincia',
  MERCADO_PAGO: 'Mercado Pago',
  CASH: 'Efectivo',
};

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const round = (value) => Math.round(toNumber(value) * 100) / 100;

const formatCurrency = (value) => new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
}).format(toNumber(value));

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-AR', { timeZone: 'UTC' });
};

const formatMonth = (value) => {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  if (!match) return value || '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return date.toLocaleDateString('es-AR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const todayInputValue = () => new Date().toISOString().slice(0, 10);

let lineCounter = 0;
const createEmptyLine = () => {
  lineCounter += 1;
  return { key: `line-${lineCounter}`, obraSocialId: '', serviceMonth: '', grossAmount: '', invoiceId: '' };
};

const createEmptyForm = () => ({
  receiptNumber: '',
  paymentDate: todayInputValue(),
  account: 'BANCO_PROVINCIA',
  netAmount: '',
  notes: '',
  contributionAmount: '',
  subsidyAmount: '',
  bankFeeAmount: '',
  coinsuranceAmount: '',
  matriculaAmount: '',
  otherDeductions: '',
});

const suggestDeductions = (gross) => (gross > 0
  ? {
      contributionAmount: String(round(gross * CONTRIBUTION_RATE)),
      subsidyAmount: String(round(gross * SUBSIDY_RATE)),
      bankFeeAmount: String(BANK_FEE),
    }
  : { contributionAmount: '', subsidyAmount: '', bankFeeAmount: '' });

const inputClassName = 'min-h-11 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-teal-400';
const labelClassName = 'mb-1 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400';

/**
 * Recibos de pago de COKIBA: un depósito que paga varias obras sociales juntas.
 * Se carga el bruto de cada obra social, los descuentos y lo depositado; si cierra,
 * el neto entra a caja y cada línea con factura la cobra por su bruto.
 */
export default function CokibaReceiptsSection({ invoices = [], obrasSociales = [], onChanged }) {
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(createEmptyForm);
  const [lines, setLines] = useState(() => [createEmptyLine()]);
  const [deductionsTouched, setDeductionsTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const { ConfirmModalComponent, openModal } = useConfirmModal();

  const loadReceipts = useCallback(async () => {
    try {
      const { data } = await api.get('/billing/cokiba-receipts');
      setReceipts(Array.isArray(data) ? data : []);
    } catch (error) {
      showErrorToast(error?.friendlyMessage || 'No se pudieron cargar los recibos de COKIBA.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  const openInvoices = useMemo(
    () => invoices.filter((invoice) => toNumber(invoice.pendingAmount) > 0 && invoice.status !== 'CANCELLED'),
    [invoices]
  );

  const grossAmount = useMemo(
    () => round(lines.reduce((sum, line) => sum + round(line.grossAmount), 0)),
    [lines]
  );

  // Mientras no se toquen a mano, los descuentos siguen al bruto (4% + 1% + banco).
  useEffect(() => {
    if (deductionsTouched) return;
    setForm((previous) => ({ ...previous, ...suggestDeductions(grossAmount) }));
  }, [deductionsTouched, grossAmount]);

  const totalDeductions = round(DEDUCTIONS.reduce((sum, { key }) => sum + round(form[key]), 0));
  const expectedNet = round(grossAmount - totalDeductions);
  const hasNet = String(form.netAmount).trim() !== '';
  const difference = round(round(form.netAmount) - expectedNet);
  const balanced = hasNet && Math.abs(difference) <= NET_TOLERANCE;

  const resetForm = () => {
    setForm(createEmptyForm());
    setLines([createEmptyLine()]);
    setDeductionsTouched(false);
  };

  const toggleForm = () => {
    if (showForm) resetForm();
    setShowForm((previous) => !previous);
  };

  const updateForm = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));

  const updateDeduction = (field, value) => {
    setDeductionsTouched(true);
    updateForm(field, value);
  };

  const updateLine = (key, patch) => {
    setLines((previous) => previous.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const handleSelectInvoice = (line, invoiceId) => {
    const invoice = openInvoices.find((item) => item.id === invoiceId);
    if (!invoice) {
      updateLine(line.key, { invoiceId: '' });
      return;
    }
    updateLine(line.key, {
      invoiceId,
      obraSocialId: line.obraSocialId || invoice.obraSocialId || invoice.obraSocial?.id || '',
      serviceMonth: line.serviceMonth || invoice.serviceMonth || '',
      grossAmount: line.grossAmount || String(invoice.pendingAmount),
    });
  };

  const invoicesForLine = (line) => (line.obraSocialId
    ? openInvoices.filter((invoice) => (invoice.obraSocialId || invoice.obraSocial?.id) === line.obraSocialId)
    : openInvoices);

  const canSave = balanced
    && !saving
    && form.receiptNumber.trim() !== ''
    && Boolean(form.paymentDate)
    && lines.some((line) => round(line.grossAmount) > 0 && line.obraSocialId);

  const handleSave = async (event) => {
    event.preventDefault();
    if (!canSave) return;

    const payload = {
      receiptNumber: form.receiptNumber.trim(),
      paymentDate: form.paymentDate,
      account: form.account,
      notes: form.notes,
      netAmount: round(form.netAmount),
      ...Object.fromEntries(DEDUCTIONS.map(({ key }) => [key, round(form[key])])),
      lines: lines
        .filter((line) => round(line.grossAmount) > 0)
        .map((line) => ({
          obraSocialId: line.obraSocialId || null,
          serviceMonth: line.serviceMonth || null,
          grossAmount: round(line.grossAmount),
          invoiceId: line.invoiceId || null,
        })),
    };

    try {
      setSaving(true);
      await api.post('/billing/cokiba-receipts', payload);
      showSuccessToast(`Recibo ${payload.receiptNumber} cargado.`);
      resetForm();
      setShowForm(false);
      await loadReceipts();
      await onChanged?.();
    } catch (error) {
      const message = error?.response?.data?.error || error?.friendlyMessage;
      showErrorToast(message || 'No se pudo cargar el recibo.');
    } finally {
      setSaving(false);
    }
  };

  const requestDelete = (receipt) => {
    openModal({
      title: `Eliminar recibo ${receipt.receiptNumber}`,
      message: 'Se borra el ingreso en caja y los cobros que este recibo registró en las facturas (vuelven a quedar pendientes).',
      confirmText: 'Eliminar recibo',
      danger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/billing/cokiba-receipts/${receipt.id}`);
          showSuccessToast('Recibo eliminado.');
          await loadReceipts();
          await onChanged?.();
        } catch (error) {
          const message = error?.response?.data?.error || error?.friendlyMessage;
          showErrorToast(message || 'No se pudo eliminar el recibo.');
        }
      },
    });
  };

  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900"><Landmark size={20} /> Recibos COKIBA</h2>
          <p className="mt-1 text-sm font-semibold text-slate-500">
            Cargá cada recibo de pago: el bruto de cada obra social, los descuentos y lo que te depositaron. Tiene que cerrar.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleForm}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-2 text-sm font-black text-white transition hover:bg-teal-700"
        >
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? 'Cerrar' : 'Cargar recibo'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="border-b border-slate-100 bg-slate-50/60 px-5 py-5" aria-label="Cargar recibo COKIBA">
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className={labelClassName}>Nº de recibo</span>
              <input
                value={form.receiptNumber}
                onChange={(event) => updateForm('receiptNumber', event.target.value)}
                className={inputClassName}
                placeholder="Ej: 1154911"
                required
              />
            </label>
            <label>
              <span className={labelClassName}>Fecha de pago</span>
              <input
                type="date"
                value={form.paymentDate}
                onChange={(event) => updateForm('paymentDate', event.target.value)}
                className={inputClassName}
                required
              />
            </label>
            <label>
              <span className={labelClassName}>Cuenta donde entró</span>
              <select value={form.account} onChange={(event) => updateForm('account', event.target.value)} className={inputClassName}>
                {Object.entries(accountLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>

          <h3 className="mt-5 text-sm font-black text-slate-800">Obras sociales que paga el recibo</h3>
          <p className="text-xs font-semibold text-slate-500">
            Si elegís la factura, el bruto se descuenta de lo pendiente de esa factura.
          </p>
          <div className="mt-2 space-y-2">
            {lines.map((line, index) => (
              <div key={line.key} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 md:grid-cols-[2fr_1fr_1fr_2fr_auto] md:items-end">
                <label>
                  <span className={labelClassName}>Obra social</span>
                  <select
                    value={line.obraSocialId}
                    onChange={(event) => updateLine(line.key, { obraSocialId: event.target.value, invoiceId: '' })}
                    className={inputClassName}
                    aria-label={`Obra social de la línea ${index + 1}`}
                  >
                    <option value="">Elegí…</option>
                    {obrasSociales.map((obraSocial) => (
                      <option key={obraSocial.id} value={obraSocial.id}>{obraSocial.nombreOs}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={labelClassName}>Mes prestación</span>
                  <input
                    type="month"
                    value={line.serviceMonth}
                    onChange={(event) => updateLine(line.key, { serviceMonth: event.target.value })}
                    className={inputClassName}
                  />
                </label>
                <label>
                  <span className={labelClassName}>Bruto</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.grossAmount}
                    onChange={(event) => updateLine(line.key, { grossAmount: event.target.value })}
                    className={inputClassName}
                    aria-label={`Bruto de la línea ${index + 1}`}
                  />
                </label>
                <label>
                  <span className={labelClassName}>Factura que cobra (opcional)</span>
                  <select
                    value={line.invoiceId}
                    onChange={(event) => handleSelectInvoice(line, event.target.value)}
                    className={inputClassName}
                  >
                    <option value="">Sin factura</option>
                    {invoicesForLine(line).map((invoice) => (
                      <option key={invoice.id} value={invoice.id}>
                        {(invoice.invoiceNumber || invoice.payerName)} · {formatMonth(invoice.serviceMonth)} · debe {formatCurrency(invoice.pendingAmount)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => setLines((previous) => (previous.length > 1 ? previous.filter((item) => item.key !== line.key) : previous))}
                  disabled={lines.length === 1}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  title="Quitar línea"
                  aria-label={`Quitar línea ${index + 1}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setLines((previous) => [...previous, createEmptyLine()])}
            className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-white"
          >
            <Plus size={14} /> Agregar obra social
          </button>

          <div className="mt-5 grid gap-4 lg:grid-cols-[2fr_1fr]">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-800">Descuentos de COKIBA</h3>
                {deductionsTouched && (
                  <button
                    type="button"
                    onClick={() => setDeductionsTouched(false)}
                    className="text-xs font-black text-teal-700 hover:underline"
                  >
                    Recalcular 4% + 1% + banco
                  </button>
                )}
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {DEDUCTIONS.map(({ key, label }) => (
                  <label key={key}>
                    <span className={labelClassName}>{label}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form[key]}
                      onChange={(event) => updateDeduction(key, event.target.value)}
                      className={inputClassName}
                    />
                  </label>
                ))}
              </div>
              <label className="mt-3 block">
                <span className={labelClassName}>Notas</span>
                <input
                  value={form.notes}
                  onChange={(event) => updateForm('notes', event.target.value)}
                  className={inputClassName}
                  placeholder="Opcional"
                />
              </label>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="font-bold text-slate-500">Bruto</dt><dd className="font-black text-slate-900">{formatCurrency(grossAmount)}</dd></div>
                <div className="flex justify-between"><dt className="font-bold text-slate-500">− Descuentos</dt><dd className="font-black text-rose-700">{formatCurrency(totalDeductions)}</dd></div>
                <div className="flex justify-between border-t border-slate-100 pt-1.5"><dt className="font-bold text-slate-500">Neto según recibo</dt><dd className="font-black text-slate-900">{formatCurrency(expectedNet)}</dd></div>
              </dl>
              <label className="mt-3 block">
                <span className={labelClassName}>Te depositaron</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.netAmount}
                  onChange={(event) => updateForm('netAmount', event.target.value)}
                  className={inputClassName}
                  aria-label="Te depositaron"
                  required
                />
              </label>
              {hasNet && (
                balanced ? (
                  <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-700" role="status">
                    <CheckCircle2 size={16} /> Cierra{difference !== 0 ? ` (redondeo ${formatCurrency(difference)})` : ''}
                  </p>
                ) : (
                  <p className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm font-black text-rose-700" role="alert">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    No cierra: diferencia {formatCurrency(difference)}. Revisá los brutos o cargala en “Otros descuentos” (por ejemplo, matrícula).
                  </p>
                )
              )}
              <button
                type="submit"
                disabled={!canSave}
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white disabled:opacity-40"
              >
                {saving ? 'Guardando…' : 'Guardar recibo'}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <p className="px-5 py-6 text-center text-sm font-semibold text-slate-400">Cargando recibos…</p>
      ) : receipts.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm font-semibold text-slate-400">Todavía no cargaste recibos de COKIBA.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {receipts.map((receipt) => (
            <li key={receipt.id} className="px-5 py-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-black text-slate-900">
                    Recibo {receipt.receiptNumber}
                    <span className="ml-2 text-xs font-bold text-slate-400">
                      {formatDate(receipt.paymentDate)} · {accountLabels[receipt.account] || receipt.account}
                    </span>
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-500">
                    Bruto {formatCurrency(receipt.grossAmount)} − descuentos {formatCurrency(receipt.totalDeductions)} ={' '}
                    <span className="font-black text-emerald-700">{formatCurrency(receipt.netAmount)}</span>
                    {!receipt.balanced && <span className="ml-2 font-black text-rose-600">· no cierra ({formatCurrency(receipt.difference)})</span>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => requestDelete(receipt)}
                  className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-black text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 size={13} /> Eliminar
                </button>
              </div>
              <ul className="mt-2 flex flex-wrap gap-2">
                {(receipt.lines || []).map((line) => (
                  <li key={line.id} className="rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-600">
                    {line.obraSocialName}
                    {line.serviceMonth && <span className="text-slate-400"> · {formatMonth(line.serviceMonth)}</span>}
                    <span className="text-slate-900"> · {formatCurrency(line.grossAmount)}</span>
                    {line.invoice && <span className="text-teal-700"> · factura {line.invoice.invoiceNumber || line.invoice.payerName}</span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {ConfirmModalComponent}
    </section>
  );
}
