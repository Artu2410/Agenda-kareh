import React, { useMemo, useEffect, useRef } from 'react';
import { format, addDays } from 'date-fns';
import { es } from 'date-fns/locale';
import { Activity, Zap, Plus, CheckCircle2, Flag, AlertTriangle, CalendarClock, Banknote, Clock3 } from 'lucide-react';
import { getCoverageLabel } from '@/utils/coverage';
import { getAppointmentColorScheme } from './appointmentColors';
import IomaAffiliateBadge from '../patients/IomaAffiliateBadge';

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_OFFSET_MAP = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 0: 6 };
const DEFAULT_START_MINUTES = 8 * 60;
const DEFAULT_END_MINUTES = 20 * 60 + 30;
const SLOT_STEP_MINUTES = 30;

const parseTimeToMinutes = (time = '00:00') => {
  const [hours = '0', minutes = '0'] = String(time).split(':');
  return Number(hours) * 60 + Number(minutes);
};

const formatMinutesToTime = (minutes) => {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};

const findCurrentTimeSlotIndex = (timeSlots, currentMinutes) => {
  for (let index = 0; index < timeSlots.length; index += 1) {
    const startMinutes = parseTimeToMinutes(timeSlots[index]);
    const nextStartMinutes = index < timeSlots.length - 1
      ? parseTimeToMinutes(timeSlots[index + 1])
      : startMinutes + SLOT_STEP_MINUTES;

    if (currentMinutes >= startMinutes && currentMinutes < nextStartMinutes) {
      return index;
    }
  }

  return -1;
};

const findClosestTimeSlotIndex = (timeSlots, currentMinutes) => {
  const activeIndex = findCurrentTimeSlotIndex(timeSlots, currentMinutes);
  if (activeIndex >= 0) return activeIndex;

  const nextIndex = timeSlots.findIndex((slot) => parseTimeToMinutes(slot) >= currentMinutes);
  return nextIndex >= 0 ? nextIndex : timeSlots.length - 1;
};

const sortSchedules = (workSchedule = []) =>
  [...workSchedule].sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek));

const WeeklyCalendarGrid = ({ currentDate, visibleDate = null, scrollContainerRef = null, onSlotClick, appointments, workSchedule = [], selectedProfessional = null, currentTime, capacityPerSlot = 5, closedDays = [] }) => {
  const gridRef = useRef(null);
  const autoScrolledWeekRef = useRef(null);
  const closedDayByDate = new Map(closedDays.map((entry) => [entry.date, entry]));
  const getStatusMeta = (appointment = {}) => {
    const { status } = appointment;
    const colorScheme = getAppointmentColorScheme(appointment);
    const coverageClasses = {
      coverageBadgeClass: colorScheme.coverageBadgeClass,
      coverageBorderClass: colorScheme.coverageBorderClass,
      showCoverageBadge: colorScheme.showCoverageBadge,
    };

    if (status === 'COMPLETED') {
      return {
        cardClass: 'bg-emerald-50 border-emerald-600',
        badgeClass: 'bg-emerald-100 text-emerald-700',
        label: 'Asistió',
        icon: <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />,
        ...coverageClasses,
      };
    }

    if (status === 'NO_SHOW') {
      return {
        cardClass: 'bg-rose-50 border-rose-600',
        badgeClass: 'bg-rose-100 text-rose-700',
        label: 'Inasistencia',
        icon: <AlertTriangle size={16} className="text-rose-600 shrink-0" />,
        ...coverageClasses,
      };
    }

    if (status === 'PENDING_AUTHORIZATION') {
      return {
        cardClass: 'bg-amber-50 border-amber-500',
        badgeClass: 'bg-amber-100 text-amber-700',
        label: 'Pend. autorización',
        icon: null,
        ...coverageClasses,
      };
    }

    if (status === 'AUTHORIZED') {
      return {
        cardClass: 'bg-cyan-50 border-cyan-500',
        badgeClass: 'bg-cyan-100 text-cyan-700',
        label: 'Autorizado',
        icon: null,
        ...coverageClasses,
      };
    }

    if (status === 'REJECTED') {
      return {
        cardClass: 'bg-rose-50 border-rose-500',
        badgeClass: 'bg-rose-100 text-rose-700',
        label: 'Rechazado',
        icon: null,
        ...coverageClasses,
      };
    }

    if (status === 'SCHEDULED' && colorScheme.category === 'iu') {
      return {
        cardClass: colorScheme.cardClass,
        badgeClass: colorScheme.badgeClass,
        label: 'Tratamiento IU',
        icon: <span className="text-lg">💧</span>,
        ...coverageClasses,
      };
    }

    if (status === 'SCHEDULED' && colorScheme.category === 'respiratory') {
      return {
        cardClass: colorScheme.cardClass,
        badgeClass: colorScheme.badgeClass,
        label: 'Respiratorio',
        icon: <span className="text-lg">🫁</span>,
        ...coverageClasses,
      };
    }

    if (status === 'SCHEDULED' && colorScheme.category === 'pami') {
      return {
        cardClass: colorScheme.cardClass,
        badgeClass: colorScheme.badgeClass,
        label: 'PAMI',
        icon: null,
        ...coverageClasses,
      };
    }

    if (status === 'SCHEDULED' && colorScheme.category === 'particular') {
      return {
        cardClass: colorScheme.cardClass,
        badgeClass: colorScheme.badgeClass,
        label: 'Programado',
        icon: null,
        ...coverageClasses,
      };
    }

    return {
      cardClass: colorScheme.cardClass,
      badgeClass: colorScheme.badgeClass,
      label: 'Programado',
      icon: colorScheme.category === 'insurance'
        ? null
        : <Clock3 size={14} className={`shrink-0 ${colorScheme.iconClass}`} />,
      ...coverageClasses,
    };
  };

  const visibleDateKey = visibleDate ? format(visibleDate, 'yyyy-MM-dd') : null;

  // Vista Día: sólo la columna de ese día (con su horario, o el horario por defecto si no atiende).
  const daySchedule = useMemo(() => (
    visibleDate ? workSchedule.filter((item) => item.dayOfWeek === visibleDate.getDay()) : workSchedule
  ), [visibleDate, workSchedule]);

  const dayColumns = useMemo(() => {
    if (visibleDate) {
      const schedule = daySchedule[0];
      return [{
        dayOfWeek: visibleDate.getDay(),
        startTime: schedule?.startTime || '08:00',
        endTime: schedule?.endTime || '20:30',
        ...(schedule || {}),
        date: visibleDate,
        hasConfiguredSchedule: Boolean(schedule),
      }];
    }

    const sortedSchedule = sortSchedules(workSchedule);

    if (!sortedSchedule.length) {
      return DAY_ORDER.map((dayOfWeek, index) => ({
        dayOfWeek,
        startTime: '08:00',
        endTime: '20:30',
        date: addDays(currentDate, index),
        hasConfiguredSchedule: false,
      }));
    }

    return sortedSchedule.map((schedule) => ({
      ...schedule,
      date: addDays(currentDate, DAY_OFFSET_MAP[schedule.dayOfWeek]),
      hasConfiguredSchedule: true,
    }));
  }, [currentDate, daySchedule, visibleDate, workSchedule]);

  const timeSlots = useMemo(() => {
    if (!daySchedule.length) {
      const appointmentStarts = appointments.map((item) => parseTimeToMinutes(item.time));
      const appointmentEnds = appointmentStarts.map((minutes) => minutes + SLOT_STEP_MINUTES);

      const startMinutes = Math.min(
        DEFAULT_START_MINUTES,
        ...(appointmentStarts.length ? appointmentStarts : [DEFAULT_START_MINUTES])
      );

      const endMinutes = Math.max(
        DEFAULT_END_MINUTES,
        ...(appointmentEnds.length ? appointmentEnds : [DEFAULT_END_MINUTES])
      );

      const fallbackSlots = [];
      for (let minutes = startMinutes; minutes < endMinutes; minutes += SLOT_STEP_MINUTES) {
        fallbackSlots.push(formatMinutesToTime(minutes));
      }
      return fallbackSlots;
    }

    const activeMinutes = new Set();

    daySchedule.forEach((item) => {
      const start = parseTimeToMinutes(item.startTime);
      const end = parseTimeToMinutes(item.endTime);

      for (let minutes = start; minutes < end; minutes += SLOT_STEP_MINUTES) {
        activeMinutes.add(minutes);
      }
    });

    appointments.forEach((item) => {
      activeMinutes.add(parseTimeToMinutes(item.time));
    });

    return [...activeMinutes]
      .sort((a, b) => a - b)
      .map((minutes) => formatMinutesToTime(minutes));
  }, [appointments, daySchedule]);

  const weekKey = visibleDateKey || format(currentDate, 'yyyy-MM-dd');

  // Lleva la vista a la hora actual sólo al abrir una semana distinta. Antes se ejecutaba con
  // cada tick del reloj (cada minuto) y con cada refresco de turnos, y le movía la vista al usuario.
  useEffect(() => {
    if (!timeSlots.length || autoScrolledWeekRef.current === weekKey) return;
    const container = scrollContainerRef?.current;
    const grid = gridRef.current;
    if (!container || !grid) return;

    autoScrolledWeekRef.current = weekKey;
    const now = new Date();
    const targetIndex = findClosestTimeSlotIndex(timeSlots, now.getHours() * 60 + now.getMinutes());
    const targetRow = grid.querySelector(`[data-slot-index="${targetIndex}"]`);
    const header = grid.querySelector('.sticky-day-header');
    if (!targetRow) return;

    const containerTop = container.getBoundingClientRect().top;
    const rowTop = targetRow.getBoundingClientRect().top;
    const headerHeight = header?.getBoundingClientRect().height || 0;
    container.scrollBy?.({ top: rowTop - containerTop - headerHeight });
  }, [scrollContainerRef, timeSlots, weekKey]);

  const currentTimeSlotIndex = useMemo(() => {
    if (!timeSlots.length || !currentTime) return -1;
    const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
    return findCurrentTimeSlotIndex(timeSlots, currentMinutes);
  }, [timeSlots, currentTime]);

  const weeklyTotals = useMemo(() => appointments.reduce((totals, appointment) => {
    totals.total += 1;
    const patientKey = appointment.patientId || appointment.patient?.id || appointment.patient?.dni;
    if (patientKey) totals.patientIds.add(patientKey);

    if (appointment.status === 'COMPLETED') totals.completed += 1;
    else if (appointment.status === 'NO_SHOW') totals.noShow += 1;
    else totals.scheduled += 1;

    return totals;
  }, {
    total: 0,
    scheduled: 0,
    completed: 0,
    noShow: 0,
    patientIds: new Set(),
  }), [appointments]);

  const gridTemplateColumns = `var(--calendar-time-column) repeat(${dayColumns.length}, minmax(0, 1fr))`;

  if (!selectedProfessional && !appointments.length) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 bg-slate-50 text-center">
        <CalendarClock size={36} className="text-slate-300" />
        <div>
          <p className="text-lg font-black text-slate-700">Selecciona un profesional</p>
          <p className="text-sm font-medium text-slate-400">La agenda se construye con la disponibilidad del profesional.</p>
        </div>
      </div>
    );
  }

    return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-black uppercase tracking-wide text-white">{weeklyTotals.total} turnos</span>
        <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-teal-700">{weeklyTotals.scheduled} programados</span>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-emerald-700">{weeklyTotals.completed} asistencias</span>
        <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-rose-700">{weeklyTotals.noShow} inasistencias</span>
        <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-black uppercase tracking-wide text-blue-700">{weeklyTotals.patientIds.size} pacientes</span>
      </div>
      <div className="relative isolate rounded-2xl border bg-white shadow-2xl">
        <div
          ref={gridRef}
          className="calendar-grid grid w-full min-w-[var(--calendar-min-width)]"
          style={{
            gridTemplateColumns,
            '--calendar-min-width': `calc(var(--calendar-time-column) + (${dayColumns.length} * var(--calendar-day-min-width)))`,
          }}
        >
        <div className="sticky-corner border-b border-r p-2 bg-slate-100 z-50" />

        {dayColumns.map((day) => (
          <div key={day.date.toString()} className={`sticky-day-header p-2 sm:p-4 text-center border-b border-r z-40 ${closedDayByDate.has(format(day.date, 'yyyy-MM-dd')) ? 'bg-amber-50' : 'bg-slate-50'}`}>
            <p className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-widest">
              {format(day.date, 'EEEE', { locale: es })}
            </p>
            <p className="text-lg sm:text-xl font-black text-slate-800">{format(day.date, 'd')}</p>
            {closedDayByDate.has(format(day.date, 'yyyy-MM-dd')) && (
              <p className="mt-1 text-[10px] font-black uppercase text-amber-800">
                Cerrado · {closedDayByDate.get(format(day.date, 'yyyy-MM-dd')).name}
              </p>
            )}
            {day.hasConfiguredSchedule && (
              <p className="mt-1 text-[10px] font-black uppercase tracking-wider text-teal-600">
                {day.startTime} - {day.endTime}
              </p>
            )}
          </div>
        ))}

        {timeSlots.map((slotTime, slotIndex) => {
          const slotMinutes = parseTimeToMinutes(slotTime);
          const isCurrentTimeSlot = slotIndex === currentTimeSlotIndex;

          return (
            <React.Fragment key={slotTime}>
              <div
                data-slot-index={slotIndex}
                className={`sticky-time-column flex min-h-[180px] items-center justify-center border-b border-r p-2 text-center transition-colors sm:p-4 ${isCurrentTimeSlot
                    ? 'bg-emerald-100 border-emerald-200 shadow-inner'
                    : 'bg-slate-50'
                  }`}
              >
                <span
                  className={`text-[10px] sm:text-sm font-black italic ${isCurrentTimeSlot ? 'text-emerald-700' : 'text-slate-600'
                    }`}
                >
                  {slotTime}
                </span>
              </div>

              {dayColumns.map((day) => {
                const formattedDate = format(day.date, 'yyyy-MM-dd');
                const appsInSlot = appointments.filter((appointment) => appointment.date.split('T')[0] === formattedDate && appointment.time === slotTime);
                const dayStartMinutes = parseTimeToMinutes(day.startTime);
                const dayEndMinutes = parseTimeToMinutes(day.endTime);
                const isWithinConfiguredSchedule = !day.hasConfiguredSchedule || (slotMinutes >= dayStartMinutes && slotMinutes < dayEndMinutes);
                const isDayClosed = closedDayByDate.has(formattedDate);
                const isCellDisabled = (isDayClosed || !isWithinConfiguredSchedule) && appsInSlot.length === 0;

                return (
                  <div
                    key={formattedDate + slotTime}
                    className={`border-b border-r p-3 flex flex-col gap-2 relative ${isCellDisabled
                        ? 'bg-slate-50'
                        : isCurrentTimeSlot
                          ? 'bg-emerald-50/70 group'
                          : 'bg-white group'
                      }`}
                  >
                    {appsInSlot.map((app) => {
                      const statusMeta = getStatusMeta(
                        app
                      );

                      return (
                        <div
                          key={app.id}
                          onClick={() => onSlotClick(app)}
                          className={`group relative flex flex-col p-2 rounded-lg border-l-4 shadow-sm transition-all hover:shadow-md hover:scale-[1.01] cursor-pointer ${statusMeta.cardClass
                            }`}
                        >
                          {app.isFirstSession && (
                            <div className="absolute -top-2 -right-1 bg-rose-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full shadow-lg flex items-center gap-1 animate-pulse z-10">
                              <Flag size={8} fill="currentColor" /> INGRESO
                            </div>
                          )}

                          <div className="flex justify-between items-start mb-0.5">
                            <span className="text-[10px] sm:text-[11px] font-black text-slate-900 uppercase leading-tight truncate pr-1">
                              {app.patient?.fullName}
                            </span>
                            {statusMeta.icon}
                          </div>

                          <div className="flex items-center justify-between gap-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-1">
                            {statusMeta.showCoverageBadge && (
                              <span className={`text-[9px] sm:text-[10px] font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider border ${statusMeta.coverageBorderClass} ${statusMeta.coverageBadgeClass}`}>
                                {getCoverageLabel(app.patient?.healthInsurance, app.patient?.treatAsParticular)}
                              </span>
                            )}
                            <IomaAffiliateBadge variant="compact" patient={app.patient} />
                            </div>
                            <span className="text-[8px] sm:text-[9px] font-bold text-slate-400 whitespace-nowrap">
                              SESIÓN {app.isFirstSession ? 1 : app.sessionNumber}
                            </span>
                          </div>

                          {app.sessionToken && (
                            <div className="mt-1 flex items-center gap-1">
                              <span className="text-[8px] font-black text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-100 uppercase tracking-tighter">
                                Token: {app.sessionToken}
                              </span>
                            </div>
                          )}

                          <div className="mt-2 flex justify-end">
                            <div className="flex flex-wrap justify-end gap-1">
                              {app.paidInAdvance && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-[8px] font-black uppercase tracking-wider text-emerald-700">
                                  <Banknote size={9} />
                                  Pago
                                </span>
                              )}
                              <span className={`rounded-full px-2 py-1 text-[8px] font-black uppercase tracking-wider ${statusMeta.badgeClass}`}>
                                {statusMeta.label}
                              </span>
                            </div>
                          </div>

                          <div className="mt-1 p-1 bg-white/80 rounded border border-slate-200/50 shadow-inner">
                            <p className="text-[9px] sm:text-[10px] font-bold text-slate-700 leading-tight line-clamp-2 uppercase">
                              {app.diagnosis || 'SIN ESPECIFICAR'}
                            </p>
                          </div>

                          <div className="flex gap-2 mt-3 items-center">
                            {app.patient?.hasCancer && <AlertTriangle size={12} className="text-rose-500" title="Oncológico" />}
                            {app.patient?.hasMarcapasos && <Activity size={12} className="text-blue-600 stroke-[3px]" />}
                            {app.patient?.usesEA && <Zap size={12} className="text-amber-500 fill-amber-500" />}
                            {app.patient?.usesWheelchair && <span className="text-[14px]" title="Silla de Ruedas">🦽</span>}
                            {app.patient?.isIU && <span className="text-[14px]" title="Tratamiento IU / piso pélvico">💧</span>}
                            {app.patient?.isRespiratory && <span className="text-[14px]" title="Respiratorio">🫁</span>}
                          </div>
                        </div>
                      );
                    })}

                    {!isDayClosed && isWithinConfiguredSchedule && appsInSlot.length < capacityPerSlot && (
                      <button
                        type="button"
                        aria-label={`Agregar turno ${formattedDate} ${slotTime}`}
                        onClick={() => onSlotClick({ date: formattedDate, time: slotTime })}
                        className="mt-auto w-full py-3 rounded-xl opacity-0 group-hover:opacity-100 bg-slate-50 text-slate-300 hover:text-teal-600 border-2 border-dashed border-slate-200 hover:border-teal-500 transition-all flex items-center justify-center"
                      >
                        <Plus size={28} />
                      </button>
                    )}
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
        </div>
    </div>
    </div>
  );
};

export default WeeklyCalendarGrid;
