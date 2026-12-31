import 'express-async-errors';
import express from 'express';
import request from 'supertest';
import createPatientRoutes from '../src/routes/patient.routes.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { computeNextActaFolio } from '../src/controllers/actaBook.controller.js';

const PATIENT_ID = 'cmpatient000000000000001';

const buildPrisma = (current = { id: PATIENT_ID, actaBookRecordedAt: null, actaBookFolio: null }, existingFolios = []) => ({
  patient: {
    findFirst: jest.fn().mockResolvedValue(current),
    findMany: jest.fn().mockResolvedValue(existingFolios.map((actaBookFolio) => ({ actaBookFolio }))),
    update: jest.fn(async ({ data }) => ({ id: PATIENT_ID, ...data })),
  },
  auditLog: { create: jest.fn().mockResolvedValue({}) },
});

const buildApp = (prisma) => {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { userId: 'u1', role: 'SECRETARIA' }; req.headers['user-agent'] = 'jest'; next(); });
  app.use('/api/patients', createPatientRoutes(prisma));
  app.use(errorHandler);
  return app;
};

describe('folio automático del libro de actas', () => {
  it('arranca en 1, sigue en el último folio y salta cada 32 pacientes', () => {
    expect(computeNextActaFolio([])).toBe('FOLIO 01');
    expect(computeNextActaFolio(Array(31).fill('1'))).toBe('FOLIO 01');
    expect(computeNextActaFolio(Array(32).fill('1'))).toBe('FOLIO 02');
    expect(computeNextActaFolio([...Array(32).fill('1'), '2', 'A-3'])).toBe('FOLIO 02');
  });

  it('lee los folios cargados a mano ("FOLIO 01", "folio 04", "FOLIO03")', () => {
    const folios = [
      ...Array(32).fill('FOLIO 01'),
      ...Array(32).fill('FOLIO 02'),
      ...Array(32).fill('FOLIO 03'), 'FOLIO03',
      ...Array(16).fill('FOLIO 04'), 'folio 04', 'folio 04',
    ];
    expect(computeNextActaFolio(folios)).toBe('FOLIO 04');
    expect(computeNextActaFolio([...folios, ...Array(14).fill('FOLIO 04')])).toBe('FOLIO 05');
  });

  it('al completar el folio 200 pasa al libro siguiente desde FOLIO 01', () => {
    expect(computeNextActaFolio(Array(31).fill('FOLIO 200'))).toBe('FOLIO 200');
    expect(computeNextActaFolio(Array(32).fill('FOLIO 200'))).toBe('LIBRO 2 - FOLIO 01');
    const libro2 = [...Array(32).fill('FOLIO 200'), ...Array(5).fill('LIBRO 2 - FOLIO 01')];
    expect(computeNextActaFolio(libro2)).toBe('LIBRO 2 - FOLIO 01');
    expect(computeNextActaFolio(Array(32).fill('libro 2 folio 200'))).toBe('LIBRO 3 - FOLIO 01');
  });

  it('asigna el folio al marcar sin folio', async () => {
    const prisma = buildPrisma(undefined, Array(32).fill('5'));

    const response = await request(buildApp(prisma))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ recorded: true, folio: null })
      .expect(200);

    expect(response.body.actaBookFolio).toBe('FOLIO 06');
  });

  it('no reasigna si ya estaba pasado y el usuario borra el folio', async () => {
    const prisma = buildPrisma({ id: PATIENT_ID, actaBookRecordedAt: new Date(), actaBookFolio: '3' }, ['3']);

    await request(buildApp(prisma))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ recorded: true, folio: null })
      .expect(200);

    expect(prisma.patient.update.mock.calls[0][0].data.actaBookFolio).toBeNull();
    expect(prisma.patient.findMany).not.toHaveBeenCalled();
  });
});

describe('libro de actas', () => {
  it('marca al paciente como pasado al libro con folio', async () => {
    const prisma = buildPrisma();

    const response = await request(buildApp(prisma))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ recorded: true, folio: ' 12 ' })
      .expect(200);

    const { data } = prisma.patient.update.mock.calls[0][0];
    expect(data.actaBookRecordedAt).toBeInstanceOf(Date);
    expect(data.actaBookFolio).toBe('12');
    expect(data).not.toHaveProperty('actaBookRecordedById');
    expect(response.body.actaBookFolio).toBe('12');
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('conserva la fecha original al corregir el folio', async () => {
    const originalDate = new Date('2026-10-01T12:00:00Z');
    const prisma = buildPrisma({ id: PATIENT_ID, actaBookRecordedAt: originalDate, actaBookFolio: '3' });

    await request(buildApp(prisma))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ recorded: true, folio: '4' })
      .expect(200);

    expect(prisma.patient.update.mock.calls[0][0].data.actaBookRecordedAt).toBe(originalDate);
  });

  it('desmarca y limpia folio y fecha', async () => {
    const prisma = buildPrisma({ id: PATIENT_ID, actaBookRecordedAt: new Date(), actaBookFolio: '3' });

    await request(buildApp(prisma))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ recorded: false })
      .expect(200);

    expect(prisma.patient.update.mock.calls[0][0].data).toEqual({
      actaBookRecordedAt: null,
      actaBookFolio: null,
    });
  });

  it('rechaza pedidos sin el estado y pacientes fuera de alcance', async () => {
    await request(buildApp(buildPrisma()))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ folio: '1' })
      .expect(400);

    const prisma = buildPrisma(null);
    await request(buildApp(prisma))
      .patch(`/api/patients/${PATIENT_ID}/acta-book`)
      .send({ recorded: true })
      .expect(404);
    expect(prisma.patient.update).not.toHaveBeenCalled();
  });
});
