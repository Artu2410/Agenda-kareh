export const obraSocialSelect = {
  id: true,
  codigoCokiba: true,
  nombreOs: true,
  coseguroValor: true,
  honorarioEstimado: true,
  percentageCoinsurance: true,
  fixedCopay: true,
  plazoPago: true,
  estado: true,
  isActive: true,
  detectedStatus: true,
  detectedIsActive: true,
  statusManualOverride: true,
  isArchived: true,
  requiresAuthorization: true,
  authorizationType: true,
  atendibleSanMiguel: true,
  rawCategoria: true,
  requiredDocuments: true,
  cokibaDetails: true,
  normalizedData: true,
  logoUrl: true,
  honorarium: true,
  paymentDays: true,
  billingMethod: true,
  copaymentRequired: true,
  copaymentAmount: true,
  allowedPlans: true,
  ultimaSync: true,
  createdAt: true,
  updatedAt: true,
};

export const patientSelect = {
  id: true,
  dni: true,
  fullName: true,
  clinicalRecordNumber: true,
  email: true,
  birthDate: true,
  sex: true,
  healthInsurance: true,
  obraSocialId: true,
  obraSocial: {
    select: obraSocialSelect,
  },
  treatAsParticular: true,
  affiliateNumber: true,
  dniImageUrl: true,
  dniBackImageUrl: true,
  insuranceCardImageUrl: true,
  insuranceCardBackImageUrl: true,
  cudCredentialUrl: true,
  cudNumber: true,
  phone: true,
  address: true,
  locality: true,
  emergencyPhone: true,
  medicalHistory: true,
  hasCancer: true,
  hasMarcapasos: true,
  usesEA: true,
  usesWheelchair: true,
  isRespiratory: true,
  isIU: true,
  medicalNotes: true,
  actaBookRecordedAt: true,
  actaBookFolio: true,
  createdAt: true,
  updatedAt: true,
};

export const patientIdSelect = { id: true };

export const patientWithAppointmentCountSelect = {
  ...patientSelect,
  _count: {
    select: {
      appointments: true,
    },
  },
};

export const professionalSelect = {
  id: true,
  fullName: true,
  licenseNumber: true,
  licenseNumberMP: true,
  specialty: true,
  type: true,
  isActive: true,
  isArchived: true,
  dni: true,
  phone: true,
  birthDate: true,
  address: true,
  emergencyPhone: true,
  medicalHistory: true,
  dniImageUrl: true,
  dniBackImageUrl: true,
  licenseMNImageUrl: true,
  licenseMNBackImageUrl: true,
  licenseMPImageUrl: true,
  licenseMPBackImageUrl: true,
  degreeImageUrl: true,
  degreeBackImageUrl: true,
  providerRegistryImageUrl: true,
  malpracticeInsuranceImageUrl: true,
  createdAt: true,
  updatedAt: true,
};

export const workScheduleSelect = {
  id: true,
  professionalId: true,
  dayOfWeek: true,
  startTime: true,
  endTime: true,
};

export const professionalWithScheduleSelect = {
  ...professionalSelect,
  workSchedule: {
    select: workScheduleSelect,
    orderBy: {
      dayOfWeek: 'asc',
    },
  },
};

export const appointmentBaseSelect = {
  id: true,
  date: true,
  time: true,
  slotNumber: true,
  diagnosis: true,
  patientId: true,
  professionalId: true,
  obraSocialId: true,
  cycleId: true,
  sessionNumber: true,
  isFirstSession: true,
  status: true,
  authorizationStatus: true,
  authorizationNumber: true,
  authorizationFileUrl: true,
  authorizationReviewedAt: true,
  authorizationReviewedById: true,
  documentsChecklist: true,
  coinsuranceAmount: true,
  patientChargeAmount: true,
  coinsuranceDetails: true,
  paidInAdvance: true,
  treatmentAbandoned: true,
  sessionToken: true,
};

export const appointmentSelect = {
  ...appointmentBaseSelect,
  patient: {
    select: patientSelect,
  },
  professional: {
    select: professionalSelect,
  },
  obraSocial: {
    select: obraSocialSelect,
  },
};

export const appointmentWithProfessionalSelect = {
  ...appointmentBaseSelect,
  professional: {
    select: professionalSelect,
  },
};
