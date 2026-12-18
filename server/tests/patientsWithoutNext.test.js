import { buildPatientsWithoutNextAppointment } from '../src/controllers/metrics.controller.js';

const visit = (patientId, day, extra = {}) => ({
  patientId,
  date: new Date(2026, 11, day),
  status: 'COMPLETED',
  sessionNumber: 3,
  treatmentAbandoned: false,
  treatmentCycle: { totalSessions: 10 },
  patient: { fullName: `Paciente ${patientId}`, phone: '1100000000' },
  ...extra,
});

describe('buildPatientsWithoutNextAppointment', () => {
  it('lista a quienes vinieron hace poco y no tienen turno futuro, del más antiguo al más reciente', () => {
    const result = buildPatientsWithoutNextAppointment({
      recentCompleted: [
        visit('a', 10),
        visit('a', 15),
        visit('b', 5),
        visit('c', 12),
      ],
      futurePatientIds: new Set(['c']),
    });

    expect(result.count).toBe(2);
    expect(result.patients.map((row) => row.patientId)).toEqual(['b', 'a']);
    expect(result.patients[1].lastDate).toEqual(new Date(2026, 11, 15));
  });

  it('excluye a quienes terminaron su ciclo o figuran como abandono', () => {
    const result = buildPatientsWithoutNextAppointment({
      recentCompleted: [
        visit('fin', 10, { sessionNumber: 10 }),
        visit('aband', 11, { treatmentAbandoned: true }),
        visit('sinCiclo', 12, { sessionNumber: null, treatmentCycle: null }),
        visit('x', 13, { status: 'NO_SHOW' }),
      ],
    });

    expect(result.patients.map((row) => row.patientId)).toEqual(['sinCiclo']);
  });
});
