import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { format, startOfWeek, startOfMonth, endOfMonth, addDays, addWeeks, addMonths, subWeeks, subMonths, isValid, isSameDay, isToday, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Loader2, UserRound, CalendarClock, CalendarDays, Clock } from 'lucide-react';
import WeeklyCalendarGrid from '../components/agenda/WeeklyCalendarGrid';
import MonthlyCalendarGrid from '../components/agenda/MonthlyCalendarGrid';
import { buildAppointmentDailyPresentation } from '../components/agenda/appointmentVisuals.jsx';
import MonthDayAppointmentsModal from '../components/agenda/MonthDayAppointmentsModal';
import SlotTimersPanel from '../components/agenda/SlotTimersPanel';
import AppointmentModal from '../components/AppointmentModal';
import IomaAffiliateBadge from '../components/patients/IomaAffiliateBadge';
import api from '../services/api'; 
import toast from 'react-hot-toast';

const isMobileAgendaViewport = () => {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 767px)').matches;
};

const DEFAULT_AGENDA_CONFIG = {
  slotDuration: 30,
  capacityPerSlot: 5,
  timerDurationMinutes: 25,
  timerDurations: [],
};

const VIEW_MODE = {
  day: 'day',
  week: 'week',
  month: 'month',
};

const VIEW_OPTIONS = [
  { mode: VIEW_MODE.day, label: 'Día' },
  { mode: VIEW_MODE.week, label: 'Semanal' },
  { mode: VIEW_MODE.month, label: 'Mensual' },
];

// Vista y fecha se recuerdan en la pestaña: al volver a la agenda se sigue donde estaba.
const AGENDA_VIEW_STORAGE_KEY = 'agenda:view';

const readStoredAgendaView = () => {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(AGENDA_VIEW_STORAGE_KEY) || 'null');
    const date = stored?.date ? parseISO(stored.date) : null;
    return {
      viewMode: Object.values(VIEW_MODE).includes(stored?.viewMode) ? stored.viewMode : VIEW_MODE.week,
      date: date && isValid(date) ? date : new Date(),
    };
  } catch {
    return { viewMode: VIEW_MODE.week, date: new Date() };
  }
};

const getRangeForView = (date, viewMode, isMobile = false) => {
  // En el celular la vista diaria trae la semana entera para mostrar los turnos por día arriba.
  if (viewMode === VIEW_MODE.day && !isMobile) {
    return { startDate: date, endDate: date };
  }

  if (viewMode === VIEW_MODE.month) {
    return {
      startDate: startOfMonth(date),
      endDate: endOfMonth(date),
    };
  }

  const weekStart = startOfWeek(date, { weekStartsOn: 1 });
  return {
    startDate: weekStart,
    endDate: addDays(weekStart, 6),
  };
};

const AppointmentsPage = () => {
  const [initialView] = useState(readStoredAgendaView);
  const [viewMode, setViewMode] = useState(initialView.viewMode);
  const [currentDate, setCurrentDate] = useState(initialView.date);
  const [appointments, setAppointments] = useState([]);
  const [calendarEntries, setCalendarEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAppointmentModalOpen, setIsAppointmentModalOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [selectedMonthDay, setSelectedMonthDay] = useState(null);
  const [professionals, setProfessionals] = useState([]);
  const [selectedProfessionalId, setSelectedProfessionalId] = useState('');
  const [professionalsLoaded, setProfessionalsLoaded] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [agendaConfig, setAgendaConfig] = useState(DEFAULT_AGENDA_CONFIG);
  const [mobileAgendaViewport, setMobileAgendaViewport] = useState(isMobileAgendaViewport);
  const mobileDayRefs = useRef(new Map());
  const scrollContainerRef = useRef(null);
  const hasLoadedOnceRef = useRef(false);
  const fetchRequestIdRef = useRef(0);
  const [refreshing, setRefreshing] = useState(false);

  const selectedProfessional = professionals.find((professional) => professional.id === selectedProfessionalId) || null;
  const selectedWorkSchedule = selectedProfessional?.workSchedule || [];
  const currentWeek = useMemo(
    () => startOfWeek(currentDate, { weekStartsOn: 1 }),
    [currentDate]
  );
  // En el celular, Día y Semana usan la misma vista diaria con la tira de días.
  const showMobileDayList = mobileAgendaViewport && viewMode !== VIEW_MODE.month;
  const isDesktopDayView = viewMode === VIEW_MODE.day && !mobileAgendaViewport;
  const viewTitle = viewMode === VIEW_MODE.month
    ? 'Agenda Mensual'
    : viewMode === VIEW_MODE.day ? 'Agenda del Día' : 'Agenda Semanal';
  const currentDateKey = format(currentDate, 'yyyy-MM-dd');
  const currentRangeLabel = useMemo(() => {
    if (viewMode === VIEW_MODE.month) {
      return format(currentDate, 'MMMM yyyy', { locale: es });
    }

    if (viewMode === VIEW_MODE.day && !mobileAgendaViewport) {
      return format(currentDate, "EEEE d 'de' MMMM yyyy", { locale: es });
    }

    if (mobileAgendaViewport) {
      return format(currentDate, "EEEE d 'de' MMMM", { locale: es });
    }

    const rangeEnd = addDays(currentWeek, 6);
    return `${format(currentWeek, 'd MMM', { locale: es })} - ${format(rangeEnd, 'd MMM yyyy', { locale: es })}`;
  }, [currentDate, currentWeek, mobileAgendaViewport, viewMode]);

  const mobileDayAppointments = useMemo(() => (
    appointments
      .filter((appointment) => format(new Date(appointment.date), 'yyyy-MM-dd') === format(currentDate, 'yyyy-MM-dd'))
      .sort((a, b) => `${a.time}-${a.slotNumber}`.localeCompare(`${b.time}-${b.slotNumber}`))
  ), [appointments, currentDate]);

  const selectedMonthDayAppointments = useMemo(() => (
    selectedMonthDay
      ? appointments
        .filter((appointment) => isSameDay(new Date(appointment.date), selectedMonthDay))
        .sort((left, right) => `${left.time}-${left.slotNumber}`.localeCompare(`${right.time}-${right.slotNumber}`))
      : []
  ), [appointments, selectedMonthDay]);

  const mobileWeekDays = useMemo(() => (
    Array.from({ length: 7 }, (_, index) => {
      const date = addDays(currentWeek, index);
      const appointmentCount = appointments.filter((appointment) => isSameDay(new Date(appointment.date), date)).length;
      const weekdayLabel = format(date, 'EEE', { locale: es }).replace('.', '');

      return {
        date,
        label: weekdayLabel.charAt(0).toUpperCase() + weekdayLabel.slice(1),
        dayNumber: format(date, 'd'),
        appointmentCount,
        isSelected: isSameDay(date, currentDate),
        isToday: isToday(date),
      };
    })
  ), [appointments, currentDate, currentWeek]);

  const fetchProfessionals = useCallback(async () => {
    try {
      const response = await api.get('/professionals');
      const list = response.data || [];
      setProfessionalsLoaded(true);
      setProfessionals(list);

      if (!list.length) {
        setSelectedProfessionalId('');
        return;
      }

      const activeProfessional = list.find((professional) => professional.isActive);
      const fallbackProfessional = activeProfessional || list[0];

      setSelectedProfessionalId((currentId) => {
        const exists = list.some((professional) => professional.id === currentId);
        return exists ? currentId : fallbackProfessional.id;
      });
    } catch {
      setProfessionalsLoaded(true);
      toast.error('No se pudo cargar el staff profesional');
    }
  }, []);

  const fetchAgendaConfig = useCallback(async () => {
    try {
      const response = await api.get('/agenda/config');
      setAgendaConfig((previous) => ({
        ...previous,
        ...(response.data || {}),
      }));
    } catch {
      toast.error('No se pudo cargar la configuración de agenda');
    }
  }, []);

  const fetchAppointments = useCallback(async (date, mode = viewMode) => {
    if (!date || !isValid(date)) return;
    // Sólo la primera carga muestra el spinner a pantalla completa. Los refrescos posteriores
    // mantienen la grilla montada para no perder la posición de scroll del usuario.
    const requestId = fetchRequestIdRef.current + 1;
    fetchRequestIdRef.current = requestId;
    if (hasLoadedOnceRef.current) setRefreshing(true);
    else setLoading(true);
    try {
      const { startDate, endDate } = getRangeForView(date, mode, isMobileAgendaViewport());
      const professionalParams = selectedProfessionalId ? { professionalId: selectedProfessionalId } : {};

      // Turnos y feriados/cierres se piden a la vez (antes iban uno detrás del otro).
      const [response, calendarEntriesData] = await Promise.all([
        api.get('/appointments/week', {
          params: {
            startDate: format(startDate, 'yyyy-MM-dd'),
            endDate: format(endDate, 'yyyy-MM-dd'),
            ...professionalParams,
          },
        }),
        api.get('/agenda/calendar-entries', {
          params: {
            from: format(startDate, 'yyyy-MM-dd'),
            to: format(endDate, 'yyyy-MM-dd'),
            ...professionalParams,
          },
        }).then((calendarResponse) => calendarResponse.data || []).catch(() => []),
      ]);

      if (requestId !== fetchRequestIdRef.current) return;
      setAppointments(response.data || []);
      setCalendarEntries(calendarEntriesData);
    } catch {
      toast.error("Error al cargar agenda");
    } finally {
      if (requestId === fetchRequestIdRef.current) {
        hasLoadedOnceRef.current = true;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [selectedProfessionalId, viewMode]);

  useEffect(() => {
    fetchProfessionals();
  }, [fetchProfessionals]);

  useEffect(() => {
    fetchAgendaConfig();
  }, [fetchAgendaConfig]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000); // Actualizar cada minuto
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleResize = () => setMobileAgendaViewport(isMobileAgendaViewport());
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Se espera a tener el profesional: antes se pedía la agenda dos veces al entrar
  // (una sin profesional y otra con él).
  useEffect(() => {
    if (!professionalsLoaded) return;
    if (!selectedProfessionalId && professionals.length) return;
    fetchAppointments(currentDate, viewMode);
  }, [currentDate, fetchAppointments, professionals.length, professionalsLoaded, selectedProfessionalId, viewMode]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(AGENDA_VIEW_STORAGE_KEY, JSON.stringify({ viewMode, date: currentDateKey }));
    } catch {
      // sessionStorage puede no estar disponible (modo privado); no es crítico.
    }
  }, [currentDateKey, viewMode]);

  const refreshAppointments = useCallback(() => {
    fetchAppointments(currentDate, viewMode);
  }, [currentDate, fetchAppointments, viewMode]);

  const scrollMobileDayIntoView = useCallback((date) => {
    if (!showMobileDayList) return;

    const dateKey = format(date, 'yyyy-MM-dd');
    const dayElement = mobileDayRefs.current.get(dateKey);
    if (dayElement?.scrollIntoView) {
      dayElement.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [showMobileDayList]);

  useEffect(() => {
    if (!showMobileDayList) return undefined;

    const frameId = window.requestAnimationFrame(() => {
      scrollMobileDayIntoView(currentDate);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [currentDate, scrollMobileDayIntoView, showMobileDayList]);

  const navigatePeriod = useCallback((direction) => {
    setCurrentDate((previous) => {
      if (viewMode === VIEW_MODE.month) {
        return direction > 0 ? addMonths(previous, 1) : subMonths(previous, 1);
      }

      if (mobileAgendaViewport || viewMode === VIEW_MODE.day) {
        return addDays(previous, direction > 0 ? 1 : -1);
      }

      return direction > 0 ? addWeeks(previous, 1) : subWeeks(previous, 1);
    });
  }, [mobileAgendaViewport, viewMode]);

  const handleGoToToday = useCallback(() => {
    setSelectedMonthDay(null);
    setCurrentDate(new Date());
    setViewMode((current) => (current === VIEW_MODE.month ? VIEW_MODE.week : current));
  }, []);

  const handleJumpToDate = useCallback((value) => {
    const nextDate = value ? parseISO(value) : null;
    if (!nextDate || !isValid(nextDate)) return;
    setSelectedMonthDay(null);
    setCurrentDate(nextDate);
  }, []);

  const dayViewAppointments = useMemo(() => (
    isDesktopDayView
      ? appointments.filter((appointment) => String(appointment.date || '').split('T')[0] === currentDateKey)
      : appointments
  ), [appointments, currentDateKey, isDesktopDayView]);

  const handleMonthDayOpen = useCallback((date) => {
    setSelectedMonthDay(date);
  }, []);

  const handleMonthDayView = useCallback((date) => {
    setSelectedMonthDay(null);
    setCurrentDate(date);
    setViewMode(VIEW_MODE.day);
  }, []);

  const handleSlotClick = (data) => {
    if (data?.id) { setSelectedAppointment(data); setSelectedSlot(null); }
    else { setSelectedSlot(data); setSelectedAppointment(null); }
    setIsAppointmentModalOpen(true);
  };

  const handleModalSave = async () => {
    await refreshAppointments();
    setIsAppointmentModalOpen(false);
  };

  return (
    <div className="flex h-dvh min-w-0 flex-col overflow-hidden bg-slate-50">
      <header className="z-10 shrink-0 border-b border-slate-200/80 bg-white/90 px-3 pb-3 pt-4 backdrop-blur sm:px-5 sm:pt-16">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm shadow-teal-600/30 sm:flex" aria-hidden="true">
                <CalendarDays size={20} />
              </span>
              <div className="min-w-0">
                <h1 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                  {viewTitle}
                  {refreshing && (
                    <Loader2 size={16} className="animate-spin text-teal-500" aria-label="Actualizando agenda" />
                  )}
                </h1>
                <h2 className="truncate text-sm font-semibold capitalize text-slate-500">{currentRangeLabel}</h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-bold tabular-nums text-slate-700">
                <Clock size={16} className="text-teal-600" aria-hidden="true" />
                {format(currentTime, 'hh:mm a', { locale: es })}
              </span>
              <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-white px-3 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-teal-500 sm:flex-none">
                <UserRound size={16} className="shrink-0 text-teal-600" aria-hidden="true" />
                <select
                  aria-label="Profesional"
                  value={selectedProfessionalId}
                  onChange={(e) => setSelectedProfessionalId(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-700 outline-none"
                >
                  {!professionals.length && <option value="">Sin profesionales</option>}
                  {professionals.map((professional) => (
                    <option key={professional.id} value={professional.id}>
                      {professional.fullName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button type="button" onClick={() => navigatePeriod(-1)} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:shadow-sm" aria-label="Período anterior"><ChevronLeft size={18} /></button>
              <button
                type="button"
                onClick={handleGoToToday}
                className="inline-flex min-h-10 items-center justify-center rounded-lg px-4 text-sm font-bold text-slate-700 transition hover:bg-white hover:shadow-sm"
              >
                Hoy
              </button>
              <button type="button" onClick={() => navigatePeriod(1)} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:shadow-sm" aria-label="Período siguiente"><ChevronRight size={18} /></button>
            </div>
            <label className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-teal-500">
              <CalendarDays size={16} className="shrink-0 text-teal-600" aria-hidden="true" />
              <span className="sr-only">Ir a fecha</span>
              <input
                type="date"
                aria-label="Ir a fecha"
                value={currentDateKey}
                onChange={(event) => handleJumpToDate(event.target.value)}
                className="bg-transparent text-sm font-bold text-slate-700 outline-none"
              />
            </label>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 sm:ml-auto">
              {VIEW_OPTIONS.map((option) => (
                <button
                  key={option.mode}
                  type="button"
                  aria-pressed={viewMode === option.mode}
                  onClick={() => setViewMode(option.mode)}
                  className={`min-h-10 rounded-lg px-4 text-sm font-bold transition ${
                    viewMode === option.mode ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Único contenedor de scroll de la agenda (vertical y horizontal). La grilla semanal
          no tiene scroll propio: sus cabeceras sticky se pegan a este contenedor. */}
      <main ref={scrollContainerRef} className="calendar-page-scroll min-h-0 flex-1 overflow-auto overscroll-contain">
        {/* El padding va adentro: si estuviera en el contenedor de scroll, las cabeceras sticky
            se pegarían debajo de ese margen y se verían los turnos pasando por arriba. */}
        <div className="p-3 sm:p-5">
        {/* Los feriados y cierres no se listan arriba de la agenda: se ven en los días mismos
            y se administran desde Configuración. */}
        {viewMode !== VIEW_MODE.month && !mobileAgendaViewport && (
          <SlotTimersPanel
            currentTime={currentTime}
            appointments={appointments}
            selectedProfessional={selectedProfessional}
            agendaConfig={agendaConfig}
          />
        )}

        {selectedProfessional && selectedWorkSchedule.length === 0 && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">
            <CalendarClock size={18} />
            {selectedProfessional.fullName} todavía no tiene horarios configurados. Define días y franjas desde Configuración para que la agenda respete su disponibilidad.
          </div>
        )}

        {loading ? <div className="flex justify-center h-full items-center"><Loader2 className="animate-spin text-teal-500" size={40}/></div> : (
          <div className={`relative rounded-3xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(15,23,42,0.18)] ${viewMode !== VIEW_MODE.month && !mobileAgendaViewport ? 'min-w-fit' : 'min-w-0 overflow-hidden'}`}>
        {showMobileDayList ? (
          <div className="space-y-3 p-4">
              <div className="sticky top-0 z-10 -mx-4 border-b border-slate-200 bg-white/95 px-4 pb-3 pt-3 backdrop-blur">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigatePeriod(-1)}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition hover:bg-slate-200"
                      aria-label="Día anterior"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <div className="min-w-0 flex-1 text-center">
                      <p className="text-[11px] font-bold text-slate-400">Agenda del día</p>
                      <p className="mt-1 truncate text-sm font-black capitalize text-slate-800">
                        {format(currentDate, "EEEE d 'de' MMMM", { locale: es })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigatePeriod(1)}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition hover:bg-slate-200"
                      aria-label="Día siguiente"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGoToToday}
                      className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-2xl border px-3 py-2 text-[10px] font-black uppercase tracking-wide transition ${
                        isToday(currentDate)
                          ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                          : 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100'
                      }`}
                    >
                      Hoy
                    </button>
                    <div className="calendar-scroll-container min-w-0 flex-1 overflow-x-auto">
                      <div className="flex w-max snap-x snap-mandatory items-stretch gap-2 pb-1">
                        {mobileWeekDays.map((day) => {
                          const dateKey = format(day.date, 'yyyy-MM-dd');
                          return (
                            <button
                              key={dateKey}
                              ref={(node) => {
                                if (node) {
                                  mobileDayRefs.current.set(dateKey, node);
                                } else {
                                  mobileDayRefs.current.delete(dateKey);
                                }
                              }}
                              type="button"
                              onClick={() => setCurrentDate(day.date)}
                              className={`flex min-h-11 min-w-[4.75rem] snap-center flex-col items-center justify-center rounded-2xl border px-2 py-2 text-[10px] font-black uppercase tracking-wide transition ${
                                day.isSelected
                                  ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                                  : day.isToday
                                    ? 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                              }`}
                              aria-label={`${day.label} ${day.dayNumber} con ${day.appointmentCount} turnos`}
                            >
                              <span>{day.label}</span>
                              <span className="text-[11px] font-extrabold normal-case">{day.dayNumber}</span>
                              <span className="mt-0.5 rounded-full bg-white/80 px-1.5 py-0.5 text-[9px] font-black leading-none text-inherit">
                                {day.appointmentCount}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-baseline justify-between gap-3 px-1">
                <p className="text-lg font-black capitalize text-slate-900">
                  {format(currentDate, "EEEE d 'de' MMMM", { locale: es })}
                </p>
                <p className="shrink-0 text-sm font-bold text-slate-500">
                  {mobileDayAppointments.length} turno{mobileDayAppointments.length === 1 ? '' : 's'} programado{mobileDayAppointments.length === 1 ? '' : 's'}
                </p>
              </div>
              {mobileDayAppointments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm font-semibold text-slate-400">
                  No hay turnos para este día.
                </div>
              ) : mobileDayAppointments.map((appointment) => {
                const { statusMeta, badges, clinicalIcons } = buildAppointmentDailyPresentation(appointment);

                return (
                  <button
                    key={appointment.id}
                    type="button"
                    onClick={() => handleSlotClick(appointment)}
                    className={`w-full rounded-2xl border-l-4 p-4 text-left shadow-sm ring-1 ring-slate-900/5 transition hover:-translate-y-0.5 hover:shadow-md ${statusMeta.cardClass}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-lg font-black text-slate-800">{appointment.patient?.fullName}</p>
                      </div>
                      <span className="inline-flex min-h-10 items-center rounded-xl bg-white px-3 py-1.5 text-sm font-black tabular-nums text-slate-800 shadow-sm ring-1 ring-slate-900/5">
                        {appointment.time}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {badges.map((badge) => (
                        <span
                          key={`${appointment.id}-${badge.key}`}
                          className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${badge.className}`}
                        >
                          {badge.icon}
                          <span>{badge.label}</span>
                        </span>
                      ))}
                      <IomaAffiliateBadge patient={appointment.patient} />
                    </div>

                    {appointment.diagnosis && (
                      <p className="mt-3 rounded-2xl border border-white/70 bg-white/80 px-3 py-2 text-sm font-semibold text-slate-600">
                        {appointment.diagnosis}
                      </p>
                    )}

                    {clinicalIcons.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {clinicalIcons.map((item) => (
                          <span key={`${appointment.id}-${item.key}`} className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/70 px-2 py-1 text-[11px] font-bold text-slate-600" title={item.title}>
                            {item.icon}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
              </div>
            ) : viewMode !== VIEW_MODE.month ? (
              <WeeklyCalendarGrid
                currentDate={currentWeek}
                visibleDate={isDesktopDayView ? currentDate : null}
                scrollContainerRef={scrollContainerRef}
                onSlotClick={handleSlotClick}
                appointments={dayViewAppointments}
                workSchedule={selectedWorkSchedule}
                selectedProfessional={selectedProfessional}
                currentTime={currentTime}
                capacityPerSlot={agendaConfig.capacityPerSlot}
                closedDays={calendarEntries.filter((entry) => entry.isClosedForScope)}
              />
            ) : (
              <MonthlyCalendarGrid
                currentDate={currentDate}
                appointments={appointments}
                workSchedule={selectedWorkSchedule}
                selectedProfessional={selectedProfessional}
                onAppointmentClick={handleSlotClick}
                onDayOpen={handleMonthDayOpen}
                onOpenWeek={handleMonthDayView}
              />
            )}
          </div>
        )}
        </div>
      </main>

      {isAppointmentModalOpen && (
        <AppointmentModal
          isOpen={isAppointmentModalOpen}
          onClose={() => setIsAppointmentModalOpen(false)}
          selectedSlot={selectedSlot}
          appointment={selectedAppointment}
          professional={selectedProfessional}
          onSave={handleModalSave}
          onDelete={handleModalSave}
          onRefresh={refreshAppointments}
        />
      )}

      {selectedMonthDay && (
        <MonthDayAppointmentsModal
          isOpen={Boolean(selectedMonthDay)}
          day={selectedMonthDay}
          appointments={selectedMonthDayAppointments}
          onClose={() => setSelectedMonthDay(null)}
          onAppointmentClick={handleSlotClick}
        />
      )}
    </div>
  );
};

export default AppointmentsPage;

