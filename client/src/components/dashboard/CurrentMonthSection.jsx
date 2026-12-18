import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  HeartPulse,
  Lightbulb,
  Repeat2,
  UserMinus,
  UserPlus,
  Wind,
} from 'lucide-react';
import { formatCount, formatCurrency, formatRate, formatVolumeChange } from './dashboardFormatters';
import { formatCurrentMonthRange } from './dashboardPeriods';
import { RankBar, SectionHeading, StackedBar, StatTile } from './dashboardUi';
import { cardClassName, clampPercent } from './dashboardStyles';

const SubCard = ({ title, description, children }) => (
  <div className="rounded-2xl border border-slate-200 p-4 sm:p-5">
    <h3 className="text-base font-black text-slate-900">{title}</h3>
    {description && <p className="mt-0.5 text-xs font-medium text-slate-500">{description}</p>}
    <div className="mt-4">{children}</div>
  </div>
);

const SpecialtyChips = ({ respiratory, iu }) => (
  <div className="flex flex-wrap gap-2">
    <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3 py-1 text-xs font-bold text-purple-700 ring-1 ring-purple-100">
      <Wind size={12} aria-hidden="true" /> Respiratorios: <span className="font-black">{formatCount(respiratory)}</span>
    </span>
    <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700 ring-1 ring-orange-100">
      <HeartPulse size={12} aria-hidden="true" /> I.U. / Piso pélvico: <span className="font-black">{formatCount(iu)}</span>
    </span>
  </div>
);

export const WeekSection = ({ weekly }) => {
  const items = [
    { label: 'Turnos', value: formatCount(weekly?.total), className: 'text-slate-900' },
    { label: 'Asistieron', value: formatCount(weekly?.completed), className: 'text-emerald-700' },
    { label: 'Pendientes', value: formatCount(weekly?.scheduled), className: 'text-amber-700' },
    { label: 'Inasistencias', value: formatCount(weekly?.noShow), className: 'text-rose-700' },
    { label: 'Asistencia efectiva', value: formatRate(weekly?.attendanceRate), className: 'text-teal-700' },
  ];

  return (
    <section className={`${cardClassName} p-5 sm:p-6`}>
      <SectionHeading
        eyebrow="Esta semana"
        title="De domingo a sábado"
        description="Turnos activos de la semana en curso."
        aside={<SpecialtyChips respiratory={weekly?.respiratory} iu={weekly?.iu} />}
      />
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((item) => (
          <div key={item.label} className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70">
            <dt className="text-xs font-bold text-slate-500">{item.label}</dt>
            <dd className={`mt-1 text-2xl font-black tabular-nums ${item.className}`}>{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

const CurrentMonthSection = ({ monthly, commercial, billingByCoverage, insights }) => {
  const currentMonthRange = formatCurrentMonthRange();
  const occupancyRate = Number(monthly?.occupancyRate || 0);
  const hasCapacity = monthly?.capacityMonthly !== undefined && monthly?.capacityMonthly !== null;
  const insurance = [...(monthly?.insuranceBreakdown || [])].sort((a, b) => (b.count || 0) - (a.count || 0));
  const maxInsurance = insurance[0]?.count || 0;
  const billing = [...(billingByCoverage || [])].sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
  const maxBilling = Number(billing[0]?.amount) || 0;
  const totalBilling = billing.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const change = Number(monthly?.change);
  const hasChange = monthly?.change !== null && monthly?.change !== undefined && Number.isFinite(change);

  return (
    <section className={`${cardClassName} p-5 sm:p-6`}>
      <SectionHeading
        eyebrow="Mes actual"
        title="Mes completo del consultorio"
        description="Turnos del mes, asistencia, pacientes, obras sociales y facturación."
        aside={(
          <span className="self-start rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">
            {currentMonthRange}
          </span>
        )}
      />

      {/* Turnos del mes */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <p className="text-5xl font-black tracking-tight text-slate-900 tabular-nums">{formatCount(monthly?.current)}</p>
            <p className="pb-1.5 text-sm font-bold text-slate-500">turnos del mes</p>
            {hasChange && (
              <span className={`mb-1.5 rounded-full px-2.5 py-1 text-xs font-black ${change >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                {formatVolumeChange(change)} vs mes anterior
              </span>
            )}
          </div>
          <div className="mt-4">
            <StackedBar
              ariaLabel="Reparto de los turnos del mes"
              total={monthly?.current}
              segments={[
                { label: 'Asistencias', value: monthly?.completed, display: formatCount(monthly?.completed), color: 'bg-emerald-500' },
                { label: 'Pendientes (sin cerrar + próximos)', value: monthly?.scheduled, display: formatCount(monthly?.scheduled), color: 'bg-amber-400' },
                { label: 'Inasistencias', value: monthly?.noShow, display: formatCount(monthly?.noShow), color: 'bg-rose-500' },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <StatTile
            label="% Asistencia"
            value={formatRate(monthly?.attendanceRate)}
            hint="De los turnos ya cerrados"
            icon={CheckCircle2}
            accent="bg-emerald-100 text-emerald-700"
            valueClassName="text-emerald-700"
          />
          <div className="flex flex-col rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
            <p className="text-xs font-bold text-slate-500">Ocupación</p>
            <p className="mt-2 text-2xl font-black tracking-tight text-teal-700 tabular-nums">{formatRate(occupancyRate)}</p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
              <div className="h-full rounded-full bg-teal-500" style={{ width: `${clampPercent(occupancyRate)}%` }} />
            </div>
            {hasCapacity && (
              <p className="mt-1.5 text-xs font-medium text-slate-500">
                de {formatCount(monthly?.capacityMonthly)} lugares · {formatCount(monthly?.freeCapacity)} libres
              </p>
            )}
            {Number(monthly?.capacityPerSlot) > 0 && (
              <p className="mt-1 text-[11px] font-medium leading-snug text-slate-400">
                Calculada con {formatCount(monthly.capacityPerSlot)} pacientes a la vez por franja
                {Number(monthly?.professionalCount) > 0 ? ` y ${formatCount(monthly.professionalCount)} profesional(es) activo(s)` : ''}.
                Se ajusta en Configuración.
              </p>
            )}
          </div>
          <div className="col-span-2">
            <SpecialtyChips respiratory={monthly?.respiratory} iu={monthly?.iu} />
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {/* Pacientes */}
        <SubCard title="Pacientes del mes" description="Quiénes llegaron, quiénes siguen y quiénes dejaron.">
          {commercial?.hasRealData ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <StatTile label="Pacientes nuevos" value={formatCount(commercial.newPatients)} hint="Primer turno de su historia" icon={UserPlus} accent="bg-sky-100 text-sky-700" />
                <StatTile label="Renovaron ciclo" value={formatCount(commercial.renewals)} hint="Ya venían y empezaron un ciclo nuevo" icon={Repeat2} accent="bg-violet-100 text-violet-700" />
                <StatTile label="Continuidad" value={formatCount(commercial.continuityCount)} hint={`Vinieron 2 o más veces · ${formatCount(commercial.continuityCount)} de ${formatCount(commercial.attendedPatients)} atendidos (${formatRate(commercial.continuityRate)})`} icon={CalendarCheck2} accent="bg-emerald-100 text-emerald-700" />
                <StatTile label="Abandonos" value={formatCount(commercial.abandonmentCount)} hint="Marcados como abandono de tratamiento" icon={UserMinus} accent="bg-rose-100 text-rose-700" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
                <span className="rounded-full bg-slate-100 px-3 py-1">Con turno en el mes: {formatCount(commercial.activePatients)}</span>
                <span className="rounded-full bg-slate-100 px-3 py-1">Ya asistieron: {formatCount(commercial.attendedPatients)}</span>
                {Number(commercial.notYetAttendedCount) > 0 && (
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">Todavía sin asistir: {formatCount(commercial.notYetAttendedCount)}</span>
                )}
                <span className="rounded-full bg-slate-100 px-3 py-1">Vinieron una sola vez: {formatCount(commercial.singleVisitCount)}</span>
              </div>
              <p className="mt-2 text-xs font-medium leading-snug text-slate-400">
                La continuidad se mide sobre los pacientes que ya asistieron al menos una vez este mes, no sobre todos los que tienen turno.
              </p>
            </>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm font-semibold text-slate-400">
              Todavía no hay turnos este mes.
            </p>
          )}
        </SubCard>

        {/* Obras sociales */}
        <SubCard title="Turnos por obra social" description="De dónde vienen los turnos de este mes.">
          {insurance.length > 0 ? (
            <ul className="space-y-3">
              {insurance.map((item) => (
                <RankBar
                  key={item.name}
                  label={item.name.toLowerCase()}
                  value={item.count}
                  valueLabel={formatCount(item.count)}
                  max={maxInsurance}
                  barClassName="bg-sky-500"
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm font-semibold text-slate-400">Sin desglose para mostrar.</p>
          )}
        </SubCard>

        {/* Facturación */}
        <SubCard
          title="Ingresos del mes por concepto"
          description={totalBilling > 0
            ? `Total del mes: ${formatCurrency(totalBilling)}. Suma ingresos de Caja y facturas emitidas; no descuenta egresos, así que no es ganancia.`
            : 'Ingresos de Caja y facturas emitidas en el mes.'}
        >
          {billing.length > 0 ? (
            <ul className="space-y-3">
              {billing.map((item) => {
                const extra = [
                  Number(item.patients) > 0 ? `${formatCount(item.patients)} pac.` : null,
                  Number(item.turns) > 0 ? `${formatCount(item.turns)} turnos` : null,
                  Number(item.avgPerPatient) > 0 ? `${formatCurrency(item.avgPerPatient)} por paciente` : null,
                ].filter(Boolean).join(' · ');
                return (
                  <RankBar
                    key={item.name}
                    label={item.name}
                    sublabel={extra}
                    value={Number(item.amount) || 0}
                    valueLabel={formatCurrency(item.amount)}
                    max={maxBilling}
                    barClassName="bg-emerald-500"
                  />
                );
              })}
            </ul>
          ) : (
            <p className="text-sm font-semibold text-slate-400">Sin datos</p>
          )}
        </SubCard>

        {/* Insights */}
        <SubCard title="Lo que dicen los números" description="Lectura automática del mes.">
          {insights?.length > 0 ? (
            <ul className="space-y-2.5">
              {insights.map((insight, index) => (
                <li key={`${insight}-${index}`} className="flex gap-2.5 text-sm font-medium leading-snug text-slate-700">
                  <Lightbulb size={16} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
                  <span>{insight}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm font-semibold text-slate-400">Sin insights para mostrar.</p>
          )}
        </SubCard>
      </div>

      {Number(monthly?.noShow) > 0 && Number(monthly?.noShow) >= Number(monthly?.completed) * 0.1 && (
        <p className="mt-4 flex items-center gap-2 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          <AlertTriangle size={16} aria-hidden="true" />
          Las inasistencias superan el 10% de las asistencias del mes.
        </p>
      )}
      {Number(monthly?.scheduled) > 0 && (
        <p className="mt-3 flex items-center gap-2 text-xs font-medium text-slate-400">
          <Clock3 size={14} aria-hidden="true" />
          Los pendientes incluyen turnos pasados sin cerrar y los próximos del mes.
        </p>
      )}
      <p className="mt-2 text-xs font-medium text-slate-400">
        Los turnos cancelados no se cuentan en ningún número de este panel.
      </p>
    </section>
  );
};

export default CurrentMonthSection;
