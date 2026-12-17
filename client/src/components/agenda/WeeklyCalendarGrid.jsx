import React, { useMemo, useEffect, useRef } from 'react';
import { format, addDays, isToday } from 'date-fns';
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
      <div className="flex flex-wrap gap-2 px-1">
        {[
          { key: 'total', label: 'turnos', value: weeklyTotals.total, dot: 'bg-slate-700' },
          { key: 'scheduled', label: 'programados', value: weeklyTotals.scheduled, dot: 'bg-teal-500' },
          { key: 'completed', label: 'asistencias', value: weeklyTotals.completed, dot: 'bg-emerald-500' },
          { key: 'noShow', label: 'inasistencias', value: weeklyTotals.noShow, dot: 'bg-rose-500' },
          { key: 'patients', label: 'pacientes', value: weeklyTotals.patientIds.size, dot: 'bg-blue-500' },
        ].map((item) => (
          <span key={item.key} className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200/80">
            <span className={`h-2 w-2 rounded-full ${item.dot}`} aria-hidden="true" />
            <span className="font-black tabular-nums text-slate-900">{item.value}</span> {item.label}
          </span>
        ))}
      </div>
      <div className="relative isolate rounded-2xl bg-white ring-1 ring-slate-200/80">
        <div
          ref={gridRef}
          className="calendar-grid grid w-full min-w-[var(--calendar-min-width)]"
          style={{
            gridTemplateColumns,
            '--calendar-min-width': `calc(var(--calendar-time-column) + (${dayColumns.length} * var(--calendar-day-min-width)))`,
          }}
        >
        <div className="sticky-corner z-50 border-b border-r border-slate-200/80 bg-white p-2" />

        {dayColumns.map((day) => (
          <div key={day.date.toString()} className={`sticky-day-header z-40 border-b border-r border-slate-200/80 p-2 text-center backdrop-blur sm:p-3 ${closedDayByDate.has(format(day.date, 'yyyy-MM-dd')) ? 'bg-amber-50/95' : 'bg-white/95'}`}>
            <p className={`text-[11px] font-bold capitalize sm:text-xs ${isToday(day.date) ? 'text-teal-700' : 'text-slate-500'}`}>
              {format(day.date, 'EEEE', { locale: es })}
            </p>
            <p className={`mx-auto mt-1 flex h-9 w-9 items-center justify-center rounded-full text-lg font-black tabular-nums ${isToday(day.date) ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30' : 'text-slate-900'}`}>{format(day.date, 'd')}</p>
            {closedDayByDate.has(format(day.date, 'yyyy-MM-dd')) && (
              <p className="mt-1 text-[10px] font-bold text-amber-800">
                Cerrado · {closedDayByDate.get(format(day.date, 'yyyy-MM-dd')).name}
              </p>
            )}
            {day.hasConfiguredSchedule && (
              <p className="mt-1 text-[11px] font-semibold tabular-nums text-slate-400">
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
                className={`sticky-time-column flex min-h-[180px] items-start justify-center border-b border-r border-slate-200/80 p-2 pt-3 text-center transition-colors sm:p-3 ${isCurrentTimeSlot
                    ? 'bg-teal-50'
                    : 'bg-white'
                  }`}
              >
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums sm:text-sm ${isCurrentTimeSlot ? 'bg-teal-600 text-white' : 'text-slate-500'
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
                    className={`relative flex flex-col gap-2 border-b border-r border-slate-100 p-2.5 ${isCellDisabled
                        ? 'bg-[repeating-linear-gradient(135deg,#f8fafc_0px,#f8fafc_8px,#f1f5f9_8px,#f1f5f9_16px)]'
                        : isCurrentTimeSlot
                          ? 'group bg-teal-50/40'
                          : 'group bg-white'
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
                          className={`group relative flex cursor-pointer flex-col rounded-xl border-l-4 p-2.5 shadow-sm ring-1 ring-slate-900/5 transition-all hover:-translate-y-0.5 hover:shadow-md ${statusMeta.cardClass
                            }`}
                        >
                          {app.isFirstSession && (
                            <div className="absolute -right-1 -top-2 z-10 flex items-center gap-1 rounded-full bg-rose-500 px-2 py-0.5 text-[9px] font-black text-white shadow-md">
                              <Flag size={8} fill="currentColor" /> INGRESO
                            </div>
                          )}

                          <div className="flex justify-between items-start mb-0.5">
                            <span className="truncate pr-1 text-[11px] font-bold leading-tight text-slate-900 sm:text-xs">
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
                            <span className="whitespace-nowrap text-[9px] font-semibold text-slate-400 sm:text-[10px]">
                              SESIÓN {app.isFirstSession ? 1 : app.sessionNumber}
                            </span>
                          </div>

                          {app.sessionToken && (
                            <div className="mt-1 flex items-center gap-1">
                              <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[9px] font-bold text-orange-700 ring-1 ring-orange-100">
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

                          <div className="mt-1 rounded-lg bg-white/70 px-1.5 py-1">
                            <p className="line-clamp-2 text-[10px] font-medium leading-tight text-slate-600 sm:text-[11px]">
                              {app.diagnosis || 'SIN ESPECIFICAR'}
                            </p>
                          </div>

                          <div className="mt-2 flex items-center gap-2 empty:hidden">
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
                        className="mt-auto flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-200 py-2.5 text-xs font-bold text-slate-400 opacity-0 transition-all hover:border-teal-400 hover:bg-teal-50 hover:text-teal-700 focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Plus size={16} aria-hidden="true" /> Turno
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
