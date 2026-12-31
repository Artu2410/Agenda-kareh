import { createInternalError, createPublicError } from '../errors/AppError.js';
import { auditActions, safeWriteAuditLog } from '../utils/audit.js';
import { buildProfessionalPatientWhere } from '../utils/accessScope.js';

// Cada folio del libro de actas físico tiene lugar para 32 pacientes.
// Configurable con ACTA_FOLIO_CAPACITY en el hosting (por defecto 32).
export const PATIENTS_PER_ACTA_FOLIO = Number.parseInt(process.env.ACTA_FOLIO_CAPACITY || '', 10) > 0
  ? Number.parseInt(process.env.ACTA_FOLIO_CAPACITY, 10)
  : 32;

// Cada libro tiene 200 folios; al completarse se sigue en el libro siguiente desde FOLIO 01.
export const FOLIOS_PER_ACTA_BOOK = Number.parseInt(process.env.ACTA_BOOK_FOLIOS || '', 10) > 0
  ? Number.parseInt(process.env.ACTA_BOOK_FOLIOS, 10)
  : 200;

const FOLIO_PATTERN = /^(?:libro\s*(\d+)\s*[-·,/]?\s*)?(?:folio\s*)?(\d+)$/i;

// Acepta como se viene cargando a mano: "FOLIO 01", "folio 04", "FOLIO03", "4"
// y, desde el libro 2, "LIBRO 2 - FOLIO 01". Sin libro se entiende libro 1.
export const parseActaFolio = (folio) => {
  const match = String(folio ?? '').trim().match(FOLIO_PATTERN);
  if (!match) return null;
  return { book: match[1] ? Number(match[1]) : 1, folio: Number(match[2]) };
};

export const parseFolioNumber = (folio) => parseActaFolio(folio)?.folio ?? null;

// Formato del libro: "FOLIO 04" en el libro 1, "LIBRO 2 - FOLIO 04" en los siguientes
// (así lo ya cargado en el libro 1 no cambia).
export const formatFolio = (number, book = 1) => {
  const folio = `FOLIO ${String(number).padStart(2, '0')}`;
  return book > 1 ? `LIBRO ${book} - ${folio}` : folio;
};

/**
 * Próximo folio libre: el último folio usado si todavía tiene lugar, o el siguiente
 * si ya tiene 32 pacientes. Pasado el folio 200 se sigue en el libro siguiente.
 */
export const computeNextActaFolio = (folios = []) => {
  const counts = new Map();
  folios.forEach((value) => {
    const parsed = parseActaFolio(value);
    if (!parsed) return;
    const key = (parsed.book - 1) * FOLIOS_PER_ACTA_BOOK + parsed.folio;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  if (!counts.size) return formatFolio(1);
  const last = Math.max(...counts.keys());
  const next = counts.get(last) >= PATIENTS_PER_ACTA_FOLIO ? last + 1 : last;
  const book = Math.floor((next - 1) / FOLIOS_PER_ACTA_BOOK) + 1;
  const folio = ((next - 1) % FOLIOS_PER_ACTA_BOOK) + 1;
  return formatFolio(folio, book);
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
