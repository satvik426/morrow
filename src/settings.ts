export interface Settings {
  theme: 'dark' | 'light' | 'system';
  blur: boolean;
  speed: number;
  morningHour: number;
  sync: boolean;
  lastMorning: string;
  coached: boolean;
}

const KEY = 'morrow.settings';

export const settings: Settings = {
  theme: 'dark',
  blur: true,
  speed: 1,
  morningHour: 5,
  sync: false,
  lastMorning: '',
  coached: false,
  ...JSON.parse(localStorage.getItem(KEY) || '{}'),
};

export function applySettings() {
  const root = document.documentElement;
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.blur = String(settings.blur);
  root.style.setProperty('--speed', String(settings.speed));
  const bg = dark ? '#060607' : '#f3f1ec';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
  const w = window as any;
  w.Capacitor?.nativePromise?.('MorrowBars', 'set', { color: bg, light: !dark }).catch(() => {});
  w.morrowDesktop?.setTheme?.({ dark, color: bg, symbol: dark ? '#f5f3ef' : '#121211' });
}

export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
  applySettings();
}
