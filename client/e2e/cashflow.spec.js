import { expect, test } from '@playwright/test';
import { loginThroughOtp } from './helpers/auth';
import { installMockApi } from './helpers/mockApi';

test.use({ viewport: { width: 390, height: 844 } });

const cashflowPattern = /\/api\/cashflow(?:\/.*)?(?:\?.*)?$/;

test('egreso compartido: Caja baja solo la parte de Kareh y queda el reintegro pendiente', async ({ page }) => {
  const state = await installMockApi(page, { role: 'ADMIN' });
  const movements = [
    { id: 'in1', type: 'INCOME', amount: '2000000', cashAmount: null, account: 'MERCADO_PAGO', paymentMethod: 'Mercado Pago', concept: 'Cobros', category: 'GENERAL', date: '2026-12-01T13:00:00.000Z', hasTime: true, fundings: [] },
    { id: 'old', type: 'EXPENSE', amount: '30000', cashAmount: null, account: 'CASH', paymentMethod: 'Efectivo', concept: 'Gasto viejo', category: 'GENERAL', date: '2026-08-15T15:00:00.000Z', hasTime: false, fundings: [] },
  ];
  let created = null;

  await page.route(cashflowPattern, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: movements });
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      const kareh = body.fundings.find((f) => f.payer === 'KAREH');
      created = {
        id: 'exp1', ...body, amount: String(body.amount), cashAmount: String(kareh.amount), category: 'GENERAL',
        date: `${body.date}T${body.time}:00-03:00`, hasTime: true,
        fundings: body.fundings.map((f, i) => ({ id: `f${i}`, ...f, amount: String(f.amount), treatment: f.treatment || null, paidAt: `${body.date}T${body.time}:00-03:00`, reimbursements: [] })),
      };
      movements.unshift(created);
      return route.fulfill({ status: 201, json: created });
    }
    return route.continue();
  });

  await loginThroughOtp(page, { email: state.user.email });
  await page.goto('/caja');
  await expect(page.getByText('Saldo Mercado Pago')).toBeVisible();

  await page.getByRole('button', { name: /Nuevo Movimiento/ }).click();
  await page.getByRole('button', { name: /Egreso/ }).click();
  await page.getByPlaceholder('0.00').fill('1000000');
  await page.getByPlaceholder('Ej: Pago de sesión').fill('Alquiler diciembre');
  await page.getByRole('button', { name: 'Dividir' }).click();
  await page.getByLabel('Kareh', { exact: true }).fill('600000');
  await page.getByLabel('Katia', { exact: true }).fill('300000');
  await expect(page.getByRole('alert')).toContainText('Falta asignar');
  await page.getByLabel('Administrador', { exact: true }).fill('100000');
  await page.getByLabel('Qué pasa con lo que puso Administrador').selectOption('CONTRIBUTION');
  await page.screenshot({ path: 'test-results/caja-egreso-compartido.png', fullPage: true });
  await page.getByRole('button', { name: /Guardar Movimiento/ }).click();

  await expect(page.getByText('Pendiente de reintegro')).toBeVisible();
  await expect(page.getByText(/Katia \$\s?300\.000,00/).first()).toBeVisible();
  // Efectivo: -30.000 del gasto viejo - 600.000 de Kareh (no baja lo que pusieron Katia y el administrador).
  await expect(page.getByText(/630\.000,00/).first()).toBeVisible();
  await expect(page.getByText(/12:3\d|\d{2}\/\d{2}\/2026 \d{2}:\d{2}/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar' }).last().click();
  await expect(page.getByRole('button', { name: 'Gasto viejo 15/08/2026' })).toBeVisible();
  await page.screenshot({ path: 'test-results/caja-reintegro-pendiente.png', fullPage: true });
});
