import { patientBodySchema } from '../src/validations/patientSchemas.js';

const base = { fullName: 'Pérez Ana', dni: '30111222' };

describe('sexo del paciente', () => {
  it('acepta Mujer (F), Hombre (M) o vacío', () => {
    expect(patientBodySchema.parse({ ...base, sex: 'F' }).sex).toBe('F');
    expect(patientBodySchema.parse({ ...base, sex: 'M' }).sex).toBe('M');
    expect(patientBodySchema.parse({ ...base, sex: '' }).sex).toBeNull();
    expect(patientBodySchema.parse(base).sex).toBeUndefined();
  });

  it('rechaza otros valores', () => {
    expect(() => patientBodySchema.parse({ ...base, sex: 'X' })).toThrow();
  });
});
