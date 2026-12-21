import { z } from 'zod';
import {
  dateOnlySchema,
  idSchema,
  optionalString,
  requiredString,
} from './common.js';

const flowTypeSchema = z.enum(['INCOME', 'EXPENSE', 'TRANSFER']);
const timeSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora debe tener formato HH:mm').optional(),
);

const fundingSchema = z.object({
  payer: z.enum(['KAREH', 'KATIA', 'ADMIN']),
  amount: z.coerce.number().min(0, 'El importe no puede ser negativo'),
  treatment: z.enum(['REIMBURSABLE', 'CONTRIBUTION']).optional().nullable(),
  time: timeSchema,
}).strip();
const accountSchema = z.enum(['CASH', 'MERCADO_PAGO', 'BANCO_PROVINCIA']);

const cashflowBaseBodySchema = z.object({
  amount: z.coerce.number().positive('El monto debe ser mayor a cero'),
  category: optionalString('Categoría', { max: 80 }),
  concept: requiredString('Concepto', { min: 1, max: 160 }),
  paymentMethod: optionalString('Método de pago', { max: 80 }),
  date: dateOnlySchema('Fecha').optional(),
  time: timeSchema,
  account: accountSchema.optional(),
  destinationAccount: accountSchema.optional(),
  fundings: z.array(fundingSchema).max(3, 'Hasta tres pagadores').optional(),
}).strip();

export const createCashflowBodySchema = cashflowBaseBodySchema.extend({
  type: flowTypeSchema,
}).superRefine((data, ctx) => {
  if (data.type === 'TRANSFER') {
    if (!data.account) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['account'],
        message: 'Cuenta origen requerida',
      });
    }

    if (!data.destinationAccount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['destinationAccount'],
        message: 'Cuenta destino requerida',
      });
    }

    if (data.account && data.destinationAccount && data.account === data.destinationAccount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['destinationAccount'],
        message: 'La cuenta destino debe ser distinta',
      });
    }

    return;
  }

  if (!data.paymentMethod) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['paymentMethod'],
      message: 'Método de pago requerido',
    });
  }
});

export const createTypedCashflowBodySchema = cashflowBaseBodySchema.extend({
  paymentMethod: requiredString('Método de pago', { min: 1, max: 80 }),
});

export const reimbursementBodySchema = z.object({
  amount: z.coerce.number().positive('El monto debe ser mayor a cero'),
  account: accountSchema,
  paymentMethod: optionalString('Método de pago', { max: 80 }),
  date: dateOnlySchema('Fecha').optional(),
  time: timeSchema,
}).strip();

export const fundingIdParamsSchema = z.object({
  fundingId: idSchema('Pago'),
}).strip();

export const cashflowIdParamsSchema = z.object({
  id: idSchema('Movimiento'),
}).strip();
