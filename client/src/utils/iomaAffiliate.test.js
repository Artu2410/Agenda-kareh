import { describe, expect, it } from 'vitest';
import { getIomaAffiliateType, getPatientIomaType, isIomaCoverage } from './iomaAffiliate';

describe('getIomaAffiliateType', () => {
  it('numérico → obligatorio', () => {
    expect(getIomaAffiliateType('123456789/01').key).toBe('OBLIGATORIO');
  });
  it('A–I → individual', () => {
    expect(getIomaAffiliateType('A123').key).toBe('INDIVIDUAL');
    expect(getIomaAffiliateType(' i555').key).toBe('INDIVIDUAL');
  });
  it('J–Z → colectivo', () => {
    expect(getIomaAffiliateType('J001').key).toBe('COLECTIVO');
    expect(getIomaAffiliateType('z9').key).toBe('COLECTIVO');
  });
  it('vacío → falta número', () => {
    expect(getIomaAffiliateType('').key).toBe('SIN_NUMERO');
  });
});

describe('getPatientIomaType', () => {
  it('sólo aplica a pacientes IOMA', () => {
    expect(isIomaCoverage({ healthInsurance: 'IOMA' })).toBe(true);
    expect(isIomaCoverage({ obraSocial: { nombreOs: 'Ioma' } })).toBe(true);
    expect(isIomaCoverage({ healthInsurance: 'PAMI' })).toBe(false);
    expect(isIomaCoverage({ healthInsurance: 'IOMA', treatAsParticular: true })).toBe(false);
    expect(getPatientIomaType({ healthInsurance: 'PAMI', affiliateNumber: '123' })).toBeNull();
    expect(getPatientIomaType({ healthInsurance: 'IOMA', affiliateNumber: 'K1' }).key).toBe('COLECTIVO');
  });
});
