import { createInternalError, createPublicError } from '../errors/AppError.js';
import { auditActions, safeWriteAuditLog } from '../utils/audit.js';
import { buildProfessionalPatientWhere } from '../utils/accessScope.js';

// Cada folio del libro de actas físico tiene lugar para 32 pacientes.
// Configurable con ACTA_FOLIO_CAPACITY en el hosting (por defecto 32).
export const PATIENTS_PER_ACTA_FOLIO = Number.parseInt(process.env.ACTA_FOLIO_CAPACITY || '', 10) > 0
  ? Number.parseInt(process.env.ACTA_FOLIO_CAPACITY, 10)
  : 32;

// Acepta como se viene cargando a mano: "FOLIO 01", "folio 04", "FOLIO03" o "4".
export const parseFolioNumber = (folio) => {
  const match = String(folio ?? '').trim().match(/^(?:folio\s*)?(\d+)$/i);
  return match ? Number(match[1]) : null;
};

// Formato único del libro: "FOLIO 04".
export const formatFolio = (number) => `FOLIO ${String(number).padStart(2, '0')}`;

/**
 * Próximo folio libre: el último folio numérico usado si todavía tiene lugar,
 * o el siguiente si ya tiene 32 pacientes. Sin folios previos arranca en 1.
 */
export const computeNextActaFolio = (folios = []) => {
  const counts = new Map();
  folios.forEach((folio) => {
    const number = parseFolioNumber(folio);
    if (number !== null) counts.set(number, (counts.get(number) || 0) + 1);
  });
  if (!counts.size) return formatFolio(1);
  const lastFolio = Math.max(...counts.keys());
  const next = counts.get(lastFolio) >= PATIENTS_PER_ACTA_FOLIO ? lastFolio + 1 : lastFolio;
  return formatFolio(next);
};

const assignNextActaFolio = async (prisma) => {
  const rows = await prisma.patient.findMany({
    where: { actaBookRecordedAt: { not: null }, actaBookFolio: { not: null } },
    select: { actaBookFolio: true },
  });
  return computeNextActaFolio(rows.map((row) => row.actaBookFolio));
};

/**
 * Marca (o desmarca) que el paciente ya se pasó al libro de actas físico,
 * para no copiarlo dos veces.
 */
export const setActaBookStatus = async (req, res, prisma) => {
  const { id } = req.params;
  const { recorded, folio } = req.body;

  try {
    const patient = await prisma.patient.findFirst({
      where: { id, ...buildProfessionalPatientWhere(req.user) },
      select: { id: true, actaBookRecordedAt: true, actaBookFolio: true },
    });
    if (!patient) {
      throw createPublicError(404, 'Paciente no encontrado');
    }

    // Al pasarlo al libro sin folio, se asigna solo (cada 32 pacientes cambia de folio).
    // Si ya estaba pasado, el folio que mande el usuario se respeta tal cual (edición manual).
    const isNewRecord = recorded && !patient.actaBookRecordedAt;
    const resolvedFolio = folio || (isNewRecord ? await assignNextActaFolio(prisma) : null);

    const data = recorded
      ? {
        // Si ya estaba marcado se conserva la fecha original; solo se corrige el folio.
        actaBookRecordedAt: patient.actaBookRecordedAt || new Date(),
        actaBookFolio: resolvedFolio,
      }
      : { actaBookRecordedAt: null, actaBookFolio: null };

    const updated = await prisma.patient.update({
      where: { id },
      data,
      select: { id: true, actaBookRecordedAt: true, actaBookFolio: true },
    });

    await safeWriteAuditLog(prisma, req, {
      action: auditActions.patientActaBookUpdated,
      resource: 'PATIENT',
      resourceId: id,
      oldValues: { actaBookRecordedAt: patient.actaBookRecordedAt, actaBookFolio: patient.actaBookFolio },
      newValues: { actaBookRecordedAt: updated.actaBookRecordedAt, actaBookFolio: updated.actaBookFolio },
    });

    res.json(updated);
  } catch (error) {
    throw createInternalError(error, 'No se pudo actualizar el libro de actas');
  }
};
