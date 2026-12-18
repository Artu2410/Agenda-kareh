import { CalendarCheck2, CheckCircle2, UserX, Users } from 'lucide-react';
import { formatCount, formatRate } from './dashboardFormatters';
import { formatYearRange } from './dashboardPeriods';
import { SectionHeading, StatTile } from './dashboardUi';
import { cardClassName } from './dashboardStyles';

const AnnualSection = ({ annual }) => {
  const yearRange = formatYearRange();
  const completed = Number(annual?.completedCount) || 0;
  const noShow = Number(annual?.noShowCount) || 0;
  const closed = completed + noShow;
  const attendanceRate = closed > 0 ? (completed / closed) * 100 : null;
  const pendingPast = Number(annual?.pendingPastCount) || 0;
  const upcoming = Number(annual?.upcomingCount) || 0;
  const other = Number(annual?.otherStatusCount) || 0;
  const hasBreakdown = annual?.pendingPastCount !== undefined || annual?.upcomingCount !== undefined;
  const year = annual?.year || new Date().getFullYear();
  const breakdown = [
    `${formatCount(completed)} asistencias`,
    `${formatCount(noShow)} inasistencias`,
    `${formatCount(pendingPast)} pasados sin cerrar`,
    `${formatCount(upcoming)} próximos`,
    other > 0 ? `${formatCount(other)} otros estados` : null,
  ].filter(Boolean).join(' + ');

  return (
    <section className={`${cardClassName} p-5 sm:p-6`}>
      <SectionHeading
        eyebrow={`Año ${year} (incluye agenda futura)`}
        title="Resumen anual del consultorio"
        description={`Del 1 de enero al 31 de diciembre de ${year}: lo ya atendido más la agenda cargada hasta fin de año. Los turnos del año siguiente no se suman.`}
        aside={(
          <span className="self-start rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">{yearRange}</span>
        )}
      />
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Pacientes atendidos"
          value={formatCount(annual?.attendedPatientCount ?? annual?.patientCount)}
          hint={annual?.registeredPatientCount
            ? `Con al menos una asistencia en el año · ${formatCount(annual.patientCount)} con algún turno · ${formatCount(annual.registeredPatientCount)} fichas en el sistema`
            : 'Con al menos una asistencia este año'}
          icon={Users}
          accent="bg-violet-50 text-violet-600"
        />
        <StatTile
          label="Turnos del año"
          value={formatCount(annual?.appointmentCount)}
          hint={hasBreakdown ? breakdown : undefined}
          icon={CalendarCheck2}
        />
        <StatTile
          label="Asistencias"
          value={formatCount(annual?.completedCount)}
          hint={attendanceRate !== null ? `${formatRate(attendanceRate)} de asistencia` : undefined}
          icon={CheckCircle2}
          accent="bg-emerald-50 text-emerald-600"
          valueClassName="text-emerald-700"
        />
        <StatTile
          label="Inasistencias"
          value={formatCount(annual?.noShowCount)}
          icon={UserX}
          accent="bg-rose-50 text-rose-600"
          valueClassName="text-rose-700"
        />
      </div>
    </section>
  );
};

export default AnnualSection;
