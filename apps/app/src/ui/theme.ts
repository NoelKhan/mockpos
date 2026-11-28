type Palette = Record<keyof typeof light, string>;

const light = {
  bg: '#F6F1EA',
  surface: '#FFFFFF',
  surfaceAlt: '#EFE7DC',
  primary: '#6F4E37',
  primaryDark: '#4B3425',
  primarySoft: '#EADBCB',
  accent: '#C8793A',
  text: '#2B2118',
  textMuted: '#7A6A5C',
  border: '#E3D9CC',
  success: '#2E7D4F',
  successSoft: '#DDF0E4',
  warning: '#B77A12',
  warningSoft: '#FBEFD5',
  danger: '#B3392F',
  dangerSoft: '#F8E0DD',
  info: '#2F6F8F',
  infoSoft: '#DCEBF2',
  white: '#FFFFFF',
  overlay: 'rgba(30, 20, 12, 0.5)',
};

const dark: Palette = {
  bg: '#17120E',
  surface: '#241C16',
  surfaceAlt: '#2F251D',
  primary: '#9C6B43',
  primaryDark: '#2B1F16',
  primarySoft: '#3A2B1F',
  accent: '#E09A5B',
  text: '#F3EBE2',
  textMuted: '#B3A394',
  border: '#3D3128',
  success: '#2F8A57',
  successSoft: '#1D3A2A',
  warning: '#C48A1F',
  warningSoft: '#3F3115',
  danger: '#D0524A',
  dangerSoft: '#4A2420',
  info: '#4C94B8',
  infoSoft: '#1F3A48',
  white: '#FFFFFF',
  overlay: 'rgba(0, 0, 0, 0.65)',
};

export type ThemeMode = 'light' | 'dark';

/**
 * Mutable on purpose: components read `colors.x` while rendering, so switching theme only needs the
 * values changed and the UI remounted. Module-level style sheets rebuild through `onThemeChange`.
 */
export const colors: Palette = { ...light };

let mode: ThemeMode = 'light';
const listeners = new Set<() => void>();

export function getThemeMode(): ThemeMode {
  return mode;
}

export function applyTheme(next: ThemeMode): void {
  mode = next;
  Object.assign(colors, next === 'dark' ? dark : light);
  listeners.forEach((fn) => fn());
}

export function onThemeChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const font = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, huge: 40 } as const;

/** Minimum touch target recommended by iOS/Android guidelines. */
export const TOUCH = 44;
