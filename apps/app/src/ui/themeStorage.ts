import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyTheme, type ThemeMode } from './theme';

const KEY = 'mockpos.theme';

/** Applies the saved theme before the first screen renders. */
export async function loadTheme(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light') applyTheme(saved);
  } catch {
    // Storage unavailable: keep the default light theme.
  }
}

export async function setThemeMode(mode: ThemeMode): Promise<void> {
  applyTheme(mode);
  try {
    await AsyncStorage.setItem(KEY, mode);
  } catch {
    // The theme still applies for this session.
  }
}
