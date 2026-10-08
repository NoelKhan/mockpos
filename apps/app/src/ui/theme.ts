export const colors = {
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
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const font = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, huge: 40 } as const;

/** Minimum touch target recommended by iOS/Android guidelines. */
export const TOUCH = 44;
