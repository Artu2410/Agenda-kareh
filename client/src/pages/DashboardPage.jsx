import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import AnnualSection from '../components/dashboard/AnnualSection';
import CurrentMonthSection, { WeekSection } from '../components/dashboard/CurrentMonthSection';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import FutureAgendaSection from '../components/dashboard/FutureAgendaSection';
import MonthlyTrendSection from '../components/dashboard/MonthlyTrendSection';
import api from '../services/api';

const DashboardPage = () => {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [chartType, setChartType] = useState('bar');

  useEffect(() => {
    let isMounted = true;

    const fetchMetrics = async () => {
      try {
        setLoading(true);
        const { data } = await api.get('/metrics');

        if (!isMounted) return;
        setMetrics(data);
      } catch {
        toast.error('Error al cargar métricas');
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void fetchMetrics();

    return () => {
      isMounted = false;
    };
  }, []);

  const monthlyRows = useMemo(() => {
    const trend = Array.isArray(metrics?.monthlyTrend) ? metrics.monthlyTrend : [];

    const rows = trend.map((row, index) => {
      const previousRow = index > 0 ? trend[index - 1] : null;
      const volumeChange = previousRow && previousRow.appointmentCount > 0
        ? Number((((row.appointmentCount - previousRow.appointmentCount) / previousRow.appointmentCount) * 100).toFixed(1))
        : null;

      return {
        ...row,
        volumeChange,
      };
    });

    return rows.reverse();
  }, [metrics]);

  const chartData = Array.isArray(metrics?.monthlyTrend) ? metrics.monthlyTrend : [];
  const futureAgenda = metrics?.futureAgenda || null;

  if (loading) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-50 p-8">
        <div className="flex flex-col items-center text-center">
          <Loader2 className="animate-spin text-teal-600" size={32} aria-hidden="true" />
          <h1 className="mt-4 text-lg font-black text-slate-900">Cargando métricas</h1>
          <p className="text-sm font-medium text-slate-500">
            Preparando el resumen semanal, mensual y anual del consultorio.
          </p>
        </div>
      </div>
    );
  }

  if (!metrics) {
    return <div className="flex min-h-full items-center justify-center font-bold">Sin datos</div>;
  }

  return (
    <div className="min-h-full w-full overflow-auto bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <DashboardHeader />
        <WeekSection weekly={metrics.weekly} />
        <CurrentMonthSection
          monthly={metrics.monthly}
          commercial={metrics.commercial}
          billingByCoverage={metrics.billingByCoverage}
          insights={metrics.insights}
        />
        <FutureAgendaSection futureAgenda={futureAgenda} />
        <MonthlyTrendSection
          chartData={chartData}
          chartType={chartType}
          currentMonthRow={monthlyRows[0] || null}
          monthlyRows={monthlyRows}
          onChartTypeChange={setChartType}
        />
        <AnnualSection annual={metrics.annual} />
      </div>
    </div>
  );
};

export default DashboardPage;
