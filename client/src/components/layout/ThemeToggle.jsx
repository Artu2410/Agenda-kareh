import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { THEME_OPTIONS, getStoredTheme, setStoredTheme, watchSystemTheme } from '../../utils/theme';

const ICONS = { light: Sun, dark: Moon, system: Monitor };

export default function ThemeToggle() {
  const [theme, setTheme] = useState(getStoredTheme);

  useEffect(() => watchSystemTheme(), []);

  return (
    <div className="flex rounded-xl bg-slate-800/70 p-1" role="group" aria-label="Tema de la pantalla">
      {THEME_OPTIONS.map((option) => {
        const Icon = ICONS[option.id];
        const active = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            title={option.label}
            onClick={() => { setTheme(option.id); setStoredTheme(option.id); }}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-xs font-bold transition ${active ? 'bg-teal-600 text-white shadow' : 'text-slate-300 hover:bg-slate-700 hover:text-white'}`}
          >
            <Icon size={16} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
