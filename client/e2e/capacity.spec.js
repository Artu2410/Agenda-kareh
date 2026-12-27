import { expect, test } from '@playwright/test';
import { loginThroughOtp } from './helpers/auth';
import { installMockApi } from './helpers/mockApi';

test.use({ viewport: { width: 1440, height: 1200 } });

test('capacity page shows values from the shared capacity endpoint', async ({ page }) => {
  const state = await installMockApi(page, { role: 'ADMIN' });

  await loginThroughOtp(page, { email: state.user.email });
  await page.goto('/capacidad');

  await expect(page.getByRole('heading', { level: 1, name: '¿Cuánto estamos usando la agenda?' })).toBeVisible();
  await expect(page.getByText('Este mes hay 15 turnos reservados de 1.065 lugares.')).toBeVisible();
  await expect(page.getByText('Quedan 1.050 lugares libres.')).toBeVisible();
  await expect(page.getByText('1,4%', { exact: true }).first()).toBeVisible();

  const indicators = page.getByRole('region', { name: 'Indicadores del mes' });
  await expect(indicators.getByText('15', { exact: true })).toBeVisible();
  await expect(indicators.getByText('Lugares esta semana')).toBeVisible();
  await expect(indicators.getByText('250', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/capacity-page.png', fullPage: true });
});