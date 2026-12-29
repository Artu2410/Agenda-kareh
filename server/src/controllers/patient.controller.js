// Helper para parsear fechas evitando corrimientos por zona horaria (mediodía local)
import {
  appointmentBaseSelect,
  patientIdSelect,
  patientSelect,
  patientWithAppointmentCountSelect,
  professionalSelect,
} from '../prisma/selects.js';
import { buildProfessionalPatientWhere, assertScopedProfessionalId, withProfessionalScope } from '../utils/accessScope.js';
import { auditActions, safeWriteAuditLog } from '../utils/audit.js';
import { inferSexFromFullName } from '../domain/patients/inferSex.js';
import { createInternalError } from '../errors/AppError.js';
import { buildAttendedByYear, buildPatientCycles, findPendingIntakes } from '../utils/patientCycles.js';

const parseDateAvoidTZ = (d) => {
  if (!d) return null;
  try {
    if (typeof d === 'string') {
      const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
      return new Date(d);
    }
    if (d instanceof Date) return d;
    return new Date(d);
  } catch (e) {
    return null;
  }
};

const UNKNOWN_BIRTHDATE = new Date(1900, 0, 1, 12, 0, 0);
const maskIdentifier = (value) => {
  const normalized = String(value || '').trim();
  if (!normalized) return '';
  return normalized.length <= 4 ? normalized : `***${normalized.slice(-4)}`;
};

const normalizeBirthDateOrUnknown = (d) => {
  if (!d) return UNKNOWN_BIRTHDATE;
  const parsed = parseDateAvoidTZ(d);
  return parsed || UNKNOWN_BIRTHDATE;
};

const mergeWhereClauses = (...clauses) => {
  const filtered = clauses.filter((clause) => clause && Object.keys(clause).length > 0);

  if (filtered.length === 0) return {};
  if (filtered.length === 1) return filtered[0];

  return { AND: filtered };
};

const getPatientScopeWhere = (user) => {
  if (String(user?.role || '').toUpperCase() === 'PROFESSIONAL') {
    assertScopedProfessionalId(user);
  }

  return buildProfessionalPatientWhere(user);
};

const buildPatientAccessWhere = (req, additionalWhere = {}) => (
  mergeWhereClauses(getPatientScopeWhere(req.user), additionalWhere)
);

const getDocumentHistoryForPatient = async (prisma, patientId, user) => {
  const appointments = await prisma.appointment.findMany({
    where: mergeWhereClauses(withProfessionalScope(user), {
      patientId,
      documentsChecklist: { not: null },
      status: { not: 'CANCELLED' },
    }),
    orderBy: [
      { date: 'desc' },
      { time: 'desc' },
    ],
    select: {
      id: true,
      date: true,
      documentsChecklist: true,
      obraSocial: {
        select: {
          id: true,
          nombreOs: true,
        },
      },
    },
    take: 20,
  });

  const documents = [];

  appointments.forEach((appointment) => {
    const checklist = appointment.documentsChecklist;
    const items = Array.isArray(checklist?.documents) ? checklist.documents : [];

    items
      .filter((item) => item?.presented && item?.fileUrl)
      .forEach((item) => {
        documents.push({
          appointmentId: appointment.id,
          appointmentDate: appointment.date,
          obraSocialId: appointment.obraSocial?.id || null,
          obraSocialName: appointment.obraSocial?.nombreOs || null,
          name: item.name,
          mandatory: Boolean(item.mandatory),
          fileUrl: item.fileUrl,
          fileName: item.fileName || null,
          presentedAt: item.presentedAt || appointment.date,
          validityDays: item.validityDays ?? null,
        });
      });
  });

  return documents;
};

const attachPatientDocumentHistory = async (prisma, patient, user) => {
  if (!patient?.id) return patient;

  return {
    ...patient,
    documentHistory: await getDocumentHistoryForPatient(prisma, patient.id, user),
  };
};

const resolvePatientInsurancePayload = async (prisma, payload = {}) => {
  const normalizedObraSocialId = payload.obraSocialId === '' ? null : payload.obraSocialId;
  const treatAsParticular = payload.treatAsParticular === undefined ? undefined : Boolean(payload.treatAsParticular);

  if (normalizedObraSocialId === undefined) {
    return {
      obraSocialId: undefined,
      healthInsurance: payload.healthInsurance,
      treatAsParticular,
    };
  }

  if (!normalizedObraSocialId) {
    return {
      obraSocialId: null,
      healthInsurance: payload.healthInsurance || null,
      treatAsParticular,
    };
  }

  const obraSocial = await prisma.obraSocial.findUnique({
    where: { id: normalizedObraSocialId },
    select: { id: true, nombreOs: true, isArchived: true },
  });

  if (!obraSocial || obraSocial.isArchived) {
    if (treatAsParticular) {
      return {
        obraSocialId: null,
        healthInsurance: payload.healthInsurance || 'PARTICULAR',
        treatAsParticular: true,
      };
    }
    const error = new Error('La obra social seleccionada no existe');
    error.statusCode = 400;
    throw error;
  }

  return {
    obraSocialId: obraSocial.id,
    healthInsurance: obraSocial.nombreOs,
    treatAsParticular,
  };
};

export const searchPatientByDni = async (req, res, prisma) => {
  const { dni } = req.query;
  if (!dni) return res.status(400).json({ error: 'DNI es requerido' });

  try {
    const patient = await prisma.patient.findFirst({
      where: buildPatientAccessWhere(req, { dni: dni.toString() }),
      select: {
        ...patientSelect,
        appointments: {
          where: withProfessionalScope(req.user),
          orderBy: { date: 'desc' },
          take: 5,
          select: {
            ...appointmentBaseSelect,
            professional: {
              select: professionalSelect,
            },
          },
        },
      },
    });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientRead,
      resource: 'PATIENT',
      resourceId: patient?.id || null,
      details: {
        lookup: 'DNI',
        query: maskIdentifier(dni),
        found: Boolean(patient),
      },
    });
    if (!patient) return res.status(200).json(null);
    res.status(200).json(patient);
  } catch (error) {
    throw createInternalError(error, 'Error al buscar paciente');
  }
};

export const getAllPatients = async (req, res, prisma) => {
  try {
    const patients = await prisma.patient.findMany({
      where: getPatientScopeWhere(req.user),
      select: patientWithAppointmentCountSelect,
      orderBy: { fullName: 'asc' }
    });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientListed,
      resource: 'PATIENT',
      details: {
        total: patients.length,
      },
    });
    res.status(200).json(patients);
  } catch (error) {
    throw createInternalError(error, 'Error al obtener los pacientes');
  }
};

const buildDayRange = (inputDate) => {
  const parsed = parseDateAvoidTZ(inputDate) || new Date();
  const year = parsed.getFullYear();
  const month = parsed.getMonth();
  const day = parsed.getDate();

  return {
    selectedDate: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    start: new Date(year, month, day, 0, 0, 0, 0),
    end: new Date(year, month, day, 23, 59, 59, 999),
  };
};

const serializeClinicalHistoryPatient = (patient, dayAppointments = []) => ({
  ...patient,
  appointmentCount: dayAppointments.length,
  firstAppointmentTime: dayAppointments[0]?.time || null,
  dayAppointments,
});

export const getClinicalHistoryPatients = async (req, res, prisma) => {
  const search = String(req.query.search || '').trim();
  const { selectedDate, start, end } = buildDayRange(req.query.date);
  const scopedProfessionalWhere = withProfessionalScope(req.user);

  try {
    const appointments = await prisma.appointment.findMany({
      where: mergeWhereClauses(scopedProfessionalWhere, {
        date: { gte: start, lte: end },
        status: { not: 'CANCELLED' },
      }),
      orderBy: [
        { time: 'asc' },
        { slotNumber: 'asc' },
      ],
      select: {
        id: true,
        patientId: true,
        time: true,
        slotNumber: true,
        status: true,
        professional: {
          select: {
            id: true,
            fullName: true,
          },
        },
        patient: {
          select: patientSelect,
        },
      },
    });

    const scheduledByPatient = new Map();

    for (const appointment of appointments) {
      const dayAppointment = {
        id: appointment.id,
        time: appointment.time,
        slotNumber: appointment.slotNumber,
        status: appointment.status,
        professionalId: appointment.professional?.id || null,
        professionalName: appointment.professional?.fullName || '',
      };

      const existing = scheduledByPatient.get(appointment.patientId);

      if (!existing) {
        scheduledByPatient.set(
          appointment.patientId,
          serializeClinicalHistoryPatient(appointment.patient, [dayAppointment]),
        );
        continue;
      }

      existing.dayAppointments.push(dayAppointment);
      existing.appointmentCount = existing.dayAppointments.length;
      existing.firstAppointmentTime = existing.dayAppointments[0]?.time || null;
    }

    const sortPatients = (a, b) => {
      const timeComparison = String(a.firstAppointmentTime || '').localeCompare(String(b.firstAppointmentTime || ''));
      if (timeComparison !== 0) return timeComparison;
      return String(a.fullName || '').localeCompare(String(b.fullName || ''), 'es', { sensitivity: 'base' });
    };

    const scheduledPatients = Array.from(scheduledByPatient.values()).sort(sortPatients);

    let searchResults = [];

    if (search) {
      const clinicalRecordNumber = Number.parseInt(search, 10);
      const orFilters = [
        {
          fullName: {
            contains: search,
            mode: 'insensitive',
          },
        },
        {
          dni: {
            contains: search,
          },
        },
      ];

      if (Number.isInteger(clinicalRecordNumber)) {
        orFilters.push({
          clinicalRecordNumber,
        });
      }

      const matchedPatients = await prisma.patient.findMany({
        where: mergeWhereClauses(getPatientScopeWhere(req.user), {
          OR: orFilters,
        }),
        orderBy: { fullName: 'asc' },
        take: 50,
        select: patientSelect,
      });

      searchResults = matchedPatients.map((patient) => {
        const scheduledPatient = scheduledByPatient.get(patient.id);
        if (scheduledPatient) {
          return {
            ...scheduledPatient,
            ...patient,
          };
        }
        return serializeClinicalHistoryPatient(patient, []);
      });
    }

    res.status(200).json({
      selectedDate,
      scheduledPatients,
      searchResults,
    });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientListed,
      resource: 'PATIENT',
      details: {
        selectedDate,
        scheduledCount: scheduledPatients.length,
        searchTerm: search ? '[provided]' : null,
        searchResults: searchResults.length,
      },
    });
  } catch (error) {
    throw createInternalError(error, 'Error al obtener pacientes para historias clínicas');
  }
};

export const createPatient = async (req, res, prisma) => {
  const {
    fullName,
    dni,
    phone,
    email,
    address,
    locality,
    birthDate,
    sex,
    healthInsurance,
    treatAsParticular,
    affiliateNumber,
    emergencyPhone,
    medicalHistory,
    dniImageUrl,
    dniBackImageUrl,
    insuranceCardImageUrl,
    insuranceCardBackImageUrl,
    cudCredentialUrl,
    cudNumber,
    hasCancer,
    hasMarcapasos,
    usesEA,
    usesWheelchair,
    isRespiratory,
    isIU,
    medicalNotes,
  } = req.body;
  try {
    if (!fullName || !dni) return res.status(400).json({ message: 'Nombre y DNI son requeridos' });

    const existingPatient = await prisma.patient.findUnique({
      where: { dni },
      select: patientIdSelect,
    });
    if (existingPatient) return res.status(400).json({ message: 'El DNI ya existe' });

    const insuranceData = await resolvePatientInsurancePayload(prisma, req.body);

    // Calcular el número de HC secuencial
    const lastPatient = await prisma.patient.findFirst({
      orderBy: { clinicalRecordNumber: 'desc' },
      select: { clinicalRecordNumber: true }
    });
    const nextHC = (lastPatient?.clinicalRecordNumber || 0) + 1;

    const patient = await prisma.patient.create({
      data: {
        fullName, dni, phone, email, address, locality,
        birthDate: normalizeBirthDateOrUnknown(birthDate),
        sex: sex || null,
        healthInsurance: insuranceData.healthInsurance,
        obraSocialId: insuranceData.obraSocialId,
        clinicalRecordNumber: nextHC,
        treatAsParticular: insuranceData.treatAsParticular ?? !!treatAsParticular,
        affiliateNumber,
        emergencyPhone,
        medicalHistory,
        dniImageUrl,
        dniBackImageUrl,
        insuranceCardImageUrl,
        insuranceCardBackImageUrl,
        cudCredentialUrl,
        cudNumber,
        hasCancer: !!hasCancer,
        hasMarcapasos: !!hasMarcapasos,
        usesEA: !!usesEA,
        usesWheelchair: !!usesWheelchair,
        isRespiratory: !!isRespiratory,
        isIU: !!isIU,
        medicalNotes,
      },
      select: patientWithAppointmentCountSelect,
    });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientCreated,
      resource: 'PATIENT',
      resourceId: patient.id,
      newValues: patient,
      details: {
        dni: maskIdentifier(dni),
        fullName,
      },
    });
    res.status(201).json(patient);
  } catch (error) {
    throw createInternalError(error, 'Error al crear paciente');
  }
};

export const updatePatient = async (req, res, prisma) => {
  const { id } = req.params;
  // EXPANDIR PARA INCLUIR TODOS LOS CAMPOS SINCRONIZABLES
  const { 
    fullName, dni, phone, email, address, locality, birthDate, sex, healthInsurance,
    treatAsParticular, affiliateNumber, emergencyPhone, medicalHistory, hasMarcapasos, usesEA, hasCancer, medicalNotes,
    usesWheelchair, isRespiratory, isIU,
    dniImageUrl, dniBackImageUrl, insuranceCardImageUrl, insuranceCardBackImageUrl,
    cudCredentialUrl, cudNumber,
  } = req.body;

  try {
    const scopeWhere = buildPatientAccessWhere(req, { id });
    const existingPatient = await prisma.patient.findFirst({
      where: scopeWhere,
      select: {
        ...patientSelect,
      },
    });

    if (!existingPatient) {
      return res.status(404).json({ message: 'Paciente no encontrado' });
    }

    if (dni) {
      const existing = await prisma.patient.findUnique({
        where: { dni },
        select: patientIdSelect,
      });
      if (existing && existing.id !== id) return res.status(400).json({ message: 'DNI ya en uso' });
    }

    const insuranceData = await resolvePatientInsurancePayload(prisma, req.body);
    const patient = await prisma.patient.update({
      where: { id },
      data: {
        fullName, dni, phone, email, address, locality,
        birthDate: birthDate ? normalizeBirthDateOrUnknown(birthDate) : undefined,
        sex: sex === undefined ? undefined : (sex || null),
        healthInsurance: insuranceData.healthInsurance,
        obraSocialId: insuranceData.obraSocialId,
        treatAsParticular: insuranceData.treatAsParticular,
        affiliateNumber,
        emergencyPhone,
        medicalHistory,
        dniImageUrl,
        dniBackImageUrl,
        insuranceCardImageUrl,
        insuranceCardBackImageUrl,
        cudCredentialUrl,
        cudNumber,
        // AÑADIR CAMPOS MÉDICOS A LA ACTUALIZACIÓN
        hasMarcapasos,
        usesEA,
        hasCancer,
        usesWheelchair,
        isRespiratory,
        isIU,
        medicalNotes
      },
      select: patientWithAppointmentCountSelect,
    });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientUpdated,
      resource: 'PATIENT',
      resourceId: patient.id,
      oldValues: existingPatient,
      newValues: patient,
      details: {
        updatedFields: Object.keys(req.body || {}).sort(),
      },
    });
    res.status(200).json(patient);
  } catch (error) {
    throw createInternalError(error, 'Error al actualizar el paciente');
  }
};

export const deletePatient = async (req, res, prisma) => {
  const { id } = req.params;
  try {
    const existingPatient = await prisma.patient.findFirst({
      where: buildPatientAccessWhere(req, { id }),
      select: patientSelect,
    });

    if (!existingPatient) {
      return res.status(404).json({ message: 'Paciente no encontrado' });
    }

    const appointmentCount = await prisma.appointment.count({ where: { patientId: id } });
    if (appointmentCount > 0) {
      return res.status(400).json({ message: `No se puede eliminar: tiene ${appointmentCount} cita(s)` });
    }
    await prisma.patient.delete({ where: { id } });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientDeleted,
      resource: 'PATIENT',
      resourceId: id,
      oldValues: existingPatient,
      details: {
        appointmentCount,
      },
    });
    res.status(200).json({ message: 'Eliminado exitosamente' });
  } catch (error) {
    throw createInternalError(error, 'Error al eliminar el paciente');
  }
};

export const getPatientById = async (req, res, prisma) => {
  const { id } = req.params;
  try {
    const patient = await prisma.patient.findFirst({
      where: buildPatientAccessWhere(req, { id }),
      select: {
        ...patientSelect,
        appointments: {
          where: withProfessionalScope(req.user),
          orderBy: { date: 'desc' },
          select: {
            ...appointmentBaseSelect,
            professional: {
              select: professionalSelect,
            },
          },
        },
      },
    });
    if (!patient) return res.status(404).json({ message: 'No encontrado' });
    const patientWithDocuments = await attachPatientDocumentHistory(prisma, patient, req.user);
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientRead,
      resource: 'PATIENT',
      resourceId: patient.id,
      details: {
        lookup: 'ID',
      },
    });
    res.status(200).json(patientWithDocuments);
  } catch (error) {
    throw createInternalError(error, 'Error al obtener el paciente');
  }
};

// --- FUNCIÓN ADICIONAL PARA HISTORIAL (REQUERIDA POR TUS RUTAS) ---
export const getPatientHistoryByDni = async (req, res, prisma) => {
  const { dni } = req.params;
  try {
    const patient = await prisma.patient.findFirst({
      where: buildPatientAccessWhere(req, { dni: dni.toString() }),
      select: {
        ...patientSelect,
        appointments: {
          where: withProfessionalScope(req.user),
          orderBy: { date: 'desc' },
          select: {
            ...appointmentBaseSelect,
            professional: {
              select: professionalSelect,
            },
          },
        },
      },
    });
    if (!patient) return res.status(404).json({ message: 'Historial no encontrado' });
    const patientWithDocuments = await attachPatientDocumentHistory(prisma, patient, req.user);
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientRead,
      resource: 'PATIENT',
      resourceId: patient.id,
      details: {
        lookup: 'DNI_HISTORY',
        query: maskIdentifier(dni),
      },
    });
    res.status(200).json(patientWithDocuments);
  } catch (error) {
    throw createInternalError(error, 'Error al obtener el historial del paciente');
  }
};

export const getFutureAppointments = async (req, res, prisma) => {
  const { patientId } = req.params;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const appointments = await prisma.appointment.findMany({
      where: mergeWhereClauses(withProfessionalScope(req.user), {
        patientId: patientId,
        date: {
          gte: today,
        },
      }),
      select: appointmentBaseSelect,
      orderBy: [
        { date: 'asc' },
        { time: 'asc' },
        { slotNumber: 'asc' },
      ],
    });
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.appointmentRead,
      resource: 'APPOINTMENT',
      resourceId: patientId,
      details: {
        scope: 'FUTURE_BY_PATIENT',
        total: appointments.length,
      },
    });
    res.status(200).json(appointments);
  } catch (error) {
    throw createInternalError(error, 'Error al obtener turnos futuros');
  }
};

// Ciclos de tratamiento del paciente (cortados en cada sesión de ingreso) con todas
// sus fechas, más las sesiones asistidas por año para el control de obra social.
export const getSessionCycles = async (req, res, prisma) => {
  const { patientId } = req.params;
  try {
    const appointments = await prisma.appointment.findMany({
      where: mergeWhereClauses(withProfessionalScope(req.user), { patientId, status: { not: 'CANCELLED' } }),
      orderBy: [{ date: 'asc' }, { time: 'asc' }, { slotNumber: 'asc' }],
      select: {
        id: true,
        date: true,
        time: true,
        status: true,
        isFirstSession: true,
        sessionNumber: true,
        diagnosis: true,
        treatmentAbandoned: true,
        sessionToken: true,
        professional: { select: { id: true, fullName: true, licenseNumber: true, licenseNumberMP: true } },
      },
    });

    const result = {
      cycles: buildPatientCycles(appointments).reverse(), // el más reciente primero
      years: buildAttendedByYear(appointments),
    };

    await safeWriteAuditLog(prisma, req, {
      action: auditActions.appointmentRead,
      resource: 'APPOINTMENT',
      resourceId: patientId,
      details: {
        scope: 'SESSION_CYCLES_BY_PATIENT',
        cycles: result.cycles.length,
      },
    });
    res.status(200).json(result);
  } catch (error) {
    throw createInternalError(error, 'Error al obtener ciclos de sesiones');
  }
};

// Fichas de ingreso/reingreso sin hacer: turnos de inicio de ciclo de los últimos
// PENDING_INTAKES_WINDOW_DAYS días (hasta `until`) sin una ficha con su misma fecha.
const PENDING_INTAKES_WINDOW_DAYS = 90;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const shiftDateKey = (dateKey, days) => {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const getPendingIntakes = async (req, res, prisma) => {
  const untilKey = DATE_KEY_PATTERN.test(String(req.query.until || ''))
    ? String(req.query.until)
    : buildDayRange().selectedDate;
  const fromKey = shiftDateKey(untilKey, -PENDING_INTAKES_WINDOW_DAYS);
  const professionalScope = withProfessionalScope(req.user);

  try {
    // Pacientes con turnos en la ventana; sus ciclos se arman con todos sus turnos.
    const recent = await prisma.appointment.findMany({
      where: mergeWhereClauses(professionalScope, {
        status: { not: 'CANCELLED' },
        date: { gte: new Date(`${fromKey}T00:00:00Z`), lte: new Date(`${untilKey}T23:59:59Z`) },
      }),
      distinct: ['patientId'],
      select: { patientId: true },
    });
    const patientIds = recent.map((item) => item.patientId);

    const [appointments, histories] = patientIds.length === 0 ? [[], []] : await Promise.all([
      prisma.appointment.findMany({
        where: mergeWhereClauses(professionalScope, { patientId: { in: patientIds }, status: { not: 'CANCELLED' } }),
        orderBy: [{ date: 'asc' }, { time: 'asc' }, { slotNumber: 'asc' }],
        select: {
          id: true, patientId: true, date: true, time: true, status: true,
          isFirstSession: true, sessionNumber: true, diagnosis: true,
        },
      }),
      prisma.clinicalHistory.findMany({
        where: { patientId: { in: patientIds }, ...professionalScope },
        select: { patientId: true, date: true },
      }),
    ]);

    const appointmentsByPatient = new Map();
    appointments.forEach((item) => {
      if (!appointmentsByPatient.has(item.patientId)) appointmentsByPatient.set(item.patientId, []);
      appointmentsByPatient.get(item.patientId).push(item);
    });
    const historyKeysByPatient = new Map();
    histories.forEach((item) => {
      if (!historyKeysByPatient.has(item.patientId)) historyKeysByPatient.set(item.patientId, new Set());
      historyKeysByPatient.get(item.patientId).add(new Date(item.date).toISOString().slice(0, 10));
    });

    const pendingByPatient = new Map();
    appointmentsByPatient.forEach((patientAppointments, patientId) => {
      const pending = findPendingIntakes(
        patientAppointments,
        historyKeysByPatient.get(patientId) || new Set(),
        { fromKey, untilKey },
      );
      if (pending.length > 0) pendingByPatient.set(patientId, pending);
    });

    const patients = pendingByPatient.size === 0 ? [] : await prisma.patient.findMany({
      where: { id: { in: [...pendingByPatient.keys()] } },
      select: patientSelect,
    });

    const result = patients
      .map((patient) => ({ ...patient, pendingIntakes: pendingByPatient.get(patient.id) }))
      .sort((a, b) => b.pendingIntakes[0].dateKey.localeCompare(a.pendingIntakes[0].dateKey));

    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientListed,
      resource: 'PATIENT',
      details: { scope: 'PENDING_CLINICAL_INTAKES', total: result.length, from: fromKey, until: untilKey },
    });
    res.status(200).json({ from: fromKey, until: untilKey, patients: result });
  } catch (error) {
    throw createInternalError(error, 'Error al buscar fichas pendientes');
  }
};

// Re-numerar todos los pacientes secuencialmente (Reparación)
export const renumberAllPatients = async (req, res, prisma) => {
  try {
    const patients = await prisma.patient.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true }
    });

    await prisma.$transaction(async (tx) => {
      // Use set-based updates so Neon does not keep a transaction open for every patient.
      await tx.$executeRawUnsafe(`
        UPDATE "Patient" AS patient
        SET "clinicalRecordNumber" = -1000000000 - ranked.position
        FROM (
          SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, id ASC) AS position
          FROM "Patient"
        ) AS ranked
        WHERE patient.id = ranked.id
      `);

      await tx.$executeRawUnsafe(`
        UPDATE "Patient" AS patient
        SET "clinicalRecordNumber" = ranked.position
        FROM (
          SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, id ASC) AS position
          FROM "Patient"
        ) AS ranked
        WHERE patient.id = ranked.id
      `);

      // Keep Prisma's database sequence aligned with the last assigned HC.
      await tx.$executeRawUnsafe(`
        SELECT setval(
          '"Patient_clinicalRecordNumber_seq"',
          COALESCE((SELECT MAX("clinicalRecordNumber") FROM "Patient"), 1),
          (SELECT COUNT(*) > 0 FROM "Patient")
        )
      `);
    }, { timeout: 30000 });

    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientUpdated,
      resource: 'PATIENT',
      details: {
        operation: 'RENUMBER_ALL',
        total: patients.length,
      },
    });
    res.status(200).json({ message: `Re-numerados ${patients.length} pacientes correctamente` });
  } catch (error) {
    throw createInternalError(error, 'Error al re-numerar pacientes');
  }
};

// Completa el sexo de los pacientes que no lo tienen, deducido del nombre de pila.
// Con ?dryRun=true solo informa qué haría. Nunca pisa un sexo ya cargado.
export const inferMissingPatientSex = async (req, res, prisma) => {
  try {
    const dryRun = String(req.query.dryRun) === 'true';
    const patients = await prisma.patient.findMany({
      where: { sex: null },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
    });
    const proposals = patients.map((patient) => ({ ...patient, sex: inferSexFromFullName(patient.fullName) }));
    const resolved = proposals.filter((item) => item.sex);
    const unresolved = proposals.filter((item) => !item.sex).map((item) => item.fullName);
    const summary = {
      pending: patients.length,
      female: resolved.filter((item) => item.sex === 'F').length,
      male: resolved.filter((item) => item.sex === 'M').length,
      unresolved,
    };
    if (dryRun || resolved.length === 0) return res.json({ ...summary, applied: 0, dryRun });

    let applied = 0;
    for (const sex of ['F', 'M']) {
      const ids = resolved.filter((item) => item.sex === sex).map((item) => item.id);
      if (ids.length === 0) continue;
      // sex: null otra vez en el where: si alguien lo cargó a mano mientras tanto, no se pisa.
      const result = await prisma.patient.updateMany({ where: { id: { in: ids }, sex: null }, data: { sex } });
      applied += result.count;
    }
    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientUpdated,
      resource: 'PATIENT',
      resourceId: 'bulk-infer-sex',
      details: { reason: 'infer-sex-from-name', applied, female: summary.female, male: summary.male, unresolved: unresolved.length },
    });
    return res.json({ ...summary, applied, dryRun: false });
  } catch (error) {
    throw createInternalError(error, 'Error al completar el sexo de los pacientes');
  }
};
