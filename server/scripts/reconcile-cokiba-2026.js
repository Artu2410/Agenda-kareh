#!/usr/bin/env node
/**
 * Conciliación de liquidaciones COKIBA 2026 (recibos 1126366 a 1154911).
 *
 * Deja cada factura de obra social con el neto que liquidó COKIBA
 * (nominal - 4% contribución - 1% subsidio - coseguro IOMA - $0,60 de comisión
 * bancaria por recibo) y un único cobro por factura, fechado el día del
 * depósito en Banco Provincia, con su movimiento de caja.
 *
 * Uso:
 *   node scripts/reconcile-cokiba-2026.js          → muestra qué cambiaría
 *   node scripts/reconcile-cokiba-2026.js --apply  → aplica los cambios
 *
 * Antes de aplicar guarda una copia de las filas afectadas en server/logs/.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const APPLY = process.argv.includes('--apply');
const prisma = new PrismaClient();

const day = (iso) => new Date(`${iso}T12:00:00-03:00`);
const round = (n) => Math.round(n * 100) / 100;

// Recibos COKIBA: fecha del depósito y neto de cada factura del sistema.
const RECEIPTS = [
  { recibo: '1126366', date: '2026-07-31', deposit: 65834.40, invoices: { '#804608': 65834.40 } },
  { recibo: '1131966', date: '2026-08-14', deposit: 26384.40, invoices: { '3367800': 26384.40 } },
  { recibo: '1134811', date: '2026-08-31', deposit: 163712.21, invoices: { '#813999': 109141.50, '#824066': 54570.71 } },
  { recibo: '1136478', date: '2026-09-10', deposit: 21944.40, invoices: { '#815342': 21944.40 } },
  { recibo: '1138030', date: '2026-09-15', deposit: 27999.40, invoices: { '3367802': 27999.40 } },
  { recibo: '1139309', date: '2026-09-21', deposit: 110371.64, invoices: { '#840136': 110371.64 } },
  {
    recibo: '1140925', date: '2026-09-30', deposit: 200639.40,
    invoices: { '#830675': 72960.00, '#834857': 27360.00, '#835317': 36480.00, '#847726': 63839.40 },
  },
  { recibo: '1144052', date: '2026-10-15', deposit: 13749.40, invoices: { '1731302': 13749.40 } },
  {
    recibo: '1146808', date: '2026-10-29', deposit: 468218.30,
    invoices: { 'OCTUBRE.': 111843.50, '#841353': 94008.96, OCTUBRE: 121352.40, '#855748': 141013.44 },
  },
  { recibo: '1148036', date: '2026-10-30', deposit: 132446.08, invoices: { '#866361': 22074.44, '#858502': 110371.64 } },
  { recibo: '1149022', date: '2026-11-12', deposit: 111335.79, invoices: { '#852250': 111335.79 } },
  { recibo: '1150362', date: '2026-11-16', deposit: 13749.40, invoices: { '1731301': 13749.40 } },
  {
    recibo: '1151700', date: '2026-11-20', deposit: 436455.66,
    invoices: { '#875579': 110371.70, NOV: 127414.00, '885423': 88297.76, '882008': 110372.20 },
  },
  {
    recibo: '1153319', date: '2026-11-30', deposit: 553448.50,
    invoices: {
      '#873299': 113240.00, '#873640': 113240.00, '#854092': 113667.50,
      '#875830': 47196.00, '#890713': 75513.60, '#887389': 90591.40,
    },
    sessions: { '#887389': 8 },
  },
];

// Medifé 9/26: COKIBA descontó $48.945,66 de matrícula. Queda pendiente el reintegro.
const MEDIFE_SEPT = {
  recibo: '1154911', date: '2026-12-10', invoiceNumber: '#890596', total: 111335.79, paid: 62390.13,
  sessions: 10, copyObraSocialFrom: '#852250',
  notes: '10 SESIONES. Recibo COKIBA 1154911: nominal $117.196,20; '
    + 'COKIBA descontó $48.945,66 de matrícula. Reclamo hecho: pendiente el reintegro de $48.945,66.',
};

// Sancor octubre (2 sesiones): COKIBA todavía no la liquidó.
const NOT_YET_PAID = { '#899869': { total: 23191.40, sessions: 2 } };

// Movimientos de caja cargados a mano (sin factura) que corresponden a estos recibos.
const ORPHAN_CASHFLOW_CONCEPTS = [
  { date: '2026-08-15', amount: 26384.40 },
  { date: '2026-09-15', amount: 27999.40 },
  { date: '2026-09-21', concept: 'Cobro factura #840136 - AVALIAN SALUD Y BIENESTAR' },
  { date: '2026-09-30', concept: 'Redondeo SWISS MEDICAL S.A. 30/09' },
  { date: '2026-09-30', concept: 'Cobro factura #835317 - SWISS MEDICAL S.A.' },
  { date: '2026-09-30', concept: 'Cobro factura #834857 - SWISS MEDICAL S.A.' },
  { date: '2026-09-30', concept: 'Cobro factura #830675 - SWISS MEDICAL S.A.' },
  { date: '2026-09-30', concept: 'Cobro factura #847726 - SWISS MEDICAL S.A.' },
];

function checkReceipts() {
  for (const r of RECEIPTS) {
    const sum = round(Object.values(r.invoices).reduce((a, b) => a + b, 0));
    if (sum !== r.deposit) throw new Error(`Recibo ${r.recibo}: facturas suman ${sum}, depósito ${r.deposit}`);
  }
}

async function findOrphans(tx) {
  const found = [];
  for (const o of ORPHAN_CASHFLOW_CONCEPTS) {
    const start = new Date(`${o.date}T00:00:00-03:00`);
    const end = new Date(start.getTime() + 86400000);
    const rows = await tx.cashFlow.findMany({
      where: { ...(o.concept ? { concept: o.concept } : { amount: o.amount }), type: 'INCOME', date: { gte: start, lt: end }, billingPayment: null },
    });
    found.push(...rows);
  }
  return found;
}

async function replacePayments(tx, invoice, { amount, date, recibo }) {
  for (const p of invoice.payments) {
    await tx.billingPayment.delete({ where: { id: p.id } });
    if (p.cashFlowId) await tx.cashFlow.delete({ where: { id: p.cashFlowId } });
  }
  if (!amount) return;
  const label = `${invoice.invoiceNumber || invoice.id} - ${invoice.payerName}`;
  const cashFlow = await tx.cashFlow.create({
    data: {
      type: 'INCOME', amount, category: 'FACTURACION',
      concept: `Cobro factura ${label} (COKIBA recibo ${recibo})`,
      paymentMethod: 'Banco Provincia', account: 'MERCADO_PAGO', date: day(date),
    },
  });
  await tx.billingPayment.create({
    data: {
      invoiceId: invoice.id, amount, paymentDate: day(date), paymentMethod: 'Banco Provincia',
      account: 'MERCADO_PAGO', notes: `COKIBA recibo ${recibo}`, cashFlowId: cashFlow.id,
    },
  });
}

async function setTotal(tx, invoice, total, sessions) {
  const [item] = invoice.items;
  if (item) {
    const quantity = sessions || item.quantity;
    await tx.billingInvoiceItem.update({
      where: { id: item.id },
      data: { quantity, unitAmount: round(total / quantity), totalAmount: total },
    });
  }
}

async function main() {
  checkReceipts();
  const invoices = await prisma.billingInvoice.findMany({ include: { payments: true, items: true } });
  const byNumber = new Map(invoices.map((i) => [i.invoiceNumber, i]));
  const wanted = [...RECEIPTS.flatMap((r) => Object.keys(r.invoices)), ...Object.keys(NOT_YET_PAID), MEDIFE_SEPT.copyObraSocialFrom];
  const missing = wanted.filter((n) => !byNumber.has(n));
  if (missing.length) throw new Error(`Facturas no encontradas: ${missing.join(', ')}`);

  const orphans = await findOrphans(prisma);
  console.log(`Movimientos de caja sueltos a reemplazar: ${orphans.length}`);
  for (const o of orphans) console.log(`  ${o.date.toISOString().slice(0, 10)}  ${o.amount}  ${o.concept}`);

  for (const r of RECEIPTS) {
    console.log(`\nRecibo ${r.recibo} (${r.date}) depósito ${r.deposit}`);
    for (const [num, total] of Object.entries(r.invoices)) {
      const inv = byNumber.get(num);
      const paid = round(inv.payments.reduce((a, p) => a + Number(p.amount), 0));
      const flag = Number(inv.totalAmount) !== total || paid !== total || inv.payments.length !== 1 ? '  ← corrige' : '';
      console.log(`  ${num.padEnd(10)} total ${inv.totalAmount} → ${total}   cobrado ${paid} en ${inv.payments.length} pago(s)${flag}`);
    }
  }
  const medife = byNumber.get(MEDIFE_SEPT.invoiceNumber);
  console.log(`\nMedifé 9/26 ${MEDIFE_SEPT.invoiceNumber}: ${medife ? 'ya existe, se actualiza' : 'se crea'} total ${MEDIFE_SEPT.total}, cobrado ${MEDIFE_SEPT.paid}, pendiente ${round(MEDIFE_SEPT.total - MEDIFE_SEPT.paid)}`);
  for (const [num, v] of Object.entries(NOT_YET_PAID)) {
    console.log(`${num}: queda sin cobrar, total ${byNumber.get(num).totalAmount} → ${v.total} (${v.sessions} sesiones)`);
  }

  if (!APPLY) {
    console.log('\nModo prueba: no se cambió nada. Para aplicar: --apply');
    return;
  }

  const affectedIds = [...wanted, MEDIFE_SEPT.invoiceNumber].map((n) => byNumber.get(n)?.id).filter(Boolean);
  const backup = {
    at: new Date().toISOString(),
    invoices: await prisma.billingInvoice.findMany({
      where: { id: { in: affectedIds } }, include: { items: true, payments: { include: { cashFlow: true } } },
    }),
    orphanCashFlows: orphans,
  };
  const logDir = path.resolve('logs');
  fs.mkdirSync(logDir, { recursive: true });
  const backupFile = path.join(logDir, `reconcile-cokiba-2026-backup-${Date.now()}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2));
  console.log(`\nCopia de seguridad: ${backupFile}`);

  await prisma.$transaction(async (tx) => {
    for (const o of orphans) await tx.cashFlow.delete({ where: { id: o.id } });

    for (const r of RECEIPTS) {
      for (const [num, total] of Object.entries(r.invoices)) {
        const inv = byNumber.get(num);
        await setTotal(tx, inv, total, r.sessions?.[num]);
        await replacePayments(tx, inv, { amount: total, date: r.date, recibo: r.recibo });
        await tx.billingInvoice.update({ where: { id: inv.id }, data: { totalAmount: total, paidAmount: total, status: 'PAID' } });
      }
    }

    for (const [num, v] of Object.entries(NOT_YET_PAID)) {
      const inv = byNumber.get(num);
      await setTotal(tx, inv, v.total, v.sessions);
      await replacePayments(tx, inv, { amount: 0 });
      await tx.billingInvoice.update({
        where: { id: inv.id },
        data: { totalAmount: v.total, paidAmount: 0, status: 'ISSUED', serviceMonth: '2026-10', notes: '2 SESIONES (octubre). COKIBA todavía no la liquidó.' },
      });
    }

    const base = byNumber.get(MEDIFE_SEPT.copyObraSocialFrom);
    let medifeInv = medife;
    if (!medifeInv) {
      medifeInv = await tx.billingInvoice.create({
        data: {
          invoiceNumber: MEDIFE_SEPT.invoiceNumber, payerType: 'OBRA_SOCIAL', payerName: base.payerName,
          obraSocialId: base.obraSocialId, issueDate: day('2026-09-30'), serviceMonth: '2026-09',
          totalAmount: MEDIFE_SEPT.total, notes: MEDIFE_SEPT.notes,
          items: { create: [{ description: 'Prestaciones facturadas', quantity: MEDIFE_SEPT.sessions, unitAmount: round(MEDIFE_SEPT.total / MEDIFE_SEPT.sessions), totalAmount: MEDIFE_SEPT.total }] },
        },
        include: { payments: true, items: true },
      });
    } else {
      await setTotal(tx, medifeInv, MEDIFE_SEPT.total, MEDIFE_SEPT.sessions);
    }
    await replacePayments(tx, medifeInv, { amount: MEDIFE_SEPT.paid, date: MEDIFE_SEPT.date, recibo: MEDIFE_SEPT.recibo });
    await tx.billingInvoice.update({
      where: { id: medifeInv.id },
      data: { totalAmount: MEDIFE_SEPT.total, paidAmount: MEDIFE_SEPT.paid, status: 'PARTIALLY_PAID', notes: MEDIFE_SEPT.notes },
    });
  }, { timeout: 120000, maxWait: 20000 });

  console.log('Conciliación aplicada.');
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
