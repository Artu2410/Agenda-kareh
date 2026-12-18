import { Check, CalendarClock, CalendarDays, CalendarRange, CalendarSearch, PhoneCall, TrendingUp, Users, X } from 'lucide-react';
import { formatCount, formatRate } from './dashboardFormatters';
import { formatShortDate, getFutureCoverageStats } from './dashboardPeriods';
import { EmptyState, RankBar, SectionHeading, StatTile } from './dashboardUi';
import { cardClassName, clampPercent } from './dashboardStyles';

const HORIZON_DAYS = 90;
const HORIZONS = [30, 60, 90];

// Línea de tiempo: hasta dónde llega la agenda cargada, con marcas a 30/60/90 días.
const HorizonTrack = ({ coverageStats }) => {
  const days = coverageStats?.daysCovered || 0;
  const reach = { 30: coverageStats?.reaches30, 60: coverageStats?.reaches60, 90: coverageStats?.reaches90 };

  return (
    <div>
      <div className="relative h-3 w-full rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-linear-to-r from-teal-400 to-teal-600" style={{ width: `${clampPercent((days / HORIZON_DAYS) * 100)}%` }} />
        {HORIZONS.slice(0, -1).map((mark) => (
          <span
            key={mark}
            className="absolute top-1/2 h-5 w-0.5 -translate-y-1/2 rounded bg-slate-300"
            style={{ left: `${(mark / HORIZON_DAYS) * 100}%` }}
            aria-hidden="true"
          />
        ))}
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-3">
        {HORIZONS.map((mark) => {
          const covered = Boolean(reach[mark]);
          return (
            <li
              key={mark}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${covered ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-500'}`}
            >
              <span className={`rounded-full p-0.5 ${covered ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                {covered ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : <X size={12} strokeWidth={3} aria-hidden="true" />}
              </span>
              <span className="font-bold">Turnos a +{mark} días</span>
              <span className="ml-auto font-black">{covered ? 'Sí' : 'No'}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs font-medium text-slate-400">
        Indica si hay al menos un turno cargado más allá de ese horizonte. No significa que la agenda esté llena.
      </p>
    </div>
  );
};

// Pacientes que vinieron en los últimos 30 días y no tienen ningún turno por delante.
const PatientsWithoutNext = ({ data }) => {
  const patients = Array.isArray(data?.patients) ? data.patients : [];
  const count = Number(data?.count) || 0;

  return (
    <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="rounded-2xl bg-amber-100 p-2.5 text-amber-700"><PhoneCall size={18} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h3 className="text-base font-black text-slate-900">
            Pacientes sin próximo turno <span className="tabular-nums text-amber-700">({formatCount(count)})</span>
          </h3>
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            Vinieron en los últimos 30 días y no tienen turno cargado. No incluye a quienes terminaron su ciclo ni a los marcados como abandono.
          </p>
        </div>
      </div>
      {patients.length === 0 ? (
        <p className="mt-4 text-sm font-semibold text-emerald-700">Todos los pacientes recientes tienen su próximo turno.</p>
      ) : (
        <ul className="mt-4 divide-y divide-amber-100 overflow-hidden rounded-xl bg-white ring-1 ring-amber-100" aria-label="Pacientes sin próximo turno">
          {patients.map((patient) => (
            <li key={patient.patientId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 font-bold text-slate-900">{patient.fullName}</span>
              {patient.coverage && <span className="text-xs font-semibold text-slate-500">{patient.coverage}</span>}
              {patient.sessionNumber && patient.totalSessions ? (
                <span className="text-xs font-semibold text-slate-500">Sesión {patient.sessionNumber}/{patient.totalSessions}</span>
              ) : null}
              <span className="text-xs font-semibold text-slate-500">Última: {formatShortDate(patient.lastDate)}</span>
              {patient.phone && <span className="text-xs font-bold tabular-nums text-teal-700">{patient.phone}</span>}
            </li>
          ))}
        </ul>
      )}
      {count > patients.length && (
        <p className="mt-2 text-xs font-medium text-slate-500">Se muestran los {formatCount(patients.length)} que hace más tiempo vinieron.</p>
      )}
    </div>
  );
};

const FutureAgendaSection = ({ futureAgenda }) => {
  const activePatients = futureAgenda?.activePatients || {};
  const coverageStats = getFutureCoverageStats(futureAgenda?.farthestDate);
  const lastDateLabel = formatShortDate(futureAgenda?.farthestDate);
  const windowRate = futureAgenda?.window?.occupancyRate;
  const totalFuture = Number(futureAgenda?.appointmentCount) || 0;
  const coverage = Array.isArray(futureAgenda?.coverageByMonth) ? futureAgenda.coverageByMonth : [];
  const maxMonth = Math.max(0, ...coverage.map((row) => Number(row.appointmentCount) || 0));
  const daysToLast = futureAgenda?.calendarDaysToLastAppointment ?? coverageStats?.daysCovered;

  return (
    <section className={`${cardClassName} p-5 sm:p-6`}>
      <SectionHeading
        eyebrow="Desde hoy"
        title="Agenda futura"
        description="Hasta dónde llega la agenda cargada y cuántos turnos hay por delante."
      />

      {!futureAgenda?.farthestLabel ? (
        <div className="mt-5"><EmptyState>No hay turnos futuros cargados.</EmptyState></div>
      ) : (
        <>
          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div>
              <div className="flex items-start gap-3">
                <span className="rounded-2xl bg-teal-50 p-2.5 text-teal-600"><CalendarClock size={20} aria-hidden="true" /></span>
                <div>
                  <p className="text-sm font-bold text-slate-500">Último turno agendado</p>
                  <p className="text-2xl font-black tracking-tight text-slate-900 tabular-nums">{lastDateLabel}</p>
                  <p className="text-sm font-medium text-slate-500">
                    {futureAgenda.farthestLabel}
                    {daysToLast ? ` · en ${formatCount(daysToLast)} días` : ''}
                  </p>
                </div>
              </div>
              <div className="mt-5">
                <HorizonTrack coverageStats={coverageStats} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <StatTile label="Turnos futuros" value={formatCount(totalFuture)} hint="Total de turnos cargados" icon={TrendingUp} />
              <StatTile
                label="Pacientes con agenda futura"
                value={formatCount(futureAgenda?.patientCount)}
                hint={`${formatCount(activePatients.new)} nuevos · ${formatCount(activePatients.recurrent)} recurrentes`}
                icon={Users}
                accent="bg-violet-50 text-violet-600"
              />
              <StatTile
                label="Días con turnos"
                value={formatCount(futureAgenda?.daysWithAppointments)}
                hint={daysToLast ? `De ${formatCount(daysToLast)} días hasta el último turno` : undefined}
                icon={CalendarDays}
                accent="bg-sky-50 text-sky-600"
              />
              <StatTile
                label="Semanas con turnos"
                value={formatCount(futureAgenda?.weeksWithAppointments)}
                hint="Con al menos un turno"
                icon={CalendarSearch}
                accent="bg-sky-50 text-sky-600"
              />
            </div>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-black text-slate-900">Agenda próximos 60 días</h3>
                <CalendarRange size={18} className="text-slate-300" aria-hidden="true" />
              </div>
              <p className="mt-2 text-3xl font-black tracking-tight text-indigo-700 tabular-nums">
                {windowRate === null || windowRate === undefined ? 'No disponible' : formatRate(windowRate)}
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${clampPercent(windowRate)}%` }} />
              </div>
              <p className="mt-2 text-xs font-medium text-slate-500">
                {formatCount(futureAgenda?.window?.reserved)} turnos sobre {formatCount(futureAgenda?.window?.capacity)} lugares disponibles.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4 sm:p-5">
              <h3 className="text-base font-black text-slate-900">Turnos futuros por mes</h3>
              <p className="mt-0.5 text-xs font-medium text-slate-500">Turnos, pacientes únicos y % del total futuro.</p>
              {coverage.length > 0 ? (
                <ul className="mt-4 space-y-3">
                  {coverage.map((row) => (
                    <RankBar
                      key={row.monthKey}
                      label={row.label}
                      sublabel={`${formatCount(row.patientCount)} pacientes · ${formatRate(totalFuture > 0 ? (row.appointmentCount / totalFuture) * 100 : 0)}`}
                      value={row.appointmentCount}
                      valueLabel={`${formatCount(row.appointmentCount)} turnos`}
                      max={maxMonth}
                    />
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm font-semibold text-slate-400">No hay cobertura futura para mostrar.</p>
              )}
            </div>
          </div>
        </>
      )}
      {futureAgenda?.patientsWithoutNext && <PatientsWithoutNext data={futureAgenda.patientsWithoutNext} />}
    </section>
  );
};

export default FutureAgendaSection;
