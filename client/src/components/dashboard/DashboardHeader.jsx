const DashboardHeader = () => (
  <header>
    <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-teal-700">Panel de Control</p>
    <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">
      ¿Cómo viene el consultorio?
    </h1>
    <p className="mt-1 max-w-3xl text-sm font-medium text-slate-500">
      Primero la semana y el mes en curso, después la agenda que viene y la evolución.
      Los turnos cancelados no se cuentan.
    </p>
  </header>
);

export default DashboardHeader;
