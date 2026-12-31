import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Edit2,
  FileText,
  Loader2,
  MapPin,
  Phone,
  Search,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { MedicalAlertTooltip } from '../components/Tooltip';
import IomaAffiliateBadge from '../components/patients/IomaAffiliateBadge';
import { useConfirmModal } from '../hooks/useConfirmModal';
import { showErrorToast, showSuccessToast } from '../components/toastHelpers';
import DocumentUploadField from '../components/DocumentUploadField';
import ActaBookToggle from '../components/patients/ActaBookToggle';
import { buildClinicalHistoryPath, persistClinicalHistoryContext } from '../utils/appRoutes';
import { getCoverageLabel } from '../utils/coverage';
import { parseActaFolio } from '../utils/actaFolio';
import { getAuthenticatedFileUrl } from '../services/fileUrl';
import { getStoredUser } from '../services/session';
import { isAdmin } from '../utils/roles';
import AddressAutocomplete from '../components/patients/AddressAutocomplete';
import { SEX_OPTIONS, getBirthInfo, getCoverageTheme, getInitials, getSexLabel } from '../utils/patientDisplay';
import PatientIdentityBadges from '../components/patients/PatientIdentityBadges';

const UNKNOWN_BIRTHDATE = '1900-01-01';

const ACTA_BOOK_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'pending', label: 'Pendientes de libro' },
  { id: 'recorded', label: 'Ya en libro' },
];

const matchesActaBookFilter = (patient, filter) => {
  if (filter === 'pending') return !patient.actaBookRecordedAt;
  if (filter === 'recorded') return Boolean(patient.actaBookRecordedAt);
  return true;
};
const MAX_UPLOAD_MB = Number(import.meta.env.VITE_UPLOAD_MAX_MB || 25);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const EMPTY_FORM = {
  fullName: '',
  dni: '',
  phone: '',
  email: '',
  address: '',
  locality: '',
  birthDate: '',
  sex: '',
  healthInsurance: '',
  obraSocialId: '',
  treatAsParticular: false,
  affiliateNumber: '',
  emergencyPhone: '',
  medicalHistory: '',
  hasCancer: false,
  hasMarcapasos: false,
  usesEA: false,
  isIU: false,
  medicalNotes: '',
  dniImageUrl: '',
  dniBackImageUrl: '',
  insuranceCardImageUrl: '',
  insuranceCardBackImageUrl: '',
  cudCredentialUrl: '',
  cudNumber: '',
};

const PATIENT_DOCUMENTS = [
  { field: 'dniImageUrl', label: 'DNI frente', tone: 'bg-slate-100 text-slate-600' },
  { field: 'dniBackImageUrl', label: 'DNI dorso', tone: 'bg-slate-100 text-slate-600' },
  { field: 'insuranceCardImageUrl', label: 'Credencial frente', tone: 'bg-teal-100 text-teal-700' },
  { field: 'insuranceCardBackImageUrl', label: 'Credencial dorso', tone: 'bg-teal-100 text-teal-700' },
  { field: 'cudCredentialUrl', label: 'Credencial CUD', tone: 'bg-blue-100 text-blue-700' },
];

const isUnknownBirthDate = (birthDate) => {
  if (!birthDate) return true;
  const dateString = birthDate.includes('T') ? birthDate.split('T')[0] : birthDate;
  return dateString <= UNKNOWN_BIRTHDATE;
};

const formatBirthDateForInput = (birthDate) => (
  birthDate && !isUnknownBirthDate(birthDate) ? birthDate.split('T')[0] : ''
);

const patientNameCollator = new Intl.Collator('es', {
  sensitivity: 'base',
  numeric: true,
});

const sortPatientsAlphabetically = (items) => [...items].sort((a, b) => {
  const nameA = String(a.fullName || '').trim();
  const nameB = String(b.fullName || '').trim();
  const nameComparison = patientNameCollator.compare(nameA, nameB);

  if (nameComparison !== 0) return nameComparison;
  return patientNameCollator.compare(String(a.dni || ''), String(b.dni || ''));
});

const renderPatientBadges = (patient) => (
  <div className="flex gap-1">
    {patient.hasCancer && <MedicalAlertTooltip icon={AlertCircle} alert="oncologico" />}
    {patient.hasMarcapasos && <MedicalAlertTooltip icon={Activity} alert="marcapasos" />}
    {patient.usesEA && <MedicalAlertTooltip icon={Zap} alert="ea" />}
    {patient.isIU && <span className="inline-flex items-center justify-center rounded-full bg-orange-100 p-1 text-orange-600" title="Tratamiento IU">💧</span>}
  </div>
);

export default function PatientsPage() {
  const navigate = useNavigate();
  // Eliminar pacientes es solo para administración (la API también lo exige).
  const canDeletePatients = isAdmin(getStoredUser().role);
  const { ConfirmModalComponent, openModal } = useConfirmModal();
  const [patients, setPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [actaBookFilter, setActaBookFilter] = useState('all');
  const [bookFilter, setBookFilter] = useState('');
  const [folioFilter, setFolioFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [isNewPatient, setIsNewPatient] = useState(false);
  const [savingPatient, setSavingPatient] = useState(false);
  const [uploadingField, setUploadingField] = useState('');
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [obrasSociales, setObrasSociales] = useState([]);

  const fetchPatients = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get('/patients/all');
      setPatients(sortPatientsAlphabetically(response.data || []));
    } catch {
      return;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchObrasSociales = useCallback(async () => {
    try {
      const response = await api.get('/obras-sociales', {
        params: { includeInactive: '1', includeArchived: '1' },
      });
      setObrasSociales(response.data || []);
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    fetchPatients();
    fetchObrasSociales();
  }, [fetchPatients, fetchObrasSociales]);

  const selectedObraSocial = useMemo(() => {
    if (formData.obraSocialId) {
      return obrasSociales.find((obraSocial) => obraSocial.id === formData.obraSocialId) || null;
    }

    return obrasSociales.find((obraSocial) => obraSocial.nombreOs === formData.healthInsurance) || null;
  }, [formData.healthInsurance, formData.obraSocialId, obrasSociales]);

  const actaBookCounts = useMemo(() => {
    const recorded = patients.filter((patient) => patient.actaBookRecordedAt).length;
    return { all: patients.length, recorded, pending: patients.length - recorded };
  }, [patients]);

  // Libros y folios presentes (para filtrar por libro de actas físico).
  const actaBookIndex = useMemo(() => {
    const books = new Map();
    patients.forEach((patient) => {
      const parsed = patient.actaBookRecordedAt ? parseActaFolio(patient.actaBookFolio) : null;
      if (!parsed) return;
      if (!books.has(parsed.book)) books.set(parsed.book, new Map());
      const folios = books.get(parsed.book);
      folios.set(parsed.folio, (folios.get(parsed.folio) || 0) + 1);
    });
    return books;
  }, [patients]);
  const bookOptions = [...actaBookIndex.keys()].sort((a, b) => a - b);
  const folioOptions = bookFilter
    ? [...(actaBookIndex.get(Number(bookFilter))?.entries() || [])].sort((a, b) => a[0] - b[0])
    : [];

  const filteredPatients = useMemo(() => {
    const normalizedTerm = searchTerm.trim().toLowerCase();
    const byActaBook = patients.filter((patient) => {
      if (!matchesActaBookFilter(patient, actaBookFilter)) return false;
      if (!bookFilter) return true;
      const parsed = patient.actaBookRecordedAt ? parseActaFolio(patient.actaBookFolio) : null;
      if (!parsed || parsed.book !== Number(bookFilter)) return false;
      return !folioFilter || parsed.folio === Number(folioFilter);
    });
    if (!normalizedTerm) return sortPatientsAlphabetically(byActaBook);

    return sortPatientsAlphabetically(
      byActaBook.filter((patient) => (
        patient.fullName?.toLowerCase().includes(normalizedTerm)
        || patient.dni?.includes(searchTerm)
        || patient.healthInsurance?.toLowerCase().includes(normalizedTerm)
        || getCoverageLabel(patient.healthInsurance, patient.treatAsParticular).toLowerCase().includes(normalizedTerm)
      ))
    );
  }, [patients, searchTerm, actaBookFilter, bookFilter, folioFilter]);

  const openCreateModal = () => {
    setIsNewPatient(true);
    setSelectedPatient(null);
    setFormData(EMPTY_FORM);
    setShowModal(true);
  };

  const openEditModal = (patient) => {
    setIsNewPatient(false);
    setSelectedPatient(patient);
    setFormData({
      ...EMPTY_FORM,
      ...patient,
      obraSocialId: patient.obraSocialId || '',
      birthDate: formatBirthDateForInput(patient.birthDate),
      sex: patient.sex || '',
      locality: patient.locality || '',
      emergencyPhone: patient.emergencyPhone || '',
      medicalHistory: patient.medicalHistory || '',
      medicalNotes: patient.medicalNotes || '',
      dniImageUrl: patient.dniImageUrl || '',
      dniBackImageUrl: patient.dniBackImageUrl || '',
      insuranceCardImageUrl: patient.insuranceCardImageUrl || '',
      insuranceCardBackImageUrl: patient.insuranceCardBackImageUrl || '',
      cudCredentialUrl: patient.cudCredentialUrl || '',
      cudNumber: patient.cudNumber || '',
      isIU: patient.isIU || false,
    });
    setShowModal(true);
  };

  const handleInputChange = (event) => {
    const { name, value, type, checked } = event.target;
    setFormData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const patchPatientField = async (field, value) => {
    if (!selectedPatient?.id) return;
    await api.patch(`/patients/${selectedPatient.id}`, { [field]: value });
    setFormData((prev) => ({ ...prev, [field]: value || '' }));
    setSelectedPatient((prev) => (prev ? { ...prev, [field]: value || '' } : prev));
  };

  const handleUploadDocument = async (field, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (isNewPatient || !selectedPatient?.id) {
      alert('Primero guarda el paciente para poder adjuntar documentación.');
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      alert(`Archivo demasiado grande. Máximo ${MAX_UPLOAD_MB}MB.`);
      return;
    }

    try {
      setUploadingField(field);
      const payload = new FormData();
      payload.append('file', file);
      payload.append('patientId', selectedPatient.id);
      payload.append('scope', 'patient-documents');

      const response = await api.post('/uploads', payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      await patchPatientField(field, response.data?.url || '');
    } catch (error) {
      alert(error?.response?.data?.message || 'No se pudo subir el archivo.');
    } finally {
      setUploadingField('');
    }
  };

  const handleRemoveDocument = async (field) => {
    if (isNewPatient || !selectedPatient?.id) return;
    const confirmed = window.confirm('¿Quieres quitar este archivo de la ficha del paciente?');
    if (!confirmed) return;

    try {
      setUploadingField(field);
      await patchPatientField(field, null);
    } catch (error) {
      alert(error?.response?.data?.message || 'No se pudo quitar el archivo.');
    } finally {
      setUploadingField('');
    }
  };

  const savePatient = async (event) => {
    event.preventDefault();

    try {
      setSavingPatient(true);
      if (isNewPatient) {
        await api.post('/patients', formData);
      } else {
        await api.put(`/patients/${selectedPatient.id}`, formData);
      }
      await fetchPatients();
      setShowModal(false);
    } catch (error) {
      alert(`Error al guardar: ${error.response?.data?.message || error.message}`);
    } finally {
      setSavingPatient(false);
    }
  };

  const patientsWithoutSex = patients.filter((patient) => !patient.sex).length;

  // Completa Mujer/Hombre según el nombre de pila (no pisa lo ya cargado).
  const completeMissingSex = async () => {
    try {
      const { data: preview } = await api.post('/patients/admin/infer-sex', null, { params: { dryRun: true } });
      const unresolvedText = preview.unresolved.length > 0
        ? ` ${preview.unresolved.length} no se pudieron deducir y quedan para cargar a mano: ${preview.unresolved.slice(0, 5).join(', ')}${preview.unresolved.length > 5 ? '…' : ''}.`
        : '';
      openModal({
        title: 'Completar sexo de los pacientes',
        message: `Se cargará el sexo según el nombre: ${preview.female} mujeres y ${preview.male} hombres.${unresolvedText} Después se puede corregir cualquiera desde Editar. ¿Continuar?`,
        confirmText: 'Completar',
        icon: Users,
        onConfirm: async () => {
          try {
            const { data } = await api.post('/patients/admin/infer-sex');
            await fetchPatients();
            showSuccessToast(`Sexo cargado en ${data.applied} pacientes.`);
          } catch (error) {
            showErrorToast(error?.friendlyMessage || 'No se pudo completar el sexo.');
          }
        },
      });
    } catch (error) {
      showErrorToast(error?.friendlyMessage || 'No se pudo revisar el sexo de los pacientes.');
    }
  };

  const deletePatient = (id) => {
    openModal({
      title: 'Eliminar paciente',
      message: 'Esta acción quitará el paciente de la base clínica. ¿Deseas continuar?',
      confirmText: 'Eliminar',
      danger: true,
      icon: Trash2,
      onConfirm: async () => {
        try {
          await api.delete(`/patients/${id}`);
          setPatients((prev) => prev.filter((item) => item.id !== id));
        } catch {
          alert('Error al eliminar');
        }
      },
    });
  };

  const updatePatientInList = (patientId, changes) => {
    setPatients((prev) => prev.map((item) => (item.id === patientId ? { ...item, ...changes } : item)));
  };

  const confirmActaBookUnmark = (patient) => (unmark) => {
    openModal({
      title: 'Quitar del libro de actas',
      message: `${patient.fullName} volverá a figurar como pendiente de pasar al libro. ¿Continuar?`,
      confirmText: 'Quitar marca',
      icon: BookOpen,
      onConfirm: unmark,
    });
  };

  const renderActaBookToggle = (patient, compact = false) => (
    <ActaBookToggle
      key={`${patient.id}-${patient.actaBookFolio || ''}`}
      patient={patient}
      compact={compact}
      onChange={(changes) => updatePatientInList(patient.id, changes)}
      onRequestUnmark={confirmActaBookUnmark(patient)}
    />
  );

  const openClinicalHistory = (patient) => {
    persistClinicalHistoryContext({ patientId: patient.id, patientName: patient.fullName });
    navigate(buildClinicalHistoryPath(patient.fullName), {
      state: {
        patientId: patient.id,
        patientName: patient.fullName,
      },
    });
  };

  const renderPatientDocuments = (patient) => {
    const documents = PATIENT_DOCUMENTS.filter((document) => patient[document.field]);

    if (!documents.length) {
      return <span className="text-xs font-semibold text-slate-500">Sin archivos</span>;
    }

    return documents.map((document) => (
      <a
        key={document.field}
                            href={getAuthenticatedFileUrl(patient[document.field])}
        target="_blank"
        rel="noreferrer"
        className={`rounded-full px-3 py-1 text-xs font-black uppercase tracking-[0.18em] ${document.tone}`}
      >
        {document.label}
      </a>
    ));
  };

  return (
    <div className="flex-1 overflow-auto bg-linear-to-br from-slate-50 via-white to-teal-50/40 p-4 sm:p-8">
      <div className="relative mb-6 overflow-hidden rounded-3xl bg-linear-to-br from-teal-600 via-emerald-500 to-sky-500 p-6 text-white shadow-[0_20px_40px_-20px_rgba(13,148,136,0.6)] max-lg:pt-20 sm:mb-8 sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-16 right-40 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <img src="/kareh-login-logo.png" alt="" aria-hidden="true" className="hidden h-16 w-auto shrink-0 rounded-2xl bg-white/90 p-1.5 shadow-lg sm:block" />
            <div className="min-w-0">
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Pacientes</h1>
              <p className="text-sm font-medium text-white/85">Gestión clínica, contacto y documentación respaldatoria.</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            {canDeletePatients && patientsWithoutSex > 0 && (
              <button
                type="button"
                onClick={completeMissingSex}
                className="w-full rounded-2xl border border-white/60 bg-white/15 px-5 py-3 text-sm font-black text-white backdrop-blur transition hover:bg-white/25 sm:w-auto"
              >
                Completar sexo ({patientsWithoutSex})
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="w-full rounded-2xl bg-white px-6 py-3 text-sm font-black text-teal-700 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl sm:w-auto"
            >
              + Nuevo Paciente
            </button>
          </div>
        </div>
      </div>

      <div className="relative mb-6">
        <Search className="absolute left-4 top-3 text-slate-500" size={20} />
        <input
          type="text"
          placeholder="Buscar por nombre, DNI u obra social..."
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-12 pr-4 shadow-sm outline-none focus:ring-2 focus:ring-teal-500"
        />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por libro de actas">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-black uppercase text-slate-500">
          <BookOpen size={14} /> Libro de actas
        </span>
        {ACTA_BOOK_FILTERS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setActaBookFilter(option.id)}
            aria-pressed={actaBookFilter === option.id}
            className={`min-h-9 rounded-full px-4 py-1.5 text-xs font-black transition ${actaBookFilter === option.id ? 'bg-linear-to-r from-teal-500 to-emerald-500 text-white shadow-md' : 'border border-slate-200 bg-white text-slate-600 hover:border-teal-300'}`}
          >
            {option.label} ({actaBookCounts[option.id]})
          </button>
        ))}
        <select
          aria-label="Filtrar por libro"
          value={bookFilter}
          onChange={(e) => { setBookFilter(e.target.value); setFolioFilter(''); }}
          className="min-h-9 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-teal-400"
        >
          <option value="">Todos los libros</option>
          {bookOptions.map((book) => (
            <option key={book} value={book}>Libro {book}</option>
          ))}
        </select>
        {bookFilter && (
          <select
            aria-label="Filtrar por folio"
            value={folioFilter}
            onChange={(e) => setFolioFilter(e.target.value)}
            className="min-h-9 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-teal-400"
          >
            <option value="">Todos los folios</option>
            {folioOptions.map(([folio, count]) => (
              <option key={folio} value={folio}>FOLIO {String(folio).padStart(2, '0')} ({count}/32)</option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="animate-spin" size={32} />
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05),0_12px_32px_-16px_rgba(15,23,42,0.18)] lg:block">
            <table className="w-full text-left">
              <thead className="bg-linear-to-r from-slate-50 to-teal-50/60 text-xs font-black uppercase tracking-[0.14em] text-slate-600">
                <tr>
                  <th className="min-w-72 px-5 py-4">Paciente</th>
                  <th className="px-5 py-4">Alertas</th>
                  <th className="px-5 py-4">Contacto</th>
                  <th className="px-5 py-4">Obra Social</th>
                  <th className="px-5 py-4">Documentos</th>
                  <th className="px-5 py-4">Libro de actas</th>
                  <th className="px-5 py-4 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredPatients.map((patient) => {
                  const theme = getCoverageTheme(patient);
                  const birth = getBirthInfo(patient.birthDate);
                  return (
                  <tr key={patient.id} className="group transition-colors hover:bg-teal-50/40">
                    <td className="relative px-5 py-4">
                      <span className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${theme.bar}`} />
                      <div className="flex items-center gap-3">
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br ${theme.avatar} text-sm font-black text-white shadow-md`}>
                          {getInitials(patient.fullName)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-black uppercase text-slate-800">{patient.fullName}</p>
                          <p className="font-mono text-xs text-slate-600">DNI {patient.dni}</p>
                          {birth && (
                            <p className="text-xs font-semibold text-slate-600">
                              <span className="font-black text-slate-700">{birth.age}</span>{getSexLabel(patient.sex) ? ` · ${getSexLabel(patient.sex)}` : ''} · Nac. {birth.date}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">{renderPatientBadges(patient)}</td>
                    <td className="max-w-56 px-5 py-4 text-xs font-semibold text-slate-600">
                      <p className="flex items-start gap-1.5"><MapPin size={13} className="mt-0.5 shrink-0 text-slate-500" /><span>{[patient.address, patient.locality].filter(Boolean).join(' · ') || 'Sin domicilio'}</span></p>
                      <p className="mt-1 flex items-center gap-1.5"><Phone size={13} className="shrink-0 text-slate-500" />{patient.phone || 'Sin teléfono'}</p>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex rounded-full px-3 py-1 text-xs font-black uppercase ${theme.soft}`}>
                        {getCoverageLabel(patient.healthInsurance, patient.treatAsParticular)}
                      </span>
                      <IomaAffiliateBadge patient={patient} className="mt-1 block" />
                      <PatientIdentityBadges patient={patient} className="mt-1.5" />
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        {renderPatientDocuments(patient)}
                      </div>
                    </td>
                    <td className="px-5 py-4">{renderActaBookToggle(patient)}</td>
                    <td className="px-5 py-4">
                      <div className="flex justify-center gap-1.5">
                        <button type="button" onClick={() => openClinicalHistory(patient)} className="rounded-xl bg-teal-50 p-2 text-teal-700 transition hover:bg-teal-100" aria-label="Historia clínica">
                          <FileText size={17} />
                        </button>
                        <button type="button" onClick={() => openEditModal(patient)} className="rounded-xl bg-sky-50 p-2 text-sky-700 transition hover:bg-sky-100" aria-label="Editar paciente">
                          <Edit2 size={17} />
                        </button>
                        {canDeletePatients && (
                          <button type="button" onClick={() => deletePatient(patient.id)} className="rounded-xl bg-rose-50 p-2 text-rose-600 transition hover:bg-rose-100" aria-label="Eliminar paciente">
                            <Trash2 size={17} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-4 lg:hidden">
            {filteredPatients.map((patient) => {
              const theme = getCoverageTheme(patient);
              const birth = getBirthInfo(patient.birthDate);
              return (
              <article key={patient.id} className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-4 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.2)]">
                <div className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${theme.tab}`} />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br ${theme.avatar} text-base font-black text-white shadow-md`}>
                      {getInitials(patient.fullName)}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-base font-black uppercase text-slate-800">{patient.fullName}</h2>
                      <p className="font-mono text-xs text-slate-600">DNI {patient.dni}</p>
                      {birth && (
                        <p className="text-xs font-semibold text-slate-600">
                          <span className="font-black text-slate-700">{birth.age}</span>{getSexLabel(patient.sex) ? ` · ${getSexLabel(patient.sex)}` : ''} · Nac. {birth.date}
                        </p>
                      )}
                      <span className={`mt-1.5 inline-flex rounded-full px-3 py-1 text-xs font-black uppercase ${theme.soft}`}>
                        {getCoverageLabel(patient.healthInsurance, patient.treatAsParticular)}
                      </span>
                      <IomaAffiliateBadge patient={patient} className="mt-1 block" />
                      <PatientIdentityBadges patient={patient} className="mt-1.5" />
                    </div>
                  </div>
                  {renderPatientBadges(patient)}
                </div>

                <div className="mt-3 space-y-1 rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
                  <p className="flex items-start gap-1.5"><MapPin size={13} className="mt-0.5 shrink-0 text-slate-500" /><span>{[patient.address, patient.locality].filter(Boolean).join(' · ') || 'Sin domicilio'}</span></p>
                  <p className="flex items-center gap-1.5"><Phone size={13} className="shrink-0 text-slate-500" />{patient.phone || 'Sin teléfono'}</p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {renderPatientDocuments(patient)}
                </div>

                <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2">
                  {renderActaBookToggle(patient, true)}
                </div>

                <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button type="button" onClick={() => openClinicalHistory(patient)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-black uppercase text-teal-600">
                    Historia
                  </button>
                  <button type="button" onClick={() => openEditModal(patient)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-black uppercase text-blue-600">
                    Editar
                  </button>
                  {canDeletePatients && (
                    <button type="button" onClick={() => deletePatient(patient.id)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-black uppercase text-red-600">
                      Borrar
                    </button>
                  )}
                </div>
              </article>
              );
            })}
          </div>
        </>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={savePatient}
            className="max-h-[calc(100dvh-2rem)] w-full max-w-6xl overflow-y-auto overscroll-contain rounded-4xl bg-white p-4 shadow-xl sm:p-7"
          >
            <div className="mb-6 flex flex-col gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-2xl font-black text-slate-800">{isNewPatient ? 'Nuevo Paciente' : 'Editar Paciente'}</h2>
                <p className="text-sm text-slate-600">Ficha clínica organizada con contacto, alertas y documentos.</p>
              </div>
              {!isNewPatient && (
                <p className="w-fit rounded-full bg-slate-100 px-4 py-2 text-xs font-black uppercase tracking-[0.2em] text-slate-600">
                  ficha activa
                </p>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
              <div className="space-y-6">
                <section className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-lg font-black text-slate-800">Datos personales</h3>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Identidad y contacto</p>

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="md:col-span-2">
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Nombre completo</label>
                      <input
                        type="text"
                        name="fullName"
                        value={formData.fullName}
                        onChange={handleInputChange}
                        required
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">DNI</label>
                      <input
                        type="text"
                        name="dni"
                        value={formData.dni}
                        onChange={handleInputChange}
                        required
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Teléfono</label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleInputChange}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Email</label>
                      <input
                        type="email"
                        name="email"
                        value={formData.email || ''}
                        onChange={handleInputChange}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Fecha de nacimiento</label>
                      <input
                        type="date"
                        name="birthDate"
                        value={formData.birthDate}
                        onChange={handleInputChange}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Sexo</label>
                      <select
                        name="sex"
                        value={formData.sex || ''}
                        onChange={handleInputChange}
                        aria-label="Sexo"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      >
                        <option value="">Sin indicar</option>
                        {SEX_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </div>

                    <AddressAutocomplete
                      className="md:col-span-2"
                      address={formData.address || ''}
                      locality={formData.locality || ''}
                      onChange={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
                      labelClassName="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500"
                      inputClassName="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                    />
                  </div>
                </section>

                <section className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-lg font-black text-slate-800">Cobertura y antecedentes</h3>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Información clínica y administrativa</p>

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Obra social</label>
                      <select
                        name="obraSocialId"
                        value={formData.obraSocialId || ''}
                        onChange={(event) => {
                          const obraSocialId = event.target.value;
                          const obraSocial = obrasSociales.find((item) => item.id === obraSocialId) || null;
                          setFormData((prev) => ({
                            ...prev,
                            obraSocialId,
                            healthInsurance: obraSocial?.nombreOs || '',
                          }));
                        }}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      >
                        <option value="">Seleccionar obra social</option>
                        {obrasSociales
                          .filter((obraSocial) => obraSocial.isActive || obraSocial.id === formData.obraSocialId)
                          .map((obraSocial) => (
                            <option key={obraSocial.id} value={obraSocial.id}>
                              {obraSocial.nombreOs}{obraSocial.isActive ? '' : ' · INACTIVA'}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Número de afiliado</label>
                      <input
                        type="text"
                        name="affiliateNumber"
                        value={formData.affiliateNumber || ''}
                        onChange={handleInputChange}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                      <IomaAffiliateBadge
                        variant="hint"
                        patient={{ ...formData, obraSocial: obrasSociales.find((item) => item.id === formData.obraSocialId) || null }}
                      />
                    </div>

                    <div className="md:col-span-2 rounded-[1.6rem] border border-slate-200 bg-slate-50 px-4 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="mb-1 text-xs font-black uppercase tracking-[0.22em] text-slate-500">Tratamiento particular</div>
                          <div className="text-sm font-semibold text-slate-600">
                            {formData.treatAsParticular
                              ? `Se mostrará como ${getCoverageLabel(formData.healthInsurance, true)}`
                              : 'Usa la cobertura cargada'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, treatAsParticular: !prev.treatAsParticular }))}
                          className={`rounded-2xl px-4 py-2 text-xs font-black uppercase tracking-widest transition-all ${
                            formData.treatAsParticular
                              ? 'bg-blue-600 text-white shadow-md hover:bg-blue-700'
                              : 'bg-white text-slate-600 border border-slate-200 hover:border-blue-300 hover:text-blue-700'
                          }`}
                        >
                          {formData.treatAsParticular ? 'Activo' : 'Desactivado'}
                        </button>
                      </div>
                    </div>

                    {selectedObraSocial && selectedObraSocial.isActive === false && (
                      <div className="md:col-span-2 rounded-[1.6rem] border border-amber-200 bg-amber-50 px-4 py-4 text-sm font-bold text-amber-800">
                        Esta obra social se encuentra INACTIVA. Contacte al administrador.
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Teléfono de emergencia</label>
                      <input
                        type="tel"
                        name="emergencyPhone"
                        value={formData.emergencyPhone || ''}
                        onChange={handleInputChange}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Enfermedad o antecedente</label>
                      <input
                        type="text"
                        name="medicalHistory"
                        value={formData.medicalHistory || ''}
                        onChange={handleInputChange}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                      />
                    </div>
                  </div>
                </section>

                <section className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-lg font-black text-slate-800">Alertas médicas</h3>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Seguimiento rápido</p>

                  <div className="mt-4 rounded-3xl bg-red-50 p-4">
                    <p className="mb-3 text-xs font-black uppercase tracking-[0.24em] text-red-400">Alertas médicas</p>
                    <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" name="hasCancer" checked={formData.hasCancer} onChange={handleInputChange} />
                        Oncológico
                      </label>
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" name="hasMarcapasos" checked={formData.hasMarcapasos} onChange={handleInputChange} />
                        Marcapasos
                      </label>
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" name="usesEA" checked={formData.usesEA} onChange={handleInputChange} />
                        Usa EA
                      </label>
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" name="isIU" checked={formData.isIU} onChange={handleInputChange} />
                        Tratamiento IU
                      </label>
                    </div>
                  </div>

                </section>
              </div>

              <div className="space-y-4">
                <section className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-lg font-black text-slate-800">Documentación del paciente</h3>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Abrir, descargar, quitar o actualizar</p>

                  <div className="mt-4 space-y-4">
                    {PATIENT_DOCUMENTS.map((document) => (
                      <DocumentUploadField
                        key={document.field}
                        label={document.label}
                        field={document.field}
                        value={formData[document.field]}
                        onUpload={handleUploadDocument}
                        onRemove={handleRemoveDocument}
                        uploading={uploadingField === document.field}
                        disabled={isNewPatient}
                      />
                    ))}
                  </div>

                  <div className="mt-4">
                    <label className="mb-1 block text-xs font-black uppercase tracking-[0.22em] text-slate-500">Número de CUD</label>
                    <input
                      type="text"
                      name="cudNumber"
                      value={formData.cudNumber || ''}
                      onChange={handleInputChange}
                      placeholder="Opcional"
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-semibold outline-none transition focus:ring-2 ring-teal-500"
                    />
                  </div>

                  {isNewPatient && (
                    <div className="mt-4 rounded-3xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-slate-600">
                      Guarda primero la ficha para habilitar la subida y actualización de documentos.
                    </div>
                  )}
                </section>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex-1 min-h-11 rounded-2xl border border-slate-200 p-3 font-black text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPatient}
                className="flex-1 min-h-11 rounded-2xl bg-teal-600 p-3 font-black text-white"
              >
                {savingPatient ? 'Guardando...' : 'Guardar paciente'}
              </button>
            </div>
          </form>
        </div>
      )}

      {ConfirmModalComponent}
    </div>
  );
}
