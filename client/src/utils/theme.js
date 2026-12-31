// Tema de la app: 'light', 'dark' o 'system' (sigue al celular / PC).
const STORAGE_KEY = 'kareh-theme';
export const THEME_OPTIONS = [
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Oscuro' },
  { id: 'system', label: 'Sistema' },
];

const mediaQuery = () => (typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null);

export const getStoredTheme = () => {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return THEME_OPTIONS.some((option) => option.id === value) ? value : 'system';
  } catch {
    return 'system';
  }
};

export const applyTheme = (theme = getStoredTheme()) => {
  const isDark = theme === 'dark' || (theme === 'system' && Boolean(mediaQuery()?.matches));
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
};

export const setStoredTheme = (theme) => {
  try { window.localStorage.setItem(STORAGE_KEY, theme); } catch { /* sin almacenamiento */ }
  applyTheme(theme);
};

// Si el tema es "Sistema", reacciona cuando el dispositivo cambia de claro a oscuro.
export const watchSystemTheme = () => {
  const query = mediaQuery();
  if (!query) return () => {};
  const listener = () => { if (getStoredTheme() === 'system') applyTheme('system'); };
  query.addEventListener?.('change', listener);
  return () => query.removeEventListener?.('change', listener);
};
