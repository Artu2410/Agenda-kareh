import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CashflowModal from './CashflowModal';

const renderModal = (props = {}) => {
  const onSave = vi.fn();
  render(<CashflowModal isOpen onClose={() => {}} onSave={onSave} {...props} />);
  return onSave;
};

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('CashflowModal - gastos compartidos y hora', () => {
  it('un movimiento nuevo trae la hora y la manda con la fecha', () => {
    const onSave = renderModal();
    expect(screen.getByLabelText('Hora').value).toMatch(/^\d{2}:\d{2}$/);
    fill('Hora', '08:15');
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '1000' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: Pago de sesión'), { target: { value: 'Sesión' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Movimiento/ }));
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: 'INCOME', time: '08:15' });
    expect(onSave.mock.calls[0][0].fundings).toBeUndefined();
  });

  it('la sección de pagadores aparece solo en Egresos', () => {
    renderModal();
    expect(screen.queryByText('¿Quién pagó este gasto?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Egreso/ }));
    expect(screen.getByText('¿Quién pagó este gasto?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Traspaso/ }));
    expect(screen.queryByText('¿Quién pagó este gasto?')).toBeNull();
  });

  it('no deja guardar una distribución incompleta y manda la completa', () => {
    const onSave = renderModal();
    fireEvent.click(screen.getByRole('button', { name: /Egreso/ }));
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: Pago de sesión'), { target: { value: 'Alquiler' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dividir' }));

    fill('Kareh', '600000');
    fill('Katia', '300000');
    expect(screen.getByRole('alert').textContent).toContain('Falta asignar');
    const submit = screen.getByRole('button', { name: /Guardar Movimiento/ });
    expect(submit.disabled).toBe(true);

    fill('Administrador', '100000');
    fireEvent.change(screen.getByLabelText('Qué pasa con lo que puso Administrador'), { target: { value: 'CONTRIBUTION' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    expect(onSave.mock.calls[0][0].fundings).toEqual([
      { payer: 'KAREH', amount: 600000, treatment: undefined, time: undefined },
      { payer: 'KATIA', amount: 300000, treatment: 'REIMBURSABLE', time: undefined },
      { payer: 'ADMIN', amount: 100000, treatment: 'CONTRIBUTION', time: undefined },
    ]);
  });

  it('avisa si la distribución supera el total', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: /Egreso/ }));
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dividir' }));
    fill('Katia', '500');
    expect(screen.getByRole('alert').textContent).toContain('Te pasaste por');
  });

  it('un egreso sin dividir es 100% Kareh', () => {
    const onSave = renderModal();
    fireEvent.click(screen.getByRole('button', { name: /Egreso/ }));
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '5000' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: Pago de sesión'), { target: { value: 'Luz' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Movimiento/ }));
    expect(onSave.mock.calls[0][0].fundings).toEqual([]);
  });

  it('un movimiento viejo sin hora se edita sin inventarle una', () => {
    const onSave = renderModal({
      transaction: { id: 'cf1', type: 'EXPENSE', amount: '5000', concept: 'Luz', account: 'CASH', paymentMethod: 'Efectivo', date: '2026-08-15T15:00:00.000Z', hasTime: false, fundings: [] },
    });
    expect(screen.getByLabelText('Hora').value).toBe('');
    expect(screen.getByText('Movimiento anterior sin hora registrada.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Actualizar Movimiento/ }));
    expect(onSave.mock.calls[0][0]).toMatchObject({ date: undefined, time: undefined });
  });
});
