import { describe, expect, it } from 'vitest';
import { ACCENT_OPTIONS, isDarkTheme, resolveThemeMode, THEME_OPTIONS } from './theme';

describe('theme utilities', () => {
  it('resolves system theme against OS dark preference', () => {
    expect(resolveThemeMode('system', true)).toBe('dark');
    expect(resolveThemeMode('system', false)).toBe('light');
    expect(resolveThemeMode('midnight', false)).toBe('midnight');
    expect(resolveThemeMode('obsidian', false)).toBe('obsidian');
  });

  it('identifies dark theme modes accurately', () => {
    expect(isDarkTheme('light')).toBe(false);
    expect(isDarkTheme('dark')).toBe(true);
    expect(isDarkTheme('midnight')).toBe(true);
    expect(isDarkTheme('obsidian')).toBe(true);
  });

  it('exposes all theme and accent presets', () => {
    expect(THEME_OPTIONS.map((t) => t.id)).toEqual(['light', 'dark', 'midnight', 'obsidian', 'system']);
    expect(ACCENT_OPTIONS.map((a) => a.id)).toEqual(['indigo', 'navy', 'emerald', 'violet', 'cyan', 'amber']);
  });
});
