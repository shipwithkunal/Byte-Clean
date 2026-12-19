import { AccentPreset, AppSettings, DensityMode, ThemeMode } from '../types/api';

export interface ThemeDefinition {
  id: ThemeMode;
  name: string;
  description: string;
  previewBg: string;
  previewCard: string;
  previewText: string;
}

export const THEME_OPTIONS: ThemeDefinition[] = [
  {
    id: 'light',
    name: 'Clean Light',
    description: 'Crisp Figma daylight surface',
    previewBg: '#f7f8fc',
    previewCard: '#ffffff',
    previewText: '#0f172a'
  },
  {
    id: 'dark',
    name: 'Slate Dark',
    description: 'Balanced dark workspace for night use',
    previewBg: '#0f1420',
    previewCard: '#171f2e',
    previewText: '#e8eef8'
  },
  {
    id: 'midnight',
    name: 'Midnight Navy',
    description: 'Inspired by Byte-Clean brand palette',
    previewBg: '#0c1826',
    previewCard: '#132438',
    previewText: '#f2f7fa'
  },
  {
    id: 'obsidian',
    name: 'Obsidian OLED',
    description: 'Ultra-deep contrast dark theme',
    previewBg: '#080a0f',
    previewCard: '#11141d',
    previewText: '#f1f5f9'
  },
  {
    id: 'system',
    name: 'Match Windows',
    description: 'Follows your OS light or dark preference',
    previewBg: 'linear-gradient(135deg, #f7f8fc 50%, #0f1420 50%)',
    previewCard: '#64748b',
    previewText: '#ffffff'
  }
];

export interface AccentDefinition {
  id: AccentPreset;
  name: string;
  primary: string;
  primaryHover: string;
  softLight: string;
  softDark: string;
  borderLight: string;
  borderDark: string;
  heroGrad: string;
}

export const ACCENT_OPTIONS: AccentDefinition[] = [
  {
    id: 'indigo',
    name: 'Figma Indigo',
    primary: '#4f46e5',
    primaryHover: '#4338ca',
    softLight: '#f2f1ff',
    softDark: 'rgba(99, 102, 241, 0.16)',
    borderLight: '#dcd9ff',
    borderDark: 'rgba(129, 140, 248, 0.35)',
    heroGrad: 'linear-gradient(112deg, #161144 0%, #241d68 55%, #372d90 100%)'
  },
  {
    id: 'navy',
    name: 'Brand Steel',
    primary: '#395871',
    primaryHover: '#182e46',
    softLight: '#eaf2f7',
    softDark: 'rgba(109, 140, 160, 0.2)',
    borderLight: '#c8dbe8',
    borderDark: 'rgba(109, 140, 160, 0.42)',
    heroGrad: 'linear-gradient(112deg, #102033 0%, #182e46 55%, #395871 100%)'
  },
  {
    id: 'emerald',
    name: 'Emerald',
    primary: '#059669',
    primaryHover: '#047857',
    softLight: '#ecfdf5',
    softDark: 'rgba(16, 185, 129, 0.16)',
    borderLight: '#bbf7d0',
    borderDark: 'rgba(52, 211, 153, 0.35)',
    heroGrad: 'linear-gradient(112deg, #06281e 0%, #064e3b 55%, #047857 100%)'
  },
  {
    id: 'violet',
    name: 'Royal Violet',
    primary: '#7c3aed',
    primaryHover: '#6d28d9',
    softLight: '#f5f3ff',
    softDark: 'rgba(139, 92, 246, 0.17)',
    borderLight: '#ddd6fe',
    borderDark: 'rgba(167, 139, 250, 0.36)',
    heroGrad: 'linear-gradient(112deg, #1f1042 0%, #3b1778 55%, #5b21b6 100%)'
  },
  {
    id: 'cyan',
    name: 'Arctic Cyan',
    primary: '#0284c7',
    primaryHover: '#0369a1',
    softLight: '#f0f9ff',
    softDark: 'rgba(14, 165, 233, 0.16)',
    borderLight: '#bae6fd',
    borderDark: 'rgba(56, 189, 248, 0.35)',
    heroGrad: 'linear-gradient(112deg, #0a2538 0%, #0c4a6e 55%, #0369a1 100%)'
  },
  {
    id: 'amber',
    name: 'Amber Gold',
    primary: '#d97706',
    primaryHover: '#b45309',
    softLight: '#fffbeb',
    softDark: 'rgba(245, 158, 11, 0.16)',
    borderLight: '#fde68a',
    borderDark: 'rgba(251, 191, 36, 0.36)',
    heroGrad: 'linear-gradient(112deg, #291808 0%, #5c310a 55%, #92400e 100%)'
  }
];

export function resolveThemeMode(theme: ThemeMode, prefersDark: boolean): Exclude<ThemeMode, 'system'> {
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return theme;
}

export function isDarkTheme(resolved: Exclude<ThemeMode, 'system'>): boolean {
  return resolved === 'dark' || resolved === 'midnight' || resolved === 'obsidian';
}

export function applyAppearance(settings: Pick<AppSettings, 'theme' | 'accent' | 'density' | 'reducedMotion'>) {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const resolved = resolveThemeMode(settings.theme || 'light', prefersDark);
  const dark = isDarkTheme(resolved);
  const accentDef = ACCENT_OPTIONS.find((a) => a.id === settings.accent) ?? ACCENT_OPTIONS[0];
  const density: DensityMode = settings.density === 'compact' ? 'compact' : 'comfortable';

  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.dark = dark ? 'true' : 'false';
  root.dataset.density = density;
  root.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';

  root.style.setProperty('--indigo', dark && settings.accent === 'indigo' ? '#818cf8' : accentDef.primary);
  root.style.setProperty('--indigo-hover', accentDef.primaryHover);
  root.style.setProperty('--indigo-soft', dark ? accentDef.softDark : accentDef.softLight);
  root.style.setProperty('--indigo-border', dark ? accentDef.borderDark : accentDef.borderLight);
  root.style.setProperty('--hero-gradient', accentDef.heroGrad);

  try {
    localStorage.setItem(
      'byteclean:appearance',
      JSON.stringify({
        theme: settings.theme,
        accent: settings.accent,
        density: settings.density,
        reducedMotion: settings.reducedMotion
      })
    );
  } catch {
    // ignore storage errors
  }
}
