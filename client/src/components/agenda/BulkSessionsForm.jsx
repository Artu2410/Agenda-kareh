import { useState } from 'react';

const DAYS = [
  { label: 'L', value: 1 }, { label: 'Ma', value: 2 }, { label: 'Mi', value: 3 },
  { label: 'J', value: 4 }, { label: 'V', value: 5 }, { label: 'S', value: 6 },
];
const QUICK_COUNTS = [5, 10, 15, 20];

/**
 * Programar varias sesiones de una vez: fecha de inicio, horario, días y cantidad.
 * Evita tener que cargar las sesiones futuras una por una.
 */
export default function BulkSessionsForm({ initialDate, initialTime, loading, onSubmit, onCancel }) {
  const [date, setDate] = useState(initialDate || '');
  const [time, setTime] = useState(initialTime || '');
  const [days, setDays] = useState(() => {
    const weekday = initialDate ? new Date(`${initialDate}T12:00:00`).getDay() : null;
    return weekday && weekday !== 0 ? [weekday] : [];
  });
  const [count, setCount] = useState(10);

  const toggleDay = (value) => setDays((prev) => (
    prev.includes(value) ? prev.filter((day) => day !== value) : [...prev, value]
  ));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs font-black uppercase text-slate-600">Desde</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 ring-teal-500" />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-black uppercase text-slate-600">Horario</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 ring-teal-500" />
        </label>
      </div>

      <div>
        <span className="text-xs font-black uppercase text-slate-600">Días de la semana</span>
        <div className="mt-1 grid grid-cols-6 gap-1.5">
          {DAYS.map((day) => (
            <button
              key={day.value}
              type="button"
              aria-pressed={days.includes(day.value)}
              onClick={() => toggleDay(day.value)}
              className={`min-h-10 rounded-lg text-sm font-black transition ${days.includes(day.value) ? 'bg-teal-600 text-white shadow' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {day.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="text-xs font-black uppercase text-slate-600">Cantidad de sesiones</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {QUICK_COUNTS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={Number(count) === value}
              onClick={() => setCount(value)}
              className={`min-h-10 rounded-lg px-3 text-sm font-black transition ${Number(count) === value ? 'bg-teal-600 text-white shadow' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {value}
            </button>
          ))}
          <input
            type="number"
            min="1"
            max="60"
            aria-label="Otra cantidad"
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="min-h-10 w-16 rounded-lg border border-slate-200 bg-white text-center text-sm font-black text-teal-700"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="inline-flex min-h-11 items-center px-3 py-1.5 text-xs font-black uppercase text-slate-600">
          Cancelar
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => onSubmit({ date, time, days, count })}
          className="inline-flex min-h-11 items-center rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-black uppercase text-white shadow-sm hover:bg-teal-700 disabled:opacity-60"
        >
          Programar {Number(count) || 0} sesiones
        </button>
      </div>
    </div>
  );
}
