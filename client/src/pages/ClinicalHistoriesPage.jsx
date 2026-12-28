import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  BookCheck,
  ChevronRight,
  Clock3,
  FileText,
  Loader2,
  RefreshCcw,
  Search,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { buildClinicalHistoryPath, persistClinicalHistoryContext } from '../utils/appRoutes';
import { getCoverageLabel, isParticularCoverage } from '../utils/coverage';
import IomaAffiliateBadge from '../components/patients/IomaAffiliateBadge';
import { formatActaFolio } from '../utils/actaFolio';
import { formatPatientAge } from '../utils/patientAge';

const formatClinicalRecordNumber = (value) => {
  const numericValue = Number(value);
  if (!Number.isInteger(numericValue) || numericValue <= 0) return 'Pendiente';
  return `HC ${String(numericValue).padStart(4, '0')}`;
};

const getLocalDateInputValue = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatAgendaDateLabel = (dateString) => {
  if (!dateString) return 'fecha sin definir';
  const parsedDate = new Date(`${dateString}T12:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return dateString;
  }

  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsedDate);
};

const formatDateKey = (dateKey) => {
  const [year, month, day] = String(dateKey || '').split('-');
  return year && month && day ? `${day}/${month}/${year}` : dateKey;
};

const buildAppointmentTimesLabel = (dayAppointments = []) => (
  dayAppointments
    .map((appointment) => appointment.time)
    .filter(Boolean)
    .join(' · ')
);

// Color de cada carpeta según la cobertura: se distingue de un vistazo.
const CARD_THEMES = {
  ioma: { tab: 'from-sky-500 to-blue-600', ring: 'hover:ring-sky-300', avatar: 'from-sky-400 to-blue-600', time: 'from-sky-500 to-blue-600', soft: 'bg-sky-50 text-sky-700' },
  particular: { tab: 'from-violet-500 to-fuchsia-500', ring: 'hover:ring-violet-300', avatar: 'from-violet-400 to-fuchsia-500', time: 'from-violet-500 to-fuchsia-500', soft: 'bg-violet-50 text-violet-700' },
  other: { tab: 'from-teal-500 to-emerald-500', ring: 'hover:ring-teal-300', avatar: 'from-teal-400 to-emerald-500', time: 'from-teal-500 to-emerald-500', soft: 'bg-teal-50 text-teal-700' },
};

const getCardTheme = (patient) => {
  if (isParticularCoverage(patient.healthInsurance, patient.treatAsParticular)) return CARD_THEMES.particular;
  if (/IOMA/i.test(getCoverageLabel(patient.healthInsurance, patient.treatAsParticular) || '')) return CARD_THEMES.ioma;
  return CARD_THEMES.other;
};

const getInitials = (fullName = '') => fullName
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((word) => word[0])
  .join('')
  .toUpperCase();

// Edad y fecha de nacimiento; se omite si falta o es la fecha "desconocida" (1900).
const getBirthInfo = (birthDate) => {
  const key = String(birthDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith('1900-')) return null;
  const age = formatPatientAge(key);
  if (!age) return null;
  const [year, month, day] = key.split('-');
  return { age, date: `${day}/${month}/${year}` };
};

// Por ahora hay un solo libro de actas físico.
const ACTA_BOOK_LABEL = 'Libro 1';

export default function ClinicalHistoriesPage() {
  const navigate = useNavigate();
  const todayValue = getLocalDateInputValue();
  const [scheduledPatients, setScheduledPatients] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayValue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pendingPatients, setPendingPatients] = useState([]);
  const [showPendingOnly, setShowPendingOnly] = useState(false);
  const requestIdRef = useRef(0);

  const trimmedSearch = searchTerm.trim();
  const isSearching = trimmedSearch.length > 0;
  const dateLabel = formatAgendaDateLabel(selectedDate);
  const pendingByPatientId = new Map(pendingPatients.map((patient) => [patient.id, patient.pendingIntakes || []]));
  const visiblePatients = showPendingOnly
    ? pendingPatients
    : (isSearching ? searchResults : scheduledPatients);

  // Fichas de ingreso/reingreso sin hacer (hasta hoy, o hasta el día elegido si es posterior).
  const pendingUntil = selectedDate > todayValue ? selectedDate : todayValue;
  useEffect(() => {
    let cancelled = false;
    api.get('/patients/clinical-histories/pending-intakes', { params: { until: pendingUntil } })
      .then((response) => {
        if (!cancelled) setPendingPatients(Array.isArray(response.data?.patients) ? response.data.patients : []);
      })
      .catch(() => {
        if (!cancelled) setPendingPatients([]);
      });
    return () => { cancelled = true; };
  }, [pendingUntil]);

  const fetchPatients = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    try {
      setLoading(true);
      const response = await api.get('/patients/clinical-histories', {
        params: {
          date: selectedDate,
          ...(trimmedSearch ? { search: trimmedSearch } : {}),
        },
      });

      if (requestId !== requestIdRef.current) {
        return;
      }

      setScheduledPatients(Array.isArray(response.data?.scheduledPatients) ? response.data.scheduledPatients : []);
      setSearchResults(Array.isArray(response.data?.searchResults) ? response.data.searchResults : []);
      if (response.data?.selectedDate) {
        setSelectedDate(response.data.selectedDate);
      }
      setError(null);
    } catch {
      if (requestId !== requestIdRef.current) {
        return;
      }

      setError('No se pudieron cargar las historias clínicas');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [selectedDate, trimmedSearch]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void fetchPatients();
    }, trimmedSearch ? 250 : 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [fetchPatients, trimmedSearch]);

  const handleRenumber = async () => {
    if (!window.confirm('¿Estás seguro de que deseas renumerar todos los pacientes secuencialmente? Se asignarán números desde el 0001 según la fecha de creación.')) return;
    try {
      setLoading(true);
      await api.post('/patients/admin/renumber');
      toast.success('Pacientes renumerados correctamente');
      await fetchPatients();
    } catch {
      toast.error('Error al renumerar');
    } finally {
      setLoading(false);
    }
  };

  const handleViewHistory = (patient) => {
    persistClinicalHistoryContext({ patientId: patient.id, patientName: patient.fullName });
    navigate(buildClinicalHistoryPath(patient.fullName), {
      state: {
        patientId: patient.id,
        patientName: patient.fullName,
      },
    });
  };

  return (
    <div className="flex-1 overflow-auto bg-linear-to-br from-slate-50 via-white to-teal-50/40">
      <div className="p-4 sm:p-8">
        <div className="relative mb-8 overflow-hidden rounded-3xl bg-linear-to-br from-teal-600 via-emerald-500 to-sky-500 p-6 text-white shadow-[0_20px_40px_-20px_rgba(13,148,136,0.6)] sm:p-8">
          <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-32 h-40 w-40 rounded-full bg-white/10" />
          <div className="relative flex items-center justify-between gap-6">
            <div>
              <div className="mb-2 flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">
                  <FileText size={26} />
                </span>
                <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Historias Clínicas</h1>
              </div>
              <p className="max-w-3xl text-sm font-medium text-white/85">
                La vista principal muestra solo los pacientes con atención en la fecha elegida.
                Si necesitas editar una historia fuera de ese día, puedes buscarla en toda la base clínica.
              </p>
            </div>
            <img src="/kareh-login-logo.png" alt="" aria-hidden="true" className="hidden h-24 w-auto shrink-0 rounded-2xl bg-white/90 p-2 shadow-lg md:block" />
          </div>
        </div>

        <div className="mb-6 grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_auto]">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <label className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.24em] text-slate-500">
              <CalendarDays size={14} />
              Fecha de atención
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 font-bold text-slate-700 outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="button"
              onClick={() => setSelectedDate(todayValue)}
              disabled={selectedDate === todayValue}
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-500 transition-all hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Ir a hoy
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-4 top-3.5 text-slate-400" size={20} />
            <input
              type="text"
              placeholder="Buscar por nombre, apellido, DNI o número de HC..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 py-3 pl-12 pr-4 shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <p className="mt-2 text-xs text-slate-500">
              {isSearching
                ? 'Búsqueda global activa: se revisa toda la base clínica.'
                : `Vista diaria activa: ${dateLabel}.`}
            </p>
          </div>

          <button
            onClick={handleRenumber}
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 transition-all hover:bg-slate-200"
            title="Renumerar todas las HC desde 0001"
          >
            <RefreshCcw size={14} className={loading ? 'animate-spin' : ''} />
            Renumerar Todo
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowPendingOnly((current) => !current)}
          aria-pressed={showPendingOnly}
          className={`mb-5 flex w-full items-center justify-between gap-3 rounded-3xl border-2 px-5 py-4 text-left transition-all ${
            showPendingOnly
              ? 'border-amber-500 bg-amber-500 text-white shadow-md'
              : pendingPatients.length > 0
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
          }`}
        >
          <span className="flex items-center gap-3">
            <AlertTriangle size={20} />
            <span>
              <span className="block text-sm font-black uppercase tracking-wide">
                Fichas pendientes: {pendingPatients.length === 0
                  ? 'no hay fichas de ingreso / reingreso sin hacer'
                  : `${pendingPatients.length} paciente${pendingPatients.length === 1 ? '' : 's'} sin ficha de ingreso / reingreso`}
              </span>
              <span className="block text-[11px] font-semibold opacity-80">
                {showPendingOnly ? 'Mostrando solo fichas por completar. Tocá para volver.' : 'Tocá para ver solo las fichas por completar (últimos 90 días).'}
              </span>
            </span>
          </span>
          <span className="shrink-0 rounded-2xl bg-white/80 px-3 py-1 text-xl font-black text-amber-700">{pendingPatients.length}</span>
        </button>

        <div className="mb-5 rounded-3xl border border-teal-100 bg-white/90 px-5 py-4 shadow-sm backdrop-blur">
          <p className="text-[11px] font-black uppercase tracking-[0.28em] text-slate-400">
            {showPendingOnly ? 'Por completar' : (isSearching ? 'Resultados globales' : 'Pacientes del día')}
          </p>
          <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-2xl font-black text-slate-900">
                {showPendingOnly ? 'Fichas de ingreso / reingreso sin hacer' : (isSearching ? `Búsqueda: "${trimmedSearch}"` : dateLabel)}
              </h2>
              <p className="text-sm text-slate-500">
                {showPendingOnly
                  ? 'Abrí cada paciente y tocá el botón del ingreso que falta: la ficha se crea con la fecha y el diagnóstico del turno.'
                  : isSearching
                    ? 'Usa esta búsqueda para abrir historias clínicas fuera del día seleccionado.'
                    : 'Ordenados según el horario de atención para que la carga diaria no se vuelva caótica.'}
              </p>
            </div>
            <div className="rounded-2xl bg-linear-to-br from-teal-500 to-emerald-500 px-5 py-2 text-right text-white shadow-md">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/80">Pacientes visibles</p>
              <p className="text-3xl font-black">{visiblePatients.length}</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="animate-spin text-teal-500" size={40} />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 italic text-red-800">
            {error}
          </div>
        ) : visiblePatients.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
            <p className="text-lg font-black text-slate-700">
              {isSearching ? 'No se encontraron historias clínicas.' : 'No hay pacientes para esta fecha.'}
            </p>
            <p className="mt-2 text-sm text-slate-500">
              {isSearching
                ? 'Prueba con otro nombre, DNI o número de HC.'
                : 'Cuando haya turnos activos en ese día, aparecerán aquí ordenados por horario.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
            {visiblePatients.map((patient) => {
              const appointmentTimesLabel = buildAppointmentTimesLabel(patient.dayAppointments);
              const hasAppointmentsOnSelectedDate = Array.isArray(patient.dayAppointments) && patient.dayAppointments.length > 0;
              const pendingIntakes = pendingByPatientId.get(patient.id) || [];
              const theme = getCardTheme(patient);

              return (
                <div
                  key={patient.id}
                  onClick={() => handleViewHistory(patient)}
                  className="group relative cursor-pointer pt-4 transition-transform duration-200 hover:-translate-y-1"
                >
                  {/* Pestaña de carpeta con el número de HC */}
                  <span className={`absolute left-5 top-0 z-10 rounded-t-xl bg-linear-to-r ${theme.tab} px-4 py-1.5 text-[11px] font-black uppercase tracking-[0.22em] text-white shadow-sm`}>
                    {formatClinicalRecordNumber(patient.clinicalRecordNumber)}
                  </span>
                  <div className={`relative h-full overflow-hidden rounded-2xl rounded-tl-none border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_28px_-14px_rgba(15,23,42,0.18)] ring-2 ring-transparent transition-all group-hover:shadow-[0_18px_40px_-16px_rgba(15,23,42,0.28)] ${theme.ring} sm:p-6`}>
                  <div className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${theme.tab}`} />
                  {/* Marca de Kareh en la esquina */}
                  <img src="/kareh-login-logo.png" alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-3 -right-3 h-20 w-auto opacity-[0.07] transition-opacity group-hover:opacity-15" />
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br ${theme.avatar} text-base font-black text-white shadow-md`}>
                        {getInitials(patient.fullName)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-black uppercase text-slate-900">
                          {patient.fullName}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs text-slate-500">DNI: {patient.dni}</p>
                        {getBirthInfo(patient.birthDate) && (
                          <p className="mt-0.5 text-xs font-semibold text-slate-500">
                            <span className="font-black text-slate-700">{getBirthInfo(patient.birthDate).age}</span>
                            {' · '}Nac. {getBirthInfo(patient.birthDate).date}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${theme.soft} transition-transform group-hover:translate-x-0.5`}>
                      <ChevronRight size={18} />
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">Tel: {patient.phone || '---'}</span>
                    <span className={`rounded-full px-3 py-1 ${theme.soft}`}>
                      OS: {getCoverageLabel(patient.healthInsurance, patient.treatAsParticular)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 ${patient.actaBookFolio ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'}`}
                      title="Libro de actas"
                    >
                      <BookCheck size={12} />
                      {patient.actaBookFolio
                        ? `${ACTA_BOOK_LABEL} · ${formatActaFolio(patient.actaBookFolio)}`
                        : 'Libro: pendiente'}
                    </span>
                    <IomaAffiliateBadge patient={patient} />
                  </div>

                  {pendingIntakes.length > 0 && (
                    <div className="mt-4 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3">
                      <p className="flex items-center gap-2 text-[11px] font-black uppercase text-amber-800">
                        <AlertTriangle size={14} /> Falta ficha
                      </p>
                      <ul className="mt-1 space-y-0.5">
                        {pendingIntakes.map((intake) => (
                          <li key={intake.cycleNumber} className="text-[11px] font-bold text-amber-900">
                            {intake.label} del {formatDateKey(intake.dateKey)}
                            {intake.diagnosis ? ` · ${intake.diagnosis}` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!showPendingOnly && (
                  <div className={`mt-4 rounded-2xl px-4 py-3 ${hasAppointmentsOnSelectedDate ? `bg-linear-to-r ${theme.time} text-white shadow-md` : 'border border-slate-200 bg-slate-50'}`}>
                    {hasAppointmentsOnSelectedDate ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-lg font-black">
                          <Clock3 size={18} />
                          <span>{appointmentTimesLabel}</span>
                        </div>
                        <p className="text-right text-[10px] font-black uppercase tracking-[0.18em] text-white/85">
                          {patient.appointmentCount === 1 ? '1 turno en esta fecha' : `${patient.appointmentCount} turnos en esta fecha`}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                        Resultado global fuera del día seleccionado
                      </p>
                    )}
                  </div>
                  )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

