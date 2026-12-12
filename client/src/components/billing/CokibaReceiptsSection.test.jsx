import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet, apiPost, apiDelete } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
}));

vi.mock('../../services/api', () => ({ default: { get: apiGet, post: apiPost, delete: apiDelete } }));
vi.mock('../toastHelpers', () => ({ showErrorToast: vi.fn(), showSuccessToast: vi.fn() }));

import CokibaReceiptsSection from './CokibaReceiptsSection.jsx';

const obrasSociales = [{ id: 'os-swiss', nombreOs: 'SWISS MEDICAL' }];
const invoices = [{
  id: 'inv-1', invoiceNumber: 'F-10', payerName: 'SWISS MEDICAL', obraSocialId: 'os-swiss',
  serviceMonth: '2026-10', pendingAmount: 100000, status: 'ISSUED',
}];

const fillReceipt = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /cargar recibo/i }));
  fireEvent.change(screen.getByPlaceholderText('Ej: 1154911'), { target: { value: '1154911' } });
  fireEvent.change(screen.getByLabelText('Obra social de la línea 1'), { target: { value: 'os-swiss' } });
  fireEvent.change(screen.getByLabelText('Bruto de la línea 1'), { target: { value: '100000' } });
};

describe('CokibaReceiptsSection', () => {
  beforeEach(() => {
    apiGet.mockReset().mockResolvedValue({ data: [] });
    apiPost.mockReset().mockResolvedValue({ data: {} });
    apiDelete.mockReset();
  });

  it('sugiere 4% + 1% + banco y no deja guardar si no cierra', async () => {
    render(<CokibaReceiptsSection invoices={invoices} obrasSociales={obrasSociales} />);
    await fillReceipt();

    expect(screen.getByLabelText('Contribución 4%')).toHaveValue(4000);
    expect(screen.getByLabelText('Subsidio 1%')).toHaveValue(1000);
    expect(screen.getByLabelText('Comisión banco')).toHaveValue(0.6);

    fireEvent.change(screen.getByLabelText('Te depositaron'), { target: { value: '90000' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/no cierra/i);
    expect(screen.getByRole('button', { name: /guardar recibo/i })).toBeDisabled();
  });

  it('guarda el recibo cuando cierra, imputado a la factura elegida', async () => {
    const onChanged = vi.fn();
    render(<CokibaReceiptsSection invoices={invoices} obrasSociales={obrasSociales} onChanged={onChanged} />);
    await fillReceipt();
    fireEvent.change(screen.getByLabelText('Factura que cobra (opcional)'), { target: { value: 'inv-1' } });
    fireEvent.change(screen.getByLabelText('Te depositaron'), { target: { value: '94999.40' } });

    expect(screen.getByRole('status')).toHaveTextContent(/cierra/i);
    fireEvent.click(screen.getByRole('button', { name: /guardar recibo/i }));

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));
    const [url, payload] = apiPost.mock.calls[0];
    expect(url).toBe('/billing/cokiba-receipts');
    expect(payload).toMatchObject({
      receiptNumber: '1154911',
      account: 'BANCO_PROVINCIA',
      netAmount: 94999.4,
      contributionAmount: 4000,
      subsidyAmount: 1000,
      bankFeeAmount: 0.6,
      lines: [{ obraSocialId: 'os-swiss', grossAmount: 100000, invoiceId: 'inv-1' }],
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });
});
