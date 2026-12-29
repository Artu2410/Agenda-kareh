import express from 'express';
import request from 'supertest';
import { inferSexFromFullName } from '../src/domain/patients/inferSex.js';
import { inferMissingPatientSex } from '../src/controllers/patient.controller.js';

describe('inferSexFromFullName', () => {
  it.each([
    ['AAB JULIO ALBERTO', 'M'],
    ['BENITEZ OLIVIA', 'F'],
    ['LEO MARTA', 'F'], // LEO es apellido
    ['FRANCO LEANDRO EZEQUIEL', 'M'], // FRANCO es apellido
    ['DA ROSA NESTOR AGUSTIN', 'M'], // ROSA es apellido
    ['GONZALEZ ALFONSO MARCELA CLARISA', 'F'], // ALFONSO es segundo apellido
    ['GAMARDO LOZADA MARIA TERESA DE JESUS', 'F'],
    ['PIÑON DE SOUZA FLORENCIA', 'F'],
    ['DIAZ SOL AGUSTINA', 'F'],
    ['PEREZ JOSE MARIA', 'M'],
  ])('%s → %s', (name, sex) => {
    expect(inferSexFromFullName(name)).toBe(sex);
  });

  it('devuelve null si no reconoce el nombre', () => {
    expect(inferSexFromFullName('KOWALSKI ZBIGNIEW')).toBeNull();
    expect(inferSexFromFullName('')).toBeNull();
  });
});

describe('POST /patients/admin/infer-sex', () => {
  const buildApp = (patients) => {
    const prisma = {
      patient: {
        findMany: jest.fn().mockResolvedValue(patients),
        updateMany: jest.fn(async ({ where }) => ({ count: where.id.in.length })),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const app = express();
    app.use((req, res, next) => { req.user = { userId: 'u1', role: 'ADMIN' }; next(); });
    app.post('/infer-sex', (req, res) => inferMissingPatientSex(req, res, prisma));
    return { app, prisma };
  };
  const patients = [
    { id: 'p1', fullName: 'BENITEZ OLIVIA' },
    { id: 'p2', fullName: 'AAB JULIO ALBERTO' },
    { id: 'p3', fullName: 'KOWALSKI ZBIGNIEW' },
  ];

  it('en modo prueba no guarda nada', async () => {
    const { app, prisma } = buildApp(patients);
    const res = await request(app).post('/infer-sex?dryRun=true');
    expect(res.body).toMatchObject({ pending: 3, female: 1, male: 1, unresolved: ['KOWALSKI ZBIGNIEW'], applied: 0 });
    expect(prisma.patient.updateMany).not.toHaveBeenCalled();
  });

  it('aplica solo a pacientes sin sexo y deja auditoría', async () => {
    const { app, prisma } = buildApp(patients);
    const res = await request(app).post('/infer-sex');
    expect(res.body.applied).toBe(2);
    expect(prisma.patient.findMany.mock.calls[0][0].where).toEqual({ sex: null });
    expect(prisma.patient.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['p1'] }, sex: null }, data: { sex: 'F' } });
    expect(prisma.patient.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['p2'] }, sex: null }, data: { sex: 'M' } });
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });
});
